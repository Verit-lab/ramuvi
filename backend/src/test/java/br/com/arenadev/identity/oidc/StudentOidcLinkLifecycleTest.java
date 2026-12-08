package br.com.arenadev.identity.oidc;

import br.com.arenadev.identity.account.StudentAccountService;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.core.context.SecurityContextImpl;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;

import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

/** Deterministic intent lifecycle; no provider calls or wall-clock waits. */
class StudentOidcLinkLifecycleTest {
    private final Instant now = Instant.parse("2026-12-06T12:00:00Z");
    private final Clock clock = mock(Clock.class);
    private final StudentAccountService accounts = mock(StudentAccountService.class);
    private final UUID owner = UUID.randomUUID();
    private final StudentAccountService.VerifiedIdentity identity = new StudentAccountService.VerifiedIdentity(
            StudentAccountService.Method.OIDC, StudentOidcConfiguration.GOOGLE_ISSUER, "synthetic-subject");
    private final MockHttpServletRequest request = new MockHttpServletRequest();

    StudentOidcLinkLifecycleTest() {
        when(clock.instant()).thenReturn(now);
        when(accounts.findActiveVerifiedOidcAccount(identity.issuer(), identity.subject()))
                .thenReturn(Optional.of(new StudentAccountService.AccountView(owner, UUID.randomUUID())));
        var authorities = List.of(new SimpleGrantedAuthority("ROLE_STUDENT"));
        var token = new OidcIdToken("synthetic", now, now.plusSeconds(300), Map.of("iss", identity.issuer(), "sub", identity.subject()));
        var principal = new DefaultOidcUser(authorities, token);
        var context = new SecurityContextImpl(UsernamePasswordAuthenticationToken.authenticated(principal, "", authorities));
        var session = new MockHttpSession();
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        request.setSession(session);
    }

    private StudentOidcLinkAdapter adapter() {
        var google = StudentOidcConfiguration.registration("google", identity.issuer(), "synthetic-client", "synthetic-secret",
                StudentOidcConfiguration.GOOGLE_AUTHORIZATION, StudentOidcConfiguration.GOOGLE_TOKEN,
                StudentOidcConfiguration.GOOGLE_JWKS, "http://localhost:3000");
        return new StudentOidcLinkAdapter(accounts, new InMemoryClientRegistrationRepository(google),
                "http://localhost:3000", false, clock);
    }

    @Test
    void absoluteTtlExpiresAtBoundaryAndCannotBeConfirmedOrRevived() {
        var adapter = adapter();
        adapter.start(request, identity, owner, "google");
        var status = adapter.status(request, identity).orElseThrow();
        assertThat(status.expiresAt()).isEqualTo(now.plusSeconds(300));
        when(clock.instant()).thenReturn(now.plusSeconds(299));
        assertThat(adapter.status(request, identity)).isPresent();
        when(clock.instant()).thenReturn(now.plusSeconds(300));
        assertThat(adapter.status(request, identity)).isEmpty();
        assertThatThrownBy(() -> adapter.confirm(request, identity, status.intentId())).isInstanceOf(IllegalArgumentException.class);
        adapter.purgeExpired();
        assertThat(adapter.status(request, identity)).isEmpty();
        verify(accounts, never()).linkVerifiedOidcIdentity(any(), any());
        verify(accounts, never()).removeVerifiedOidcIdentity(any(), any());
    }

    @Test
    void restartAndSessionIdRotationDiscardPriorIntent() {
        var adapter = adapter();
        adapter.start(request, identity, owner, "google");
        var status = adapter.status(request, identity).orElseThrow();
        assertThat(adapter().status(request, identity)).isEmpty();
        request.changeSessionId();
        assertThat(adapter.status(request, identity)).isEmpty();
        assertThatThrownBy(() -> adapter.confirm(request, identity, status.intentId())).isInstanceOf(IllegalArgumentException.class);
        verify(accounts, never()).linkVerifiedOidcIdentity(any(), any());
    }
}
