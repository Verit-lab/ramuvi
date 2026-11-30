package br.com.arenadev.content.share;

import br.com.arenadev.content.media.ContentAssetService;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
public class LiveLessonMaterialController {
    private final LiveLessonMaterialService materials;
    private final ContentAssetService assets;

    public LiveLessonMaterialController(LiveLessonMaterialService materials, ContentAssetService assets) {
        this.materials = materials;
        this.assets = assets;
    }

    @GetMapping("/api/sessions/{sessionId}/lesson-materials")
    public List<LiveLessonMaterialService.GrantView> teacherList(@PathVariable UUID sessionId) {
        return materials.teacherList(sessionId);
    }

    @PostMapping("/api/sessions/{sessionId}/lesson-materials")
    public LiveLessonMaterialService.GrantView grant(@PathVariable UUID sessionId, @RequestBody GrantRequest request) {
        return materials.grant(sessionId, request.resourceId());
    }

    @DeleteMapping("/api/sessions/{sessionId}/lesson-materials/{grantId}")
    public ResponseEntity<Void> revoke(@PathVariable UUID sessionId, @PathVariable UUID grantId) {
        materials.revoke(sessionId, grantId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/api/join/{code}/lesson-materials")
    public List<LiveLessonMaterialService.MaterialCard> list(@PathVariable String code,
            @RequestHeader("X-Participant-Token") String token, HttpServletResponse response) {
        noStore(response);
        return materials.participantList(code, token);
    }

    @GetMapping("/api/join/{code}/lesson-materials/{grantId}")
    public LiveLessonMaterialService.MaterialContent content(@PathVariable String code, @PathVariable UUID grantId,
            @RequestHeader("X-Participant-Token") String token, HttpServletResponse response) {
        noStore(response);
        return materials.content(code, token, grantId);
    }

    @GetMapping("/api/join/{code}/lesson-materials/{grantId}/assets/{assetId}")
    public ResponseEntity<InputStreamResource> asset(@PathVariable String code, @PathVariable UUID grantId,
            @PathVariable UUID assetId, @RequestHeader("X-Participant-Token") String token, HttpServletResponse response) {
        noStore(response);
        return assets.serveReferenced(materials.mediaBody(code, token, grantId), assetId);
    }

    private static void noStore(HttpServletResponse response) {
        response.setHeader("Cache-Control", "private, no-store");
    }

    public record GrantRequest(UUID resourceId) {}
}
