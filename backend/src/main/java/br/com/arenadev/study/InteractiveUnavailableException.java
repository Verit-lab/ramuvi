package br.com.arenadev.study;

/**
 * ADR-0090 / I6b.0: explicit HTTP contract (409, code INTERACTIVE_UNAVAILABLE) when a stage
 * with interactive resources cannot be studied: start/complete refused, nothing persisted.
 * The message is user-facing and contains no resource identifiers.
 */
public class InteractiveUnavailableException extends RuntimeException {
    public static final String CODE = "INTERACTIVE_UNAVAILABLE";

    public InteractiveUnavailableException(String message) {
        super(message);
    }
}
