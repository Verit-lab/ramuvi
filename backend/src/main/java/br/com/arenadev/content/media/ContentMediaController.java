package br.com.arenadev.content.media;

import org.springframework.core.io.InputStreamResource;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.UUID;

/** Teacher (owner) media endpoints; /api/** requires ROLE_TEACHER and CSRF (SecurityConfig). */
@RestController
@RequestMapping("/api/media/assets")
public class ContentMediaController {
    private final ContentAssetService assets;
    private final RasterImageProcessor raster;
    private final SvgSanitizer svg;

    public ContentMediaController(ContentAssetService assets, RasterImageProcessor raster, SvgSanitizer svg) {
        this.assets = assets;
        this.raster = raster;
        this.svg = svg;
    }

    /** What the editor needs to insert the image; never a path, hash or storage key. */
    public record UploadedAsset(UUID id, String mimeType, long sizeBytes, Integer width, Integer height,
                                String reference) {
    }

    /**
     * Teacher upload (v0.13.0 I3/I5). The real format is detected from the bytes; rasters are
     * re-encoded within limits and SVG is rebuilt by the allowlist sanitizer.
     */
    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<UploadedAsset> upload(@RequestParam("file") MultipartFile file) throws IOException {
        if (file == null || file.isEmpty()) throw new IllegalArgumentException("Selecione uma imagem.");
        byte[] bytes = file.getBytes();
        ContentAssetService.AssetView asset;
        if (RasterImageProcessor.detect(bytes) == null && SvgSanitizer.looksLikeSvg(bytes)) {
            // v0.13.0 I5: SVG is rebuilt from an allowlist; the original bytes are never stored.
            var clean = svg.sanitize(bytes);
            asset = assets.store(ContentAssetService.TEACHER_OWNER, clean.bytes(), "image/svg+xml",
                    clean.width(), clean.height());
        } else {
            var processed = raster.process(bytes);
            asset = assets.store(ContentAssetService.TEACHER_OWNER, processed.bytes(), processed.mimeType(),
                    processed.width(), processed.height());
        }
        return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore())
                .body(new UploadedAsset(asset.id(), asset.mimeType(), asset.sizeBytes(), asset.width(),
                        asset.height(), asset.reference()));
    }

    @GetMapping("/{assetId}")
    public ResponseEntity<InputStreamResource> get(@PathVariable UUID assetId) {
        return assets.serveOwned(ContentAssetService.TEACHER_OWNER, assetId);
    }
}
