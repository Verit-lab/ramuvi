package br.com.arenadev.integration.provider.notion;

import br.com.arenadev.integration.application.port.IntegrationCredentialStore;
import br.com.arenadev.integration.domain.IntegrationConnectionStatus;
import br.com.arenadev.integration.domain.LearningPlatformProvider;
import br.com.arenadev.integration.persistence.IntegrationConnectionRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.HashMap;
import java.util.HashSet;
import org.springframework.web.client.RestClientResponseException;

@Service
public class NotionPageDiscoveryService {
    private final IntegrationConnectionRepository connections;
    private final IntegrationCredentialStore credentials;
    private final RestClient client;
    private final String apiVersion;
    private final JsonMapper json;
    private final String fallbackToken;

    public NotionPageDiscoveryService(IntegrationConnectionRepository connections, IntegrationCredentialStore credentials,
            @Value("${app.integrations.notion.api-version:2022-06-28}") String apiVersion,
            @Value("${app.integrations.notion.base-url:https://api.notion.com/v1}") String baseUrl,
            JsonMapper json,
            @Value("${app.integrations.notion.token:}") String fallbackToken
    ) {
        this.connections = connections; this.credentials = credentials; this.apiVersion = apiVersion;
        this.client = RestClient.builder().baseUrl(baseUrl.replaceAll("/+$", "")).build();
        this.json = json;
        this.fallbackToken = fallbackToken == null ? "" : fallbackToken.trim();
    }

    public List<PageSummary> search(String query) {
        String token = activeToken();
        String normalized = query == null ? "" : query.trim();
        Map<String, Object> request = new HashMap<>();
        request.put("page_size", 100);
        request.put("filter", Map.of("property", "object", "value", "page"));
        if (!normalized.isBlank()) request.put("query", normalized);
        var pages = new ArrayList<PageSummary>();
        var cursors = new HashSet<String>();
        try {
            for (int pageNumber = 0; pageNumber < 10; pageNumber++) {
                String response = client.post().uri("/search").header("Authorization", "Bearer " + token)
                        .header("Notion-Version", apiVersion).contentType(MediaType.APPLICATION_JSON)
                        .body(request).retrieve().body(String.class);
                JsonNode root = json.readTree(response == null ? "{}" : response);
                if (!root.path("results").isArray()) throw new IllegalStateException("Resposta inválida ao listar páginas do Notion.");
                for (JsonNode page : root.path("results")) {
                    String id = page.path("id").asText();
                    String url = page.path("url").asText();
                    String title = pageTitle(page);
                    if (!id.isBlank()) pages.add(new PageSummary(id, title.isBlank() ? "Página sem título" : title,
                            url.isBlank() ? "https://www.notion.so/" + id.replace("-", "") : url));
                }
                if (!root.path("has_more").asBoolean(false)) return List.copyOf(pages);
                String cursor = root.path("next_cursor").asText("");
                if (cursor.isBlank() || !cursors.add(cursor)) throw new IllegalStateException("Paginação incompleta na busca do Notion.");
                request.put("start_cursor", cursor);
            }
            throw new IllegalArgumentException("A busca retornou páginas demais. Informe um título mais específico ou cole o link da página.");
        } catch (RestClientResponseException error) {
            int status = error.getStatusCode().value();
            if (status == 401 || status == 403) throw new IllegalArgumentException("A conexão do Notion expirou ou não tem acesso. Reconecte o workspace.", error);
            if (status == 429) throw new IllegalArgumentException("O Notion limitou as consultas. Tente novamente em instantes.", error);
            throw new IllegalStateException("Falha ao consultar páginas do Notion (HTTP " + status + ").", error);
        } catch (IllegalArgumentException | IllegalStateException error) {
            throw error;
        } catch (Exception error) {
            throw new IllegalStateException("Resposta inválida ao listar páginas do Notion.", error);
        }
    }

    private String activeToken() {
        for (var c : connections.findByProviderAndStatus(LearningPlatformProvider.NOTION, IntegrationConnectionStatus.ACTIVE)) {
            var material = credentials.read(c.getId());
            if (material.isPresent() && material.get().accessToken() != null && !material.get().accessToken().isBlank()) return material.get().accessToken();
        }
        if (!fallbackToken.isBlank()) return fallbackToken;
        throw new IllegalStateException("Conecte o Notion em Configurações → Integrações antes de buscar páginas.");
    }
    private String pageTitle(JsonNode page) {
        JsonNode props=page.path("properties"); var fields=props.properties().iterator();
        while(fields.hasNext()){JsonNode p=fields.next().getValue(); if("title".equals(p.path("type").asText())){StringBuilder out=new StringBuilder();for(JsonNode item:p.path("title"))out.append(item.path("plain_text").asText());return out.toString().trim();}}
        return "";
    }
    public record PageSummary(String id,String title,String url){}
}
