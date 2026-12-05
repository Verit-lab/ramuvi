package br.com.arenadev.session;

import br.com.arenadev.classroom.Enrollment;
import br.com.arenadev.classroom.EnrollmentRepository;
import br.com.arenadev.classroom.Student;
import br.com.arenadev.identity.DeviceClaimService;
import br.com.arenadev.identity.DisplayNamePolicy;
import br.com.arenadev.identity.EnrollmentDeviceClaim;
import br.com.arenadev.identity.DisplayNameService;
import br.com.arenadev.shared.ResourceNotFoundException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.text.Normalizer;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

@Service
public class SessionJoinService {
    private static final String CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    private static final Duration CODE_TTL = Duration.ofHours(12);

    private final SessionJoinCodeRepository joinCodeRepository;
    private final ClassSessionRepository sessionRepository;
    private final SessionParticipantRepository participantRepository;
    private final DisplayNameService displayNameService;
    private final EnrollmentRepository enrollmentRepository;
    private final DeviceClaimService deviceClaimService;
    private final SessionParticipantSync participantSync;
    private final JdbcTemplate jdbc;
    private final SecureRandom secureRandom = new SecureRandom();

    public SessionJoinService(
            SessionJoinCodeRepository joinCodeRepository,
            ClassSessionRepository sessionRepository,
            SessionParticipantRepository participantRepository,
            DisplayNameService displayNameService,
            EnrollmentRepository enrollmentRepository,
            DeviceClaimService deviceClaimService,
            SessionParticipantSync participantSync,
            JdbcTemplate jdbc
    ) {
        this.joinCodeRepository = joinCodeRepository;
        this.sessionRepository = sessionRepository;
        this.participantRepository = participantRepository;
        this.displayNameService = displayNameService;
        this.enrollmentRepository = enrollmentRepository;
        this.deviceClaimService = deviceClaimService;
        this.participantSync = participantSync;
        this.jdbc = jdbc;
    }

    @Transactional
    public JoinCodeView ensureCode(ClassSession session) {
        // Row lock: serializes with a member join that renews the same expired code.
        SessionJoinCode entity = joinCodeRepository.findBySessionIdForUpdate(session.getId()).orElse(null);
        Instant now = Instant.now();
        if (entity != null && entity.isUsableAt(now)) {
            return JoinCodeView.from(entity);
        }

        String code = generateUniqueCode();
        Instant expiresAt = now.plus(CODE_TTL);
        if (entity == null) {
            entity = new SessionJoinCode(session, code, expiresAt);
        } else {
            entity.rotate(code, expiresAt);
        }
        return JoinCodeView.from(joinCodeRepository.save(entity));
    }

    @Transactional
    public JoinCodeView ensureCode(UUID sessionId) {
        ClassSession session = getActiveSession(sessionId);
        return ensureCode(session);
    }

    @Transactional
    public JoinCodeView rotate(UUID sessionId) {
        ClassSession session = getActiveSession(sessionId);
        SessionJoinCode entity = joinCodeRepository.findBySessionIdForUpdate(sessionId).orElse(null);
        String code = generateUniqueCode();
        Instant expiresAt = Instant.now().plus(CODE_TTL);
        if (entity == null) entity = new SessionJoinCode(session, code, expiresAt);
        else entity.rotate(code, expiresAt);
        return JoinCodeView.from(joinCodeRepository.save(entity));
    }

    @Transactional(readOnly = true)
    public PublicSessionView lookup(String rawCode) {
        SessionJoinCode joinCode = getUsableCode(rawCode);
        ClassSession session = joinCode.getSession();
        return new PublicSessionView(
                session.getId(),
                session.getClassroom().getId(),
                session.getClassroom().getName(),
                session.getTitle(),
                joinCode.getCode(),
                joinCode.getExpiresAt()
        );
    }

    @Transactional(readOnly = true)
    public PublicSessionView validateProjectorAccess(UUID sessionId, String rawCode) {
        PublicSessionView access = lookup(rawCode);
        if (!access.sessionId().equals(sessionId)) {
            throw new IllegalArgumentException("Código não pertence à sessão informada.");
        }
        return access;
    }

    /** Projector authorization is not a permanent grant from its handshake. */
    @Transactional(readOnly = true)
    public boolean projectorCredentialCurrent(UUID sessionId, String rawCode) {
        if (rawCode == null || rawCode.isBlank()) return false;
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (
                    select 1 from session_join_codes j
                    join class_sessions s on s.id=j.session_id and s.status='ACTIVE'
                    join classrooms c on c.id=s.classroom_id and c.active
                    where j.session_id=? and j.code=? and j.active
                      and j.expires_at>clock_timestamp()
                )
                """, Boolean.class, sessionId, rawCode.trim().toUpperCase(Locale.ROOT)));
    }

    @Transactional
    public JoinAccessView join(String rawCode, String identity) {
        return join(rawCode, identity, false).access();
    }

    @Transactional
    public JoinResultView join(String rawCode, String identity, boolean rememberDevice) {
        SessionJoinCode joinCode = getUsableCode(rawCode);
        ClassSession session = joinCode.getSession();
        if (identity == null || identity.isBlank()) {
            throw new IllegalArgumentException("Informe sua matrícula, e-mail ou nome completo.");
        }

        // Late enrollment: active enrollments created after the start become participants
        // (present=false) before matching; presence is set only by the effective join below.
        participantSync.ensureActiveEnrollments(session.getId());
        List<SessionParticipant> participants = participantRepository.findBySessionIdForUpdate(session.getId());
        List<SessionParticipant> matches = findMatches(session, participants, identity.trim());
        // Same answer for "not found" and "ambiguous": distinct replies let anyone
        // with the projected code enumerate who is in the class.
        if (matches.size() != 1) {
            throw new UnknownParticipantIdentityException();
        }

        SessionParticipant participant = matches.getFirst();
        // ADR-0076 D4/D5: a typed name/e-mail/registration never proves ownership. A Student
        // linked to a StudentAccount enters through the account (issueMemberAccess);
        // the declared path must not mint a token or claim for
        // them. Same reply as "not found", before any other check, so the code holder cannot
        // learn that this identity exists or has an account.
        if (hasLinkedAccount(participant.getStudent().getId())) {
            throw new UnknownParticipantIdentityException();
        }
        if (participant.isConnected() || participant.getAccessTokenHash() != null) {
            throw new IllegalArgumentException("Este aluno já possui um dispositivo conectado. Peça ao professor para liberar o dispositivo antes de entrar novamente.");
        }
        JoinAccessView access = issueParticipantAccess(joinCode, participant, null);
        String deviceToken = null;
        Instant deviceExpiresAt = null;
        if (rememberDevice) {
            Enrollment enrollment = getActiveEnrollment(session, participant.getStudent());
            DeviceClaimService.IssuedDeviceClaim claim = deviceClaimService.issueForLiveSession(enrollment);
            deviceToken = claim.token();
            deviceExpiresAt = claim.expiresAt();
        }
        return new JoinResultView(access, deviceToken, deviceExpiresAt);
    }

    /**
     * ADR-0076 D4: a verified member (resolved server-side from the OIDC identity and an active
     * enrollment by the caller) enters THIS session without typing the code. The student stays a
     * SessionParticipant of the specific session; presence is recorded by this effective join.
     * The account proves ownership, so a previous device token of the same participant is
     * replaced (that device loses access) instead of requiring the teacher to release it.
     *
     * <p>The member's right to enter comes from the account + enrollment, not from the 12h TTL of
     * the guest code. The live runtime (JoinAccessView / validateJoinAccess) is still keyed by the
     * session code, so an EXPIRED code of an ACTIVE session is renewed here (new random code, new
     * TTL — the same rotation the teacher's {@link #ensureCode(UUID)} performs). Serialization:
     * session row FOR SHARE (a concurrent {@code finish} holds FOR UPDATE, so FINISHED is either
     * observed or happens after this commit) and code row FOR UPDATE (concurrent renewals rotate
     * once). An intentionally revoked code ({@code active = false}) is NEVER reactivated and a
     * FINISHED session is never reopened: both answer the uniform 404.
     */
    @Transactional
    public JoinAccessView issueMemberAccess(UUID sessionId, UUID studentId, UUID identityId) {
        if (identityId == null) throw memberSessionUnavailable();
        ClassSession session = sessionRepository.findByIdForShare(sessionId)
                .filter(item -> item.getStatus() == SessionStatus.ACTIVE)
                .orElseThrow(SessionJoinService::memberSessionUnavailable);
        SessionJoinCode joinCode = joinCodeRepository.findBySessionIdForUpdate(session.getId())
                .filter(SessionJoinCode::isActive)
                .orElseThrow(SessionJoinService::memberSessionUnavailable);
        Instant now = Instant.now();
        if (!joinCode.isUsableAt(now)) {
            joinCode.rotate(generateUniqueCode(), now.plus(CODE_TTL));
            joinCodeRepository.saveAndFlush(joinCode);
        }
        participantSync.ensureActiveEnrollments(sessionId);
        SessionParticipant participant = participantRepository.findBySessionIdForUpdate(sessionId).stream()
                .filter(item -> item.getStudent().getId().equals(studentId))
                .findFirst()
                .orElseThrow(SessionJoinService::memberSessionUnavailable);
        if (!memberIdentityActive(identityId, studentId, session.getClassroom().getId())) throw memberSessionUnavailable();
        if (participant.getAccessTokenHash() != null || participant.isConnected()) {
            participant.releaseDevice();
        }
        return issueParticipantAccess(joinCode, participant, identityId);
    }

    private static ResourceNotFoundException memberSessionUnavailable() {
        return new ResourceNotFoundException("Aula não encontrada ou indisponível.");
    }

    @Transactional
    public DeviceRecognitionView recognizeDevice(String rawCode, String deviceToken) {
        SessionJoinCode joinCode = getUsableCode(rawCode);
        ClassSession session = joinCode.getSession();
        EnrollmentDeviceClaim claim = deviceClaimService.requireUsable(deviceToken);
        Enrollment enrollment = requireClaimForSession(session, claim);
        deviceClaimService.markUsed(claim);
        SessionParticipant participant = participantRepository.findBySessionIdForUpdate(session.getId()).stream()
                .filter(item -> item.getStudent().getId().equals(enrollment.getStudent().getId()))
                .findFirst()
                .orElseThrow(SessionJoinService::invalidDeviceClaim);
        if (hasLinkedAccount(participant.getStudent().getId())) throw invalidDeviceClaim();
        return new DeviceRecognitionView(
                displayNameService.resolve(session.getClassroom().getId(), participant.getStudent(), DisplayNamePolicy.PREFERRED_NAME),
                claim.getExpiresAt()
        );
    }

    @Transactional
    public JoinAccessView joinRememberedDevice(String rawCode, String deviceToken) {
        SessionJoinCode joinCode = getUsableCode(rawCode);
        ClassSession session = joinCode.getSession();
        EnrollmentDeviceClaim claim = deviceClaimService.requireUsable(deviceToken);
        Enrollment enrollment = requireClaimForSession(session, claim);
        deviceClaimService.markUsed(claim);
        SessionParticipant participant = participantRepository.findBySessionIdForUpdate(session.getId()).stream()
                .filter(item -> item.getStudent().getId().equals(enrollment.getStudent().getId()))
                .findFirst()
                .orElseThrow(SessionJoinService::invalidDeviceClaim);
        if (hasLinkedAccount(participant.getStudent().getId())) throw invalidDeviceClaim();
        if (participant.isConnected()) {
            throw new IllegalArgumentException("Este aluno já está conectado nesta sessão.");
        }
        return issueParticipantAccess(joinCode, participant, null);
    }

    @Transactional
    public void revokeDevice(String deviceToken) {
        deviceClaimService.revoke(deviceToken);
    }

    @Transactional
    public ParticipantConnectionView markConnected(UUID sessionId, String token) {
        if (token == null || token.isBlank()) throw new IllegalArgumentException("Token de participante inválido.");
        sessionRepository.findByIdForShare(sessionId)
                .filter(session -> session.getStatus() == SessionStatus.ACTIVE)
                .orElseThrow(() -> new IllegalArgumentException("Sessão encerrada."));
        // Membership, student and identity must remain authorized until the
        // presence write commits, not merely at the handshake/preflight.
        SessionParticipant participant = lockInteractionParticipant(sessionId, token);
        if (!participant.isConnected()) participant.markConnected();
        return ParticipantConnectionView.from(participant);
    }

    /** Existing second socket: resolve the lazy student inside a read transaction. */
    @Transactional(readOnly = true)
    public ParticipantConnectionView participantConnectionView(UUID sessionId, String token) {
        return ParticipantConnectionView.from(validateParticipantToken(sessionId, token));
    }

    @Transactional
    public ParticipantConnectionView markDisconnected(UUID sessionId, String token) {
        if (token == null || token.isBlank()) throw new IllegalArgumentException("Token de participante ausente.");
        SessionParticipant participant = participantRepository.findByAccessTokenHashForUpdate(hashToken(token))
                .orElseThrow(() -> new IllegalArgumentException("Token de participante inválido."));
        if (!participant.getSession().getId().equals(sessionId)) {
            throw new IllegalArgumentException("Token não pertence à sessão informada.");
        }
        participant.markDisconnected();
        return ParticipantConnectionView.from(participant);
    }

    @Transactional(readOnly = true)
    public JoinAccessView validateJoinAccess(String rawCode, String token) {
        SessionJoinCode joinCode = getUsableCode(rawCode);
        SessionParticipant participant = validateParticipantToken(joinCode.getSession().getId(), token);
        ClassSession session = joinCode.getSession();
        Student student = participant.getStudent();
        return new JoinAccessView(
                token,
                joinCode.getCode(),
                session.getId(),
                session.getClassroom().getName(),
                session.getTitle(),
                participant.getId(),
                student.getId(),
                student.getRegistration(),
                student.getName(),
                student.getNickname(),
                displayNameService.resolve(session.getClassroom().getId(), student, DisplayNamePolicy.PREFERRED_NAME),
                participant.isPresent(),
                joinCode.getExpiresAt(),
                !student.isNamePending()
        );
    }

    @Transactional(readOnly = true)
    public SessionParticipant validateParticipantToken(UUID sessionId, String token) {
        if (token == null || token.isBlank()) {
            throw new IllegalArgumentException("Token de participante ausente.");
        }
        SessionParticipant participant = participantRepository.findByAccessTokenHash(hashToken(token))
                .orElseThrow(() -> new IllegalArgumentException("Token de participante inválido."));
        if (!participant.getSession().getId().equals(sessionId)) {
            throw new IllegalArgumentException("Token não pertence à sessão informada.");
        }
        if (participant.getSession().getStatus() != SessionStatus.ACTIVE) {
            throw new IllegalArgumentException("Sessão encerrada.");
        }
        if (!credentialCurrent(sessionId, token)) {
            throw new IllegalArgumentException("Token de participante inválido.");
        }
        return participant;
    }

    /**
     * One indexed query against current committed credential and authorization.
     * Used by HTTP and WebSocket; no token or identity is exposed to clients.
     */
    @Transactional(readOnly = true)
    public boolean credentialCurrent(UUID sessionId, String token) {
        if (token == null || token.isBlank()) return false;
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (
                    select 1 from session_participants p
                    join class_sessions s on s.id=p.session_id and s.status='ACTIVE'
                    join classrooms c on c.id=s.classroom_id and c.active
                    join students st on st.id=p.student_id and st.active and st.anonymized_at is null
                    join enrollments e on e.student_id=st.id and e.classroom_id=c.id and e.active
                    where p.session_id=? and p.access_token_hash=?
                    and (
                        (p.access_identity_id is null and not exists (
                            select 1 from student_accounts a where a.student_id=st.id
                        )) or exists (
                            select 1 from student_account_identities i
                            join student_accounts a on a.id=i.account_id
                            where i.id=p.access_identity_id and i.method='OIDC'
                              and i.revoked_at is null and a.status='ACTIVE' and a.student_id=st.id
                        )
                    )
                )
                """, Boolean.class, sessionId, hashToken(token)));
    }

    /**
     * Academic writes from the Arena share the Activity lock with the account runner.
     * Prevalidate before locking; hold the credential, membership and identity rows until commit.
     * Student FOR UPDATE also serializes a new account link through the student FK.
     */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public UUID lockSubmissionEnrollment(String rawCode, String token, UUID activityId) {
        var session = lookup(rawCode);
        validateParticipantToken(session.sessionId(), token);
        try {
            var activity = jdbc.query("""
                    select id from activities where id=? and classroom_id=? for update nowait
                    """, (rs,n)->rs.getObject("id",UUID.class), activityId,session.classroomId());
            if(activity.size()!=1) throw new org.springframework.web.server.ResponseStatusException(
                    org.springframework.http.HttpStatus.FORBIDDEN, "Atividade não pertence à turma do participante.");
            var rows=jdbc.query("""
                    select e.id as enrollment_id, st.id as student_id, p.access_identity_id
                      from session_join_codes j
                      join class_sessions s on s.id=j.session_id and s.status='ACTIVE'
                      join classrooms c on c.id=s.classroom_id and c.active
                      join session_participants p on p.session_id=s.id
                      join students st on st.id=p.student_id and st.active and st.anonymized_at is null
                      join enrollments e on e.student_id=st.id and e.classroom_id=c.id and e.active
                     where j.code=? and j.active and j.expires_at>clock_timestamp()
                       and s.id=? and p.access_token_hash=?
                     for update of st nowait for share of j,s,c,p,e nowait
                    """, (rs,n)->new SubmissionMembership(rs.getObject("enrollment_id",UUID.class),
                    rs.getObject("student_id",UUID.class),rs.getObject("access_identity_id",UUID.class)),
                    session.code(),session.sessionId(),hashToken(token));
            if(rows.size()!=1) throw invalidSubmissionCredential();
            var member=rows.getFirst();
            if(member.identityId()==null) {
                if(hasLinkedAccount(member.studentId())) throw invalidSubmissionCredential();
            } else {
                var identities=jdbc.query("""
                        select i.id from student_account_identities i
                        join student_accounts a on a.id=i.account_id and a.status='ACTIVE'
                        where i.id=? and i.method='OIDC' and i.revoked_at is null and a.student_id=?
                        for share of i,a nowait
                        """,(rs,n)->rs.getObject("id",UUID.class),member.identityId(),member.studentId());
                if(identities.size()!=1) throw invalidSubmissionCredential();
            }
            return member.enrollmentId();
        } catch(org.springframework.dao.DataAccessException error) {
            if(error.getMostSpecificCause() instanceof java.sql.SQLException sql && "55P03".equals(sql.getSQLState()))
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                        "O acesso está sendo atualizado. Tente novamente.",error);
            throw error;
        }
    }

    /**
     * Revalidate a live interaction credential inside its write transaction,
     * after the round lock. NOWAIT avoids waiting on the session/identity
     * locks held by concurrent finish, revocation or account-link operations.
     * No authorization is cached from the socket handshake.
     */
    @Transactional(propagation = org.springframework.transaction.annotation.Propagation.MANDATORY)
    public SessionParticipant lockInteractionParticipant(UUID sessionId, String token) {
        if (token == null || token.isBlank()) throw invalidSubmissionCredential();
        try {
            var rows = jdbc.query("""
                    select p.id as participant_id, st.id as student_id, p.access_identity_id
                      from session_participants p
                      join class_sessions s on s.id=p.session_id and s.status='ACTIVE'
                      join classrooms c on c.id=s.classroom_id and c.active
                      join students st on st.id=p.student_id and st.active and st.anonymized_at is null
                      join enrollments e on e.student_id=st.id and e.classroom_id=c.id and e.active
                     where p.session_id=? and p.access_token_hash=?
                     for update of p,st nowait for share of s,c,e nowait
                    """, (rs,n) -> new InteractionMembership(rs.getObject("participant_id", UUID.class),
                    rs.getObject("student_id", UUID.class), rs.getObject("access_identity_id", UUID.class)),
                    sessionId, hashToken(token));
            if (rows.size() != 1) throw invalidSubmissionCredential();
            var member = rows.getFirst();
            if (member.identityId() == null) {
                if (hasLinkedAccount(member.studentId())) throw invalidSubmissionCredential();
            } else {
                var identities = jdbc.query("""
                        select i.id from student_account_identities i
                        join student_accounts a on a.id=i.account_id and a.status='ACTIVE'
                        where i.id=? and i.method='OIDC' and i.revoked_at is null and a.student_id=?
                        for share of i,a nowait
                        """, (rs,n) -> rs.getObject("id", UUID.class), member.identityId(), member.studentId());
                if (identities.size() != 1) throw invalidSubmissionCredential();
            }
            return participantRepository.findByIdAndSessionId(member.participantId(), sessionId)
                    .orElseThrow(SessionJoinService::invalidSubmissionCredential);
        } catch (org.springframework.dao.DataAccessException error) {
            if (error.getMostSpecificCause() instanceof java.sql.SQLException sql && "55P03".equals(sql.getSQLState()))
                throw new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.CONFLICT,
                        "O acesso está sendo atualizado. Tente novamente.", error);
            throw error;
        }
    }

    /**
     * Cheap preflight before acquiring a round lock. This is not the write
     * authorization: lockInteractionParticipant must still run after that lock.
     */
    public void requireCurrentInteractionCredential(UUID sessionId, String token) {
        if (!credentialCurrent(sessionId, token)) throw invalidSubmissionCredential();
    }

    private record InteractionMembership(UUID participantId, UUID studentId, UUID identityId) {}

    private static org.springframework.web.server.ResponseStatusException invalidSubmissionCredential(){
        return new org.springframework.web.server.ResponseStatusException(org.springframework.http.HttpStatus.FORBIDDEN,
                "Credencial de participante inválida.");
    }
    private record SubmissionMembership(UUID enrollmentId,UUID studentId,UUID identityId) {}

    private boolean memberIdentityActive(UUID identityId, UUID studentId, UUID classroomId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                select exists (
                    select 1 from student_account_identities i
                    join student_accounts a on a.id=i.account_id and a.status='ACTIVE'
                    join students st on st.id=a.student_id and st.active and st.anonymized_at is null
                    join enrollments e on e.student_id=st.id and e.active
                    join classrooms c on c.id=e.classroom_id and c.active
                    where i.id=? and i.method='OIDC' and i.revoked_at is null and st.id=? and c.id=?
                )
                """, Boolean.class, identityId, studentId, classroomId));
    }

    @Transactional
    public SessionParticipant releaseDevice(UUID sessionId, UUID participantId) {
        getActiveSession(sessionId);
        SessionParticipant participant = participantRepository.findByIdAndSessionIdForUpdate(participantId, sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Participante não encontrado nesta sessão."));
        participant.releaseDevice();
        return participant;
    }

    @Transactional
    public void deactivate(UUID sessionId) {
        joinCodeRepository.findBySessionIdAndActiveTrue(sessionId).ifPresent(SessionJoinCode::deactivate);
    }

    private ClassSession getActiveSession(UUID sessionId) {
        ClassSession session = sessionRepository.findById(sessionId)
                .orElseThrow(() -> new ResourceNotFoundException("Sessão não encontrada."));
        if (session.getStatus() != SessionStatus.ACTIVE) {
            throw new IllegalArgumentException("Sessão não está ativa.");
        }
        return session;
    }

    private SessionJoinCode getUsableCode(String rawCode) {
        String code = rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
        SessionJoinCode joinCode = joinCodeRepository.findByCodeIgnoreCaseAndActiveTrue(code)
                .orElseThrow(() -> new ResourceNotFoundException("Código de sessão inválido ou expirado."));
        if (!joinCode.isUsableAt(Instant.now())) {
            throw new IllegalArgumentException("Código de sessão expirado.");
        }
        return joinCode;
    }

    private List<SessionParticipant> findMatches(ClassSession session, List<SessionParticipant> participants, String identity) {
        List<SessionParticipant> registrationMatches = participants.stream()
                .filter(item -> item.getStudent().getRegistration() != null)
                .filter(item -> item.getStudent().getRegistration().trim().equalsIgnoreCase(identity))
                .toList();
        if (!registrationMatches.isEmpty()) return registrationMatches;

        List<SessionParticipant> emailMatches = participants.stream()
                .filter(item -> item.getStudent().getEmail() != null)
                .filter(item -> item.getStudent().getEmail().equalsIgnoreCase(identity))
                .toList();
        if (!emailMatches.isEmpty()) return emailMatches;

        String wanted = normalize(identity);
        List<SessionParticipant> matches = new ArrayList<>();
        for (SessionParticipant item : participants) {
            Student student = item.getStudent();
            String preferredName = displayNameService.preferredName(session.getClassroom().getId(), student);
            if (normalize(student.getName()).equals(wanted)
                    || (preferredName != null && normalize(preferredName).equals(wanted))) {
                matches.add(item);
            }
        }
        return matches;
    }


    /**
     * Link proof is the FK {@code student_accounts.student_id} (unique; set only by the invite or
     * join-link flows after OIDC). It is never inferred from name or e-mail. Fail-closed: any linked account counts, including disabled accounts;
     * disabling an account must not restore declared identity access.
     */
    private boolean hasLinkedAccount(UUID studentId) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "select exists(select 1 from student_accounts where student_id = ?)",
                Boolean.class, studentId));
    }

    private JoinAccessView issueParticipantAccess(SessionJoinCode joinCode, SessionParticipant participant, UUID identityId) {
        String token = generateToken();
        participant.issueAccessToken(hashToken(token), identityId);
        participant.setPresent(true);
        ClassSession session = joinCode.getSession();
        Student student = participant.getStudent();
        return new JoinAccessView(
                token,
                joinCode.getCode(),
                session.getId(),
                session.getClassroom().getName(),
                session.getTitle(),
                participant.getId(),
                student.getId(),
                student.getRegistration(),
                student.getName(),
                student.getNickname(),
                displayNameService.resolve(session.getClassroom().getId(), student, DisplayNamePolicy.PREFERRED_NAME),
                participant.isPresent(),
                joinCode.getExpiresAt(),
                !student.isNamePending()
        );
    }

    private Enrollment getActiveEnrollment(ClassSession session, Student student) {
        return enrollmentRepository.findByClassroomIdAndStudentId(session.getClassroom().getId(), student.getId())
                .filter(Enrollment::isActive)
                .orElseThrow(SessionJoinService::invalidDeviceClaim);
    }

    private Enrollment requireClaimForSession(ClassSession session, EnrollmentDeviceClaim claim) {
        Enrollment enrollment = claim.getEnrollment();
        if (!enrollment.isActive() || !enrollment.getClassroom().getId().equals(session.getClassroom().getId())
                || hasLinkedAccount(enrollment.getStudent().getId())) {
            throw invalidDeviceClaim();
        }
        return enrollment;
    }

    private static IllegalArgumentException invalidDeviceClaim() {
        return new IllegalArgumentException("Dispositivo não reconhecido para esta turma.");
    }

    private String generateUniqueCode() {
        for (int attempt = 0; attempt < 30; attempt++) {
            StringBuilder code = new StringBuilder(6);
            for (int i = 0; i < 6; i++) {
                code.append(CODE_ALPHABET.charAt(secureRandom.nextInt(CODE_ALPHABET.length())));
            }
            String candidate = code.toString();
            if (!joinCodeRepository.existsByCodeIgnoreCase(candidate)) return candidate;
        }
        throw new IllegalStateException("Não foi possível gerar um código de sessão único.");
    }

    private String generateToken() {
        byte[] bytes = new byte[32];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static String hashToken(String token) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return java.util.HexFormat.of().formatHex(digest.digest(token.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 indisponível.", error);
        }
    }

    private static String normalize(String value) {
        String normalized = Normalizer.normalize(value == null ? "" : value, Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "")
                .toLowerCase(Locale.ROOT)
                .trim()
                .replaceAll("\\s+", " ");
        return normalized;
    }

    public record ParticipantConnectionView(
            UUID participantId,
            UUID studentId,
            String name,
            boolean connected
    ) {
        public static ParticipantConnectionView from(SessionParticipant participant) {
            return new ParticipantConnectionView(
                    participant.getId(),
                    participant.getStudent().getId(),
                    participant.getStudent().getName(),
                    participant.isConnected()
            );
        }
    }

    public record JoinCodeView(String code, Instant expiresAt) {
        static JoinCodeView from(SessionJoinCode entity) {
            return new JoinCodeView(entity.getCode(), entity.getExpiresAt());
        }
    }

    public record PublicSessionView(
            UUID sessionId,
            UUID classroomId,
            String classroomName,
            String sessionTitle,
            String code,
            Instant expiresAt
    ) {
    }

    public record DeviceRecognitionView(
            String displayName,
            Instant expiresAt
    ) {
    }

    public record JoinResultView(
            JoinAccessView access,
            String deviceToken,
            Instant deviceExpiresAt
    ) {
    }

    public record JoinAccessView(
            String token,
            String code,
            UUID sessionId,
            String classroomName,
            String sessionTitle,
            UUID participantId,
            UUID studentId,
            String registration,
            String name,
            String nickname,
            String displayName,
            boolean present,
            Instant expiresAt,
            boolean profileComplete
    ) {
    }

    /** Identity does not resolve to exactly one participant of this session. */
    public static class UnknownParticipantIdentityException extends IllegalArgumentException {
        public UnknownParticipantIdentityException() {
            super("Não encontramos você nesta turma. Confira a matrícula ou fale com o professor.");
        }
    }
}
