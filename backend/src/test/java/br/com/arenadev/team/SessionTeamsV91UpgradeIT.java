package br.com.arenadev.team;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Exercise V92 against real V91 data, including immutable archived team XP. */
class SessionTeamsV91UpgradeIT {
    private static class ValidV91 {}
    private static class InvalidV91 {}
    private record Fixture(DriverManagerDataSource ds, JdbcTemplate jdbc, UUID session, UUID otherSession,
                           UUID participant, UUID team, UUID archived, UUID event, UUID reversal) {}

    private Fixture fixture(Class<?> database) {
        var ds = new DriverManagerDataSource(SharedPostgres.jdbcUrl(database),
                SharedPostgres.username(), SharedPostgres.password());
        Flyway.configure().dataSource(ds).target("91").load().migrate();
        var jdbc = new JdbcTemplate(ds);
        UUID room=UUID.randomUUID(), student=UUID.randomUUID(), session=UUID.randomUUID(), other=UUID.randomUUID();
        UUID participant=UUID.randomUUID(), team=UUID.randomUUID(), archived=UUID.randomUUID();
        UUID event=UUID.randomUUID(), reversal=UUID.randomUUID();
        jdbc.update("insert into classrooms(id,name) values (?,?)", room,"Turma V91");
        jdbc.update("insert into students(id,name) values (?,?)",student,"Aluno V91");
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'ACTIVE')",session,room,"Sessão V91");
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'FINISHED')",other,room,"Outra sessão");
        jdbc.update("insert into session_participants(id,session_id,student_id,present,connected) values (?,?,?,true,false)",participant,session,student);
        jdbc.update("insert into session_teams(id,session_id,name,color_key,shape_key,position) values (?,?,?,'petroleo','circulo',0)",team,session,"Ativa");
        jdbc.update("insert into session_teams(id,session_id,name,color_key,shape_key,position,archived_at) values (?,?,?,'ouro','quadrado',1,clock_timestamp())",archived,session,"Arquivada");
        jdbc.update("insert into session_team_members(session_id,participant_id,team_id) values (?,?,?)",session,participant,team);
        jdbc.update("insert into score_events(id,classroom_id,student_id,session_id,points,category,description,source,team_id) values (?,?,?,?,15,'BONUS','Histórico','ARENA',?)",event,room,student,session,archived);
        jdbc.update("insert into score_events(id,classroom_id,student_id,session_id,points,category,description,source,team_id,reversal_of) values (?,?,?,?,-15,'BONUS','Estorno','ARENA',?,?)",reversal,room,student,session,archived,event);
        return new Fixture(ds,jdbc,session,other,participant,team,archived,event,reversal);
    }

    @Test
    void validV91MembershipAndArchivedLedgerArePreservedExactly() {
        var f=fixture(ValidV91.class);
        var teams=f.jdbc.queryForList("select * from session_teams order by id");
        var memberships=f.jdbc.queryForList("select * from session_team_members order by participant_id");
        var ledger=f.jdbc.queryForList("select * from score_events order by id");
        var flyway=Flyway.configure().dataSource(f.ds).load();
        flyway.migrate(); flyway.validate();
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("92");
        assertThat(f.jdbc.queryForList("select * from session_teams order by id")).isEqualTo(teams);
        assertThat(f.jdbc.queryForList("select * from session_team_members order by participant_id")).isEqualTo(memberships);
        assertThat(f.jdbc.queryForList("select * from score_events order by id")).isEqualTo(ledger);
        assertThatThrownBy(()->f.jdbc.update("update score_events set session_id=? where id=?",f.otherSession,f.event))
                .isInstanceOf(org.springframework.dao.DataIntegrityViolationException.class);
    }

    @Test
    void invalidV91FailsClosedWithoutSilentlyRepairingData() {
        var f=fixture(InvalidV91.class);
        f.jdbc.update("update session_team_members set session_id=? where participant_id=?",f.otherSession,f.participant);
        var original=f.jdbc.queryForList("select * from session_team_members");
        var flyway=Flyway.configure().dataSource(f.ds).load();
        assertThatThrownBy(flyway::migrate).isInstanceOf(org.flywaydb.core.api.FlywayException.class);
        assertThat(flyway.info().current().getVersion().getVersion()).isEqualTo("91");
        assertThat(f.jdbc.queryForList("select * from session_team_members")).isEqualTo(original);
        assertThat(f.jdbc.queryForObject("select count(*) from pg_constraint where conname='fk_team_member_team_scope'",Integer.class)).isZero();
    }
}
