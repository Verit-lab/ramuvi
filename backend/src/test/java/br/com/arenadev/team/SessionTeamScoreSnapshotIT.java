package br.com.arenadev.team;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.scoring.ScoreCategory;
import br.com.arenadev.scoring.ScoreEventService;
import br.com.arenadev.scoring.ScoreSource;
import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.SessionParticipantRepository;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.util.AopTestUtils;
import org.springframework.test.util.ReflectionTestUtils;

import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** ADR-0099: o lançamento grava a equipe atual do aluno como instantâneo; a reversão herda a do original. */
@SpringBootTest(properties = "app.session-teams.enabled=true")
class SessionTeamScoreSnapshotIT {
    @DynamicPropertySource static void db(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SessionTeamScoreSnapshotIT.class);
    }

    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired ScoreEventService scores;
    @Autowired ClassSessionRepository sessionRepository;
    @Autowired SessionParticipantRepository participants;
    @Autowired SessionTeamRepository teams;
    @Autowired SessionTeamMemberRepository members;
    @Autowired JdbcTemplate jdbc;

    private record Fixture(UUID classroomId, UUID sessionId, UUID anaId, UUID brunoId) {
        ScoreEventService.CreateScoreEvent xp(UUID studentId, int points) {
            return new ScoreEventService.CreateScoreEvent(classroomId, studentId, sessionId,
                    points, ScoreCategory.BONUS, "Participação", ScoreSource.ARENA, null, null, UUID.randomUUID());
        }
    }

    private Fixture fixture() {
        String marker = UUID.randomUUID().toString().substring(0, 7).toUpperCase();
        var classroom = classrooms.create("Equipes " + marker, "EQ" + marker);
        var ana = students.create("EQA-" + marker, "Ana Equipe", null);
        var bruno = students.create("EQB-" + marker, "Bruno Equipe", null);
        classrooms.enroll(classroom.id(), ana.id());
        classrooms.enroll(classroom.id(), bruno.id());
        var session = sessions.start(classroom.id(), "Aula com equipes", Set.of(ana.id(), bruno.id()));
        return new Fixture(classroom.id(), session.id(), ana.id(), bruno.id());
    }

    private SessionTeam team(UUID sessionId, String name, int position) {
        var session = sessionRepository.findById(sessionId).orElseThrow();
        return teams.saveAndFlush(new SessionTeam(session, name, TeamIdentity.sequence(position + 1).get(position), position));
    }

    private void join(UUID sessionId, UUID studentId, SessionTeam team) {
        var participant = participants.findBySessionIdAndStudentId(sessionId, studentId).orElseThrow();
        members.saveAndFlush(new SessionTeamMember(sessionId, participant.getId(), team));
    }

    private UUID teamOf(UUID eventId) {
        return jdbc.queryForObject("select team_id from score_events where id = ?", UUID.class, eventId);
    }

    @Test
    void eventCarriesTheCurrentTeamAndMembersOutsideATeamStayNull() {
        var fx = fixture();
        var alpha = team(fx.sessionId(), "Equipe 1", 0);
        join(fx.sessionId(), fx.anaId(), alpha);

        var anaEvent = scores.create(fx.xp(fx.anaId(), 10));
        var brunoEvent = scores.create(fx.xp(fx.brunoId(), 10));

        assertThat(teamOf(anaEvent.id())).isEqualTo(alpha.getId());
        assertThat(teamOf(brunoEvent.id())).isNull();
    }

    @Test
    void laterTeamChangesNeverRewriteHistoryAndReversalKeepsTheOriginalTeam() {
        var fx = fixture();
        var alpha = team(fx.sessionId(), "Equipe 1", 0);
        var beta = team(fx.sessionId(), "Equipe 2", 1);
        join(fx.sessionId(), fx.anaId(), alpha);
        var before = scores.create(fx.xp(fx.anaId(), 10));

        var participant = participants.findBySessionIdAndStudentId(fx.sessionId(), fx.anaId()).orElseThrow();
        var membership = members.findById(new SessionTeamMember.Key(fx.sessionId(), participant.getId())).orElseThrow();
        membership.moveTo(beta);
        members.saveAndFlush(membership);

        var after = scores.create(fx.xp(fx.anaId(), 5));
        var reversal = scores.reverse(before.id());

        assertThat(teamOf(before.id())).isEqualTo(alpha.getId());
        assertThat(teamOf(after.id())).isEqualTo(beta.getId());
        assertThat(teamOf(reversal.id())).isEqualTo(alpha.getId());
    }

    @Test
    void archivedTeamIsNotSnapshotted() {
        var fx = fixture();
        var alpha = team(fx.sessionId(), "Equipe 1", 0);
        join(fx.sessionId(), fx.anaId(), alpha);
        alpha.archive();
        teams.saveAndFlush(alpha);

        assertThat(teamOf(scores.create(fx.xp(fx.anaId(), 3)).id())).isNull();
    }

    @Test
    void withTheFlagOffTheLedgerIgnoresTeams() {
        var fx = fixture();
        var alpha = team(fx.sessionId(), "Equipe 1", 0);
        join(fx.sessionId(), fx.anaId(), alpha);
        ScoreEventService target = AopTestUtils.getTargetObject(scores);
        ReflectionTestUtils.setField(target, "teamsEnabled", false);
        try {
            assertThat(teamOf(scores.create(fx.xp(fx.anaId(), 3)).id())).isNull();
        } finally {
            ReflectionTestUtils.setField(target, "teamsEnabled", true);
        }
    }

    @Test
    void classroomHardDeleteRemovesTeamsMembersAndLedger() {
        var fx = fixture();
        var alpha = team(fx.sessionId(), "Equipe 1", 0);
        join(fx.sessionId(), fx.anaId(), alpha);
        scores.create(fx.xp(fx.anaId(), 3));
        sessions.finish(fx.sessionId());
        var name = jdbc.queryForObject("select name from classrooms where id = ?", String.class, fx.classroomId());

        classrooms.hardDelete(fx.classroomId(), name);

        assertThat(jdbc.queryForObject("select count(*) from session_teams where session_id = ?",
                Integer.class, fx.sessionId())).isZero();
        assertThat(jdbc.queryForObject("select count(*) from session_team_members where session_id = ?",
                Integer.class, fx.sessionId())).isZero();
    }
}
