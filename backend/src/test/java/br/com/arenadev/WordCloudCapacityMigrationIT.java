package br.com.arenadev;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class WordCloudCapacityMigrationIT {
    @Test
    void upgradesPopulatedV83ThroughV84V85V86WithoutChangingExistingRoundsStepsOrResponses() {
        var ds = new DriverManagerDataSource(
                SharedPostgres.jdbcUrl(WordCloudCapacityMigrationIT.class),
                SharedPostgres.username(), SharedPostgres.password());
        Flyway.configure().dataSource(ds).target("83").load().migrate();
        var jdbc = new JdbcTemplate(ds);
        UUID classroom = UUID.randomUUID(), student = UUID.randomUUID(), session = UUID.randomUUID();
        UUID participant = UUID.randomUUID(), activity = UUID.randomUUID(), step = UUID.randomUUID();
        UUID round = UUID.randomUUID(), submission = UUID.randomUUID();
        jdbc.update("insert into classrooms(id,name,code) values (?,?,'WC-MIG')", classroom, "Turma");
        jdbc.update("insert into students(id,name,registration) values (?,?,'WC-MIG')", student, "Aluno");
        jdbc.update("insert into class_sessions(id,classroom_id,title,status) values (?,?,?,'ACTIVE')",
                session, classroom, "Aula");
        jdbc.update("insert into session_participants(id,session_id,student_id,present) values (?,?,?,true)",
                participant, session, student);
        jdbc.update("insert into activities(id,classroom_id,title,points,on_time_bonus,resource_kind) values (?,?,?,0,0,'INTERNAL')",
                activity, classroom, "Roteiro");
        jdbc.update("""
                insert into activity_steps(id,activity_id,position,type,word_cloud_prompt,word_cloud_max_words,word_cloud_live_reveal)
                values (?,?,0,'WORD_CLOUD','Palavras',5,false)
                """, step, activity);
        jdbc.update("""
                insert into word_cloud_rounds(id,session_id,prompt,status,max_words_per_participant)
                values (?,?,'Palavras','CLOSED',5)
                """, round, session);
        jdbc.update("insert into word_cloud_submissions(id,round_id,participant_id,raw_text,normalized_text) values (?,?,?,'Deap fake','deap fake')",
                submission, round, participant);
        assertThatThrownBy(() -> jdbc.update("update word_cloud_rounds set max_words_per_participant=6 where id=?", round))
                .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("update activity_steps set word_cloud_max_words=6 where id=?", step))
                .isInstanceOf(DataIntegrityViolationException.class);

        Flyway.configure().dataSource(ds).target("86").load().migrate();
        assertThat(jdbc.queryForList("select version from flyway_schema_history where version in ('84','85','86') and success order by installed_rank", String.class))
                .containsExactly("84", "85", "86");
        assertThat(jdbc.queryForObject("select max_words_per_participant from word_cloud_rounds where id=?", Integer.class, round)).isEqualTo(5);
        assertThat(jdbc.queryForObject("select word_cloud_max_words from activity_steps where id=?", Integer.class, step)).isEqualTo(5);
        assertThat(jdbc.queryForObject("select raw_text from word_cloud_submissions where id=?", String.class, submission)).isEqualTo("Deap fake");
        for (int valid : new int[]{1, 6, 10}) {
            assertThat(jdbc.update("update word_cloud_rounds set max_words_per_participant=? where id=?", valid, round)).isEqualTo(1);
            assertThat(jdbc.update("update activity_steps set word_cloud_max_words=? where id=?", valid, step)).isEqualTo(1);
        }
        for (int invalid : new int[]{0, 11}) {
            assertThatThrownBy(() -> jdbc.update("update word_cloud_rounds set max_words_per_participant=? where id=?", invalid, round))
                    .isInstanceOf(DataIntegrityViolationException.class);
            assertThatThrownBy(() -> jdbc.update("update activity_steps set word_cloud_max_words=? where id=?", invalid, step))
                    .isInstanceOf(DataIntegrityViolationException.class);
        }
        assertThat(jdbc.queryForObject("select normalized_text from word_cloud_submissions where id=?", String.class, submission)).isEqualTo("deap fake");
    }
}
