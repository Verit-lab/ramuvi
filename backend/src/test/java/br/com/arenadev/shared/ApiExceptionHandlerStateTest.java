package br.com.arenadev.shared;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpStatus;

import static org.assertj.core.api.Assertions.assertThat;

@ExtendWith(OutputCaptureExtension.class)
class ApiExceptionHandlerStateTest {
    private final ApiExceptionHandler handler = new ApiExceptionHandler();

    @Test
    void domainStateConflictIsA409WithItsMessage() {
        var response = handler.illegalState(new IllegalStateException("Somente entregas enviadas podem entrar em correção."));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.CONFLICT);
        assertThat(response.getBody()).containsEntry("message", "Somente entregas enviadas podem entrar em correção.");
    }

    @Test
    void internalFailureIsA500WithoutLeakingDetails(CapturedOutput output) {
        var response = handler.illegalState(
                new IllegalStateException("Falha ao serializar evento em tempo real.", new RuntimeException("SYNTHETIC_PRIVATE_DATA", new IllegalArgumentException("SYNTHETIC_TOKEN"))));
        assertThat(response.getStatusCode()).isEqualTo(HttpStatus.INTERNAL_SERVER_ERROR);
        assertThat(String.valueOf(response.getBody().get("message")))
                .doesNotContain("SYNTHETIC_PRIVATE_DATA", "SYNTHETIC_TOKEN").contains("Erro interno");
        assertThat(output).contains("Falha interna não tratada", "IllegalStateException", "IllegalArgumentException")
                .doesNotContain("SYNTHETIC_PRIVATE_DATA", "SYNTHETIC_TOKEN");
    }
}
