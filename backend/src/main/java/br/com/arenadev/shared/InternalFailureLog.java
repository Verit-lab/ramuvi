package br.com.arenadev.shared;

import org.slf4j.Logger;

/** Internal failure diagnostics without exception messages, provider bodies,
 * SQL values or stack rendering. Correlation comes from the request MDC.
 * Deliberately logs only class names and an application code location. */
public final class InternalFailureLog {
    private InternalFailureLog() {}

    public static void record(Logger log, Throwable failure) {
        log.error("Falha interna não tratada {}", diagnostic(failure));
    }

    /** Operation must be a trusted description, never a request or exception payload. */
    public static void warn(Logger log, String operation, Throwable failure) {
        log.warn("{} {}", operation, diagnostic(failure));
    }

    private static String diagnostic(Throwable failure) {
        Throwable root = failure;
        // Bound traversal even for a malformed or cyclic cause chain.
        for (int i = 0; i < 16 && root.getCause() != null && root.getCause() != root; i++) {
            root = root.getCause();
        }
        String location = "unavailable";
        for (StackTraceElement frame : failure.getStackTrace()) {
            if (frame.getClassName().startsWith("br.com.arenadev.")) {
                location = frame.getClassName() + "#" + frame.getMethodName() + ":" + frame.getLineNumber();
                break;
            }
        }
        return "type=" + failure.getClass().getName() + " cause=" + root.getClass().getName() + " location=" + location;
    }
}
