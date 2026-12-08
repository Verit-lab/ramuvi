package br.com.arenadev.ranking;

import br.com.arenadev.classroom.Classroom;
import br.com.arenadev.classroom.Student;
import br.com.arenadev.dynamic.DynamicType;
import br.com.arenadev.dynamic.SessionDynamic;
import br.com.arenadev.dynamic.SessionDynamicRepository;
import br.com.arenadev.identity.DisplayNameService;
import br.com.arenadev.realtime.SessionRealtimeGateway;
import br.com.arenadev.scoring.ScoreEvent;
import br.com.arenadev.scoring.ScoreEventRepository;
import br.com.arenadev.session.ClassSession;
import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.SessionParticipantRepository;
import br.com.arenadev.session.SessionStatus;
import br.com.arenadev.team.SessionTeam;
import br.com.arenadev.team.SessionTeamMember;
import br.com.arenadev.team.SessionTeamMemberRepository;
import br.com.arenadev.team.SessionTeamRepository;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

/** ADR-0099: modo do placar, placar por equipe e compatibilidade com a flag desligada. */
class SessionRankingTeamsTest {
    private final JsonMapper json = JsonMapper.builder().build();

    @Test
    void flagOffKeepsThePayloadWithoutModeOrTeamsAndRejectsTeamsMode() {
        Fixture fx = new Fixture(false);
        fx.stored(null);

        String teacher = json.writeValueAsString(fx.service.state(fx.sessionId));
        String projector = json.writeValueAsString(fx.service.publicState(fx.sessionId));

        assertThat(teacher).doesNotContain("\"mode\"").doesNotContain("\"teams\"");
        assertThat(projector).doesNotContain("\"mode\"").doesNotContain("\"teams\"");
        assertThatThrownBy(() -> fx.service.updatePresentation(fx.sessionId,
                new SessionRankingService.PresentationCommand(null, null, null, RankingMode.TEAMS)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void rollbackHidesIndividualRankingUntilExplicitlyProjectedAgain() {
        for (boolean anonymized : List.of(false, true)) {
            Fixture fx = new Fixture(false);
            fx.stored("{\"visible\":true,\"anonymized\":" + anonymized
                    + ",\"limit\":\"ALL\",\"mode\":\"TEAMS\"}");

            var projector = fx.service.publicState(fx.sessionId);
            var teacher = fx.service.state(fx.sessionId);

            assertThat(projector.visible()).isFalse();
            assertThat(projector.entries()).isEmpty();
            assertThat(projector.anonymized()).isTrue();
            assertThat(projector.limit()).isEqualTo(RankingLimit.TOP_5);
            assertThat(projector.mode()).isNull();
            assertThat(projector.teams()).isNull();
            assertThat(teacher.presentation().visible()).isFalse();
            assertThat(teacher.presentation().anonymized()).isTrue();
            assertThat(teacher.presentation().limit()).isEqualTo(RankingLimit.TOP_5);
        }
    }

    @Test
    void legacyJsonWithoutModeIsIndividualAndNewSessionsDefaultToHiddenTeams() {
        Fixture legacy = new Fixture(true);
        legacy.stored("{\"visible\":false,\"anonymized\":true,\"limit\":\"ALL\"}");
        assertThat(legacy.service.state(legacy.sessionId).presentation().mode()).isEqualTo(RankingMode.INDIVIDUAL);

        Fixture fresh = new Fixture(true);
        fresh.stored(null);
        var presentation = fresh.service.state(fresh.sessionId).presentation();
        assertThat(presentation.mode()).isEqualTo(RankingMode.TEAMS);
        assertThat(presentation.visible()).isFalse();
    }

    @Test
    void legacyUnsafeIndividualConsentIsHiddenWithTeamsEnabled() {
        for (String stored : List.of(
                "{\"visible\":true,\"anonymized\":false,\"limit\":\"TOP_5\"}",
                "{\"visible\":true,\"anonymized\":true,\"limit\":\"ALL\"}")) {
            Fixture fx = new Fixture(true);
            fx.stored(stored);
            var p = fx.service.state(fx.sessionId).presentation();
            assertThat(p.visible()).isFalse();
            assertThat(p.anonymized()).isTrue();
            assertThat(p.limit()).isEqualTo(RankingLimit.TOP_5);
            assertThat(fx.service.publicState(fx.sessionId).entries()).isEmpty();
        }
    }

    @Test
    void collectiveModeShowsEveryEligibleScoredTeamAndHidesAnEmptyBoard() {
        Fixture fx = new Fixture(true);
        fx.stored("{\"visible\":true,\"anonymized\":true,\"limit\":\"TOP_5\",\"mode\":\"TEAMS\"}");
        assertThat(fx.service.publicState(fx.sessionId).visible()).isFalse();
        Map<SessionTeam,Integer> points = new java.util.HashMap<>();
        for (int i=0; i<12; i++) {
            SessionTeam team = fx.team("Equipe "+i, "petroleo", "circulo");
            fx.members(team, 2);
            points.put(team, i+1);
        }
        fx.events(points);
        var view = fx.service.publicState(fx.sessionId);
        assertThat(view.visible()).isTrue();
        assertThat(view.limit()).isEqualTo(RankingLimit.ALL);
        assertThat(view.teams()).hasSize(12);
        assertThat(view.entries()).isEmpty();
    }

    @Test
    void projectedTeamsHideMembersAndSkipTeamsWithFewerThanTwoMembers() {
        Fixture fx = new Fixture(true);
        fx.stored("{\"visible\":true,\"anonymized\":false,\"limit\":\"ALL\",\"mode\":\"TEAMS\"}");
        SessionTeam alpha = fx.team("Equipe 1", "petroleo", "circulo");
        SessionTeam beta = fx.team("Equipe 2", "ouro", "quadrado");
        SessionTeam solo = fx.team("Equipe 3", "coral", "triangulo");
        fx.members(alpha, 2);
        fx.members(beta, 3);
        fx.members(solo, 1);
        fx.events(Map.of(alpha, 30, beta, 50, solo, 90));

        var projector = fx.service.publicState(fx.sessionId);
        String payload = json.writeValueAsString(projector);

        assertThat(projector.mode()).isEqualTo(RankingMode.TEAMS);
        assertThat(projector.entries()).isEmpty();
        assertThat(projector.teams())
                .extracting(SessionRankingService.PublicTeamEntryView::name,
                        SessionRankingService.PublicTeamEntryView::score,
                        SessionRankingService.PublicTeamEntryView::position,
                        SessionRankingService.PublicTeamEntryView::shapeKey)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("Equipe 2", 50, 1, "quadrado"),
                        org.assertj.core.groups.Tuple.tuple("Equipe 1", 30, 2, "circulo"));
        assertThat(payload).doesNotContain("Aluno").doesNotContain("memberCount").doesNotContain("teamId");

        var teacher = fx.service.state(fx.sessionId);
        assertThat(teacher.teams()).extracting(SessionRankingService.TeamEntryView::name,
                        SessionRankingService.TeamEntryView::projectable)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple("Equipe 3", false),
                        org.assertj.core.groups.Tuple.tuple("Equipe 2", true),
                        org.assertj.core.groups.Tuple.tuple("Equipe 1", true));
    }

    @Test
    void changingModeRequiresExplicitProjectionAndIndividualModeIsAnonymousTopFive() {
        Fixture fx = new Fixture(true);
        fx.stored("{\"visible\":true,\"anonymized\":false,\"limit\":\"ALL\",\"mode\":\"TEAMS\"}");
        var hidden = fx.service.updatePresentation(fx.sessionId,
                new SessionRankingService.PresentationCommand(null, false, RankingLimit.ALL, RankingMode.INDIVIDUAL));
        assertThat(hidden.presentation().visible()).isFalse();
        assertThat(hidden.presentation().anonymized()).isTrue();
        assertThat(hidden.presentation().limit()).isEqualTo(RankingLimit.TOP_5);
        var explicit = fx.service.updatePresentation(fx.sessionId,
                new SessionRankingService.PresentationCommand(true, false, RankingLimit.ALL, RankingMode.INDIVIDUAL));
        assertThat(explicit.presentation().visible()).isTrue();
        assertThat(explicit.presentation().anonymized()).isTrue();
        assertThat(explicit.presentation().limit()).isEqualTo(RankingLimit.TOP_5);
    }

    @Test
    void offModeCannotBeProjected() {
        Fixture fx = new Fixture(true);
        fx.stored("{\"visible\":true,\"anonymized\":true,\"limit\":\"TOP_5\",\"mode\":\"INDIVIDUAL\"}");

        var state = fx.service.updatePresentation(fx.sessionId,
                new SessionRankingService.PresentationCommand(null, null, null, RankingMode.OFF));
        assertThat(state.presentation().visible()).isFalse();
        assertThat(state.presentation().mode()).isEqualTo(RankingMode.OFF);

        assertThatThrownBy(() -> fx.service.updatePresentation(fx.sessionId,
                new SessionRankingService.PresentationCommand(true, null, null, RankingMode.OFF)))
                .isInstanceOf(IllegalArgumentException.class);
    }

    private static final class Fixture {
        final UUID sessionId = UUID.randomUUID();
        final ClassSession session = mock(ClassSession.class);
        final SessionDynamicRepository dynamics = mock(SessionDynamicRepository.class);
        final ScoreEventRepository scoreEvents = mock(ScoreEventRepository.class);
        final SessionTeamRepository teams = mock(SessionTeamRepository.class);
        final SessionTeamMemberRepository members = mock(SessionTeamMemberRepository.class);
        final List<SessionTeam> teamList = new ArrayList<>();
        final List<SessionTeamMember> memberList = new ArrayList<>();
        final SessionRankingService service;

        Fixture(boolean teamsEnabled) {
            Classroom classroom = mock(Classroom.class);
            when(classroom.getId()).thenReturn(UUID.randomUUID());
            when(session.getId()).thenReturn(sessionId);
            when(session.getClassroom()).thenReturn(classroom);
            when(session.getStatus()).thenReturn(SessionStatus.ACTIVE);
            ClassSessionRepository sessions = mock(ClassSessionRepository.class);
            when(sessions.findById(sessionId)).thenReturn(Optional.of(session));
            when(sessions.findByIdForUpdate(sessionId)).thenReturn(Optional.of(session));
            SessionParticipantRepository participants = mock(SessionParticipantRepository.class);
            when(participants.findBySessionIdOrderByStudentNameAsc(sessionId)).thenReturn(List.of());
            when(scoreEvents.findBySessionIdOrderByCreatedAtAsc(sessionId)).thenReturn(List.of());
            DisplayNameService names = mock(DisplayNameService.class);
            when(names.resolveAll(any(), anyList(), any())).thenReturn(Map.of());
            when(teams.findBySessionIdAndArchivedAtIsNullOrderByPositionAsc(sessionId)).thenReturn(teamList);
            when(members.findBySessionId(sessionId)).thenReturn(memberList);
            service = new SessionRankingService(sessions, participants, scoreEvents, dynamics, names,
                    mock(SessionRealtimeGateway.class), JsonMapper.builder().build(),
                    teams, members, teamsEnabled);
        }

        void stored(String raw) {
            if (raw == null) {
                when(dynamics.findBySessionIdAndType(sessionId, DynamicType.RANKING)).thenReturn(Optional.empty());
                return;
            }
            SessionDynamic dynamic = mock(SessionDynamic.class);
            when(dynamic.getStateJson()).thenReturn(raw);
            when(dynamics.findBySessionIdAndType(sessionId, DynamicType.RANKING)).thenReturn(Optional.of(dynamic));
        }

        SessionTeam team(String name, String color, String shape) {
            SessionTeam team = mock(SessionTeam.class);
            when(team.getId()).thenReturn(UUID.randomUUID());
            when(team.getName()).thenReturn(name);
            when(team.getColorKey()).thenReturn(color);
            when(team.getShapeKey()).thenReturn(shape);
            teamList.add(team);
            return team;
        }

        void members(SessionTeam team, int count) {
            for (int index = 0; index < count; index++) {
                SessionTeamMember member = mock(SessionTeamMember.class);
                when(member.getTeam()).thenReturn(team);
                memberList.add(member);
            }
        }

        void events(Map<SessionTeam, Integer> points) {
            List<ScoreEvent> events = new ArrayList<>();
            points.forEach((team, value) -> {
                ScoreEvent event = mock(ScoreEvent.class);
                Student student = mock(Student.class);
                when(student.getId()).thenReturn(UUID.randomUUID());
                String studentName = "Aluno " + team.getName();
                when(student.getName()).thenReturn(studentName);
                when(event.getStudent()).thenReturn(student);
                when(event.getTeam()).thenReturn(team);
                when(event.getPoints()).thenReturn(value);
                events.add(event);
            });
            when(scoreEvents.findBySessionIdOrderByCreatedAtAsc(sessionId)).thenReturn(events);
        }
    }
}
