package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import java.util.UUID;
import static org.assertj.core.api.Assertions.*;

class ActivityAvailabilityMigrationIT {
    @Test void upgradesV87WithoutPublishingExistingActivities() {
        var ds=new DriverManagerDataSource(SharedPostgres.jdbcUrl(ActivityAvailabilityMigrationIT.class),
                SharedPostgres.username(),SharedPostgres.password());
        Flyway.configure().dataSource(ds).target("87").load().migrate();
        var jdbc=new JdbcTemplate(ds);
        UUID room=UUID.randomUUID(), activity=UUID.randomUUID();
        jdbc.update("insert into classrooms(id,name) values (?,?)",room,"Turma histórica");
        jdbc.update("insert into activities(id,classroom_id,title,points,on_time_bonus,resource_kind) values (?,?,?,0,0,'INTERNAL')",activity,room,"Atividade histórica");
        var flyway=Flyway.configure().dataSource(ds).load();
        flyway.migrate();
        flyway.validate();
        assertThat(jdbc.queryForObject("select count(*) from activity_availability",Integer.class)).isZero();
        assertThat(jdbc.queryForObject("select title from activities where id=?",String.class,activity)).isEqualTo("Atividade histórica");
        assertThatThrownBy(()->jdbc.update("insert into activity_availability(id,activity_id,published_at,closes_at,published_by) values (?,?,now(),now(),'qa')",UUID.randomUUID(),activity)).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("insert into activity_availability(id,activity_id,published_at,published_by) values (?,?,now(),'qa')",UUID.randomUUID(),activity);
        assertThatThrownBy(()->jdbc.update("insert into activity_availability(id,activity_id,published_at,published_by) values (?,?,now(),'qa')",UUID.randomUUID(),activity)).isInstanceOf(DataIntegrityViolationException.class);
        jdbc.update("delete from activities where id=?",activity);
        assertThat(jdbc.queryForObject("select count(*) from activity_availability",Integer.class)).isZero();
    }
}
