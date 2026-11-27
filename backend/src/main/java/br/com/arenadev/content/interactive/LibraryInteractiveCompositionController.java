package br.com.arenadev.content.interactive;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;
import tools.jackson.core.StreamReadConstraints;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.core.json.JsonFactory;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.json.JsonMapper;
import java.io.IOException;
import java.util.UUID;

@RestController
@RequestMapping(value="/api/library/resources/{id}/interactive", produces=MediaType.APPLICATION_JSON_VALUE)
@ConditionalOnProperty(prefix="app.interactive",name="enabled",havingValue="true")
public class LibraryInteractiveCompositionController {
    private static final int MAX_BYTES=4*1024*1024;
    private static final JsonMapper JSON=JsonMapper.builder(JsonFactory.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .streamReadConstraints(StreamReadConstraints.builder().maxNestingDepth(8).maxStringLength(MAX_BYTES).maxTokenCount(512).build()).build())
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES)
            .disable(DeserializationFeature.ACCEPT_FLOAT_AS_INT)
            .disable(tools.jackson.databind.MapperFeature.ALLOW_COERCION_OF_SCALARS).build();
    private final LibraryInteractiveCompositionService service;
    public LibraryInteractiveCompositionController(LibraryInteractiveCompositionService service){this.service=service;}

    @GetMapping
    public ResponseEntity<LibraryInteractiveCompositionService.View> get(@PathVariable UUID id){
        return noStore(service.get(id));
    }

    @PutMapping(consumes=MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<LibraryInteractiveCompositionService.View> edit(@PathVariable UUID id,HttpServletRequest request) throws IOException {
        if(request.getContentLengthLong()>MAX_BYTES) throw new IllegalArgumentException("Composição acima de 4 MiB.");
        byte[] bytes=request.getInputStream().readNBytes(MAX_BYTES+1);
        if(bytes.length>MAX_BYTES) throw new IllegalArgumentException("Composição acima de 4 MiB.");
        LibraryInteractiveCompositionService.Input input;
        try {input=JSON.readValue(bytes,LibraryInteractiveCompositionService.Input.class);}
        catch(RuntimeException invalid){throw new IllegalArgumentException("Composição inválida.");}
        return noStore(service.edit(id,input));
    }
    private static <T> ResponseEntity<T> noStore(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(body);}
}
