package br.com.arenadev.identity.oidc;

import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;

import static org.assertj.core.api.Assertions.assertThat;

/** Local HTTP contract only; never contacts the actual Microsoft tenant. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.oidc.microsoft-client-id=synthetic-microsoft-client",
        "app.student-identity.oidc.microsoft-client-secret=synthetic-microsoft-secret",
        "app.student-identity.oidc.microsoft-tenant-id=550e8400-e29b-41d4-a716-446655440000",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=oauth-teacher",
        "app.teacher.password=oauth-test-password"
})
class StudentMicrosoftOidcRoutesIT {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, StudentMicrosoftOidcRoutesIT.class);
    }

    @LocalServerPort private int port;

    @Test
    void microsoftOnlyUsesTenantBoundRedirectPkceAndAccountSelection() throws Exception {
        var browser = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
        var providers = get(browser, "/api/student-account/providers");
        assertThat(providers.statusCode()).isEqualTo(200);
        assertThat(providers.body()).contains("microsoft", "/api/student-oidc/authorization/microsoft")
                .doesNotContain("google", "synthetic-microsoft-secret");
        var response = get(browser, "/api/student-oidc/authorization/microsoft");
        assertThat(response.statusCode()).isEqualTo(302);
        assertThat(response.headers().firstValue("Location").orElseThrow())
                .startsWith("https://login.microsoftonline.com/550e8400-e29b-41d4-a716-446655440000/oauth2/v2.0/authorize?")
                .contains("response_type=code", "client_id=synthetic-microsoft-client", "scope=openid",
                        "state=", "nonce=", "code_challenge=", "code_challenge_method=S256", "prompt=select_account",
                        "redirect_uri=http://localhost:3000/api/student-oidc/callback/microsoft")
                .doesNotContain("synthetic-microsoft-secret");
        assertThat(get(browser, "/api/student-account/session").statusCode()).isEqualTo(401);
        assertThat(get(browser, "/api/classrooms").statusCode()).isEqualTo(401);
    }

    private HttpResponse<String> get(HttpClient client, String path) throws Exception {
        return client.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).GET().build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
