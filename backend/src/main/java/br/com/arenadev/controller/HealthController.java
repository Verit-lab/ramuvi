package br.com.arenadev.controller;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.info.BuildProperties;
import org.springframework.jdbc.core.JdbcTemplate;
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
    public Map<String, Object> readiness() {
        Integer database = jdbcTemplate.queryForObject("SELECT 1", Integer.class);
        return Map.of(
                "status", "UP",
                "application", "ramuvi-api",
                "check", "readiness",
                "database", database != null && database == 1 ? "UP" : "DOWN",
                "buildSha", buildSha,
                "version", version,
                "timestamp", OffsetDateTime.now().toString()
        );
    }

    @GetMapping("/live")
    public Map<String, Object> liveness() {
        return Map.of(
                "status", "UP",
                "application", "ramuvi-api",
                "check", "liveness",
                "buildSha", buildSha,
                "version", version,
                "timestamp", OffsetDateTime.now().toString()
        );
    }
}
