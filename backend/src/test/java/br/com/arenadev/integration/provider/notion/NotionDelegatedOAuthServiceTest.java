package br.com.arenadev.integration.provider.notion;

import br.com.arenadev.integration.application.IntegrationConnectionService;
import br.com.arenadev.integration.application.port.IntegrationCredentialStore;
import br.com.arenadev.integration.domain.LearningPlatformProvider;
import br.com.arenadev.integration.persistence.IntegrationConnectionEntity;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.*;

class NotionDelegatedOAuthServiceTest {
    @Test
    void exchangesAuthorizationCodeAsJsonAndConsumesState() throws Exception {
        var captured = new AtomicReference<String>();
        var contentType = new AtomicReference<String>();
        var version = new AtomicReference<String>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/oauth/token", exchange -> {
            contentType.set(exchange.getRequestHeaders().getFirst("Content-Type"));
            version.set(exchange.getRequestHeaders().getFirst("Notion-Version"));
            captured.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            byte[] response = """
                    {"access_token":"test-access","workspace_id":"test-workspace","workspace_name":"Teste"}
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, response.length);
            try (var output = exchange.getResponseBody()) { output.write(response); }
        });
        server.start();
        try {
            var settings = new NotionOAuthSettings("test-id", "test-secret", "https://example.test/api/callback");
            var credentials = mock(IntegrationCredentialStore.class);
            var connections = mock(IntegrationConnectionService.class);
            var connection = mock(IntegrationConnectionEntity.class);
            var id = UUID.randomUUID();
            when(connection.getId()).thenReturn(id);
            when(connections.create(LearningPlatformProvider.NOTION, "Notion · Teste", "test-workspace")).thenReturn(connection);
            when(credentials.store(eq(id), any())).thenReturn("test-reference");
            var oauth = new NotionDelegatedOAuthService(settings, credentials, connections, "https://example.test",
                    "test-only", "2022-06-28", "http://127.0.0.1:" + server.getAddress().getPort() + "/v1");
            var session = new MockHttpSession();
            String state = java.util.Arrays.stream(URI.create(oauth.authorizationUrl(session)).getQuery().split("&"))
                    .filter(part -> part.startsWith("state=")).findFirst().orElseThrow().substring(6);
            var result = oauth.complete("test-code", state, session);
            assertThat(result.connectionId()).isEqualTo(id);
            assertThat(contentType.get()).startsWith("application/json");
            assertThat(version.get()).isEqualTo("2022-06-28");
            var payload = tools.jackson.databind.json.JsonMapper.builder().build().readTree(captured.get());
            assertThat(payload.path("grant_type").asText()).isEqualTo("authorization_code");
            assertThat(payload.path("code").asText()).isEqualTo("test-code");
            assertThat(payload.path("redirect_uri").asText()).isEqualTo("https://example.test/api/callback");
            verify(connections).activate(id);
            assertThatThrownBy(() -> oauth.complete("test-code", state, session)).isInstanceOf(IllegalArgumentException.class);
        } finally {
            server.stop(0);
        }
    }
}
