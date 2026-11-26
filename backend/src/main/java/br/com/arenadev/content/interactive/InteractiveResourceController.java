package br.com.arenadev.content.interactive;

import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.io.IOException;
import java.util.List;
import java.util.UUID;

/** Teacher role + CSRF from SecurityConfig. Default OFF; no student or share endpoint. */
@RestController
@RequestMapping(value = "/api/library/interactive", produces = MediaType.APPLICATION_JSON_VALUE)
@ConditionalOnProperty(prefix = "app.interactive", name = "enabled", havingValue = "true")
public class InteractiveResourceController {
    private final InteractiveResourceService resources;
    public InteractiveResourceController(InteractiveResourceService resources) { this.resources = resources; }

    @GetMapping
    public ResponseEntity<List<InteractiveResourceService.ResourceSummary>> list(@RequestParam(defaultValue = "false") boolean archived) {
        return noStore(resources.list(archived));
    }

    @GetMapping("/{id}")
    public ResponseEntity<InteractiveResourceService.RevisionView> latest(@PathVariable UUID id) {
        return noStore(resources.latest(id));
    }

    @GetMapping("/{id}/revisions/{revision}")
    public ResponseEntity<InteractiveResourceService.RevisionView> revision(@PathVariable UUID id, @PathVariable int revision) {
        return noStore(resources.read(id, revision));
    }

    @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<InteractiveResourceService.RevisionView> create(HttpServletRequest request) throws IOException {
        var result = resources.importOrReuse(bounded(request));
        return ResponseEntity.status(result.reused() ? HttpStatus.OK : HttpStatus.CREATED)
                .header("X-Ramuvi-Resource-Reused", Boolean.toString(result.reused()))
                .cacheControl(CacheControl.noStore().cachePrivate()).body(result.revision());
    }

    @PutMapping(value = "/{id}", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<InteractiveResourceService.RevisionView> revise(@PathVariable UUID id,
            @RequestParam int expectedRevision, HttpServletRequest request) throws IOException {
        return noStore(resources.revise(id, expectedRevision, bounded(request)));
    }

    @PostMapping("/{id}/archive")
    public ResponseEntity<Void> archive(@PathVariable UUID id) {
        resources.archive(id, true);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping("/{id}/restore")
    public ResponseEntity<Void> restore(@PathVariable UUID id) {
        resources.archive(id, false);
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static byte[] bounded(HttpServletRequest request) throws IOException {
        int max = DeclarativeInteractiveContract.MAX_BYTES;
        if (request.getContentLengthLong() > max) throw new IllegalArgumentException("Documento acima de 64 KiB.");
        byte[] bytes = request.getInputStream().readNBytes(max + 1);
        if (bytes.length > max) throw new IllegalArgumentException("Documento acima de 64 KiB.");
        return bytes;
    }

    private static <T> ResponseEntity<T> noStore(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore().cachePrivate()).body(body);
    }
}
