package br.com.arenadev.content.interactive;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * ADR-0090 (I6b.0): single source of truth for the three semantic capabilities of
 * interactive resources — AUTHORING, PUBLICATION and DELIVERY — so that switching
 * one of them off never silently turns delivered content into an empty stage.
 *
 * <p>Minimal configuration: the existing {@code app.interactive.enabled} plus an
 * optional {@code app.interactive.mode}. Compatibility rules (fail closed):
 * <ul>
 *   <li>mode unset, enabled=false → {@link Mode#DISABLED} (previous default);</li>
 *   <li>mode unset, enabled=true (legacy) → {@link Mode#AUTHORING}: never publication
 *       without an explicit mode;</li>
 *   <li>an explicit mode must agree with {@code enabled}, which still gates whether the
 *       teacher authoring endpoints are registered at all. Disagreement or an unknown
 *       mode aborts startup instead of guessing.</li>
 * </ul>
 * Delivery is only the authorization to hand pinned revisions to an already
 * authorized study context; it never replaces study authorization.
 */
@Component
public class InteractiveCapabilityPolicy {

    public enum Mode {
        /** No new operations; delivery explicitly unavailable. */
        DISABLED(false, false, false),
        /** Teacher edit and preview; no publication or student delivery. */
        AUTHORING(true, false, true),
        /** Authoring, publication and delivery. */
        ENABLED(true, true, true),
        /** Delivery of already published content only. */
        DELIVERY_ONLY(false, false, true),
        /** Operational interruption: delivery and stage completion unavailable, progress kept. */
        DELIVERY_SUSPENDED(false, false, false);

        private final boolean authoring;
        private final boolean publication;
        private final boolean teacherPreview;

        Mode(boolean authoring, boolean publication, boolean teacherPreview) {
            this.authoring = authoring;
            this.publication = publication;
            this.teacherPreview = teacherPreview;
        }
    }

    private final Mode mode;

    public InteractiveCapabilityPolicy(
            @Value("${app.interactive.enabled:false}") boolean authoringEndpointsEnabled,
            @Value("${app.interactive.mode:}") String configuredMode) {
        this.mode = resolve(authoringEndpointsEnabled, configuredMode);
    }

    public static Mode resolve(boolean authoringEndpointsEnabled, String configuredMode) {
        if (configuredMode == null || configuredMode.isBlank()) {
            return authoringEndpointsEnabled ? Mode.AUTHORING : Mode.DISABLED;
        }
        Mode mode;
        try {
            mode = Mode.valueOf(configuredMode.strip().toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException unknown) {
            throw new IllegalStateException("APP_INTERACTIVE_MODE inválido: use DISABLED, AUTHORING, ENABLED, "
                    + "DELIVERY_ONLY ou DELIVERY_SUSPENDED.");
        }
        if (mode.authoring != authoringEndpointsEnabled) {
            throw new IllegalStateException("APP_INTERACTIVE_MODE=" + mode + " exige APP_INTERACTIVE_ENABLED="
                    + mode.authoring + " (endpoints de autoria).");
        }
        return mode;
    }

    public Mode mode() { return mode; }

    public boolean authoringAllowed() { return mode.authoring; }

    public boolean publicationAllowed() { return mode.publication; }

    public boolean deliveryAllowed() { return mode == Mode.ENABLED || mode == Mode.DELIVERY_ONLY; }

    /** Teacher preview of pinned revisions (ROLE_TEACHER only; never a student path). */
    public boolean teacherPreviewAllowed() { return mode.teacherPreview; }

    /** User-facing reason when delivery is not allowed; null when it is. */
    public String deliveryUnavailableReason() {
        return switch (mode) {
            case ENABLED, DELIVERY_ONLY -> null;
            case DELIVERY_SUSPENDED -> "A entrega de recursos interativos está temporariamente suspensa. "
                    + "Seu progresso foi preservado; tente novamente mais tarde.";
            case AUTHORING -> "Os recursos interativos desta etapa ainda não foram liberados para estudo.";
            case DISABLED -> "Os recursos interativos estão indisponíveis neste servidor.";
        };
    }

    public String teacherPreviewUnavailableReason() {
        return mode.teacherPreview ? null : deliveryUnavailableReason();
    }
}
