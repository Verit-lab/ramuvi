package br.com.arenadev.controller;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.info.BuildProperties;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.dao.DataAccessException;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.OffsetDateTime;
import java.util.Map;

@RestController
@RequestMapping("/api/health")
public class HealthController {

    private final JdbcTemplate jdbcTemplate;

    @Value("${APP_BUILD_SHA:unknown}")
    private String buildSha;

    /** Artifact version from build-info (Maven); "unknown" when run without it (IDE). */
    private final String version;

    public HealthController(JdbcTemplate jdbcTemplate, ObjectProvider<BuildProperties> buildProperties) {
        this.jdbcTemplate = jdbcTemplate;
        BuildProperties build = buildProperties.getIfAvailable();
        this.version = build == null ? "unknown" : build.getVersion();
    }

    @GetMapping({"", "/ready"})
    public ResponseEntity<Map<String, Object>> readiness() {
        boolean databaseUp;
        try {
            databaseUp = Integer.valueOf(1).equals(jdbcTemplate.queryForObject("SELECT 1", Integer.class));
        } catch (DataAccessException unavailable) {
            // Public probe: never expose connection strings, driver errors or query details.
            databaseUp = false;
        }
        String status = databaseUp ? "UP" : "DOWN";
        return ResponseEntity.status(databaseUp ? HttpStatus.OK : HttpStatus.SERVICE_UNAVAILABLE)
                .cacheControl(CacheControl.noStore())
                .body(Map.of(
                        "status", status,
                        "application", "ramuvi-api",
                        "check", "readiness",
                        "database", status,
                        "buildSha", buildSha,
                        "version", version,
                        "timestamp", OffsetDateTime.now().toString()
                ));
    }

    @GetMapping("/live")
    public ResponseEntity<Map<String, Object>> liveness() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.of(
                "status", "UP",
                "application", "ramuvi-api",
                "check", "liveness",
                "buildSha", buildSha,
                "version", version,
                "timestamp", OffsetDateTime.now().toString()
        ));
    }
}
