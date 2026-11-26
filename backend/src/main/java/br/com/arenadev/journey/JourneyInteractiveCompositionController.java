package br.com.arenadev.journey;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.StreamReadConstraints;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.core.json.JsonFactory;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;
import java.io.IOException;
import java.util.UUID;

/** Teacher role/CSRF inherited from /api/journeys. Disabled unless explicitly enabled. */
@RestController
@RequestMapping(value="/api/journeys/{journeyId}/stages/{stageId}/interactive", produces=MediaType.APPLICATION_JSON_VALUE)
@ConditionalOnProperty(prefix="app.interactive", name="enabled", havingValue="true")
public class JourneyInteractiveCompositionController {
    private static final int MAX_BYTES = 16 * 1024;
    private static final JsonMapper JSON = JsonMapper.builder(JsonFactory.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .streamReadConstraints(StreamReadConstraints.builder().maxNestingDepth(8).maxStringLength(256).maxTokenCount(512).build())
            .build()).enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(tools.jackson.databind.MapperFeature.ALLOW_COERCION_OF_SCALARS).build();
    private final JourneyInteractiveCompositionService composition;
    public JourneyInteractiveCompositionController(JourneyInteractiveCompositionService composition) { this.composition = composition; }

    @GetMapping
    public ResponseEntity<JourneyInteractiveCompositionService.View> get(@PathVariable UUID journeyId, @PathVariable UUID stageId) {
        return noStore(composition.get(journeyId, stageId));
    }

    @PutMapping(consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<JourneyInteractiveCompositionService.View> replace(@PathVariable UUID journeyId, @PathVariable UUID stageId,
                                                                              HttpServletRequest request) throws IOException {
        if (request.getContentLengthLong() > MAX_BYTES) throw new IllegalArgumentException("Vínculos acima de 16 KiB.");
        byte[] bytes = request.getInputStream().readNBytes(MAX_BYTES + 1);
        if (bytes.length > MAX_BYTES) throw new IllegalArgumentException("Vínculos acima de 16 KiB.");
        JourneyInteractiveCompositionService.Input input;
        try { input = JSON.readValue(bytes, JourneyInteractiveCompositionService.Input.class); }
        catch (RuntimeException invalid) { throw new IllegalArgumentException("Documento de vínculos inválido."); }
        return noStore(composition.replace(journeyId, stageId, input));
    }

    private static final int EDIT_MAX_BYTES = 4 * 1024 * 1024;
    private static final JsonMapper EDIT_JSON = JsonMapper.builder(JsonFactory.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .streamReadConstraints(StreamReadConstraints.builder().maxNestingDepth(8)
                    .maxStringLength(EDIT_MAX_BYTES).maxTokenCount(512).build()).build())
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(tools.jackson.databind.MapperFeature.ALLOW_COERCION_OF_SCALARS).build();

    @PutMapping(value="/composition", consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<JourneyInteractiveCompositionService.View> edit(@PathVariable UUID journeyId, @PathVariable UUID stageId,
            HttpServletRequest request) throws IOException {
        if (request.getContentLengthLong()>EDIT_MAX_BYTES) throw new IllegalArgumentException("Composição acima de 4 MiB.");
        byte[] bytes=request.getInputStream().readNBytes(EDIT_MAX_BYTES+1);
        if (bytes.length>EDIT_MAX_BYTES) throw new IllegalArgumentException("Composição acima de 4 MiB.");
        JourneyInteractiveCompositionService.EditInput input;
        try { input=EDIT_JSON.readValue(bytes,JourneyInteractiveCompositionService.EditInput.class); }
        catch (RuntimeException invalid) { throw new IllegalArgumentException("Composição inválida."); }
        return noStore(composition.edit(journeyId,stageId,input));
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(body);
    }
}
