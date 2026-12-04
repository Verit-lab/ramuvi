package br.com.arenadev.team;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class SessionTeamsMigrationIT {
    @Test
    void upgradeFromExistingV90PreservesParticipationAndHistoricalScoreWithoutBackfill() {
        var ds = new DriverManagerDataSource(SharedPostgres.jdbcUrl(SessionTeamsMigrationIT.class),
                SharedPostgres.username(), SharedPostgres.password());
        Flyway.configure().dataSource(ds).target("90").load().migrate();
        var jdbc = new JdbcTemplate(ds);
        UUID room = UUID.randomUUID(), student = UUID.randomUUID(), lesson = UUID.randomUUID();
        UUID participant = UUID.randomUUID(), event = UUID.randomUUID();
        jdbc.update("insert into classrooms(id,name) values (?,?)", room, "Turma anterior");
        jdbc.update("insert into students(id,name) values (?,?)", student, "Aluno anterior");
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'ACTIVE')",
                lesson, room, "Aula anterior");
        jdbc.update("insert into session_participants(id,session_id,student_id,present,connected) values (?,?,?,true,false)",
                participant, lesson, student);
        jdbc.update("insert into score_events(id,classroom_id,student_id,session_id,points,category,description,source) values (?,?,?,?,12,'BONUS','Histórico','ARENA')",
                event, room, student, lesson);
        var before = jdbc.queryForMap("select * from score_events where id=?", event);
        var attendance = jdbc.queryForMap("select * from session_participants where id=?", participant);

        var flyway = Flyway.configure().dataSource(ds).load();
        flyway.migrate();
        flyway.validate();

        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("92");
        var after = jdbc.queryForMap("select * from score_events where id=?", event);
        assertThat(after).containsEntry("team_id", null);
        after.remove("team_id");
        assertThat(after).isEqualTo(before);
        assertThat(jdbc.queryForMap("select * from session_participants where id=?", participant)).isEqualTo(attendance);
        assertThat(jdbc.queryForObject("select count(*) from session_teams", Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select count(*) from session_team_members", Integer.class)).isZero();
        UUID otherLesson = UUID.randomUUID(), otherParticipant = UUID.randomUUID(), team = UUID.randomUUID();
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'FINISHED')",
                otherLesson, room, "Outra aula");
        jdbc.update("insert into session_participants(id,session_id,student_id) values (?,?,?)",
                otherParticipant, otherLesson, student);
        jdbc.update("insert into session_teams(id,session_id,name,color_key,shape_key,position) values (?,?,?,'petroleo','circulo',0)",
                team, lesson, "Equipe válida");
        assertThatThrownBy(() -> jdbc.update("insert into session_team_members(session_id,participant_id,team_id) values (?,?,?)",
                otherLesson, otherParticipant, team))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("insert into session_team_members(session_id,participant_id,team_id) values (?,?,?)",
                lesson, otherParticipant, team))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("update score_events set session_id=?,team_id=? where id=?", otherLesson, team, event))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("update score_events set session_id=null,team_id=? where id=?", team, event))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
        jdbc.update("insert into session_team_members(session_id,participant_id,team_id) values (?,?,?)", lesson, participant, team);
        jdbc.update("update score_events set team_id=? where id=?", team, event);
        assertThat(jdbc.queryForObject("select team_id from score_events where id=?", UUID.class, event)).isEqualTo(team);

    }
}
