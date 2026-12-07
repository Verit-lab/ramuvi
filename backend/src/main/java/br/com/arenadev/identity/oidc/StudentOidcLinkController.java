package br.com.arenadev.identity.oidc;

import br.com.arenadev.identity.account.StudentAccountService.Method;
import br.com.arenadev.identity.account.StudentAccountService.VerifiedIdentity;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.net.URI;

/**
 * I01 routes, only with OIDC + {@code app.student-identity.account-link.enabled} (flag OFF => no routes).
 * Role STUDENT comes from the SecurityConfig matcher for /api/student-account/**; POSTs are CSRF-protected
 * (not in the ignore list). No external identifier is accepted from or returned to the browser.
 */
@RestController
@RequestMapping("/api/student-account/link")
@ConditionalOnProperty(prefix = "app.student-identity", name = {"oidc.enabled", "account-link.enabled"},
        havingValue = "true")
public class StudentOidcLinkController {
    private final StudentOidcLinkAdapter adapter;

    public StudentOidcLinkController(StudentOidcLinkAdapter adapter) {
        this.adapter = adapter;
    }

    /** {@code operation}: absent/"LINK" or "REMOVE". The identity to remove is proven by provider login, never sent. */
    public record StartRequest(java.util.UUID accountId, String provider, String operation) { }
    public record IntentRequest(java.util.UUID intentId) { }
    public record StartView(String authorizationUrl) { }
    public record StatusView(java.util.UUID intentId, java.util.UUID accountId, String phase, String targetProvider, String targetName, java.time.Instant expiresAt, String operation) { }

    @PostMapping("/start")
    public ResponseEntity<StartView> start(@AuthenticationPrincipal OidcUser principal,
                                           HttpServletRequest request, @RequestBody StartRequest body) {
        try {
            StudentOidcLinkAdapter.Operation operation = body == null || body.operation() == null
                    ? StudentOidcLinkAdapter.Operation.LINK
                    : StudentOidcLinkAdapter.Operation.valueOf(body.operation());
            return noStore(ResponseEntity.ok()).body(new StartView(
                    adapter.start(request, identity(principal), body == null ? null : body.accountId(),
                            body == null ? null : body.provider(), operation)));
        } catch (IllegalArgumentException refused) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vínculo indisponível.");
        }
    }

    /** Provider redirect (browser GET). Never selects the target; the target comes from the stored intent. */
    @GetMapping("/callback/{registrationId}")
    public ResponseEntity<Void> callback(@AuthenticationPrincipal OidcUser principal, HttpServletRequest request,
                                         @PathVariable String registrationId,
                                         @RequestParam(required = false) String code,
                                         @RequestParam(required = false) String state,
                                         @RequestParam(required = false) String error) {
        String location;
        try {
            location = adapter.callback(request, registrationId, code, state, error, identity(principal));
        } catch (IllegalArgumentException refused) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vínculo indisponível.");
        }
        return ResponseEntity.status(HttpStatus.FOUND).header(HttpHeaders.LOCATION, URI.create(location).toString())
                .cacheControl(CacheControl.noStore()).build();
    }

    @GetMapping("/status")
    public ResponseEntity<StatusView> status(@AuthenticationPrincipal OidcUser principal, HttpServletRequest request) {
        var status = adapter.status(request, identity(principal))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND));
        return noStore(ResponseEntity.ok()).body(new StatusView(status.intentId(), status.accountId(), status.phase().name(), status.targetProvider(),
                status.targetName(), status.expiresAt(), status.operation().name()));
    }

    @PostMapping("/confirm")
    public ResponseEntity<Void> confirm(@AuthenticationPrincipal OidcUser principal, HttpServletRequest request, @RequestBody IntentRequest body) {
        try {
            adapter.confirm(request, identity(principal), body == null ? null : body.intentId());
        } catch (IllegalArgumentException refused) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vínculo indisponível.");
        }
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    @PostMapping("/cancel")
    public ResponseEntity<Void> cancel(@AuthenticationPrincipal OidcUser principal, HttpServletRequest request, @RequestBody IntentRequest body) {
        try {
            adapter.cancel(request, identity(principal), body == null ? null : body.intentId());
        } catch (IllegalArgumentException refused) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Vínculo indisponível.");
        }
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    private static ResponseEntity.BodyBuilder noStore(ResponseEntity.BodyBuilder builder) {
        return builder.cacheControl(CacheControl.noStore());
    }

    private static VerifiedIdentity identity(OidcUser principal) {
        if (principal == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        try {
            return new VerifiedIdentity(Method.OIDC, principal.getIdToken().getClaimAsString("iss"),
                    principal.getIdToken().getClaimAsString("sub"));
        } catch (RuntimeException invalid) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        }
    }
}
