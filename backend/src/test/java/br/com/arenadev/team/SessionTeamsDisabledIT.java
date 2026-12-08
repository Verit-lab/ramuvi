package br.com.arenadev.team;

import br.com.arenadev.classroom.ClassroomService;
import br.com.arenadev.classroom.StudentService;
import br.com.arenadev.dynamic.MechanicsService;
import br.com.arenadev.ranking.RankingMode;
import br.com.arenadev.ranking.SessionRankingService;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** ADR-0099: com a flag desligada (padrão), grupos e placar ficam exatamente como antes. */
@SpringBootTest
class SessionTeamsDisabledIT {
    @DynamicPropertySource static void db(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, SessionTeamsDisabledIT.class);
    }

    @Autowired ClassroomService classrooms;
    @Autowired StudentService students;
    @Autowired SessionService sessions;
    @Autowired MechanicsService mechanics;
    @Autowired SessionRankingService ranking;
    @Autowired ApplicationContext context;
    @Autowired JdbcTemplate jdbc;
    @Autowired br.com.arenadev.classroom.hub.TeacherCapabilitiesController capabilities;

    @Test
    void groupsDoNotCreateTeamsAndTheApiAndModeDoNotExist() {
        String marker = UUID.randomUUID().toString().substring(0, 7).toUpperCase();
        var classroom = classrooms.create("Sem equipes " + marker, "SE" + marker);
        var ana = students.create("SEA-" + marker, "Ana", null);
        var bia = students.create("SEB-" + marker, "Bia", null);
        classrooms.enroll(classroom.id(), ana.id());
        classrooms.enroll(classroom.id(), bia.id());
        var session = sessions.start(classroom.id(), "Aula", new LinkedHashSet<>(List.of(ana.id(), bia.id())));

        var groups = mechanics.organizeGroups(session.id(), 1);

        assertThat(groups.groups()).hasSize(2);
        assertThat(ranking.ownTeam(session.id(), UUID.randomUUID())).isNull();
        assertThat(capabilities.capabilities().getBody().sessionTeams()).isFalse();
        assertThat(jdbc.queryForObject("select count(*) from session_teams where session_id = ?",
                Integer.class, session.id())).isZero();
        assertThat(context.getBeanNamesForType(SessionTeamController.class)).isEmpty();
        String payload = JsonMapper.builder().build().writeValueAsString(ranking.state(session.id()));
        assertThat(payload).doesNotContain("\"mode\"").doesNotContain("\"teams\"");
        assertThatThrownBy(() -> ranking.updatePresentation(session.id(),
                new SessionRankingService.PresentationCommand(null, null, null, RankingMode.TEAMS)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
