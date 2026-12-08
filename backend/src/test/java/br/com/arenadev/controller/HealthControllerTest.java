package br.com.arenadev.controller;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.info.BuildProperties;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class HealthControllerTest {
    private final JdbcTemplate jdbc = mock(JdbcTemplate.class);
    private HealthController controller;

    @BeforeEach
    @SuppressWarnings("unchecked")
    void setup() {
        ObjectProvider<BuildProperties> provider = mock(ObjectProvider.class);
        controller = new HealthController(jdbc, provider);
        ReflectionTestUtils.setField(controller, "buildSha", "synthetic-build");
    }

    @Test
    void readyOnlyWhenDatabaseProbeSucceeds() {
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(1);
        var response = controller.readiness();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(response.getBody()).containsEntry("status", "UP").containsEntry("database", "UP")
                .containsEntry("buildSha", "synthetic-build").containsEntry("check", "readiness");
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
    }

    @Test
    void unexpectedOrNullProbeFailsClosed() {
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenReturn(0, null);
        for (int i = 0; i < 2; i++) {
            var response = controller.readiness();
            assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
            assertThat(response.getBody()).containsEntry("status", "DOWN").containsEntry("database", "DOWN");
        }
    }

    @Test
    void databaseFailureDoesNotLeakAndLivenessDoesNotQueryDatabase() {
        when(jdbc.queryForObject("SELECT 1", Integer.class)).thenThrow(new DataAccessResourceFailureException("SYNTHETIC_PRIVATE_JDBC"));
        var response = controller.readiness();
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
        assertThat(response.getBody()).containsEntry("status", "DOWN").containsEntry("database", "DOWN");
        assertThat(response.getBody().toString()).doesNotContain("SYNTHETIC_PRIVATE_JDBC");
        assertThat(response.getHeaders().getCacheControl()).isEqualTo("no-store");
        clearInvocations(jdbc);
        var live = controller.liveness();
        assertThat(live.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(live.getBody()).containsEntry("status", "UP").containsEntry("check", "liveness").doesNotContainKey("database");
        assertThat(live.getHeaders().getCacheControl()).isEqualTo("no-store");
        verifyNoInteractions(jdbc);
    }
}
