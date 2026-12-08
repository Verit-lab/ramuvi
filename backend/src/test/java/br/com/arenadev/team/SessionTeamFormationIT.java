package br.com.arenadev.team;

import br.com.arenadev.activity.*;
import br.com.arenadev.quiz.QuizService;
import br.com.arenadev.session.SessionParticipantRepository;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;
import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.dynamic.MechanicsService;
import br.com.arenadev.ranking.RankingMode;
import br.com.arenadev.ranking.SessionRankingService;
import br.com.arenadev.scoring.ScoreCategory;
import br.com.arenadev.scoring.ScoreEventService;
import br.com.arenadev.scoring.ScoreSource;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** ADR-0099 rev. 2: formar grupos com a flag ligada forma as equipes da aula. */
@SpringBootTest(properties = "app.session-teams.enabled=true")
class SessionTeamFormationIT {
    @DynamicPropertySource static void db(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SessionTeamFormationIT.class);
    }

    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired MechanicsService mechanics;
    @Autowired SessionTeamService teams;
    @Autowired ScoreEventService scores;
    @Autowired SessionRankingService ranking;
    @Autowired ApplicationContext context;
    @Autowired PlatformTransactionManager transactionManager;
    @Autowired JdbcTemplate jdbc;
    @Autowired ActivityService activities;
    @Autowired QuizService quiz;
    @Autowired SessionParticipantRepository participants;

    private record Fixture(UUID classroomId, UUID sessionId, List<UUID> studentIds) {}

    private Fixture fixture(int size) {
        String marker = UUID.randomUUID().toString().substring(0, 7).toUpperCase();
        var classroom = classrooms.create("Formacao " + marker, "FO" + marker);
        List<UUID> ids = new ArrayList<>();
        for (int index = 0; index < size; index++) {
            var student = students.create("FO" + index + "-" + marker, "Aluno " + index + " " + marker, null);
            classrooms.enroll(classroom.id(), student.id());
            ids.add(student.id());
        }
        var session = sessions.start(classroom.id(), "Aula em equipes", new LinkedHashSet<>(ids));
        return new Fixture(classroom.id(), session.id(), ids);
    }

    @Test
    void balancedGroupsBecomeNamedTeamsWithDistinctIdentityAndEveryoneAssigned() {
        var fx = fixture(6);
        mechanics.organizeGroups(fx.sessionId(), 3);

        var formed = teams.list(fx.sessionId());
        assertThat(formed).extracting(SessionTeamService.TeamView::name).containsExactly("Equipe 1", "Equipe 2");
        assertThat(formed.stream().map(team -> team.colorKey() + team.shapeKey()).distinct()).hasSize(2);
        assertThat(formed.get(0).colorKey()).isNotEqualTo(formed.get(1).colorKey());
        assertThat(formed.get(0).shapeKey()).isNotEqualTo(formed.get(1).shapeKey());
        assertThat(formed.stream().flatMap(team -> team.studentIds().stream()))
                .containsExactlyInAnyOrderElementsOf(fx.studentIds());
        assertThat(context.getBeanNamesForType(SessionTeamController.class)).hasSize(1);
    }

    @Test
    void reorganizingKeepsRenamedTeamsByPositionAndArchivesTheRest() {
        var fx = fixture(6);
        mechanics.organizeGroups(fx.sessionId(), 2);
        var first = teams.list(fx.sessionId());
        assertThat(first).hasSize(3);
        teams.update(fx.sessionId(), first.get(0).id(), "Os Cometas", null, null);

        mechanics.setGroups(fx.sessionId(), List.of(fx.studentIds().subList(0, 3), fx.studentIds().subList(3, 6)));

        var second = teams.list(fx.sessionId());
        assertThat(second).extracting(SessionTeamService.TeamView::name).containsExactly("Os Cometas", "Equipe 2");
        assertThat(second.get(0).studentIds()).containsExactlyInAnyOrderElementsOf(fx.studentIds().subList(0, 3));
    }

    @Test
    void individualGroupsLeaveTheLessonWithoutTeams() {
        var fx = fixture(4);
        mechanics.organizeGroups(fx.sessionId(), 2);
        assertThat(teams.list(fx.sessionId())).hasSize(2);

        mechanics.organizeGroups(fx.sessionId(), 1);
        assertThat(teams.list(fx.sessionId())).isEmpty();
        mechanics.organizeGroups(fx.sessionId(), 2);
        assertThat(teams.list(fx.sessionId())).hasSize(2);
        mechanics.setGroups(fx.sessionId(), fx.studentIds().stream().map(List::of).toList());
        assertThat(teams.list(fx.sessionId())).isEmpty();
        mechanics.organizeGroups(fx.sessionId(), 2);
        mechanics.setGroups(fx.sessionId(), List.of(fx.studentIds()));
        assertThat(teams.list(fx.sessionId())).isEmpty();
    }

    @Test
    void renameAndIdentityRejectDuplicatesInTheSameLesson() {
        var fx = fixture(4);
        mechanics.organizeGroups(fx.sessionId(), 2);
        var formed = teams.list(fx.sessionId());

        assertThatThrownBy(() -> teams.update(fx.sessionId(), formed.get(1).id(), "equipe 1", null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> teams.update(fx.sessionId(), formed.get(1).id(), null,
                formed.get(0).colorKey(), formed.get(0).shapeKey()))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> teams.update(fx.sessionId(), formed.get(1).id(), null, "#00ff00", null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void individualOptInUsesGenericIdentifiersAndAtMostFiveRows() {
        var fx = fixture(6);
        for (UUID student : fx.studentIds()) {
            scores.create(new ScoreEventService.CreateScoreEvent(fx.classroomId(), student, fx.sessionId(),
                    10, ScoreCategory.BONUS, "Participação", ScoreSource.ARENA, null, null, UUID.randomUUID()));
        }
        ranking.updatePresentation(fx.sessionId(),
                new SessionRankingService.PresentationCommand(true, false, br.com.arenadev.ranking.RankingLimit.ALL, RankingMode.INDIVIDUAL));
        var publicView = ranking.publicState(fx.sessionId());
        assertThat(publicView.visible()).isTrue();
        assertThat(publicView.entries()).extracting(SessionRankingService.PublicRankingEntryView::displayName)
                .containsExactly("Participante 1","Participante 2","Participante 3","Participante 4","Participante 5");
        assertThat(publicView.teams()).isEmpty();
        assertThat(ranking.state(fx.sessionId()).entries()).hasSize(6);
        ranking.updatePresentation(fx.sessionId(), new SessionRankingService.PresentationCommand(false,null,null,RankingMode.OFF));
        assertThat(ranking.publicState(fx.sessionId()).visible()).isFalse();
        assertThat(ranking.publicState(fx.sessionId()).entries()).isEmpty();
    }

    @Test
    void privateOwnTeamFollowsMembershipAndLedgerWithoutDisclosingOtherTeams() {
        var fx = fixture(4);
        var ids = fx.studentIds();
        UUID participant = participants.findBySessionIdAndStudentId(fx.sessionId(), ids.getFirst()).orElseThrow().getId();
        UUID other = participants.findBySessionIdAndStudentId(fx.sessionId(), ids.getLast()).orElseThrow().getId();
        assertThat(ranking.ownTeam(fx.sessionId(), participant).team()).isNull();
        mechanics.setGroups(fx.sessionId(), List.of(ids.subList(0, 2), ids.subList(2, 4)));
        var formed = teams.list(fx.sessionId());
        teams.update(fx.sessionId(), formed.getFirst().id(), "Orion", "violeta", "estrela");
        var original = scores.create(new ScoreEventService.CreateScoreEvent(fx.classroomId(), ids.getFirst(),
                fx.sessionId(), 15, ScoreCategory.BONUS, "Participação", ScoreSource.ARENA, null, null, UUID.randomUUID()));
        scores.create(new ScoreEventService.CreateScoreEvent(fx.classroomId(), ids.getLast(),
                fx.sessionId(), 30, ScoreCategory.BONUS, "Participação", ScoreSource.ARENA, null, null, UUID.randomUUID()));
        var own = ranking.ownTeam(fx.sessionId(), participant);
        assertThat(own.team()).isEqualTo(new SessionRankingService.OwnTeamView("Orion","violeta","estrela",15));
        assertThat(ranking.ownTeam(fx.sessionId(), other).team().score()).isEqualTo(30);
        var json = tools.jackson.databind.json.JsonMapper.builder().build().writeValueAsString(own);
        assertThat(json).doesNotContain("studentIds", "participantId", "teamId", "memberCount", "position", "Equipe 2");
        var foreign = fixture(4);
        assertThat(ranking.ownTeam(foreign.sessionId(), participant).team()).isNull();
        assertThat(ranking.ownTeam(fx.sessionId(), UUID.randomUUID()).team()).isNull();

        // Membership changes, historical scores do not. Reversals still affect the original team.
        mechanics.setGroups(fx.sessionId(), List.of(ids.subList(2, 4), ids.subList(0, 2)));
        assertThat(ranking.ownTeam(fx.sessionId(), participant).team().score()).isEqualTo(30);
        scores.reverse(original.id());
        assertThat(ranking.ownTeam(fx.sessionId(), other).team().score()).isZero();
        mechanics.organizeGroups(fx.sessionId(), 1);
        assertThat(ranking.ownTeam(fx.sessionId(), participant).team()).isNull();
        mechanics.organizeGroups(fx.sessionId(), 2);
        sessions.finish(fx.sessionId());
        assertThat(ranking.ownTeam(fx.sessionId(), participant).team()).isNull();
    }

    @Test
    void teamScoreboardProjectsFormedTeamsWithoutMembers() {
        var fx = fixture(4);
        mechanics.organizeGroups(fx.sessionId(), 2);
        var formed = teams.list(fx.sessionId());
        UUID scorer = formed.get(1).studentIds().getFirst();
        scores.create(new ScoreEventService.CreateScoreEvent(fx.classroomId(), scorer, fx.sessionId(),
                15, ScoreCategory.BONUS, "Participação", ScoreSource.ARENA, null, null, UUID.randomUUID()));
        ranking.updatePresentation(fx.sessionId(),
                new SessionRankingService.PresentationCommand(true, null, null, RankingMode.TEAMS));

        var projector = ranking.publicState(fx.sessionId());

        assertThat(projector.mode()).isEqualTo(RankingMode.TEAMS);
        assertThat(projector.entries()).isEmpty();
        assertThat(projector.teams()).singleElement()
                .satisfies(team -> {
                    assertThat(team.name()).isEqualTo(formed.get(1).name());
                    assertThat(team.score()).isEqualTo(15);
                    assertThat(team.position()).isEqualTo(1);
                });
    }

    @Test
    void simultaneousRenamesSerializeAndOnlyOneCanClaimTheSameName() throws Exception {
        var fx = fixture(4);
        mechanics.organizeGroups(fx.sessionId(), 2);
        var formed = teams.list(fx.sessionId());
        var start = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var attempts = formed.stream().map(team -> pool.submit(() -> {
                start.await();
                try {
                    teams.update(fx.sessionId(), team.id(), "Nome compartilhado", null, null);
                    return true;
                } catch (IllegalArgumentException duplicate) {
                    assertThat(duplicate.getMessage()).contains("Já existe");
                    return false;
                }
            })).toList();
            start.countDown();
            assertThat(List.of(attempts.get(0).get(15, TimeUnit.SECONDS),
                    attempts.get(1).get(15, TimeUnit.SECONDS))).containsExactlyInAnyOrder(true, false);
        }
        assertThat(teams.list(fx.sessionId()).stream().filter(team -> team.name().equals("Nome compartilhado"))).hasSize(1);
    }

    @Test
    void batchWaitsForReformationAndSnapshotsOnlyTheCommittedTeams() throws Exception {
        var fx = fixture(4);
        var ids = fx.studentIds();
        mechanics.setGroups(fx.sessionId(), List.of(ids.subList(0, 2), ids.subList(2, 4)));
        UUID former = teams.list(fx.sessionId()).getFirst().id();
        UUID next = teams.list(fx.sessionId()).getLast().id();
        var before = scores.create(new ScoreEventService.CreateScoreEvent(fx.classroomId(), ids.getFirst(),
                fx.sessionId(), 7, ScoreCategory.BONUS, "Antes", ScoreSource.ARENA, null, null));
        var formed = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var entered = new CountDownLatch(1);
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var formation = pool.submit(() -> new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
                mechanics.setGroups(fx.sessionId(), List.of(ids.subList(2, 4), ids.subList(0, 2)));
                formed.countDown();
                try {
                    if (!release.await(10, TimeUnit.SECONDS)) throw new IllegalStateException("test timeout");
                } catch (InterruptedException ex) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException(ex);
                }
            }));
            try {
                assertThat(formed.await(10, TimeUnit.SECONDS)).isTrue();
                var batch = pool.submit(() -> {
                    entered.countDown();
                    return scores.createBatch(ids.subList(0, 2).stream().map(id ->
                            new ScoreEventService.CreateScoreEvent(fx.classroomId(), id, fx.sessionId(),
                                    5, ScoreCategory.BONUS, "Lote", ScoreSource.ARENA, null, null, UUID.randomUUID())).toList());
                });
                assertThat(entered.await(10, TimeUnit.SECONDS)).isTrue();
                assertThatThrownBy(() -> batch.get(200, TimeUnit.MILLISECONDS))
                        .isInstanceOf(java.util.concurrent.TimeoutException.class);
                release.countDown();
                formation.get(15, TimeUnit.SECONDS);
                var awarded = batch.get(15, TimeUnit.SECONDS);
                assertThat(awarded).hasSize(2).allSatisfy(event ->
                        assertThat(jdbc.queryForObject("select team_id from score_events where id = ?", UUID.class, event.id()))
                                .isEqualTo(next));
            } finally { release.countDown(); }
        }
        assertThat(jdbc.queryForObject("select team_id from score_events where id = ?", UUID.class, before.id()))
                .isEqualTo(former);
        var reversal = scores.reverse(before.id());
        assertThat(jdbc.queryForObject("select team_id from score_events where id = ?", UUID.class, reversal.id()))
                .isEqualTo(former);
    }

    @Test
    void quizEvaluationAndFinishUseTheSameLockOrder() throws Exception {
        var fx = fixture(4);
        mechanics.setGroups(fx.sessionId(), List.of(fx.studentIds().subList(0, 2), fx.studentIds().subList(2, 4)));
        var activity = activities.create(new ActivityService.ActivityInput(fx.classroomId(), "Quiz Teams", null,
                100, 0, new ActivityService.ResourceInput(ActivityResourceKind.INTERNAL, null, null),
                List.of(new ActivityService.QuestionInput(null, QuestionType.TRUE_FALSE, "Verdadeiro?",
                        QuestionDifficulty.EASY, 5, null, true, null, null, null, null, null, null))));
        var round = quiz.prepare(fx.sessionId(), UUID.fromString(activity.questions().getFirst().id())).round().id();
        quiz.open(fx.sessionId(), round);
        for (var participant : participants.findBySessionIdOrderByStudentNameAsc(fx.sessionId())) {
            quiz.answer(fx.sessionId(), round, participant.getId(), true);
        }
        var start = new CountDownLatch(1);
        boolean evaluated;
        try (var pool = Executors.newVirtualThreadPerTaskExecutor()) {
            var evaluation = pool.submit(() -> {
                start.await();
                try { quiz.lock(fx.sessionId(), round); return true; }
                catch (IllegalArgumentException ex) {
                    assertThat(ex.getMessage()).contains("Sessão não está ativa");
                    return false;
                }
            });
            var finish = pool.submit(() -> { start.await(); return sessions.finish(fx.sessionId()); });
            start.countDown();
            evaluated = evaluation.get(15, TimeUnit.SECONDS);
            finish.get(15, TimeUnit.SECONDS);
        }
        var ledger = jdbc.queryForList("select team_id from score_events where session_id=? and source='QUIZ'", UUID.class, fx.sessionId());
        assertThat(ledger).hasSize(evaluated ? 4 : 0).doesNotContainNull();
    }

    @Test
    void finishedLessonTeamsCannotBeEdited() {
        var fx = fixture(4);
        mechanics.organizeGroups(fx.sessionId(), 2);
        var formed = teams.list(fx.sessionId());
        sessions.finish(fx.sessionId());

        assertThatThrownBy(() -> teams.update(fx.sessionId(), formed.get(0).id(), "Nova", null, null))
                .isInstanceOf(IllegalArgumentException.class);
        assertThat(Set.copyOf(teams.list(fx.sessionId()))).hasSize(2);
    }
}
