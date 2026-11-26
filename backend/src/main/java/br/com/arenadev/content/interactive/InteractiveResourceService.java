package br.com.arenadev.content.interactive;

import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.UUID;

/**
 * Teacher-only Library aggregate (ADR-0087). Current deployment is single operator.
 * Never accept owner identifiers from the client. No public/student lookup exists.
 * Revisions are immutable and read by (resource, revision), not by hash.
 */
@Service
public class InteractiveResourceService {
    static final String OWNER = "teacher";
    static final int MAX_RESOURCES = 256;
    static final int MAX_REVISIONS = 128;
    static final long MAX_OWNER_BYTES = 64L * 1024 * 1024;
    private final JdbcTemplate jdbc;

    public InteractiveResourceService(JdbcTemplate jdbc) { this.jdbc = jdbc; }

    public record RevisionView(UUID resourceId, int revision, int contractVersion, String documentJson,
                               String sha256, int sizeBytes, Instant createdAt, boolean archived) {}
    public record ResourceSummary(UUID id, int revision, String title, boolean archived, Instant createdAt) {}
    private record Resource(UUID id, boolean archived) {}
    private record RevisionPointer(UUID id, int revision) {}
    private record Payload(String json, byte[] bytes, String sha256) {}

    public record ImportResult(RevisionView revision, boolean reused) {}

    @Transactional
    public RevisionView create(byte[] input) { return importOrReuse(input).revision(); }

    @Transactional
    public ImportResult importOrReuse(byte[] input) {
        Payload payload = validated(input);
        lockOwner();
        // Equality of validated JSON: object key order/formatting do not change the resource.
        // Arrays remain ordered. Search only current revisions of active resources.
        var existing = jdbc.query("""
                select r.id, v.revision from interactive_resources r
                join lateral (select revision,document_json from interactive_resource_revisions
                    where resource_id=r.id order by revision desc limit 1) v on true
                where r.owner_ref=? and r.archived_at is null and v.document_json::jsonb=cast(? as jsonb)
                order by r.created_at,r.id limit 1
                """, (rs,n) -> new RevisionPointer(rs.getObject("id", UUID.class), rs.getInt("revision")), OWNER, payload.json());
        if (!existing.isEmpty()) {
            var match = existing.getFirst();
            return new ImportResult(read(match.id(), match.revision()), true);
        }
        Integer count = jdbc.queryForObject("select count(*) from interactive_resources where owner_ref = ?", Integer.class, OWNER);
        if (count == null || count >= MAX_RESOURCES) throw new IllegalStateException("Limite de recursos interativos atingido.");
        requireQuota(payload.bytes().length);
        UUID id = UUID.randomUUID();
        jdbc.update("insert into interactive_resources(id, owner_ref) values (?, ?)", id, OWNER);
        insert(id, 1, payload);
        return new ImportResult(read(id, 1), false);
    }

    @Transactional
    public RevisionView revise(UUID id, int expectedRevision, byte[] input) {
        Payload payload = validated(input);
        lockOwner();
        Resource resource = requireResource(id, true);
        if (resource.archived()) throw new IllegalStateException("Restaure o recurso antes de editar.");
        RevisionView current = latest(id);
        if (current.revision() != expectedRevision) throw new IllegalStateException("Revisão desatualizada. Reabra o recurso.");
        if (Boolean.TRUE.equals(jdbc.queryForObject("select cast(? as jsonb)=cast(? as jsonb)",
                Boolean.class, current.documentJson(), payload.json()))) return current;
        if (current.revision() >= MAX_REVISIONS) throw new IllegalStateException("Limite de revisões atingido.");
        requireQuota(payload.bytes().length);
        insert(id, current.revision() + 1, payload);
        return read(id, current.revision() + 1);
    }

    @Transactional(readOnly = true)
    public RevisionView read(UUID id, int revision) {
        if (id == null || revision < 1 || revision > MAX_REVISIONS) throw notFound();
        return jdbc.query("""
                select v.*, r.archived_at is not null as archived
                  from interactive_resource_revisions v join interactive_resources r on r.id=v.resource_id
                 where r.owner_ref=? and r.id=? and v.revision=?
                """, (rs, n) -> verified(new RevisionView(
                rs.getObject("resource_id", UUID.class), rs.getInt("revision"), rs.getInt("contract_version"),
                rs.getString("document_json"), rs.getString("sha256"), rs.getInt("size_bytes"),
                rs.getTimestamp("created_at").toInstant(), rs.getBoolean("archived"))), OWNER, id, revision)
                .stream().findFirst().orElseThrow(InteractiveResourceService::notFound);
    }

    /** Lock against archive until the caller commits a new contextual placement. */
    @Transactional
    public RevisionView requireActiveRevision(UUID id, int revision) {
        requireResource(id, true);
        RevisionView view = read(id, revision);
        if (view.archived()) throw notFound();
        return view;
    }

    /** Locks the resource before checking the expected current revision. */
    @Transactional
    public RevisionView requireActiveLatest(UUID id, int expectedRevision) {
        Resource resource = requireResource(id, true);
        if (resource.archived()) throw notFound();
        RevisionView latest = latest(id);
        if (latest.revision() != expectedRevision)
            throw new IllegalStateException("A Biblioteca mudou. Consulte novamente a revisão disponível.");
        return latest;
    }

    @Transactional(readOnly = true)
    public RevisionView latest(UUID id) {
        requireResource(id, false);
        Integer revision = jdbc.queryForObject(
                "select max(revision) from interactive_resource_revisions where resource_id=?", Integer.class, id);
        if (revision == null) throw notFound();
        return read(id, revision);
    }

    @Transactional(readOnly = true)
    public List<ResourceSummary> list(boolean archived) {
        // Bounded by owner quota. Do not return every document body in the list.
        return jdbc.query("""
                select r.id, r.created_at, r.archived_at is not null as archived,
                       v.revision, v.document_json::jsonb ->> 'title' as title
                  from interactive_resources r
                  join lateral (select revision, document_json from interactive_resource_revisions
                    where resource_id=r.id order by revision desc limit 1) v on true
                 where r.owner_ref=? and (r.archived_at is not null)=?
                 order by r.created_at desc, r.id
                 limit 256
                """, (rs, n) -> new ResourceSummary(rs.getObject("id", UUID.class), rs.getInt("revision"),
                rs.getString("title"), rs.getBoolean("archived"), rs.getTimestamp("created_at").toInstant()), OWNER, archived);
    }

    @Transactional
    public void archive(UUID id, boolean archived) {
        lockOwner();
        Resource resource = requireResource(id, true);
        if (resource.archived() == archived) return;
        jdbc.update("update interactive_resources set archived_at=" + (archived ? "now()" : "null")
                + " where id=? and owner_ref=?", id, OWNER);
    }

    private Resource requireResource(UUID id, boolean lock) {
        if (id == null) throw notFound();
        return jdbc.query("select id, archived_at is not null as archived from interactive_resources where owner_ref=? and id=?"
                        + (lock ? " for update" : ""),
                (rs, n) -> new Resource(rs.getObject("id", UUID.class), rs.getBoolean("archived")), OWNER, id)
                .stream().findFirst().orElseThrow(InteractiveResourceService::notFound);
    }

    private void lockOwner() {
        jdbc.queryForObject("select pg_advisory_xact_lock(hashtext(?))", Object.class, "interactive-resources|" + OWNER);
    }

    private void requireQuota(int extra) {
        Long used = jdbc.queryForObject("""
                select coalesce(sum(v.size_bytes),0) from interactive_resource_revisions v
                join interactive_resources r on r.id=v.resource_id where r.owner_ref=?
                """, Long.class, OWNER);
        if (used == null || used + extra > MAX_OWNER_BYTES) throw new IllegalStateException("Limite de armazenamento interativo atingido.");
    }

    private void insert(UUID id, int revision, Payload payload) {
        jdbc.update("""
                insert into interactive_resource_revisions(resource_id,revision,contract_version,document_json,size_bytes,sha256)
                values (?,?,1,?,?,?)
                """, id, revision, payload.json(), payload.bytes().length, payload.sha256());
    }

    private static Payload validated(byte[] input) {
        String json = DeclarativeInteractiveContract.validate(input);
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        return new Payload(json, bytes, hash(bytes));
    }

    private static RevisionView verified(RevisionView view) {
        byte[] bytes = view.documentJson().getBytes(StandardCharsets.UTF_8);
        if (view.contractVersion() != 1 || bytes.length != view.sizeBytes() || !hash(bytes).equals(view.sha256()))
            throw notFound();
        try {
            // Revalidate persisted data; integrity hash alone is not a security validator.
            if (!DeclarativeInteractiveContract.validate(bytes).equals(view.documentJson())) throw notFound();
        } catch (IllegalArgumentException invalid) { throw notFound(); }
        return view;
    }

    private static String hash(byte[] bytes) {
        try { return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)); }
        catch (NoSuchAlgorithmException error) { throw new IllegalStateException("SHA-256 indisponível.", error); }
    }

    private static ResourceNotFoundException notFound() {
        return new ResourceNotFoundException("Recurso interativo não encontrado.");
    }
}
