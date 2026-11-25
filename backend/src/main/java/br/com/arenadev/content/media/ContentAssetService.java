package br.com.arenadev.content.media;

import br.com.arenadev.content.ContentCanonicalizer;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Content media metadata and contextual delivery (ADR-0081).
 *
 * <p>An asset is stored once per owner (deduplicated by hash, invisible to clients) and is
 * immutable. Reading is always contextual: a surface passes the body it already authorized
 * and the asset is served only if that body references it; anything else is a uniform 404.</p>
 */
@Service
public class ContentAssetService {
    /** Single teacher operator per deployment (ADR-0053); kept explicit for future tenancy. */
    public static final String TEACHER_OWNER = "teacher";

    private final JdbcTemplate jdbc;
    private final MediaStore store;
    private final long ownerQuotaBytes;
    private final long minFreeBytes;

    public ContentAssetService(JdbcTemplate jdbc, MediaStore store,
                               @Value("${app.media.owner-quota-bytes}") long ownerQuotaBytes,
                               @Value("${app.media.min-free-bytes}") long minFreeBytes) {
        this.jdbc = jdbc;
        this.store = store;
        this.ownerQuotaBytes = ownerQuotaBytes;
        this.minFreeBytes = minFreeBytes;
    }

    public record AssetView(UUID id, String mimeType, long sizeBytes, Integer width, Integer height, Instant createdAt) {
        public String reference() {
            return ContentCanonicalizer.ASSET_SCHEME + id;
        }
    }

    record AssetRow(UUID id, String ownerRef, String sha256, String mimeType, long sizeBytes) {
    }

    /**
     * Registers already validated bytes. The file is finalized (and its hash verified) before
     * the row exists, so a persisted reference never points to a missing or partial file.
     */
    @Transactional
    public AssetView store(String ownerRef, byte[] bytes, String mimeType, Integer width, Integer height) {
        if (bytes == null || bytes.length == 0) throw new IllegalArgumentException("Arquivo de mídia vazio.");
        String sha256 = MediaStore.sha256(bytes);
        Optional<AssetView> existing = findOwned(ownerRef, sha256);
        if (existing.isPresent()) return existing.get();

        // Serialize quota decisions per owner (concurrent uploads cannot jointly overrun it).
        jdbc.queryForObject("select pg_advisory_xact_lock(hashtext(?))", Object.class, "content-assets|" + ownerRef);
        existing = findOwned(ownerRef, sha256);
        if (existing.isPresent()) return existing.get();
        Long used = jdbc.queryForObject(
                "select coalesce(sum(size_bytes), 0) from content_assets where owner_ref = ?", Long.class, ownerRef);
        if (used != null && used + bytes.length > ownerQuotaBytes) {
            throw new IllegalArgumentException("Limite de armazenamento de mídia atingido.");
        }
        if (store.usableBytes() - bytes.length < minFreeBytes) {
            throw new MediaStore.MediaStorageException("Espaço insuficiente no armazenamento de mídia.", null);
        }

        store.put(bytes);
        if (!store.verify(sha256)) {
            throw new MediaStore.MediaStorageException("Falha de integridade ao gravar a mídia.", null);
        }
        UUID id = UUID.randomUUID();
        jdbc.update("""
                insert into content_assets (id, owner_ref, sha256, mime_type, size_bytes, width, height)
                values (?, ?, ?, ?, ?, ?, ?)
                """, id, ownerRef, sha256, mimeType, (long) bytes.length, width, height);
        return findOwned(ownerRef, sha256).orElseThrow();
    }

    /** Rejects bodies that reference media that does not exist for the owner. */
    public void requireOwnedReferences(String ownerRef, Collection<UUID> ids) {
        if (ids == null || ids.isEmpty()) return;
        List<UUID> unique = ids.stream().distinct().toList();
        String placeholders = String.join(",", java.util.Collections.nCopies(unique.size(), "?"));
        Object[] args = new Object[unique.size() + 1];
        args[0] = ownerRef;
        for (int i = 0; i < unique.size(); i++) args[i + 1] = unique.get(i);
        Integer found = jdbc.queryForObject(
                "select count(*) from content_assets where owner_ref = ? and id in (" + placeholders + ")",
                Integer.class, args);
        if (found == null || found != unique.size()) {
            throw new IllegalArgumentException("O conteúdo referencia imagens que não existem na Biblioteca. "
                    + "Insira as imagens novamente pelo editor.");
        }
    }

    public Optional<AssetView> find(UUID id) {
        return jdbc.query("""
                select id, mime_type, size_bytes, width, height, created_at from content_assets where id = ?
                """, (rs, row) -> view(rs), id).stream().findFirst();
    }

    /**
     * Serves the asset only if {@code authorizedBody} — a body the caller is already allowed to
     * read in this context — references it. Missing, unreferenced and corrupted assets all
     * answer the same 404.
     */
    public ResponseEntity<InputStreamResource> serveReferenced(String authorizedBody, UUID assetId) {
        if (assetId == null || !ContentCanonicalizer.assetReferences(authorizedBody).contains(assetId)) {
            return notFound();
        }
        return serve(assetId);
    }

    /** Teacher (owner) delivery, e.g. the editor preview of an unsaved draft. */
    public ResponseEntity<InputStreamResource> serveOwned(String ownerRef, UUID assetId) {
        Optional<AssetRow> row = row(assetId).filter(found -> found.ownerRef().equals(ownerRef));
        return row.isPresent() ? serve(assetId) : notFound();
    }

    private ResponseEntity<InputStreamResource> serve(UUID assetId) {
        Optional<AssetRow> found = row(assetId);
        if (found.isEmpty() || !store.exists(found.get().sha256())) return notFound();
        AssetRow asset = found.get();
        try {
            return ResponseEntity.ok()
                    .contentType(MediaType.parseMediaType(asset.mimeType()))
                    .contentLength(asset.sizeBytes())
                    .cacheControl(CacheControl.noStore().cachePrivate())
                    .header("X-Content-Type-Options", "nosniff")
                    .header(HttpHeaders.CONTENT_DISPOSITION, "inline; filename=\"asset\"")
                    .header("Cross-Origin-Resource-Policy", "same-origin")
                    .header("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; sandbox")
                    .body(new InputStreamResource(store.open(asset.sha256())));
        } catch (IOException error) {
            return notFound();
        }
    }

    private static ResponseEntity<InputStreamResource> notFound() {
        return ResponseEntity.notFound().cacheControl(CacheControl.noStore()).build();
    }

    private Optional<AssetView> findOwned(String ownerRef, String sha256) {
        return jdbc.query("""
                select id, mime_type, size_bytes, width, height, created_at
                from content_assets where owner_ref = ? and sha256 = ?
                """, (rs, row) -> view(rs), ownerRef, sha256).stream().findFirst();
    }

    private Optional<AssetRow> row(UUID id) {
        return jdbc.query("select id, owner_ref, sha256, mime_type, size_bytes from content_assets where id = ?",
                (rs, n) -> new AssetRow(rs.getObject("id", UUID.class), rs.getString("owner_ref"),
                        rs.getString("sha256"), rs.getString("mime_type"), rs.getLong("size_bytes")), id)
                .stream().findFirst();
    }

    private static AssetView view(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new AssetView(rs.getObject("id", UUID.class), rs.getString("mime_type"), rs.getLong("size_bytes"),
                (Integer) rs.getObject("width"), (Integer) rs.getObject("height"),
                rs.getTimestamp("created_at").toInstant());
    }
}
