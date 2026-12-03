package br.com.arenadev.activity;

import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.*;
import java.util.UUID;

@RestController
@RequestMapping("/api/activities/{id}/availability")
public class ActivityAvailabilityController {
    private final ActivityAvailabilityService service;
    public ActivityAvailabilityController(ActivityAvailabilityService service) { this.service = service; }

    @GetMapping
    public ResponseEntity<ActivityAvailabilityService.View> get(@PathVariable UUID id, Authentication actor) {
        return response(service.get(id, actor));
    }

    @PostMapping("/publish")
    public ResponseEntity<ActivityAvailabilityService.View> publish(@PathVariable UUID id,
            @RequestBody ActivityAvailabilityService.Publication input, Authentication actor) {
        return response(service.publish(id, input, actor));
    }

    @PostMapping("/revoke")
    public ResponseEntity<ActivityAvailabilityService.View> revoke(@PathVariable UUID id,
            @RequestBody Revocation input, Authentication actor) {
        return response(service.revoke(id, input.version(), actor));
    }

    private ResponseEntity<ActivityAvailabilityService.View> response(ActivityAvailabilityService.View view) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(view);
    }
    public record Revocation(Long version) {}
}
