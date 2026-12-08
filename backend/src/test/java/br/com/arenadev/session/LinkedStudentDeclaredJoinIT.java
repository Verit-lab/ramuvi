package br.com.arenadev.session;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.study.StudyPrincipalResolver;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * R-01 (ADR-0076 D4/D5, ADR-0075): whoever holds only the projected session code and a typed
 * name/e-mail/registration must not obtain a participant token or device claim for a Student
 * linked to an ACTIVE StudentAccount. Unlinked students keep the guest path; the account path
 * (issueMemberAccess) and an already-issued device claim keep working. The refusal is the same
 * generic "not found" reply, so the code holder cannot learn that the identity has an account.
 *
 * <p>Characterization: before the fix, {@link #linkedStudentCannotBeImpersonatedByRegistrationNameOrEmail}
 * failed because {@code join} returned a token (and, with rememberDevice, a claim) for the victim.
 */
@SpringBootTest
class LinkedStudentDeclaredJoinIT {
    private static final String NOT_FOUND = new SessionJoinService.UnknownParticipantIdentityException().getMessage();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, LinkedStudentDeclaredJoinIT.class);
    }

    @Autowired private ClassroomService classrooms;
    @Autowired private StudentService students;
    @Autowired private SessionService sessions;
    @Autowired private SessionJoinService joins;
    @Autowired private JdbcTemplate jdbc;
    @Autowired private StudyPrincipalResolver studyPrincipals;

    @Test
    void linkedStudentCannotBeImpersonatedByRegistrationNameOrEmail() {
        String suffix = suffix();
        UUID room = room();
        var victim = students.create("VT-" + suffix, "Vera Vinculada " + suffix, null, "vera." + suffix + "@example.test");
        classrooms.enroll(room, victim.id());
        linkActiveAccount(victim.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();
        Map<String, Object> before = participant(session, victim.id());
        int claimsBefore = claims(victim.id());

        for (String typed : new String[] {
                "VT-" + suffix, "vt-" + suffix,
                "Vera Vinculada " + suffix, "  VERA vinculada " + suffix + " ",
                "vera." + suffix + "@example.test"}) {
            for (boolean remember : new boolean[] {false, true}) {
                assertThatThrownBy(() -> joins.join(code, typed, remember))
                        .as("typed=%s remember=%s", typed, remember)
                        .isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class)
                        .hasMessage(NOT_FOUND);
            }
        }

        // No side effect: no token, no presence, no connection, no claim, no account change.
        assertThat(participant(session, victim.id())).isEqualTo(before);
        assertThat(before.get("access_token_hash")).isNull();
        assertThat(before.get("present")).isEqualTo(false);
        assertThat(claims(victim.id())).isEqualTo(claimsBefore).isZero();
        assertThat(jdbc.queryForObject("select count(*) from student_accounts where student_id = ?",
                Integer.class, victim.id())).isEqualTo(1);
    }

    @Test
    void refusalIsIndistinguishableFromAnUnknownIdentity() {
        String suffix = suffix();
        UUID room = room();
        var victim = students.create("VX-" + suffix, "Vitor Vinculado " + suffix, null);
        classrooms.enroll(room, victim.id());
        linkActiveAccount(victim.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();

        Throwable linked = catchJoin(code, "VX-" + suffix);
        Throwable unknown = catchJoin(code, "NOBODY-" + suffix);
        assertThat(linked).isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
        assertThat(unknown).isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
        assertThat(linked.getMessage()).isEqualTo(unknown.getMessage());
    }

    @Test
    void unlinkedStudentKeepsTheGuestPathWithTokenAndLiveClaim() {
        String suffix = suffix();
        UUID room = room();
        var guest = students.create("GS-" + suffix, "Gil Sem Conta " + suffix, null, "gil." + suffix + "@example.test");
        classrooms.enroll(room, guest.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();

        var joined = joins.join(code, "Gil Sem Conta " + suffix, true);
        assertThat(joined.access().studentId()).isEqualTo(guest.id());
        assertThat(joined.deviceToken()).isNotBlank();
        assertThat(joins.validateParticipantToken(session, joined.access().token()).getStudent().getId())
                .isEqualTo(guest.id());
        assertThat(participant(session, guest.id()).get("present")).isEqualTo(true);
        assertThat(jdbc.queryForObject("""
                select c.scope from enrollment_device_claims c join enrollments e on e.id = c.enrollment_id
                 where e.student_id = ?""", String.class, guest.id())).isEqualTo("LIVE");
        assertThat(jdbc.queryForObject("select count(*) from student_accounts where student_id = ?",
                Integer.class, guest.id())).as("the code never creates an account link").isZero();
    }

    @Test
    void linkedMemberEntersThroughTheAccountBeforeAndAfterAnImpersonationAttempt() {
        String suffix = suffix();
        UUID room = room();
        var member = students.create("MB-" + suffix, "Mara Membro " + suffix, null);
        classrooms.enroll(room, member.id());
        UUID memberIdentity = linkActiveAccount(member.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();

        // Before the member connects: the declared attempt is refused and leaves nothing behind.
        assertThatThrownBy(() -> joins.join(code, "MB-" + suffix, false))
                .isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
        assertThat(participant(session, member.id()).get("present")).isEqualTo(false);

        var access = joins.issueMemberAccess(session, member.id(), memberIdentity);
        joins.markConnected(session, access.token());
        assertThat(participant(session, member.id()).get("present")).isEqualTo(true);

        // After the member connected: still the generic reply (not "already connected"), and the
        // member's own token is neither replaced nor released.
        assertThatThrownBy(() -> joins.join(code, "Mara Membro " + suffix, true))
                .isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class)
                .hasMessage(NOT_FOUND);
        assertThat(joins.validateParticipantToken(session, access.token()).getStudent().getId())
                .isEqualTo(member.id());
        assertThat(participant(session, member.id()).get("connected")).isEqualTo(true);
        assertThat(claims(member.id())).isZero();
    }

    /**
     * I0 (01/12/2026): someone with the projected code typed the name of a student without an
     * account and ticked "remember this device" (180-day LIVE claim). Before the fix that claim kept
     * entering as the student even after the real student linked an account. Here the link is the
     * bare FK insert, so this test covers claims that predate the revocation on link (fail-closed
     * at use time); the revocation itself is covered by DeviceClaimRevocationOnLinkIT.
     */
    @Test
    void deviceClaimIssuedBeforeTheLinkNoLongerEntersOnceTheStudentHasAnAccount() {
        String suffix = suffix();
        UUID room = room();
        var student = students.create("DC-" + suffix, "Davi Dispositivo " + suffix, null);
        classrooms.enroll(room, student.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();
        var first = joins.join(code, "Davi Dispositivo " + suffix, true);
        assertThat(first.deviceToken()).isNotBlank();
        joins.markConnected(session, first.access().token());
        joins.markDisconnected(session, first.access().token());
        // Unlinked: the remembered device still works (the guest path is preserved).
        assertThat(joins.recognizeDevice(code, first.deviceToken()).displayName()).isNotBlank();

        UUID memberIdentity = linkActiveAccount(student.id());
        assertThatThrownBy(() -> joins.validateParticipantToken(session, first.access().token())).isInstanceOf(IllegalArgumentException.class);
        Object tokenBefore = participant(session, student.id()).get("access_token_hash");

        String unknownDevice = catchMessage(() -> joins.joinRememberedDevice(code, "token-que-nao-existe"));
        assertThat(catchMessage(() -> joins.recognizeDevice(code, first.deviceToken())))
                .as("no name is revealed for the device").isEqualTo(unknownDevice);
        assertThat(catchMessage(() -> joins.joinRememberedDevice(code, first.deviceToken())))
                .as("same reply as an unknown device").isEqualTo(unknownDevice);
        assertThatThrownBy(() -> joins.join(code, "DC-" + suffix, true))
                .isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
        assertThat(participant(session, student.id()).get("access_token_hash"))
                .as("the refusals issue no new participant token").isEqualTo(tokenBefore);

        // The account remains the way in.
        var member = joins.issueMemberAccess(session, student.id(), memberIdentity);
        assertThat(joins.validateParticipantToken(session, member.token()).getStudent().getId())
                .isEqualTo(student.id());
        assertThatThrownBy(() -> joins.validateParticipantToken(session, first.access().token())).isInstanceOf(IllegalArgumentException.class);
        jdbc.update("update student_account_identities set revoked_at=now() where id=?", memberIdentity);
        assertThatThrownBy(() -> joins.validateParticipantToken(session, member.token())).isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void legacyStudyClaimOfALinkedStudentIsRefusedWhileTheKillSwitchIsOn() {
        String suffix = suffix();
        UUID room = room();
        var student = students.create("LG-" + suffix, "Lia Legada " + suffix, null);
        UUID enrollment = classrooms.enroll(room, student.id()).enrollmentId();
        String token = "legacy-" + suffix;
        jdbc.update("""
                insert into enrollment_device_claims (id, enrollment_id, token_hash, expires_at, scope)
                values (?, ?, ?, now() + interval '30 days', 'LEGACY')""",
                UUID.randomUUID(), enrollment, sha256(token));
        // Production keeps APP_STUDY_LEGACY_DEVICE_CLAIMS_STUDY_ENABLED=true (default).
        assertThat(studyPrincipals.resolve(token).userId()).isEqualTo(student.id());

        linkActiveAccount(student.id());

        assertThatThrownBy(() -> studyPrincipals.resolve(token))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("401");
        assertThatThrownBy(() -> studyPrincipals.resolveForLiveDiscovery(token))
                .isInstanceOf(ResponseStatusException.class)
                .hasMessageContaining("401");
    }

    @Test
    void ambiguousNameWithALinkedHomonymStaysGenericAndNeverPicksTheUnlinkedOne() {
        String suffix = suffix();
        UUID room = room();
        String name = "Lara Homonima " + suffix;
        var linked = students.create("HL-" + suffix, name, null);
        var unlinked = students.create("HU-" + suffix, name, null);
        classrooms.enroll(room, linked.id());
        classrooms.enroll(room, unlinked.id());
        linkActiveAccount(linked.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();

        assertThatThrownBy(() -> joins.join(code, name, false))
                .isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
        assertThat(participant(session, unlinked.id()).get("access_token_hash")).isNull();
        // The unlinked homonym still enters by an unambiguous registration.
        assertThat(joins.join(code, "HU-" + suffix, false).access().studentId()).isEqualTo(unlinked.id());
    }

    @Test
    void disabledLinkedAccountDoesNotRestoreDeclaredIdentityAccess() {
        String suffix = suffix();
        UUID room = room();
        var student = students.create("DS-" + suffix, "Dora Desativada " + suffix, null);
        classrooms.enroll(room, student.id());
        jdbc.update("insert into student_accounts (id, student_id, status, disabled_at) values (?, ?, 'DISABLED', now())",
                UUID.randomUUID(), student.id());
        UUID session = sessions.start(room, "Aula", Set.of()).id();
        String code = joins.ensureCode(session).code();

        assertThatThrownBy(() -> joins.join(code, "DS-" + suffix, false)).isInstanceOf(SessionJoinService.UnknownParticipantIdentityException.class);
    }

    // ------------------------------------------------------------- helpers

    private UUID room() {
        return classrooms.create("Turma R01 " + suffix(), null).id();
    }

    /** Persisted effect of ADR-0070/0074 (invite or join link after OIDC): account.student_id FK. */
    private UUID linkActiveAccount(UUID studentId) {
        UUID accountId=UUID.randomUUID(), identityId=UUID.randomUUID();
        jdbc.update("insert into student_accounts (id, student_id, status) values (?, ?, 'ACTIVE')", accountId, studentId);
        jdbc.update("insert into student_account_identities(id,account_id,method,issuer,subject,verified_at) values (?,?,'OIDC','https://accounts.google.com',?,now())", identityId,accountId,identityId.toString());
        return identityId;
    }

    private static String catchMessage(Runnable call) {
        try {
            call.run();
        } catch (RuntimeException error) {
            return error.getClass().getSimpleName() + ": " + error.getMessage();
        }
        throw new AssertionError("expected a refusal");
    }

    private static String sha256(String token) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private Throwable catchJoin(String code, String identity) {
        try {
            joins.join(code, identity, false);
            return null;
        } catch (RuntimeException error) {
            return error;
        }
    }

    private Map<String, Object> participant(UUID session, UUID student) {
        return jdbc.queryForMap("""
                select present, connected, access_token_hash from session_participants
                 where session_id = ? and student_id = ?""", session, student);
    }

    private int claims(UUID student) {
        return jdbc.queryForObject("""
                select count(*) from enrollment_device_claims c join enrollments e on e.id = c.enrollment_id
                 where e.student_id = ?""", Integer.class, student);
    }

    private static String suffix() {
        return UUID.randomUUID().toString().substring(0, 8).toUpperCase();
    }
}
