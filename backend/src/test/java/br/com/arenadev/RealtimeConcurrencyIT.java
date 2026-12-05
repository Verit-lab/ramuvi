package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.realtime.BuzzerService;
import br.com.arenadev.poll.PollService;
import br.com.arenadev.wordcloud.WordCloudService;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.http.HttpStatus;
import br.com.arenadev.realtime.SessionRealtimeGateway;
import br.com.arenadev.session.SessionJoinService;
import br.com.arenadev.session.SessionService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.socket.TextMessage;
import org.springframework.web.socket.WebSocketSession;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

@SpringBootTest
class RealtimeConcurrencyIT {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, RealtimeConcurrencyIT.class);
    }

    @Autowired
    private ClassroomService classroomService;

    @Autowired
    private StudentService studentService;

    @Autowired
    private SessionService sessionService;

    @Autowired
    private SessionJoinService joinService;

    @Autowired
    private BuzzerService buzzerService;

    @Autowired private PollService pollService;
    @Autowired private WordCloudService wordCloudService;

    @Autowired
    private SessionRealtimeGateway realtimeGateway;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private PlatformTransactionManager transactionManager;

    @Test
    void allowsOnlyOneConcurrentDeviceClaimForTheSameParticipant() throws Exception {
        Fixture fixture = createFixture(1);
        String registration = fixture.students().getFirst().registration();

        List<Callable<SessionJoinService.JoinAccessView>> claims = List.of(
                () -> joinService.join(fixture.joinCode(), registration),
                () -> joinService.join(fixture.joinCode(), registration)
        );
        List<Outcome<SessionJoinService.JoinAccessView>> outcomes = runConcurrently(claims);

        var successful = outcomes.stream().filter(Outcome::succeeded).toList();
        var failed = outcomes.stream().filter(outcome -> !outcome.succeeded()).toList();

        assertThat(successful).hasSize(1);
        assertThat(failed).hasSize(1);
        assertThat(failed.getFirst().error())
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessage("Este aluno já possui um dispositivo conectado. Peça ao professor para liberar o dispositivo antes de entrar novamente.");
        var access = successful.getFirst().value();
        assertThat(joinService.validateParticipantToken(fixture.sessionId(), access.token()).getId())
                .isEqualTo(access.participantId());

        joinService.markConnected(fixture.sessionId(), access.token());
        joinService.markDisconnected(fixture.sessionId(), access.token());
        assertThat(joinService.validateParticipantToken(fixture.sessionId(), access.token()).getId())
                .isEqualTo(access.participantId());

        joinService.releaseDevice(fixture.sessionId(), access.participantId());
        var replacement = joinService.join(fixture.joinCode(), registration);
        assertThat(replacement.token()).isNotEqualTo(access.token());
    }

    @Test
    void connectionCannotReopenFinishedSessionAndRepeatedAuthenticationPreservesJoinedAt() throws Exception {
        Fixture fixture = createFixture(1);
        var access = joinService.join(fixture.joinCode(), fixture.students().getFirst().registration());
        joinService.markConnected(fixture.sessionId(), access.token());
        var joinedAt = joinService.validateParticipantToken(fixture.sessionId(), access.token()).getJoinedAt();
        joinService.markConnected(fixture.sessionId(), access.token());
        assertThat(joinService.validateParticipantToken(fixture.sessionId(), access.token()).getJoinedAt()).isEqualTo(joinedAt);
        joinService.markDisconnected(fixture.sessionId(), access.token());

        CountDownLatch finishing = new CountDownLatch(1), release = new CountDownLatch(1);
        CountDownLatch reconnectStarted = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var ending = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(tx -> {
                sessionService.finish(fixture.sessionId());
                finishing.countDown();
                try {
                    if (!release.await(8, TimeUnit.SECONDS)) throw new IllegalStateException("fixture timeout");
                } catch (InterruptedException error) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(error);
                }
            }));
            try {
                assertThat(finishing.await(5, TimeUnit.SECONDS)).isTrue();
                var reconnect = pool.submit(() -> {
                    reconnectStarted.countDown();
                    try {
                        joinService.markConnected(fixture.sessionId(), access.token());
                        return false;
                    } catch (IllegalArgumentException rejected) {
                        return true;
                    }
                });
                assertThat(reconnectStarted.await(2, TimeUnit.SECONDS)).isTrue();
                release.countDown();
                ending.get(10, TimeUnit.SECONDS);
                assertThat(reconnect.get(10, TimeUnit.SECONDS)).isTrue();
                assertThat(jdbcTemplate.queryForObject("select connected from session_participants where id=?",
                        Boolean.class, access.participantId())).isFalse();
                assertThat(joinService.credentialCurrent(fixture.sessionId(), access.token())).isFalse();
            } finally { release.countDown(); }
        }
    }

    @Test
    void projectorCredentialTracksSessionRotationAndFinish() {
        Fixture fixture = createFixture(1);
        Fixture other = createFixture(1);
        assertThat(joinService.projectorCredentialCurrent(fixture.sessionId(), fixture.joinCode())).isTrue();
        assertThat(joinService.projectorCredentialCurrent(other.sessionId(), fixture.joinCode())).isFalse();
        var rotated = joinService.rotate(fixture.sessionId());
        assertThat(joinService.projectorCredentialCurrent(fixture.sessionId(), fixture.joinCode())).isFalse();
        assertThat(joinService.projectorCredentialCurrent(fixture.sessionId(), rotated.code())).isTrue();
        sessionService.finish(fixture.sessionId());
        assertThat(joinService.projectorCredentialCurrent(fixture.sessionId(), rotated.code())).isFalse();
    }

    @Test
    void keepsAtMostOneOpenBuzzerRoundWhenOpenRequestsRace() throws Exception {
        Fixture fixture = createFixture(1);

        var outcomes = runConcurrently(List.of(
                () -> buzzerService.open(fixture.sessionId()),
                () -> buzzerService.open(fixture.sessionId())
        ));
        Integer openRounds = jdbcTemplate.queryForObject(
                "select count(*) from buzzer_rounds where session_id = ? and status = 'OPEN'",
                Integer.class,
                fixture.sessionId()
        );

        assertThat(outcomes.stream().filter(Outcome::succeeded).count()).isGreaterThanOrEqualTo(1);
        assertThat(outcomes.stream()
                .map(Outcome::error)
                .filter(error -> error != null)
                .allMatch(DataIntegrityViolationException.class::isInstance)).isTrue();
        assertThat(openRounds).isEqualTo(1);
    }

    @Test
    void acceptsOnlyOnePressWhenTheSameParticipantClicksConcurrently() throws Exception {
        Fixture fixture = createFixture(1);
        String token = joinService.join(
                fixture.joinCode(),
                fixture.students().getFirst().registration()
        ).token();
        buzzerService.open(fixture.sessionId());

        var outcomes = runConcurrently(List.of(
                () -> buzzerService.press(fixture.sessionId(), token),
                () -> buzzerService.press(fixture.sessionId(), token)
        ));
        var state = buzzerService.state(fixture.sessionId());

        assertThat(outcomes).allMatch(Outcome::succeeded);
        assertThat(state.presses()).hasSize(1);
        assertThat(state.presses().getFirst().position()).isEqualTo(1);
    }

    @Test
    void assignsUniqueOfficialPositionsToConcurrentParticipants() throws Exception {
        Fixture fixture = createFixture(4);
        List<String> tokens = fixture.students().stream()
                .map(student -> joinService.join(fixture.joinCode(), student.registration()).token())
                .toList();
        buzzerService.open(fixture.sessionId());

        List<Callable<BuzzerService.BuzzerStateView>> presses = tokens.stream()
                .<Callable<BuzzerService.BuzzerStateView>>map(token ->
                        () -> buzzerService.press(fixture.sessionId(), token))
                .toList();
        var outcomes = runConcurrently(presses);
        var state = buzzerService.state(fixture.sessionId());

        assertThat(outcomes).allMatch(Outcome::succeeded);
        assertThat(state.presses()).hasSize(4);
        assertThat(state.presses())
                .extracting(BuzzerService.BuzzerPressView::position)
                .containsExactly(1, 2, 3, 4);
        assertThat(state.presses())
                .extracting(BuzzerService.BuzzerPressView::participantId)
                .doesNotHaveDuplicates();
    }

    @Test
    void liveInteractionsRequireCurrentCredentialAndKeepIdempotentAnswers() {
        Fixture fixture = createFixture(1);
        Fixture foreign = createFixture(1);
        var access = joinService.join(fixture.joinCode(), fixture.students().getFirst().registration());
        var outsider = joinService.join(foreign.joinCode(), foreign.students().getFirst().registration());
        var poll = pollService.create(fixture.sessionId(), new PollService.CreateCommand("Escolha", List.of("A", "B"), false));
        UUID option = poll.round().options().getFirst().id();
        wordCloudService.create(fixture.sessionId(), new WordCloudService.CreateCommand("Conceitos", false, 3));
        buzzerService.open(fixture.sessionId());

        assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), outsider.token(), option));
        assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), outsider.token(), List.of("Outro")));
        assertForbidden(() -> buzzerService.press(fixture.sessionId(), outsider.token()));
        // A valid token checked by the transport may be revoked before the service is called.
        assertThat(joinService.validateParticipantToken(fixture.sessionId(), access.token()).getId()).isEqualTo(access.participantId());
        joinService.releaseDevice(fixture.sessionId(), access.participantId());
        assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), access.token(), option));
        assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), access.token(), List.of("Outro")));
        assertForbidden(() -> buzzerService.press(fixture.sessionId(), access.token()));
        assertThat(pollService.state(fixture.sessionId()).round().totalVotes()).isZero();
        assertThat(wordCloudService.state(fixture.sessionId()).round().submissionCount()).isZero();
        assertThat(buzzerService.state(fixture.sessionId()).presses()).isEmpty();

        var replacement = joinService.join(fixture.joinCode(), fixture.students().getFirst().registration());
        for (int i = 0; i < 2; i++) {
            assertThat(pollService.voteAuthenticated(fixture.sessionId(), replacement.token(), option).selectedOptionId()).isEqualTo(option);
            assertThat(wordCloudService.submitAuthenticated(fixture.sessionId(), replacement.token(), List.of("Java")).submittedWords()).containsExactly("Java");
            assertThat(buzzerService.press(fixture.sessionId(), replacement.token()).presses()).hasSize(1);
        }
        assertThat(pollService.state(fixture.sessionId()).round().totalVotes()).isEqualTo(1);
        assertThat(wordCloudService.state(fixture.sessionId()).round().submissionCount()).isEqualTo(1);
        // The original credential is invalid even after a valid replacement is issued.
        assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), access.token(), option));
        assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), access.token(), List.of("Outro")));
        assertForbidden(() -> buzzerService.press(fixture.sessionId(), access.token()));
    }

    @Test
    void liveInteractionRejectsConcurrentMembershipUpdateWithoutRecordingResponse() throws Exception {
        Fixture fixture = createFixture(1);
        var access = joinService.join(fixture.joinCode(), fixture.students().getFirst().registration());
        var poll = pollService.create(fixture.sessionId(), new PollService.CreateCommand("Escolha", List.of("A", "B"), false));
        UUID option = poll.round().options().getFirst().id();
        wordCloudService.create(fixture.sessionId(), new WordCloudService.CreateCommand("Conceitos", false, 3));
        buzzerService.open(fixture.sessionId());
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService executor = Executors.newSingleThreadExecutor();
        try {
            var concurrent = executor.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
                jdbcTemplate.update("update enrollments set active=false where classroom_id=? and student_id=?",
                        fixture.classroomId(), fixture.students().getFirst().id());
                locked.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("fixture lock timeout");
                } catch (InterruptedException e) { Thread.currentThread().interrupt(); throw new IllegalStateException(e); }
            }));
            assertThat(locked.await(5, TimeUnit.SECONDS)).isTrue();
            assertConflict(() -> joinService.markConnected(fixture.sessionId(), access.token()));
            assertConflict(() -> pollService.voteAuthenticated(fixture.sessionId(), access.token(), option));
            assertConflict(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), access.token(), List.of("Java")));
            assertConflict(() -> buzzerService.press(fixture.sessionId(), access.token()));
            release.countDown();
            concurrent.get(10, TimeUnit.SECONDS);
            assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), access.token(), option));
            assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), access.token(), List.of("Java")));
            assertForbidden(() -> buzzerService.press(fixture.sessionId(), access.token()));
            assertThat(pollService.state(fixture.sessionId()).round().totalVotes()).isZero();
            assertThat(wordCloudService.state(fixture.sessionId()).round().submissionCount()).isZero();
            assertThat(buzzerService.state(fixture.sessionId()).presses()).isEmpty();
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    @Test
    void verifiedMemberCredentialFollowsItsOwnIdentityAndNeverFallsBackToLegacy() {
        Fixture fixture = createFixture(1);
        UUID studentId = fixture.students().getFirst().id();
        var legacy = joinService.join(fixture.joinCode(), fixture.students().getFirst().registration());
        UUID account = UUID.randomUUID(), identity = UUID.randomUUID();
        jdbcTemplate.update("insert into student_accounts(id,student_id,status) values (?,?,'ACTIVE')", account, studentId);
        jdbcTemplate.update("""
                insert into student_account_identities(id,account_id,method,issuer,subject,verified_at)
                values (?,?,'OIDC','https://issuer.example.test',?,now())
                """, identity, account, identity.toString());
        var poll = pollService.create(fixture.sessionId(), new PollService.CreateCommand("Escolha", List.of("A", "B"), false));
        UUID option = poll.round().options().getFirst().id();
        wordCloudService.create(fixture.sessionId(), new WordCloudService.CreateCommand("Conceitos", false, 3));
        buzzerService.open(fixture.sessionId());

        assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), legacy.token(), option));
        assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), legacy.token(), List.of("Legado")));
        assertForbidden(() -> buzzerService.press(fixture.sessionId(), legacy.token()));
        var member = joinService.issueMemberAccess(fixture.sessionId(), studentId, identity);
        assertThat(pollService.voteAuthenticated(fixture.sessionId(), member.token(), option).selectedOptionId()).isEqualTo(option);
        assertThat(wordCloudService.submitAuthenticated(fixture.sessionId(), member.token(), List.of("Membro")).submittedWords()).containsExactly("Membro");
        assertThat(buzzerService.press(fixture.sessionId(), member.token()).presses()).hasSize(1);

        jdbcTemplate.update("update student_account_identities set revoked_at=now() where id=?", identity);
        assertForbidden(() -> pollService.voteAuthenticated(fixture.sessionId(), member.token(), option));
        assertForbidden(() -> wordCloudService.submitAuthenticated(fixture.sessionId(), member.token(), List.of("Revogado")));
        assertForbidden(() -> buzzerService.press(fixture.sessionId(), member.token()));
        assertThat(pollService.state(fixture.sessionId()).round().totalVotes()).isEqualTo(1);
        assertThat(wordCloudService.state(fixture.sessionId()).round().submissionCount()).isEqualTo(1);
        assertThat(buzzerService.state(fixture.sessionId()).presses()).hasSize(1);
    }

    private static void assertForbidden(org.assertj.core.api.ThrowableAssert.ThrowingCallable action) {
        assertThatThrownBy(action).isInstanceOfSatisfying(ResponseStatusException.class,
                error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN));
    }

    private static void assertConflict(org.assertj.core.api.ThrowableAssert.ThrowingCallable action) {
        assertThatThrownBy(action).isInstanceOfSatisfying(ResponseStatusException.class,
                error -> assertThat(error.getStatusCode()).isEqualTo(HttpStatus.CONFLICT));
    }

    @Test
    void publishesRealtimeEventsOnlyAfterCommitAndDiscardsThemOnRollback() throws Exception {
        UUID sessionId = UUID.randomUUID();
        AtomicInteger committedMessages = new AtomicInteger();
        WebSocketSession committedSocket = recordingSocket(committedMessages);
        realtimeGateway.register(sessionId, committedSocket);

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            realtimeGateway.broadcastAfterCommit(sessionId, "TEST_COMMIT", java.util.Map.of("value", 1));
            assertThat(committedMessages).hasValue(0);
        });

        assertThat(committedMessages).hasValue(1);
        realtimeGateway.unregister(sessionId, committedSocket);

        AtomicInteger rolledBackMessages = new AtomicInteger();
        WebSocketSession rolledBackSocket = recordingSocket(rolledBackMessages);
        realtimeGateway.register(sessionId, rolledBackSocket);

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            realtimeGateway.broadcastAfterCommit(sessionId, "TEST_ROLLBACK", java.util.Map.of("value", 2));
            status.setRollbackOnly();
        });

        assertThat(rolledBackMessages).hasValue(0);
        realtimeGateway.unregister(sessionId, rolledBackSocket);
    }

    private WebSocketSession recordingSocket(AtomicInteger messages) throws Exception {
        WebSocketSession socket = mock(WebSocketSession.class);
        when(socket.isOpen()).thenReturn(true);
        doAnswer(invocation -> {
            messages.incrementAndGet();
            return null;
        }).when(socket).sendMessage(any(TextMessage.class));
        return socket;
    }

    private Fixture createFixture(int studentCount) {
        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classroomService.create("Turma realtime " + suffix, "R" + suffix);
        List<StudentService.StudentView> students = new ArrayList<>();
        for (int index = 1; index <= studentCount; index++) {
            var student = studentService.create(
                    suffix + index,
                    "Aluno " + index + " " + suffix,
                    "Aluno " + index
            );
            classroomService.enroll(classroom.id(), student.id());
            students.add(student);
        }
        Set<UUID> presentStudentIds = students.stream()
                .map(StudentService.StudentView::id)
                .collect(java.util.stream.Collectors.toSet());
        var session = sessionService.start(classroom.id(), "Aula realtime", presentStudentIds);
        String joinCode = joinService.ensureCode(session.id()).code();
        return new Fixture(classroom.id(), session.id(), joinCode, List.copyOf(students));
    }

    private <T> List<Outcome<T>> runConcurrently(List<Callable<T>> actions) throws Exception {
        ExecutorService executor = Executors.newFixedThreadPool(actions.size());
        CountDownLatch ready = new CountDownLatch(actions.size());
        CountDownLatch start = new CountDownLatch(1);
        try {
            List<Future<Outcome<T>>> futures = actions.stream()
                    .map(action -> executor.submit(() -> {
                        ready.countDown();
                        if (!start.await(5, TimeUnit.SECONDS)) {
                            return new Outcome<T>(null, new TimeoutException("As tarefas não iniciaram juntas."));
                        }
                        try {
                            return new Outcome<>(action.call(), null);
                        } catch (Throwable error) {
                            return new Outcome<T>(null, error);
                        }
                    }))
                    .toList();

            assertThat(ready.await(5, TimeUnit.SECONDS)).isTrue();
            start.countDown();

            List<Outcome<T>> outcomes = new ArrayList<>();
            for (Future<Outcome<T>> future : futures) {
                outcomes.add(future.get(20, TimeUnit.SECONDS));
            }
            return outcomes;
        } finally {
            executor.shutdownNow();
        }
    }

    private record Fixture(
            UUID classroomId,
            UUID sessionId,
            String joinCode,
            List<StudentService.StudentView> students
    ) {
    }

    private record Outcome<T>(T value, Throwable error) {
        boolean succeeded() {
            return error == null;
        }
    }
}
