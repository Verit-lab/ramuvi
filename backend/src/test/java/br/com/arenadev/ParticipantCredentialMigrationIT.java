package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

class ParticipantCredentialMigrationIT {
    @Test void upgradeInvalidatesOnlyUnprovenActiveLinkedCredentialsAndPreservesAttendance(){
        var ds=new DriverManagerDataSource(SharedPostgres.jdbcUrl(ParticipantCredentialMigrationIT.class),
                SharedPostgres.username(),SharedPostgres.password());
        Flyway.configure().dataSource(ds).target("89").load().migrate();
        var jdbc=new JdbcTemplate(ds);
        UUID room=UUID.randomUUID(), linked=UUID.randomUUID(), guest=UUID.randomUUID();
        UUID active=UUID.randomUUID(), finished=UUID.randomUUID();
        UUID p1=UUID.randomUUID(), p2=UUID.randomUUID(), p3=UUID.randomUUID();
        jdbc.update("insert into classrooms(id,name) values (?,?)",room,"Migração");
        jdbc.update("insert into students(id,name) values (?,?),(?,?)",linked,"Vinculado",guest,"Convidado");
        jdbc.update("insert into student_accounts(id,student_id,status) values (?,?,'ACTIVE')",UUID.randomUUID(),linked);
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'ACTIVE'),(?,?,?,'FINISHED')",active,room,"Atual",finished,room,"Histórica");
        jdbc.update("insert into session_participants(id,session_id,student_id,present,connected,access_token_hash) values (?,?,?,true,true,?),(?,?,?,true,true,?),(?,?,?,true,false,?)",p1,active,linked,"a".repeat(64),p2,active,guest,"b".repeat(64),p3,finished,linked,"c".repeat(64));
        var before=jdbc.queryForMap("select present,connected,access_token_hash,left_at from session_participants where id=?",p3);
        var flyway=Flyway.configure().dataSource(ds).load();
        flyway.migrate();flyway.validate();
        assertThat(jdbc.queryForObject("select access_token_hash from session_participants where id=?",String.class,p1)).isNull();
        assertThat(jdbc.queryForObject("select connected from session_participants where id=?",Boolean.class,p1)).isFalse();
        assertThat(jdbc.queryForObject("select present from session_participants where id=?",Boolean.class,p1)).isTrue();
        assertThat(jdbc.queryForObject("select access_token_hash from session_participants where id=?",String.class,p2)).isEqualTo("b".repeat(64));
        assertThat(jdbc.queryForMap("select present,connected,access_token_hash,left_at from session_participants where id=?",p3)).isEqualTo(before);
    }
}
