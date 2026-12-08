package br.com.arenadev.identity.oidc;

import br.com.arenadev.identity.account.StudentAccountService;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;

import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class StudentOidcSessionProfileTest {
    private final UUID accountId = UUID.randomUUID();

    private StudentOidcAccountController controller(String issuer, boolean verified) {
        var accounts = mock(StudentAccountService.class);
        when(accounts.findActiveVerifiedOidcAccount(eq(issuer), eq("subject-1")))
                .thenReturn(Optional.of(new StudentAccountService.AccountView(accountId, null)));
        return new StudentOidcAccountController(accounts, mock(ClientRegistrationRepository.class), mock(org.springframework.beans.factory.ObjectProvider.class));
    }

    private OidcUser principal(String issuer, boolean verified) {
        var token = new OidcIdToken("synthetic-test-token", Instant.now().minusSeconds(20),
                Instant.now().plusSeconds(300), Map.of("iss", issuer, "sub", "subject-1"));
        var principal = mock(OidcUser.class);
        when(principal.getIdToken()).thenReturn(token);
        when(principal.getFullName()).thenReturn("Aluno Teste");
        when(principal.getEmail()).thenReturn("aluno@example.test");
        when(principal.getEmailVerified()).thenReturn(verified);
        return principal;
    }

    @Test
    void verifiedGoogleProfileIsReturnedWithoutGrantingEnrollment() {
        var issuer = StudentOidcConfiguration.GOOGLE_ISSUER;
        var response = controller(issuer, true).session(principal(issuer, true));
        assertThat(response.getHeaders().getCacheControl()).contains("no-store");
        var body = response.getBody();
        assertThat(body).isNotNull();
        assertThat(body.accountId()).isEqualTo(accountId);
        assertThat(body.studentId()).isNull();
        assertThat(body.displayName()).isEqualTo("Aluno Teste");
        assertThat(body.email()).isEqualTo("aluno@example.test");
        assertThat(body.emailVerified()).isTrue();
        assertThat(body.provider()).isEqualTo("google");
    }

    @Test
    void unverifiedEmailIsNotAdvertisedAsVerified() {
        var issuer = StudentOidcConfiguration.GOOGLE_ISSUER;
        var body = controller(issuer, false).session(principal(issuer, false)).getBody();
        assertThat(body).isNotNull();
        assertThat(body.email()).isNull();
        assertThat(body.emailVerified()).isFalse();
        assertThat(body.studentId()).isNull();
    }
}
