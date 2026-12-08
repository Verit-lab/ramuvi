package br.com.arenadev.integration.api;

import br.com.arenadev.integration.application.IntegrationConflictException;
import br.com.arenadev.shared.InternalFailureLog;
import br.com.arenadev.integration.application.IntegrationNotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(basePackageClasses = IntegrationAdminController.class)
public class IntegrationApiExceptionHandler {
    private static final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(IntegrationApiExceptionHandler.class);

    @ExceptionHandler(IntegrationNotFoundException.class)
    ProblemDetail notFound(IntegrationNotFoundException error) {
        var problem = ProblemDetail.forStatus(HttpStatus.NOT_FOUND);
        problem.setTitle("Integration resource not found");
        problem.setDetail(error.getMessage());
        return problem;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    ProblemDetail badRequest(IllegalArgumentException error) {
        var problem = ProblemDetail.forStatus(HttpStatus.BAD_REQUEST);
        problem.setTitle("Invalid integration request");
        problem.setDetail(error.getMessage());
        return problem;
    }

    @ExceptionHandler(IntegrationConflictException.class)
    ProblemDetail integrationConflict(IntegrationConflictException error) {
        var problem = ProblemDetail.forStatus(HttpStatus.CONFLICT);
        problem.setTitle("Integration link conflict");
        problem.setDetail(error.getMessage());
        return problem;
    }

    /**
     * Same contract as ApiExceptionHandler: a cause-less IllegalStateException is
     * a domain state conflict (409 with its message). With a cause it is an
     * internal/provider failure (crypto, upstream HTTP, parsing): safe diagnostic
     * metadata correlated by requestId, with a generic 500 response.
     */
    @ExceptionHandler(IllegalStateException.class)
    ProblemDetail conflict(IllegalStateException error) {
        if (error.getCause() != null) {
            InternalFailureLog.record(log, error);
            var problem = ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
            problem.setTitle("Integration internal error");
            problem.setDetail("Erro interno. Tente novamente; se persistir, verifique os logs do servidor.");
            return problem;
        }
        var problem = ProblemDetail.forStatus(HttpStatus.CONFLICT);
        problem.setTitle("Invalid integration state");
        problem.setDetail(error.getMessage());
        return problem;
    }
}
