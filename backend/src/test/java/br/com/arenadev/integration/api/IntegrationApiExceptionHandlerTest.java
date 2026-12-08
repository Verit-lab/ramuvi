package br.com.arenadev.integration.api;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;

@ExtendWith(OutputCaptureExtension.class)
class IntegrationApiExceptionHandlerTest {
    // Synthetic canaries only; never real credentials.
    private static final String SECRET_CANARY = "Bearer SYNTH-CANARY-TOKEN-7f3a";
    private static final String PII_CANARY = "canary.student@example.invalid";

    private final IntegrationApiExceptionHandler handler = new IntegrationApiExceptionHandler();

    @Test
    void providerFailureWithCauseIsA500WithoutLeakingAndIsLogged(CapturedOutput output) {
        var failure = new IllegalStateException(
                "Falha ao consultar páginas do Notion (HTTP 502) " + PII_CANARY,
                new RuntimeException("upstream said " + SECRET_CANARY));

        var problem = handler.conflict(failure);

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR.value());
        assertThat(problem.getDetail()).contains("Erro interno")
                .doesNotContain(SECRET_CANARY).doesNotContain(PII_CANARY).doesNotContain("HTTP 502");
        assertThat(problem.getTitle()).doesNotContain(SECRET_CANARY).doesNotContain(PII_CANARY);
        // Diagnostic class and application frame remain; never log raw causes.
        assertThat(output).contains("Falha interna não tratada")
                .contains("IllegalStateException").contains("RuntimeException")
                .doesNotContain(SECRET_CANARY, PII_CANARY, "HTTP 502");
    }

    @Test
    void domainStateConflictWithoutCauseKeepsUsefulMessage() {
        var problem = handler.conflict(new IllegalStateException("Estado atual inválido para a operação: RUNNING"));

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.CONFLICT.value());
        assertThat(problem.getDetail()).isEqualTo("Estado atual inválido para a operação: RUNNING");
    }

    @Test
    void curatedBadRequestWithCauseKeepsUserFacingMessage() {
        var problem = handler.badRequest(new IllegalArgumentException(
                "O Notion limitou as consultas. Tente novamente em instantes.",
                new RuntimeException(SECRET_CANARY)));

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST.value());
        assertThat(problem.getDetail()).isEqualTo("O Notion limitou as consultas. Tente novamente em instantes.")
                .doesNotContain(SECRET_CANARY);
    }
}
