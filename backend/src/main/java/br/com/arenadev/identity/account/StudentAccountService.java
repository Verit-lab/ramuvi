package br.com.arenadev.identity.account;

import br.com.arenadev.identity.DeviceClaimService;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.Objects;
import java.util.UUID;

/**
 * Persistent identity boundary. Provisioning and claiming are intentionally not HTTP routes.
 * Callers must derive verified principals from a trusted OIDC or email-OTP adapter.
 * A device claim, manually typed email or name is NEVER a verified principal.
 */
@Service
public class StudentAccountService {
    private static final Duration INVITE_TTL = Duration.ofDays(7);
    private final SecureRandom random = new SecureRandom();
    private final JdbcTemplate jdbc;
    private final DeviceClaimService deviceClaims;

    public StudentAccountService(JdbcTemplate jdbc, DeviceClaimService deviceClaims) {
        this.jdbc = jdbc;
        this.deviceClaims = deviceClaims;
    }

    public enum Method { OIDC, EMAIL_OTP }

    public record VerifiedIdentity(Method method, String issuer, String subject) {
        public VerifiedIdentity {
            Objects.requireNonNull(method, "method");
            if (invalidKey(issuer) || invalidKey(subject)) {
                throw new IllegalArgumentException("Identificador externo inválido.");
            }
        }
        private static boolean invalidKey(String s) {
            return s == null || s.isBlank() || s.length() > 254 || !s.equals(s.trim());
        }
    }

    /** Internal trusted-adapter operation; NOT a browser-input authentication method. */
    @Transactional
    public UUID provisionVerifiedIdentity(VerifiedIdentity verified) {
        Objects.requireNonNull(verified, "verified");
        // Serialize the first provisioning of an external identity before the
        // select-then-insert sequence. A failed unique insert rolls back an OIDC
        // callback; the PostgreSQL advisory transaction lock makes concurrent
        // logins idempotent instead. Hash collisions only serialize more calls.
        lockExternalIdentity(verified);
        var rows = jdbc.query("""
                select a.id, a.status, i.method, i.revoked_at
                  from student_account_identities i
                  join student_accounts a on a.id = i.account_id
                 where i.issuer = ? and i.subject = ?
                """, (rs, row) -> new IdentityState(
                rs.getObject("id", UUID.class), rs.getString("status"),
                rs.getString("method"), rs.getTimestamp("revoked_at") != null), verified.issuer(), verified.subject());
        if (!rows.isEmpty()) {
            var state = rows.getFirst();
            if (!"ACTIVE".equals(state.status()) || state.revoked()
                    || !verified.method().name().equals(state.method())) {
                throw new IllegalArgumentException("Identidade revogada ou desativada.");
            }
            return state.accountId();
        }
        UUID accountId = UUID.randomUUID();
        jdbc.update("insert into student_accounts (id, status) values (?, 'ACTIVE')", accountId);
        jdbc.update("""
                insert into student_account_identities
                   (id, account_id, method, issuer, subject, verified_at)
                values (?, ?, ?, ?, ?, now())
                """, UUID.randomUUID(), accountId, verified.method().name(),
                verified.issuer(), verified.subject());
        // UNIQUE(issuer,subject) fails closed for concurrent first authentication.
        return accountId;
    }

    private void lockExternalIdentity(VerifiedIdentity identity) {
        jdbc.queryForList("select pg_advisory_xact_lock(?, ?)",
                0x53544143, (identity.issuer() + ":" + identity.subject()).hashCode());
    }

    /**
     * Foundation for a future explicit dual-OIDC proof flow, NOT a public endpoint.
     * Both principals must come from freshly verified provider callbacks bound to
     * the same one-time linking intent; never accept them from browser JSON.
     * Initially only an account already linked to an active academic record may
     * add an unused identity. Existing independent accounts are never merged.
     * No enrollment, academic history, external roster or submission is moved.
     */
    @Transactional
    public UUID linkVerifiedOidcIdentity(VerifiedIdentity current, VerifiedIdentity additional) {
        Objects.requireNonNull(current, "current");
        Objects.requireNonNull(additional, "additional");
        if (current.method() != Method.OIDC || additional.method() != Method.OIDC) {
            throw new IllegalArgumentException("Vinculação exige duas identidades OIDC verificadas.");
        }
        // Same serialization key as provisioning: a racing ordinary login must
        // never create a second account for the identity being attached.
        lockExternalIdentity(additional);
        // Lock the academic record first, as anonymization does. Otherwise a new
        // identity could be inserted after anonymization's DELETE snapshot.
        var students = jdbc.query("""
                select s.id from students s
                  join student_accounts a on a.student_id = s.id
                  join student_account_identities i on i.account_id = a.id
                 where i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                   and i.revoked_at is null and a.status = 'ACTIVE'
                   and s.active and s.anonymized_at is null
                 for share of s
                """, (rs, row) -> rs.getObject("id", UUID.class), current.issuer(), current.subject());
        if (students.size() != 1) throw new IllegalArgumentException("Conta indisponível para vinculação.");
        var owners = jdbc.query("""
                select a.id from student_accounts a
                  join student_account_identities i on i.account_id = a.id
                 where i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                   and i.revoked_at is null and a.status = 'ACTIVE' and a.student_id = ?
                 for share of a, i
                """, (rs, row) -> rs.getObject("id", UUID.class), current.issuer(), current.subject(), students.getFirst());
        if (owners.size() != 1) throw new IllegalArgumentException("Conta indisponível para vinculação.");
        UUID owner = owners.getFirst();
        var existing = jdbc.query("""
                select account_id, method, revoked_at from student_account_identities
                 where issuer = ? and subject = ? for share
                """, (rs, row) -> new IdentityState(rs.getObject("account_id", UUID.class),
                "ACTIVE", rs.getString("method"), rs.getTimestamp("revoked_at") != null), additional.issuer(), additional.subject());
        if (!existing.isEmpty()) {
            var identity = existing.getFirst();
            if (owner.equals(identity.accountId()) && !identity.revoked() && "OIDC".equals(identity.method())) return owner;
            throw new IllegalArgumentException("Esta identidade não pode ser vinculada. Nenhuma conta foi mesclada.");
        }
        jdbc.update("""
                insert into student_account_identities
                   (id, account_id, method, issuer, subject, verified_at)
                values (?, ?, 'OIDC', ?, ?, now())
                """, UUID.randomUUID(), owner, additional.issuer(), additional.subject());
        return owner;
    }

    /**
     * I02 safe removal. Both identities come from fresh dual-proof callbacks (adapter, operation REMOVE).
     * Only a DIFFERENT, active OIDC identity of the SAME account is revoked ({@code revoked_at}); the row is
     * kept so the external identity can never be re-provisioned or attached elsewhere. The current identity
     * stays, so the last method can never be removed. Nothing is transferred or deleted.
     *
     * <p>Lock order (no cycle with link/anonymization/submission, which take the student row first):
     * student row FOR UPDATE, then ALL identity rows of the account FOR UPDATE ordered by id. The student
     * lock serializes cross removals (A removes B vs B removes A): the loser re-reads its own identity as
     * revoked and is refused. No advisory lock is taken (link takes advisory -> student share, so a
     * removal holding the student lock never waits on an advisory holder).
     *
     * <p>Sessions/claims policy: authorizations re-check {@code revoked_at} per request, so HTTP sessions of
     * the removed identity die on their next request, and live participant tokens bound to its
     * {@code access_identity_id} stop validating (SessionJoinService). Device claims are not identity-bound
     * (already revoked when the account was claimed) and teacher tokens are unrelated; neither is touched.
     * Recovery when the removed provider can no longer authenticate stays a supervised operation (no bypass).
     */
    @Transactional
    public UUID removeVerifiedOidcIdentity(VerifiedIdentity current, VerifiedIdentity removed) {
        Objects.requireNonNull(current, "current");
        Objects.requireNonNull(removed, "removed");
        if (current.method() != Method.OIDC || removed.method() != Method.OIDC
                || (current.issuer().equals(removed.issuer()) && current.subject().equals(removed.subject()))) {
            throw new IllegalArgumentException("Remoção exige outra identidade OIDC verificada.");
        }
        var students = jdbc.query("""
                select s.id from students s
                  join student_accounts a on a.student_id = s.id
                  join student_account_identities i on i.account_id = a.id
                 where i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                 for update of s
                """, (rs, row) -> rs.getObject("id", UUID.class), current.issuer(), current.subject());
        if (students.size() != 1) throw new IllegalArgumentException("Conta indisponível para remoção.");
        var rows = jdbc.query("""
                select i.id, i.issuer, i.subject, i.method, i.revoked_at, a.id as account_id, a.status,
                       s.active, s.anonymized_at
                  from student_accounts a
                  join students s on s.id = a.student_id
                  join student_account_identities i on i.account_id = a.id
                 where a.student_id = ?
                 order by i.id
                 for update of a, i
                """, (rs, row) -> new RemovalRow(rs.getObject("id", UUID.class), rs.getString("issuer"),
                rs.getString("subject"), rs.getString("method"), rs.getTimestamp("revoked_at") != null,
                rs.getObject("account_id", UUID.class), "ACTIVE".equals(rs.getString("status"))
                && rs.getBoolean("active") && rs.getTimestamp("anonymized_at") == null), students.getFirst());
        var cur = rows.stream().filter(r -> r.issuer().equals(current.issuer()) && r.subject().equals(current.subject()))
                .findFirst().orElse(null);
        var rem = rows.stream().filter(r -> r.issuer().equals(removed.issuer()) && r.subject().equals(removed.subject()))
                .findFirst().orElse(null);
        if (cur == null || rem == null || !cur.accountId().equals(rem.accountId()) || !cur.usable() || !rem.usable() || cur.revoked() || rem.revoked()
                || !"OIDC".equals(cur.method()) || !"OIDC".equals(rem.method()) || cur.id().equals(rem.id())) {
            throw new IllegalArgumentException("Identidade indisponível para remoção.");
        }
        long remaining = rows.stream().filter(r -> r.accountId().equals(cur.accountId()) && r.usable() && !r.revoked() && "OIDC".equals(r.method()) && !r.id().equals(rem.id())).count();
        if (remaining < 1) throw new IllegalArgumentException("A última forma de acesso não pode ser removida.");
        jdbc.update("update student_account_identities set revoked_at = now() where id = ? and revoked_at is null", rem.id());
        return cur.accountId();
    }

    private record RemovalRow(UUID id, String issuer, String subject, String method, boolean revoked,
                              UUID accountId, boolean usable) { }

    /** Advisory pre-check for REMOVE: the proven identity is an active, different identity of {@code accountId}. */
    @Transactional(readOnly = true)
    public boolean isRemovableIdentityOf(UUID accountId, String issuer, String subject) {
        Integer rows = jdbc.queryForObject("""
                select count(*) from student_account_identities
                 where account_id = ? and issuer = ? and subject = ? and method = 'OIDC' and revoked_at is null
                """, Integer.class, accountId, issuer, subject);
        return rows != null && rows == 1;
    }

    /**
     * I01 pre-check for the link flow: true only when the external identity is unknown (never linked,
     * never revoked). Advisory only; {@link #linkVerifiedOidcIdentity} re-checks under lock.
     */
    @Transactional(readOnly = true)
    public boolean isLinkTargetUnused(String issuer, String subject) {
        Integer rows = jdbc.queryForObject(
                "select count(*) from student_account_identities where issuer = ? and subject = ?",
                Integer.class, issuer, subject);
        return rows != null && rows == 0;
    }

    /**
     * Re-check current DB state for EVERY authenticated account request.
     * Revocation and anonymization invalidate old sessions without changing
     * the teacher login or the legacy code-based participation flow.
     */
    @Transactional(readOnly = true)
    public java.util.Optional<AccountView> findActiveVerifiedOidcAccount(String issuer, String subject) {
        if (issuer == null || subject == null || issuer.isBlank() || subject.isBlank()) {
            return java.util.Optional.empty();
        }
        return jdbc.query("""
                select a.id, a.student_id
                  from student_accounts a
                  join student_account_identities i on i.account_id = a.id
                  left join students s on s.id = a.student_id
                 where i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                   and i.revoked_at is null and a.status = 'ACTIVE'
                   and (a.student_id is null
                        or (s.active and s.anonymized_at is null))
                """, (rs, row) -> new AccountView(
                rs.getObject("id", UUID.class), rs.getObject("student_id", UUID.class)),
                issuer, subject).stream().findFirst();
    }

    public record AccountView(UUID accountId, UUID studentId) { }

    /**
     * I02 read model: the access methods of the account that owns the CURRENT verified OIDC identity.
     * Exposes no issuer/subject/external identity ID; only the own account ID and method summaries.
     * Validation (current identity not revoked + active account + active, non-anonymized student when
     * linked) and listing happen in ONE statement, so no check-then-read window exists. Only identities
     * of the account owning the current identity are returned.
     */
    @Transactional(readOnly = true)
    public java.util.Optional<AccessMethodsSnapshot> listAccessMethods(String issuer, String subject) {
        if (issuer == null || subject == null || issuer.isBlank() || subject.isBlank()) {
            return java.util.Optional.empty();
        }
        var rows = jdbc.query("""
                select a.id as account_id, i.issuer, i.verified_at, i.revoked_at, (i.id = c.id) as is_current
                  from student_account_identities c
                  join student_accounts a on a.id = c.account_id
                  left join students s on s.id = a.student_id
                  join student_account_identities i on i.account_id = a.id and i.method = 'OIDC'
                 where c.issuer = ? and c.subject = ? and c.method = 'OIDC'
                   and c.revoked_at is null and a.status = 'ACTIVE'
                   and (a.student_id is null or (s.active and s.anonymized_at is null))
                 order by i.verified_at, i.id
                """, (rs, row) -> new OwnedAccessMethod(rs.getObject("account_id", UUID.class),
                new AccessMethodView(providerFamily(rs.getString("issuer")),
                        rs.getTimestamp("revoked_at") == null,
                        rs.getBoolean("is_current"),
                        rs.getTimestamp("verified_at").toInstant())), issuer, subject);
        if (rows.isEmpty()) return java.util.Optional.empty();
        // The owner's already-known internal account ID fences cross-tab ABA responses.
        return java.util.Optional.of(new AccessMethodsSnapshot(rows.getFirst().accountId(),
                rows.stream().map(OwnedAccessMethod::method).toList()));
    }

    private record OwnedAccessMethod(UUID accountId, AccessMethodView method) { }
    public record AccessMethodsSnapshot(UUID accountId, java.util.List<AccessMethodView> methods) { }

    static String providerFamily(String issuer) {
        if ("https://accounts.google.com".equals(issuer)) return "google";
        if (issuer != null && issuer.startsWith("https://login.microsoftonline.com/")) return "microsoft";
        return "other";
    }

    public record AccessMethodView(String provider, boolean active, boolean current,
                                   java.time.Instant linkedAt) { }

    /**
     * I2: the account must come from the cryptographically verified OIDC principal
     * and be checked within the SAME transaction as the invitation consumption.
     * A shared row lock prevents a concurrent identity revocation from racing the claim.
     * Never call this with issuer/subject supplied directly in request JSON.
     */
    @Transactional
    public ClaimedEnrollment claimEnrollmentInviteForVerifiedOidc(
            String token, String issuer, String subject
    ) {
        if (issuer == null || subject == null || issuer.isBlank() || subject.isBlank()) {
            throw new org.springframework.security.access.AccessDeniedException("Identidade inválida.");
        }
        var accounts = jdbc.query("""
                select a.id
                  from student_account_identities i
                  join student_accounts a on a.id = i.account_id
                  left join students s on s.id = a.student_id
                 where i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                   and i.revoked_at is null and a.status = 'ACTIVE'
                   and (a.student_id is null or (s.active and s.anonymized_at is null))
                 for share of i
                """, (rs, row) -> rs.getObject("id", UUID.class), issuer, subject);
        if (accounts.size() != 1) {
            throw new org.springframework.security.access.AccessDeniedException("Conta indisponível.");
        }
        UUID accountId = accounts.getFirst();
        UUID studentId = claimEnrollmentInvite(token, accountId);
        // Reads only the just-claimed row, never a list of other students' enrollments.
        var claims = jdbc.query("""
                select e.id as enrollment_id, c.id as classroom_id, c.name as classroom_name
                  from student_enrollment_invites i
                  join enrollments e on e.id = i.enrollment_id
                  join classrooms c on c.id = e.classroom_id
                 where i.token_hash = ? and i.claimed_by_account_id = ?
                   and e.student_id = ? and i.claimed_at is not null
                """, (rs, row) -> new ClaimedEnrollment(
                studentId,
                rs.getObject("enrollment_id", UUID.class),
                rs.getObject("classroom_id", UUID.class),
                rs.getString("classroom_name")), digest(token), accountId, studentId);
        if (claims.size() != 1) throw invalidInvite();
        return claims.getFirst();
    }

    /**
     * Active memberships only, scoped to the exact current OIDC identity.
     * This endpoint is a discovery view, NOT a replacement for the existing
     * X-Study-Token access-control checks in /api/learn/**.
     */
    @Transactional(readOnly = true)
    public java.util.List<ActiveClassroom> listActiveClassroomsForVerifiedOidc(
            String issuer, String subject
    ) {
        var current = findActiveVerifiedOidcAccount(issuer, subject)
                .orElseThrow(() -> new org.springframework.security.access.AccessDeniedException(
                        "Conta indisponível."));
        if (current.studentId() == null) return java.util.List.of();
        return jdbc.query("""
                select e.id as enrollment_id, c.id as classroom_id, c.name as classroom_name,
                       c.student_study_access_enabled,
                       case when s.name_pending then null else s.name end as academic_name,
                       nullif(trim(e.preferred_name), '') as preferred_name
                  from enrollments e
                  join classrooms c on c.id = e.classroom_id
                  join students s on s.id = e.student_id
                  join student_accounts a on a.student_id = s.id
                  join student_account_identities i on i.account_id = a.id
                 where a.id = ? and a.status = 'ACTIVE'
                   and i.issuer = ? and i.subject = ? and i.method = 'OIDC'
                   and i.revoked_at is null and e.active and c.active and s.active
                   and s.anonymized_at is null
                 order by lower(c.name), e.id
                """, (rs, row) -> new ActiveClassroom(
                rs.getObject("enrollment_id", UUID.class),
                rs.getObject("classroom_id", UUID.class),
                rs.getString("classroom_name"),
                rs.getBoolean("student_study_access_enabled"),
                rs.getString("academic_name"),
                rs.getString("preferred_name")),
                current.accountId(), issuer, subject);
    }

    public record ClaimedEnrollment(UUID studentId, UUID enrollmentId, UUID classroomId,
                                    String classroomName) { }
    /**
     * R-20: {@code academicName}/{@code preferredName} are the account's OWN academic record
     * (already linked by proof or teacher approval), shown apart from the provider profile name.
     * Never another student's data; null while the teacher-side name is still pending.
     */
    public record ActiveClassroom(UUID enrollmentId, UUID classroomId, String classroomName,
                                  boolean studentStudyAccessEnabled, String academicName,
                                  String preferredName) { }

    /** Teacher-only invitation issuance. Token bytes are never stored, only their SHA-256. */
    @Transactional
    public IssuedInvite issueEnrollmentInvite(UUID enrollmentId) {
        Objects.requireNonNull(enrollmentId, "enrollmentId");
        // Serialize all teacher issuances for this enrollment BEFORE rotating invites.
        // Without the enrollment row lock, two concurrent requests can each revoke
        // the other's *previous* invites and then issue two live tokens.
        var eligible = jdbc.query("""
                select e.id from enrollments e
                  join students s on s.id = e.student_id
                  join classrooms c on c.id = e.classroom_id
                 where e.id = ? and e.active and s.active
                   and s.anonymized_at is null and c.active
                 for update of e
                """, (rs, row) -> rs.getObject("id", UUID.class), enrollmentId);
        if (eligible.size() != 1) throw invalidInvite();
        byte[] secret = new byte[32];
        random.nextBytes(secret);
        String token = Base64.getUrlEncoder().withoutPadding().encodeToString(secret);
        // Rotating a teacher-issued invitation invalidates older, unclaimed tokens.
        jdbc.update("""
                update student_enrollment_invites set revoked_at = now()
                 where enrollment_id = ? and claimed_at is null and revoked_at is null
                """, enrollmentId);
        UUID inviteId = UUID.randomUUID();
        Instant expiration = Instant.now().plus(INVITE_TTL);
        jdbc.update("""
                insert into student_enrollment_invites
                    (id, enrollment_id, token_hash, expires_at)
                values (?, ?, ?, ?)
                """, inviteId, enrollmentId, digest(token), Timestamp.from(expiration));
        return new IssuedInvite(inviteId, enrollmentId, token, expiration);
    }

    /**
     * Internal operation. A future authenticated controller MUST get accountId
     * from the server's verified SecurityContext, never from the request body.
     * Invitation ownership is enforced by unique(student_id) and row locking.
     */
    @Transactional
    public UUID claimEnrollmentInvite(String token, UUID authenticatedAccountId) {
        Objects.requireNonNull(authenticatedAccountId, "authenticatedAccountId");
        if (token == null || !token.matches("[A-Za-z0-9_-]{43}")) throw invalidInvite();
        var invites = jdbc.query("""
                select i.id, e.student_id, i.expires_at, i.claimed_at, i.revoked_at,
                       e.active as enrollment_active, s.active as student_active,
                       s.anonymized_at, c.active as classroom_active
                  from student_enrollment_invites i
                  join enrollments e on e.id = i.enrollment_id
                  join students s on s.id = e.student_id
                  join classrooms c on c.id = e.classroom_id
                 where i.token_hash = ? for update of i
                """, ps -> ps.setBytes(1, digest(token)), (rs, row) -> new InviteState(
                rs.getObject("id", UUID.class), rs.getObject("student_id", UUID.class),
                rs.getTimestamp("expires_at").toInstant(),
                rs.getTimestamp("claimed_at") != null, rs.getTimestamp("revoked_at") != null,
                rs.getBoolean("enrollment_active"), rs.getBoolean("student_active"),
                rs.getTimestamp("anonymized_at") != null, rs.getBoolean("classroom_active")));
        if (invites.size() != 1) throw invalidInvite();
        InviteState invite = invites.getFirst();
        if (!invite.expiresAt().isAfter(Instant.now()) || invite.claimed() || invite.revoked()
                || !invite.enrollmentActive() || !invite.studentActive()
                || invite.anonymized() || !invite.classroomActive()) throw invalidInvite();

        var accounts = jdbc.query("""
                select student_id, status from student_accounts
                 where id = ? for update
                """, (rs, row) -> new AccountState(
                rs.getObject("student_id", UUID.class), rs.getString("status")),
                authenticatedAccountId);
        if (accounts.size() != 1 || !"ACTIVE".equals(accounts.getFirst().status())) {
            throw invalidInvite();
        }
        Integer activeIdentityCount = jdbc.queryForObject("""
                select count(*) from student_account_identities
                 where account_id = ? and revoked_at is null
                """, Integer.class, authenticatedAccountId);
        if (activeIdentityCount == null || activeIdentityCount == 0) throw invalidInvite();

        UUID existingStudent = accounts.getFirst().studentId();
        if (existingStudent != null && !existingStudent.equals(invite.studentId())) {
            throw new IllegalArgumentException("Conta vinculada a outro aluno.");
        }
        if (existingStudent == null) {
            try {
                int updated = jdbc.update("""
                        update student_accounts set student_id = ?
                         where id = ? and student_id is null and status = 'ACTIVE'
                        """, invite.studentId(), authenticatedAccountId);
                if (updated != 1) throw invalidInvite();
            } catch (DataIntegrityViolationException conflict) {
                throw new IllegalArgumentException("Vínculo de aluno já existente.", conflict);
            }
            // Remembered devices were issued from a typed name; from now on only the account proves ownership.
            deviceClaims.revokeAllForStudent(invite.studentId());
        }
        int claimed = jdbc.update("""
                update student_enrollment_invites
                   set claimed_at = now(), claimed_by_account_id = ?
                 where id = ? and claimed_at is null and revoked_at is null
                """, authenticatedAccountId, invite.inviteId());
        if (claimed != 1) throw invalidInvite();
        return invite.studentId();
    }

    @Transactional
    public void revokeEnrollmentInvite(UUID inviteId) {
        int revoked = jdbc.update("""
                update student_enrollment_invites set revoked_at = now()
                 where id = ? and claimed_at is null and revoked_at is null
                """, inviteId);
        if (revoked != 1) throw invalidInvite();
    }

    private static IllegalArgumentException invalidInvite() {
        return new IllegalArgumentException("Convite inválido ou indisponível.");
    }

    private static byte[] digest(String token) {
        try {
            return MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 indisponível", impossible);
        }
    }

    public record IssuedInvite(UUID inviteId, UUID enrollmentId, String token, Instant expiresAt) { }
    private record IdentityState(UUID accountId, String status, String method, boolean revoked) { }
    private record AccountState(UUID studentId, String status) { }
    private record InviteState(UUID inviteId, UUID studentId, Instant expiresAt,
                               boolean claimed, boolean revoked, boolean enrollmentActive,
                               boolean studentActive, boolean anonymized, boolean classroomActive) { }
}
