package br.com.arenadev.identity.oidc;

import br.com.arenadev.identity.account.StudentAccountService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.ArrayList;
import java.util.List;

/**
 * Session endpoint does not accept account IDs, email or student identifiers.
 * It checks the active external identity against DB on EACH request.
 * Student API stays separate from /api/auth (teacher) and /api/join (guest).
 */
@RestController
@RequestMapping("/api/student-account")
@ConditionalOnProperty(prefix = "app.student-identity.oidc", name = "enabled", havingValue = "true")
public class StudentOidcAccountController {
    private final StudentAccountService accounts;
    private final ClientRegistrationRepository clients;

    private final org.springframework.beans.factory.ObjectProvider<StudentOidcLinkAdapter> linkAdapter;

    public StudentOidcAccountController(StudentAccountService accounts,
                                        ClientRegistrationRepository clients,
                                        org.springframework.beans.factory.ObjectProvider<StudentOidcLinkAdapter> linkAdapter) {
        this.accounts = accounts;
        this.clients = clients;
        this.linkAdapter = linkAdapter;
    }

    @GetMapping("/providers")
    public ResponseEntity<List<ProviderView>> providers() {
        List<ProviderView> available = new ArrayList<>();
        for (String provider : List.of("google", "microsoft")) {
            var registration = clients.findByRegistrationId(provider);
            if (registration != null) {
                available.add(new ProviderView(provider, registration.getClientName(),
                        "/api/student-oidc/authorization/" + provider));
            }
        }
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(available);
    }

    @GetMapping("/session")
    public ResponseEntity<StudentSessionView> session(@AuthenticationPrincipal OidcUser principal) {
        if (principal == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String issuer = principal.getIdToken().getClaimAsString("iss");
        String subject = principal.getIdToken().getClaimAsString("sub");
        var account = accounts.findActiveVerifiedOidcAccount(issuer, subject)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        // Profile claims come only from the validated Spring OIDC principal. They are
        // display data, NOT authorization or evidence of a classroom enrollment.
        // An unverified e-mail is not presented as a verified contact address.
        String name = limited(principal.getFullName(), 160);
        boolean emailVerified = Boolean.TRUE.equals(principal.getEmailVerified());
        String email = emailVerified ? limited(principal.getEmail(), 254) : null;
        String provider = StudentOidcConfiguration.GOOGLE_ISSUER.equals(issuer) ? "google" : "microsoft";
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new StudentSessionView(account.accountId(), account.studentId(), "STUDENT",
                        name, email, emailVerified && email != null, provider));
    }

    /**
     * I02 read model. canLink is true only when the I01 flow is enabled and the account has an active student.
     * Removal requires a different active identity with a configured provider; the adapter rechecks both proofs.
     */
    @GetMapping("/access-methods")
    public ResponseEntity<AccessMethodsView> accessMethods(@AuthenticationPrincipal OidcUser principal) {
        if (principal == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        String issuer = principal.getIdToken().getClaimAsString("iss");
        String subject = principal.getIdToken().getClaimAsString("sub");
        var snapshot = accounts.listAccessMethods(issuer, subject)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        var adapter = linkAdapter.getIfAvailable();
        boolean canLink = adapter != null && adapter.available()
                && accounts.findActiveVerifiedOidcAccount(issuer, subject)
                        .map(view -> view.studentId() != null).orElse(false);
        boolean canRemove = canLink && snapshot.methods().stream().anyMatch(method ->
                method.active() && !method.current() && adapter.supports(method.provider()));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new AccessMethodsView(snapshot.accountId(), snapshot.methods(), canLink, canRemove));
    }

    public record AccessMethodsView(java.util.UUID accountId, List<StudentAccountService.AccessMethodView> methods,
                                    boolean canLink, boolean canRemove) { }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest servletRequest) {
        var adapter = linkAdapter.getIfAvailable();
        if (adapter != null) adapter.invalidateSession(servletRequest);
        HttpSession session = servletRequest.getSession(false);
        if (session != null) session.invalidate();
        SecurityContextHolder.clearContext();
        return ResponseEntity.noContent().cacheControl(CacheControl.noStore()).build();
    }

    public record ProviderView(String id, String name, String path) { }
    private static String limited(String value, int maxLength) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.strip();
        return trimmed.length() > maxLength ? trimmed.substring(0, maxLength) : trimmed;
    }

    public record StudentSessionView(java.util.UUID accountId, java.util.UUID studentId, String role,
                                     String displayName, String email, boolean emailVerified,
                                     String provider) { }
}
