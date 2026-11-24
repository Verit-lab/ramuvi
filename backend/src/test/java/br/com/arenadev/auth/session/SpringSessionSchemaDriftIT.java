package br.com.arenadev.auth.session;

import br.com.arenadev.support.SharedPostgres;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.session.jdbc.JdbcIndexedSessionRepository;

import java.nio.charset.StandardCharsets;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * v0.12.4 PR D. Flyway V74 must equal the PostgreSQL schema shipped INSIDE the installed
 * spring-session-jdbc JAR (columns, types, lengths, nullability, PK, FK with cascade and indexes).
 * Upgrading Spring Session with a schema change fails here instead of at runtime in production.
 */
class SpringSessionSchemaDriftIT {
    private static final String SCRIPT = "org/springframework/session/jdbc/schema-postgresql.sql";

    @Test
    void flywayV74MatchesTheSchemaOfTheInstalledSpringSessionJdbc() throws Exception {
        var dataSource = new DriverManagerDataSource(
                SharedPostgres.jdbcUrl(SpringSessionSchemaDriftIT.class), SharedPostgres.username(), SharedPostgres.password());
        Flyway.configure().dataSource(dataSource).load().migrate();
        var jdbc = new JdbcTemplate(dataSource);
        // V74 must have been applied, but later independent migrations (V75+) must
        // not invalidate the Spring Session schema drift check.
        assertThat(jdbc.queryForObject("""
                select count(*) from flyway_schema_history
                 where version = '74' and success
                """, Integer.class)).isEqualTo(1);

        // The reference: Spring Session's own script, applied to an isolated schema.
        String script = new String(new ClassPathResource(SCRIPT, JdbcIndexedSessionRepository.class.getClassLoader())
                .getInputStream().readAllBytes(), StandardCharsets.UTF_8);
        jdbc.execute("create schema spring_session_reference");
        // One statement batch on one (non-pooled) connection, so search_path applies to the whole script.
        jdbc.execute("set search_path to spring_session_reference;\n" + script);

        assertThat(columns(jdbc, "public")).isEqualTo(columns(jdbc, "spring_session_reference")).hasSize(10);
        assertThat(indexes(jdbc, "public")).isEqualTo(indexes(jdbc, "spring_session_reference")).hasSize(5);
        assertThat(constraints(jdbc, "public")).isEqualTo(constraints(jdbc, "spring_session_reference")).hasSize(3)
                .anySatisfy(fk -> assertThat(fk).contains("ON DELETE CASCADE"));
    }

    private static List<String> columns(JdbcTemplate jdbc, String schema) {
        return jdbc.queryForList("""
                select table_name || '.' || column_name || ' ' || data_type || '(' ||
                       coalesce(character_maximum_length::text, numeric_precision::text, '') || ') null=' || is_nullable
                from information_schema.columns
                where table_schema = ? and table_name in ('spring_session', 'spring_session_attributes')
                order by table_name, ordinal_position""", String.class, schema);
    }

    private static List<String> indexes(JdbcTemplate jdbc, String schema) {
        return jdbc.queryForList("""
                select replace(indexdef, ' ' || schemaname || '.', ' ')
                from pg_indexes
                where schemaname = ? and tablename in ('spring_session', 'spring_session_attributes')
                order by indexname""", String.class, schema);
    }

    private static List<String> constraints(JdbcTemplate jdbc, String schema) {
        return jdbc.queryForList("""
                select c.conname || ' ' || replace(pg_get_constraintdef(c.oid), n.nspname || '.', '')
                from pg_constraint c
                join pg_class t on t.oid = c.conrelid
                join pg_namespace n on n.oid = t.relnamespace
                where n.nspname = ? and t.relname in ('spring_session', 'spring_session_attributes')
                order by c.conname""", String.class, schema);
    }
}
