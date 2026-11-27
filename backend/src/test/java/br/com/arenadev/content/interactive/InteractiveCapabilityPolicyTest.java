package br.com.arenadev.content.interactive;

import br.com.arenadev.content.interactive.InteractiveCapabilityPolicy.Mode;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** ADR-0090 / B04: capability matrix and legacy flag compatibility (no Spring, no database). */
class InteractiveCapabilityPolicyTest {

    @ParameterizedTest
    @CsvSource({
            // enabled, mode, authoring, publication, delivery, teacherPreview
            "false, ,                   false, false, false, false",
            "true,  ,                   true,  false, false, true",
            "false, DISABLED,           false, false, false, false",
            "true,  AUTHORING,          true,  false, false, true",
            "true,  ENABLED,            true,  true,  true,  true",
            "false, DELIVERY_ONLY,      false, false, true,  true",
            "false, delivery_suspended, false, false, false, false",
    })
    void matrix(boolean enabled, String mode, boolean authoring, boolean publication,
                boolean delivery, boolean preview) {
        var policy = new InteractiveCapabilityPolicy(enabled, mode);
        assertThat(policy.authoringAllowed()).isEqualTo(authoring);
        assertThat(policy.publicationAllowed()).isEqualTo(publication);
        assertThat(policy.deliveryAllowed()).isEqualTo(delivery);
        assertThat(policy.teacherPreviewAllowed()).isEqualTo(preview);
        // Never a silent "empty" state: every mode without delivery explains why.
        assertThat(policy.deliveryUnavailableReason() == null).isEqualTo(delivery);
        assertThat(policy.teacherPreviewUnavailableReason() == null).isEqualTo(preview);
    }

    @Test
    void defaultIsDisabledAndLegacyTrueNeverPublishes() {
        assertThat(InteractiveCapabilityPolicy.resolve(false, null)).isEqualTo(Mode.DISABLED);
        assertThat(InteractiveCapabilityPolicy.resolve(false, "  ")).isEqualTo(Mode.DISABLED);
        assertThat(InteractiveCapabilityPolicy.resolve(true, "")).isEqualTo(Mode.AUTHORING);
        assertThat(new InteractiveCapabilityPolicy(true, null).publicationAllowed()).isFalse();
    }

    @Test
    void authoringOffKeepsDeliveryOfPublishedOnlyInDeliveryOnly() {
        var deliveryOnly = new InteractiveCapabilityPolicy(false, "DELIVERY_ONLY");
        assertThat(deliveryOnly.authoringAllowed()).isFalse();
        assertThat(deliveryOnly.deliveryAllowed()).isTrue();
        var suspended = new InteractiveCapabilityPolicy(false, "DELIVERY_SUSPENDED");
        assertThat(suspended.deliveryUnavailableReason()).contains("suspensa").contains("progresso foi preservado");
    }

    @Test
    void inconsistentOrUnknownConfigurationFailsClosedAtStartup() {
        // enabled=false must never register authoring endpoints / allow publication.
        assertThatThrownBy(() -> InteractiveCapabilityPolicy.resolve(false, "ENABLED"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> InteractiveCapabilityPolicy.resolve(false, "AUTHORING"))
                .isInstanceOf(IllegalStateException.class);
        // enabled=true would expose authoring endpoints in a mode that forbids authoring.
        assertThatThrownBy(() -> InteractiveCapabilityPolicy.resolve(true, "DELIVERY_ONLY"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> InteractiveCapabilityPolicy.resolve(true, "DISABLED"))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() -> InteractiveCapabilityPolicy.resolve(false, "ON"))
                .isInstanceOf(IllegalStateException.class);
    }
}
