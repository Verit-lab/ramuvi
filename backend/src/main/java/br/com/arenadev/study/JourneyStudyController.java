package br.com.arenadev.study;

import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/learn/journeys")
public class JourneyStudyController {
    private final JourneyStudyService study;
    private final StudyPrincipalResolver principals;
    private final br.com.arenadev.content.media.ContentAssetService assets;

    public JourneyStudyController(JourneyStudyService study, StudyPrincipalResolver principals,
                                  br.com.arenadev.content.media.ContentAssetService assets) {
        this.assets = assets;
        this.study = study;
        this.principals = principals;
    }

    /**
     * ADR-0090 / I6b.2: study content and progress are per-credential data. Set before the
     * handler runs, so error responses of these routes are also never stored by caches.
     * Media keeps the Cache-Control chosen by its own ResponseEntity.
     */
    @ModelAttribute
    void privateNoStore(jakarta.servlet.http.HttpServletResponse response) {
        response.setHeader(org.springframework.http.HttpHeaders.CACHE_CONTROL, "no-store, private");
    }

    @GetMapping
    public List<JourneyStudyService.JourneyStudySummary> list(@RequestHeader("X-Study-Token") String token) {
        return study.list(principals.resolve(token));
    }

    @GetMapping("/{journeyId}")
    public JourneyStudyService.JourneyStudyView get(@PathVariable UUID journeyId, @RequestHeader("X-Study-Token") String token) {
        return study.get(journeyId, principals.resolve(token));
    }

    @GetMapping("/{journeyId}/contents/{contentId}")
    public JourneyStudyService.JourneyContentDetailView content(@PathVariable UUID journeyId, @PathVariable UUID contentId, @RequestHeader("X-Study-Token") String token) {
        return study.content(journeyId, contentId, principals.resolve(token));
    }

    /** Media of a chapter the device may read (ADR-0081); the chapter's own rules apply. */
    @GetMapping("/{journeyId}/contents/{contentId}/assets/{assetId}")
    public org.springframework.http.ResponseEntity<org.springframework.core.io.InputStreamResource> asset(
            @PathVariable UUID journeyId, @PathVariable UUID contentId, @PathVariable UUID assetId,
            @RequestHeader("X-Study-Token") String token) {
        return assets.serveReferenced(study.content(journeyId, contentId, principals.resolve(token)).body(), assetId);
    }

    @PostMapping("/{journeyId}/contents/{contentId}/start")
    public JourneyStudyService.JourneyStudyView start(@PathVariable UUID journeyId, @PathVariable UUID contentId, @RequestHeader("X-Study-Token") String token) {
        return study.start(journeyId, contentId, principals.resolve(token));
    }

    @PostMapping("/{journeyId}/contents/{contentId}/complete")
    public JourneyStudyService.JourneyStudyView complete(@PathVariable UUID journeyId, @PathVariable UUID contentId, @RequestHeader("X-Study-Token") String token) {
        return study.complete(journeyId, contentId, principals.resolve(token));
    }
}
