package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.session.SessionParticipant;
import br.com.arenadev.session.SessionParticipantRepository;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.wordcloud.WordCloudService;
import br.com.arenadev.wordcloud.WordCloudStatus;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.time.Instant;
import java.time.Duration;
import java.util.List;
import br.com.arenadev.session.SessionStatus;
import br.com.arenadev.session.LiveSessionExpirySweep;
import br.com.arenadev.sessionevent.SessionEventActor;
import br.com.arenadev.sessionevent.SessionEventType;
import br.com.arenadev.sessionevent.SessionEventService;
import org.springframework.jdbc.core.JdbcTemplate;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest
class WordCloudIT {
    @DynamicPropertySource
    static void databaseProperties(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, WordCloudIT.class);
    }

    @Autowired
    private ClassroomService classroomService;

    @Autowired
    private StudentService studentService;

    @Autowired
    private SessionService sessionService;

    @Autowired
    private SessionParticipantRepository participantRepository;

    @Autowired
    private WordCloudService wordCloudService;

    @Autowired
    private SessionEventService events;

    @Autowired
    private JdbcTemplate jdbc;

    @Autowired
    private LiveSessionExpirySweep expirySweep;

    @Test
    void spellingAliasesGroupHistoricalAndNewResponsesWithoutChangingRawText() {
        Scenario scenario = scenario(2);
        var first = scenario.participants().get(0).getId();
        var second = scenario.participants().get(1).getId();
        var round = wordCloudService.create(scenario.sessionId(),
                new WordCloudService.CreateCommand("Riscos da internet", true, 5)).round();
        wordCloudService.submit(scenario.sessionId(), first,
                List.of("Deap fake", "Cyber bullying", "Golpes e phishing"));
        // Simulate a previously persisted legacy normalization, without changing raw text.
        jdbc.update("update word_cloud_submissions set normalized_text = ? where round_id = ? and raw_text = ?",
                "deap fake", round.id(), "Deap fake");
        var duplicate = wordCloudService.submit(scenario.sessionId(), first, List.of("deepfake"));
        assertThat(duplicate.submittedWords()).containsExactly("Deap fake", "Cyber bullying", "Golpes e phishing");
        wordCloudService.submit(scenario.sessionId(), second,
                List.of("deepfake", "Cyberbullying", "Golpes", "Phishing", "deepfake e fraude"));
        var state = wordCloudService.state(scenario.sessionId()).round();
        assertThat(state.participantCount()).isEqualTo(2);
        assertThat(state.submissionCount()).isEqualTo(8);
        assertThat(state.terms()).anySatisfy(term -> {
            assertThat(term.normalizedText()).isEqualTo("deepfake");
            assertThat(term.text()).isEqualTo("Deepfake");
            assertThat(term.count()).isEqualTo(2);
        });
        assertThat(state.terms()).extracting(WordCloudService.TermView::normalizedText)
                .contains("cyberbullying", "golpes", "phishing", "golpes e phishing", "deepfake e fraude");
        assertThat(wordCloudService.participantState(scenario.sessionId(), first).submittedWords())
                .containsExactly("Deap fake", "Cyber bullying", "Golpes e phishing");
    }

    @Test
    void sweepFindsForgottenSessionWithoutClosingRecentSessions() {
        Scenario forgotten = scenario(1);
        Scenario recent = scenario(1);
        jdbc.update("update class_sessions set started_at = ? where id = ?",
                java.sql.Timestamp.from(Instant.now().minus(Duration.ofHours(53))), forgotten.sessionId());
        expirySweep.sweep();
        assertThat(sessionService.get(forgotten.sessionId()).status()).isEqualTo(SessionStatus.FINISHED);
        assertThat(sessionService.get(recent.sessionId()).status()).isEqualTo(SessionStatus.ACTIVE);
        assertThat(events.listBySession(forgotten.sessionId()))
                .filteredOn(e -> e.eventType() == SessionEventType.SESSION_FINISHED)
                .singleElement().satisfies(event -> assertThat(event.actor()).isEqualTo(SessionEventActor.SYSTEM));
    }

    @Test
    void expiresAtFourHoursUsingNormalCleanupAndRecordsSystemEventOnlyOnce() {
        Scenario scenario = scenario(1);
        UUID sessionId = scenario.sessionId();
        var session = sessionService.get(sessionId);
        var participant = scenario.participants().getFirst().getId();
        wordCloudService.create(sessionId, new WordCloudService.CreateCommand("Aula", false, 5));
        wordCloudService.submit(sessionId, participant, List.of("Java", "API"));
        Instant deadline = session.startedAt().plus(Duration.ofHours(4));
        assertThat(sessionService.expireIfDue(sessionId, deadline.minusMillis(1))).isFalse();
        assertThat(sessionService.get(sessionId).status()).isEqualTo(SessionStatus.ACTIVE);
        assertThat(sessionService.expireIfDue(sessionId, deadline)).isTrue();
        assertThat(sessionService.expireIfDue(sessionId, deadline.plusSeconds(1))).isFalse();
        assertThat(sessionService.get(sessionId).status()).isEqualTo(SessionStatus.FINISHED);
        assertThat(wordCloudService.state(sessionId).round().status()).isEqualTo(WordCloudStatus.CLOSED);
        assertThat(wordCloudService.state(sessionId).round().submissionCount()).isEqualTo(2);
        assertThat(events.listBySession(sessionId)).filteredOn(e -> e.eventType() == SessionEventType.SESSION_FINISHED)
                .singleElement().satisfies(event -> assertThat(event.actor()).isEqualTo(SessionEventActor.SYSTEM));
        assertThatThrownBy(() -> wordCloudService.submit(sessionId, participant, List.of("Outro")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void collectsHiddenAnswersThenRevealsNormalizedFrequency() {
        Scenario scenario = scenario(1);
        UUID participantId = scenario.participants().getFirst().getId();

        WordCloudService.StateView created = wordCloudService.create(
                scenario.sessionId(),
                new WordCloudService.CreateCommand(
                        "Qual conceito resume a aula?",
                        false,
                        3
                )
        );

        assertThat(created.round().status()).isEqualTo(WordCloudStatus.COLLECTING);
        assertThat(created.round().terms()).isEmpty();

        WordCloudService.ParticipantStateView participantState =
                wordCloudService.submit(
                        scenario.sessionId(),
                        participantId,
                        List.of("Java", "java!", "Programação")
                );

        assertThat(participantState.submittedWords())
                .containsExactly("Java", "Programação");
        assertThat(participantState.remainingWords()).isEqualTo(1);

        WordCloudService.StateView hidden = wordCloudService.state(scenario.sessionId());
        assertThat(hidden.round().participantCount()).isEqualTo(1);
        assertThat(hidden.round().submissionCount()).isEqualTo(2);
        assertThat(hidden.round().terms()).isEmpty();

        WordCloudService.StateView revealed = wordCloudService.reveal(
                scenario.sessionId(),
                created.round().id()
        );

        assertThat(revealed.round().status()).isEqualTo(WordCloudStatus.REVEALED);
        assertThat(revealed.round().terms())
                .extracting(WordCloudService.TermView::normalizedText)
                .containsExactly("java", "programacao");
    }

    @Test
    void mergesEquivalentWordsAcrossParticipantsInLiveMode() {
        Scenario scenario = scenario(2);

        WordCloudService.StateView created = wordCloudService.create(
                scenario.sessionId(),
                new WordCloudService.CreateCommand(
                        "Uma palavra sobre desenvolvimento de software",
                        true,
                        1
                )
        );

        wordCloudService.submit(
                scenario.sessionId(),
                scenario.participants().get(0).getId(),
                List.of("Programação")
        );
        wordCloudService.submit(
                scenario.sessionId(),
                scenario.participants().get(1).getId(),
                List.of("programacao!")
        );

        WordCloudService.StateView state = wordCloudService.state(scenario.sessionId());
        assertThat(state.round().id()).isEqualTo(created.round().id());
        assertThat(state.round().participantCount()).isEqualTo(2);
        assertThat(state.round().submissionCount()).isEqualTo(2);
        assertThat(state.round().terms()).hasSize(1);
        assertThat(state.round().terms().getFirst().normalizedText()).isEqualTo("programacao");
        assertThat(state.round().terms().getFirst().count()).isEqualTo(2);
    }

    @Test
    void enforcesParticipantWordLimitAndOnlyOneOpenRound() {
        Scenario scenario = scenario(1);
        UUID participantId = scenario.participants().getFirst().getId();

        wordCloudService.create(
                scenario.sessionId(),
                new WordCloudService.CreateCommand("Defina API", false, 2)
        );

        wordCloudService.submit(
                scenario.sessionId(),
                participantId,
                List.of("interface", "contrato")
        );

        assertThatThrownBy(() -> wordCloudService.submit(
                scenario.sessionId(),
                participantId,
                List.of("integração")
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("no máximo 2");

        assertThatThrownBy(() -> wordCloudService.create(
                scenario.sessionId(),
                new WordCloudService.CreateCommand("Outra rodada", true, 1)
        ))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("Já existe uma rodada");
    }

    @Test
    void acceptsSixAndTenSlotsPreservingOldRoundsAndRejectsOverflowAtomically() {
        Scenario scenario = scenario(1);
        UUID participant = scenario.participants().getFirst().getId();
        UUID session = scenario.sessionId();
        for (int invalid : List.of(0, 11)) {
            assertThatThrownBy(() -> wordCloudService.create(session,
                    new WordCloudService.CreateCommand("Limite", false, invalid)))
                    .hasMessageContaining("entre 1 e 10");
        }
        for (int limit : List.of(1, 5, 6, 10)) {
            var round = wordCloudService.create(session,
                    new WordCloudService.CreateCommand("Capacidade " + limit, true, limit)).round();
            var terms = java.util.stream.IntStream.rangeClosed(1, limit)
                    .mapToObj(i -> "Termo " + i).toList();
            if (limit == 10) {
                assertThatThrownBy(() -> wordCloudService.submit(session, participant,
                        java.util.Collections.nCopies(11, "Repetida")))
                        .hasMessageContaining("por lote");
            }
            var state = wordCloudService.submit(session, participant, terms);
            assertThat(state.submittedWords()).containsExactlyElementsOf(terms);
            assertThat(state.remainingWords()).isZero();
            assertThat(wordCloudService.submit(session, participant, List.of("Termo 1")).remainingWords()).isZero();
            assertThatThrownBy(() -> wordCloudService.submit(session, participant, List.of("Excedente")))
                    .hasMessageContaining("no máximo " + limit);
            assertThat(wordCloudService.state(session).round().submissionCount()).isEqualTo(limit);
            wordCloudService.close(session, round.id());
        }
        assertThat(jdbc.queryForList("select max_words_per_participant from word_cloud_rounds where session_id=?",
                Integer.class, session)).containsExactlyInAnyOrder(1, 5, 6, 10);
    }

    @Test
    void closesOpenRoundWhenClassSessionFinishes() {
        Scenario scenario = scenario(1);

        wordCloudService.create(
                scenario.sessionId(),
                new WordCloudService.CreateCommand("Fechamento", true, 1)
        );

        sessionService.finish(scenario.sessionId());

        WordCloudService.StateView state = wordCloudService.state(scenario.sessionId());
        assertThat(state.round().status()).isEqualTo(WordCloudStatus.CLOSED);
        assertThat(state.round().closedAt()).isNotNull();
    }

    private Scenario scenario(int studentCount) {
        String suffix = UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        var classroom = classroomService.create(
                "Turma Nuvem " + suffix,
                "WC" + suffix
        );

        java.util.ArrayList<UUID> studentIds = new java.util.ArrayList<>();
        for (int index = 1; index <= studentCount; index++) {
            var student = studentService.create(
                    "WC-" + suffix + "-" + index,
                    "Aluno Nuvem " + index + " " + suffix,
                    null
            );
            classroomService.enroll(classroom.id(), student.id());
            studentIds.add(student.id());
        }

        var session = sessionService.start(
                classroom.id(),
                "Aula Nuvem",
                Set.copyOf(studentIds)
        );

        List<SessionParticipant> participants =
                participantRepository.findBySessionIdOrderByStudentNameAsc(
                        session.id()
                );

        return new Scenario(session.id(), participants);
    }

    private record Scenario(
            UUID sessionId,
            List<SessionParticipant> participants
    ) {
    }
}
