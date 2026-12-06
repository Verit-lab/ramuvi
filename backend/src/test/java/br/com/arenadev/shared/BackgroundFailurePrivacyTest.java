package br.com.arenadev.shared;

import br.com.arenadev.session.ClassSessionRepository;
import br.com.arenadev.session.LiveSessionExpirySweep;
import br.com.arenadev.session.SessionService;
import br.com.arenadev.submission.ActivitySubmissionRepository;
import br.com.arenadev.submission.SubmissionDeadlineService;
import br.com.arenadev.submission.SubmissionDeadlineSweep;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import java.util.List;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(OutputCaptureExtension.class)
class BackgroundFailurePrivacyTest {
    private RuntimeException privateFailure() {
        return new IllegalStateException("SYNTHETIC_PRIVATE_ANSWER", new IllegalArgumentException("SYNTHETIC_PRIVATE_TOKEN"));
    }

    @Test
    void liveSweepKeepsProcessingWithoutRenderingException(CapturedOutput output) {
        var repository = mock(ClassSessionRepository.class);
        var service = mock(SessionService.class);
        var first = UUID.randomUUID(); var second = UUID.randomUUID();
        when(repository.findExpiredIds(any(), any(), any())).thenReturn(List.of(first, second));
        when(service.expireIfDue(eq(first), any())).thenThrow(privateFailure());
        new LiveSessionExpirySweep(repository, service).sweep();
        verify(service).expireIfDue(eq(second), any());
        assertThat(output).contains("Não foi possível encerrar sessão", first.toString(), "IllegalStateException", "IllegalArgumentException")
                .doesNotContain("SYNTHETIC_PRIVATE_ANSWER", "SYNTHETIC_PRIVATE_TOKEN");
    }

    @Test
    void deadlineSweepKeepsProcessingWithoutRenderingException(CapturedOutput output) {
        var repository = mock(ActivitySubmissionRepository.class);
        var service = mock(SubmissionDeadlineService.class);
        var first = UUID.randomUUID(); var second = UUID.randomUUID();
        when(repository.findExpiredIds(any(), any(), any())).thenReturn(List.of(first, second));
        when(service.expireIfDue(first)).thenThrow(privateFailure());
        new SubmissionDeadlineSweep(repository, service).sweep();
        verify(service).expireIfDue(second);
        assertThat(output).contains("Não foi possível finalizar tentativa", first.toString(), "IllegalStateException", "IllegalArgumentException")
                .doesNotContain("SYNTHETIC_PRIVATE_ANSWER", "SYNTHETIC_PRIVATE_TOKEN");
    }
}
