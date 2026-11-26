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
import tools.jackson.databind.MapperFeature;
import tools.jackson.databind.json.JsonMapper;
import java.io.IOException;
import java.util.UUID;

@RestController
@RequestMapping(value="/api/library/interactive/{id}", produces=MediaType.APPLICATION_JSON_VALUE)
@ConditionalOnProperty(prefix="app.interactive", name="enabled", havingValue="true")
public class InteractiveResourceUsageController {
    private static final int MAX_BYTES=32*1024;
    private static final JsonMapper JSON=JsonMapper.builder(JsonFactory.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .streamReadConstraints(StreamReadConstraints.builder().maxNestingDepth(8).maxStringLength(256).maxTokenCount(2048).build())
            .build()).enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(MapperFeature.ALLOW_COERCION_OF_SCALARS).build();
    private final JourneyInteractiveCompositionService composition;
    public InteractiveResourceUsageController(JourneyInteractiveCompositionService composition) { this.composition=composition; }

    @GetMapping("/usage")
    public ResponseEntity<JourneyInteractiveCompositionService.UsagePage> usage(@PathVariable UUID id,@RequestParam(defaultValue="0") int offset) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(composition.usage(id,offset));
    }
    public record Updated(int updated) {}
    @PostMapping(value="/upgrade-bindings",consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Updated> upgrade(@PathVariable UUID id,HttpServletRequest request) throws IOException {
        if(request.getContentLengthLong()>MAX_BYTES) throw new IllegalArgumentException("Seleção acima de 32 KiB.");
        byte[] bytes=request.getInputStream().readNBytes(MAX_BYTES+1);
        if(bytes.length>MAX_BYTES) throw new IllegalArgumentException("Seleção acima de 32 KiB.");
        JourneyInteractiveCompositionService.UpgradeInput input;
        try {input=JSON.readValue(bytes,JourneyInteractiveCompositionService.UpgradeInput.class);}
        catch(RuntimeException invalid){throw new IllegalArgumentException("Seleção de atualização inválida.");}
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(new Updated(composition.upgrade(id,input)));
    }
}
