package br.com.arenadev.identity.account;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentAnonymizationService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationContext;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
class StudentAccountFoundationIT {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, StudentAccountFoundationIT.class);
    }

    @Autowired private StudentAccountService accounts;
    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private StudentAnonymizationService anonymization;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private ApplicationContext context;

    @Test
    void invitationApiIsDisabledByDefault() {
        assertThat(context.getBeansOfType(StudentAccountInvitationController.class)).isEmpty();
    }

    @Test
    void revokedExternalIdentityStopsAuthorizingAnExistingSession() {
        var verified = new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC,
                "https://accounts.google.com", UUID.randomUUID().toString());
        UUID accountId = accounts.provisionVerifiedIdentity(verified);
        assertThat(accounts.findActiveVerifiedOidcAccount(verified.issuer(), verified.subject()))
                .get().extracting(StudentAccountService.AccountView::accountId)
                .isEqualTo(accountId);
        assertThat(accounts.findActiveVerifiedOidcAccount(verified.issuer(), "unknown")).isEmpty();

        jdbc.update("update student_account_identities set revoked_at = now() where account_id = ?",
                accountId);
        assertThat(accounts.findActiveVerifiedOidcAccount(verified.issuer(), verified.subject()))
                .isEmpty();
    }

    @Test
    void firstOidcLoginsFromTwoDevicesProvisionExactlyOneAccount() throws Exception {
        var identity = new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC, "https://accounts.google.com",
                UUID.randomUUID().toString());
        try (var pool = Executors.newFixedThreadPool(2)) {
            var ready = new CountDownLatch(2);
            var start = new CountDownLatch(1);
            java.util.concurrent.Callable<UUID> login = () -> {
                ready.countDown();
                if (!start.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("start timeout");
                return accounts.provisionVerifiedIdentity(identity);
            };
            var first = pool.submit(login);
            var second = pool.submit(login);
            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();
            UUID id = first.get(20, TimeUnit.SECONDS);
            assertThat(second.get(20, TimeUnit.SECONDS)).isEqualTo(id);
            assertThat(jdbc.queryForObject("""
                    select count(*) from student_account_identities
                     where issuer = ? and subject = ?
                    """, Integer.class, identity.issuer(), identity.subject())).isEqualTo(1);
        }
    }

    @Test
    void verifiedExternalIdentityDoesNotAutoLinkEmailOrDeviceClaim() {
        var s = scenario();
        String email = "student." + s.suffix + "@escola.org";
        students.updateEmail(s.studentId, email);
        var verified = new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.EMAIL_OTP, "urn:ramuvi:email", email);
        UUID accountId = accounts.provisionVerifiedIdentity(verified);
        assertThat(accounts.provisionVerifiedIdentity(verified)).isEqualTo(accountId);
        assertThat(jdbc.queryForObject(
                "select student_id from student_accounts where id = ?", UUID.class, accountId)).isNull();
        assertThatThrownBy(() -> new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC, " ", "sub")).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void hashedInvitationCanOnlyBeClaimedOnceByOneVerifiedAccount() {
        var s = scenario();
        UUID account = verifiedAccount();
        var invite = accounts.issueEnrollmentInvite(s.enrollmentId);
        assertThat(invite.token()).matches("[A-Za-z0-9_-]{43}");
        assertThat(invite.expiresAt()).isAfter(Instant.now());
        assertThat(jdbc.queryForObject(
                "select octet_length(token_hash) from student_enrollment_invites where id = ?",
                Integer.class, invite.inviteId())).isEqualTo(32);
        assertThat(accounts.claimEnrollmentInvite(invite.token(), account)).isEqualTo(s.studentId);
        assertThat(jdbc.queryForObject(
                "select student_id from student_accounts where id = ?", UUID.class, account))
                .isEqualTo(s.studentId);
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(invite.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
        var conflicting = accounts.issueEnrollmentInvite(s.enrollmentId);
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(conflicting.token(), verifiedAccount()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Vínculo");
    }

    @Test
    void issuingAnotherInvitationInvalidatesThePreviousUnclaimedToken() {
        var s = scenario();
        UUID account = verifiedAccount();
        var first = accounts.issueEnrollmentInvite(s.enrollmentId);
        var second = accounts.issueEnrollmentInvite(s.enrollmentId);
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(first.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(accounts.claimEnrollmentInvite(second.token(), account)).isEqualTo(s.studentId);
    }

    @Test
    void expiredRevokedAndInactiveInvitationsAreRejected() {
        var s = scenario();
        UUID account = verifiedAccount();
        var expired = accounts.issueEnrollmentInvite(s.enrollmentId);
        jdbc.update("update student_enrollment_invites set issued_at = now() - interval '8 days', expires_at = now() - interval '1 day' where id = ?",
                expired.inviteId());
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(expired.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
        var revoked = accounts.issueEnrollmentInvite(s.enrollmentId);
        accounts.revokeEnrollmentInvite(revoked.inviteId());
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(revoked.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
        var inactive = accounts.issueEnrollmentInvite(s.enrollmentId);
        classrooms.setEnrollmentActive(s.classroomId, s.studentId, false);
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(inactive.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> accounts.issueEnrollmentInvite(s.enrollmentId))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void oneAccountCannotClaimTwoDifferentStudents() {
        var a = scenario();
        var b = scenario();
        UUID account = verifiedAccount();
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(a.enrollmentId).token(), account);
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(
                accounts.issueEnrollmentInvite(b.enrollmentId).token(), account))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("outro aluno");
    }

    @Test
    void anonymizationDisablesAccountAndRevokesIdentifiersAndInvitations() {
        var s = scenario();
        var verified = new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC, "https://id.example.test", UUID.randomUUID().toString());
        UUID account = accounts.provisionVerifiedIdentity(verified);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), account);
        var unused = accounts.issueEnrollmentInvite(s.enrollmentId);
        String name = jdbc.queryForObject("select name from students where id = ?",
                String.class, s.studentId);
        anonymization.anonymize(s.studentId, name);

        assertThat(jdbc.queryForObject(
                "select status from student_accounts where id = ?", String.class, account)).isEqualTo("DISABLED");
        assertThat(jdbc.queryForObject(
                "select student_id from student_accounts where id = ?", UUID.class, account)).isNull();
        assertThat(jdbc.queryForObject("""
                select count(*) from student_account_identities
                 where account_id = ?
                """, Integer.class, account)).isZero();
        assertThat(jdbc.queryForObject(
                "select count(*) from student_enrollment_invites where enrollment_id = ?",
                Integer.class, s.enrollmentId)).isZero();
        // If the same person authenticates again, a fresh account is unlinked;
        // erasure never silently restores access to old classroom data.
        UUID replacement = accounts.provisionVerifiedIdentity(verified);
        assertThat(replacement).isNotEqualTo(account);
        assertThat(jdbc.queryForObject("select student_id from student_accounts where id = ?",
                UUID.class, replacement)).isNull();
        assertThatThrownBy(() -> accounts.claimEnrollmentInvite(unused.token(), account))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void linkedPersonalIdentityPreservesEnrollmentAfterInstitutionalIdentityRevocation() {
        var s = scenario();
        var institution = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        var personal = oidc("https://accounts.google.com");
        UUID account = accounts.provisionVerifiedIdentity(institution);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), account);
        // Academic integration identifiers have their own scope, unrelated to OIDC subjects.
        UUID[] externalLinks = new UUID[2];
        String[] providers = {"MICROSOFT_TEAMS", "GOOGLE_CLASSROOM"};
        for (int i = 0; i < providers.length; i++) {
            UUID connection = UUID.randomUUID(), classroomLink = UUID.randomUUID(), studentLink = UUID.randomUUID();
            externalLinks[i] = studentLink;
            jdbc.update("insert into integration_connections(id,provider,display_name,external_tenant_id) values (?,?,?,?)", connection, providers[i], "Synthetic integration", UUID.randomUUID().toString());
            jdbc.update("insert into external_classroom_links(id,connection_id,classroom_id,external_classroom_id) values (?,?,?,?)", classroomLink, connection, s.classroomId, "synthetic-course");
            jdbc.update("insert into external_student_links(id,connection_id,external_classroom_link_id,enrollment_id,external_user_id) values (?,?,?,?,?)", studentLink, connection, classroomLink, s.enrollmentId, "synthetic-roster-user");
        }
        assertThat(accounts.linkVerifiedOidcIdentity(institution, personal)).isEqualTo(account);
        assertThat(accounts.linkVerifiedOidcIdentity(institution, personal)).isEqualTo(account);
        assertThat(accounts.provisionVerifiedIdentity(personal)).isEqualTo(account);
        assertThat(accounts.findActiveVerifiedOidcAccount(personal.issuer(), personal.subject()).orElseThrow().studentId()).isEqualTo(s.studentId);
        jdbc.update("update student_account_identities set revoked_at=now() where issuer=? and subject=?", institution.issuer(), institution.subject());
        assertThat(accounts.findActiveVerifiedOidcAccount(institution.issuer(), institution.subject())).isEmpty();
        assertThat(accounts.listActiveClassroomsForVerifiedOidc(personal.issuer(), personal.subject()))
                .extracting(StudentAccountService.ActiveClassroom::enrollmentId).containsExactly(s.enrollmentId);
        jdbc.update("update enrollments set active=false where id=?", s.enrollmentId);
        assertThat(accounts.listActiveClassroomsForVerifiedOidc(personal.issuer(), personal.subject())).isEmpty();
        assertThat(accounts.findActiveVerifiedOidcAccount(personal.issuer(), personal.subject())).isPresent();
        for (UUID link : externalLinks) {
            assertThat(jdbc.queryForObject("select enrollment_id from external_student_links where id=?", UUID.class, link)).isEqualTo(s.enrollmentId);
            assertThat(jdbc.queryForObject("select external_user_id from external_student_links where id=?", String.class, link)).isEqualTo("synthetic-roster-user");
        }
    }

    @Test
    void removeRevokesOnlyOtherActiveIdentityKeepsRowAndBlocksReprovisionAndLastRemoval() {
        var s = scenario();
        var institution = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        var personal = oidc("https://accounts.google.com");
        var stranger = oidc("https://accounts.google.com");
        UUID owner = accounts.provisionVerifiedIdentity(institution);
        accounts.provisionVerifiedIdentity(stranger);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), owner);
        accounts.linkVerifiedOidcIdentity(institution, personal);

        assertThatThrownBy(() -> accounts.removeVerifiedOidcIdentity(institution, institution))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> accounts.removeVerifiedOidcIdentity(institution, stranger))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(accounts.findActiveVerifiedOidcAccount(stranger.issuer(), stranger.subject())).isPresent();

        assertThat(accounts.removeVerifiedOidcIdentity(institution, personal)).isEqualTo(owner);
        assertThat(accounts.findActiveVerifiedOidcAccount(personal.issuer(), personal.subject())).isEmpty();
        assertThat(accounts.findActiveVerifiedOidcAccount(institution.issuer(), institution.subject())).isPresent();
        assertThat(jdbc.queryForObject("select count(*) from student_account_identities where issuer=? and subject=? and revoked_at is not null",
                Integer.class, personal.issuer(), personal.subject())).isEqualTo(1);
        // Revoked row stays: no re-provisioning, no re-link, no replay of the removal, no data moved.
        assertThatThrownBy(() -> accounts.provisionVerifiedIdentity(personal)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> accounts.linkVerifiedOidcIdentity(institution, personal)).isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> accounts.removeVerifiedOidcIdentity(institution, personal)).isInstanceOf(IllegalArgumentException.class);
        assertThat(jdbc.queryForObject("select student_id from student_accounts where id=?", UUID.class, owner)).isEqualTo(s.studentId);
        // The revoked identity cannot act as the "current" one, so it cannot remove the survivor either.
        assertThatThrownBy(() -> accounts.removeVerifiedOidcIdentity(personal, institution)).isInstanceOf(IllegalArgumentException.class);
        assertThat(accounts.findActiveVerifiedOidcAccount(institution.issuer(), institution.subject())).isPresent();
    }

    @Test
    void crossRemovalAremovesBAndBremovesAHasExactlyOneWinner() throws Exception {
        var s = scenario();
        var a = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        var b = oidc("https://accounts.google.com");
        UUID owner = accounts.provisionVerifiedIdentity(a);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), owner);
        accounts.linkVerifiedOidcIdentity(a, b);

        var pool = Executors.newFixedThreadPool(2);
        var start = new CountDownLatch(1);
        try {
            var f1 = pool.submit(() -> { start.await(); return accounts.removeVerifiedOidcIdentity(a, b); });
            var f2 = pool.submit(() -> { start.await(); return accounts.removeVerifiedOidcIdentity(b, a); });
            start.countDown();
            int wins = 0;
            for (var f : java.util.List.of(f1, f2)) {
                try { f.get(20, TimeUnit.SECONDS); wins++; }
                catch (java.util.concurrent.ExecutionException e) { assertThat(e.getCause()).isInstanceOf(IllegalArgumentException.class); }
            }
            assertThat(wins).isEqualTo(1);
        } finally {
            pool.shutdownNow();
        }
        assertThat(jdbc.queryForObject("select count(*) from student_account_identities where account_id=? and revoked_at is null",
                Integer.class, owner)).isEqualTo(1);
    }

    @Test
    void accessMethodsListsOnlyOwnAccountIdentitiesWithoutExternalIds() {
        var institution = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        var personal = oidc("https://accounts.google.com");
        var stranger = oidc("https://accounts.google.com");
        accounts.provisionVerifiedIdentity(institution);
        accounts.provisionVerifiedIdentity(stranger);
        assertThat(methods(institution.issuer(), institution.subject())).hasSize(1);
        // A link needs an academic record; without one the account stays single-identity.
        assertThatThrownBy(() -> accounts.linkVerifiedOidcIdentity(institution, personal))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(methods(personal.issuer(), personal.subject())).isEmpty();
        var own = methods(institution.issuer(), institution.subject());
        assertThat(own).extracting(StudentAccountService.AccessMethodView::provider).containsExactly("microsoft");
        assertThat(own.get(0).current()).isTrue();
        assertThat(own.get(0).active()).isTrue();
        assertThat(methods(null, "x")).isEmpty();
        assertThat(own.toString()).doesNotContain(institution.subject());
    }

    @Test
    void accessMethodsSingleQueryTwoIdentitiesRevokedStrangerAndAnonymized() {
        var s = scenario();
        var institution = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        var personal = oidc("https://accounts.google.com");
        var stranger = oidc("https://accounts.google.com");
        var unlinked = oidc("https://accounts.google.com");
        UUID owner = accounts.provisionVerifiedIdentity(institution);
        accounts.provisionVerifiedIdentity(stranger);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), owner);
        accounts.linkVerifiedOidcIdentity(institution, personal);

        var fromPersonal = methods(personal.issuer(), personal.subject());
        assertThat(fromPersonal).extracting(StudentAccountService.AccessMethodView::provider)
                .containsExactlyInAnyOrder("microsoft", "google");
        assertThat(fromPersonal).filteredOn(StudentAccountService.AccessMethodView::current).hasSize(1)
                .allMatch(m -> m.provider().equals("google"));
        assertThat(methods(institution.issuer(), institution.subject())).hasSize(2);
        // Stranger's own account never exposes the owner's identities, and vice versa.
        assertThat(methods(stranger.issuer(), stranger.subject())).hasSize(1);
        assertThat(methods(unlinked.issuer(), unlinked.subject())).isEmpty();
        var text = fromPersonal.toString();
        assertThat(text).doesNotContain(institution.subject(), personal.subject(), stranger.subject(), owner.toString());

        jdbc.update("update student_account_identities set revoked_at=now() where issuer=? and subject=?",
                institution.issuer(), institution.subject());
        assertThat(methods(institution.issuer(), institution.subject())).isEmpty();
        var afterRevoke = methods(personal.issuer(), personal.subject());
        assertThat(afterRevoke).hasSize(2);
        assertThat(afterRevoke).filteredOn(m -> !m.active()).extracting(StudentAccountService.AccessMethodView::provider)
                .containsExactly("microsoft");

        jdbc.update("update students set active=false where id=?", s.studentId);
        assertThat(methods(personal.issuer(), personal.subject())).isEmpty();
    }

    @Test
    void linkRejectsIndependentAccountsAndRevokedProofWithoutMerging() {
        var s = scenario();
        var current = oidc("https://accounts.google.com");
        var other = oidc("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/v2.0");
        UUID owner = accounts.provisionVerifiedIdentity(current);
        UUID independent = accounts.provisionVerifiedIdentity(other);
        accounts.claimEnrollmentInvite(accounts.issueEnrollmentInvite(s.enrollmentId).token(), owner);
        assertThatThrownBy(() -> accounts.linkVerifiedOidcIdentity(current, other)).isInstanceOf(IllegalArgumentException.class);
        assertThat(accounts.provisionVerifiedIdentity(other)).isEqualTo(independent);
        assertThat(accounts.findActiveVerifiedOidcAccount(other.issuer(), other.subject()).orElseThrow().studentId()).isNull();
        jdbc.update("update student_account_identities set revoked_at=now() where issuer=? and subject=?", current.issuer(), current.subject());
        var unused = oidc("https://accounts.google.com");
        assertThatThrownBy(() -> accounts.linkVerifiedOidcIdentity(current, unused)).isInstanceOf(IllegalArgumentException.class);
        assertThat(accounts.findActiveVerifiedOidcAccount(unused.issuer(), unused.subject())).isEmpty();
    }

    private java.util.List<StudentAccountService.AccessMethodView> methods(String issuer, String subject) {
        return accounts.listAccessMethods(issuer, subject).map(StudentAccountService.AccessMethodsSnapshot::methods).orElseGet(java.util.List::of);
    }

    private StudentAccountService.VerifiedIdentity oidc(String issuer) {
        return new StudentAccountService.VerifiedIdentity(StudentAccountService.Method.OIDC, issuer, UUID.randomUUID().toString());
    }

    private UUID verifiedAccount() {
        return accounts.provisionVerifiedIdentity(new StudentAccountService.VerifiedIdentity(
                StudentAccountService.Method.OIDC, "https://trusted.example.test",
                UUID.randomUUID().toString()));
    }

    private Scenario scenario() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var s = students.create("V12-" + suffix, "Aluno v12 " + suffix, null);
        var c = classrooms.create("Turma v12 " + suffix, "V12" + suffix);
        var e = classrooms.enroll(c.id(), s.id());
        return new Scenario(suffix, s.id(), c.id(), e.enrollmentId());
    }

    private record Scenario(String suffix, UUID studentId, UUID classroomId, UUID enrollmentId) { }
}
