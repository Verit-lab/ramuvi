package br.com.arenadev.integration.provider.notion;

import br.com.arenadev.integration.application.port.IntegrationCredentialStore;
import br.com.arenadev.integration.persistence.IntegrationConnectionRepository;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicInteger;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

class NotionPageDiscoveryServiceTest {
    @Test
    void searchesBeyondFirstPageUsingConfiguredTokenAndJsonQuery() throws Exception {
        var requests = new AtomicInteger();
        var json = JsonMapper.builder().build();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v1/search", exchange -> {
            var body = json.readTree(exchange.getRequestBody());
            int request = requests.incrementAndGet();
            boolean valid = "Bearer test-token".equals(exchange.getRequestHeaders().getFirst("Authorization"))
                    && "SQL \"básico\"".equals(body.path("query").asText())
                    && (request == 1 || "second-page".equals(body.path("start_cursor").asText()));
            String payload = !valid ? "{}" : request == 1 ? """
                    {"results":[{"id":"12345678-90ab-cdef-1234-567890abcdef","url":"https://app.notion.com/p/test/1234567890abcdef1234567890abcdef","properties":{}}],
                     "has_more":true,"next_cursor":"second-page"}
                    """ : """
                    {"results":[{"id":"22345678-90ab-cdef-1234-567890abcdef","properties":{}}],"has_more":false}
                    """;
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(valid ? 200 : 400, bytes.length);
            try (var out = exchange.getResponseBody()) { out.write(bytes); }
        });
        server.start();
        try {
            var service = new NotionPageDiscoveryService(mock(IntegrationConnectionRepository.class),
                    mock(IntegrationCredentialStore.class), "2022-06-28",
                    "http://127.0.0.1:" + server.getAddress().getPort() + "/v1", json, "test-token");
            var pages = service.search("SQL \"básico\"");
            assertThat(pages).hasSize(2);
            assertThat(pages.getLast().url()).isEqualTo("https://www.notion.so/2234567890abcdef1234567890abcdef");
            assertThat(requests.get()).isEqualTo(2);
        } finally { server.stop(0); }
    }
}
