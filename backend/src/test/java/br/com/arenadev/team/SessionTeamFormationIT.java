package br.com.arenadev.team;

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
