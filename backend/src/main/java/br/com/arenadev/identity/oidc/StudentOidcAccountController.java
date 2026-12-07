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

    public StudentOidcAccountController(StudentAccountService accounts,
                                        ClientRegistrationRepository clients) {
        this.accounts = accounts;
        this.clients = clients;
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
     * I02 read-only. Linking is not offered (the I01 mutating flow is not implemented) and removal is
     * deferred until fresh proof of the current identity plus a proven alternative exists.
     */
    @GetMapping("/access-methods")
    public ResponseEntity<AccessMethodsView> accessMethods(@AuthenticationPrincipal OidcUser principal) {
        if (principal == null) throw new ResponseStatusException(HttpStatus.UNAUTHORIZED);
        var snapshot = accounts.listAccessMethods(
                principal.getIdToken().getClaimAsString("iss"), principal.getIdToken().getClaimAsString("sub"))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(new AccessMethodsView(snapshot.accountId(), snapshot.methods(), false, false));
    }

    public record AccessMethodsView(java.util.UUID accountId, List<StudentAccountService.AccessMethodView> methods,
                                    boolean canLink, boolean canRemove) { }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(HttpServletRequest servletRequest) {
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
