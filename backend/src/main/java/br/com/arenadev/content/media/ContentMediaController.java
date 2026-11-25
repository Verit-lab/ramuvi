package br.com.arenadev.content.media;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

/** Teacher (owner) media endpoints; /api/** requires ROLE_TEACHER and CSRF (SecurityConfig). */
@RestController
@RequestMapping("/api/media/assets")
public class ContentMediaController {
    private final ContentAssetService assets;

    public ContentMediaController(ContentAssetService assets) {
        this.assets = assets;
    }

    @GetMapping("/{assetId}")
    public ResponseEntity<InputStreamResource> get(@PathVariable UUID assetId) {
        return assets.serveOwned(ContentAssetService.TEACHER_OWNER, assetId);
    }
}
