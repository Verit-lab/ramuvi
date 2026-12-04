package br.com.arenadev.team;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

/**
 * ADR-0099: só existe com APP_SESSION_TEAMS_ENABLED=true (desligada: 404). Somente professor
 * (/api/** exige TEACHER). Formar equipes continua em /api/sessions/{id}/mechanics/groups.
 */
@RestController
@RequestMapping("/api/sessions/{sessionId}/teams")
@ConditionalOnProperty(prefix = "app.session-teams", name = "enabled", havingValue = "true")
public class SessionTeamController {
    private final SessionTeamService service;

    public SessionTeamController(SessionTeamService service) {
        this.service = service;
    }

    @GetMapping
    public List<SessionTeamService.TeamView> list(@PathVariable UUID sessionId) {
        return service.list(sessionId);
    }

    @PatchMapping("/{teamId}")
    public SessionTeamService.TeamView update(
            @PathVariable UUID sessionId,
            @PathVariable UUID teamId,
            @RequestBody UpdateTeamInput input
    ) {
        return service.update(sessionId, teamId, input.name(), input.colorKey(), input.shapeKey());
    }

    public record UpdateTeamInput(String name, String colorKey, String shapeKey) {
    }
}
