package br.com.arenadev.study;

import br.com.arenadev.content.interactive.InteractiveCapabilityPolicy;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * B04: DELIVERY_ONLY has no authoring surface; with delivery allowed, an interactive
 * marker without a pinned binding is still unavailable (B05), never success or empty.
 */
@SpringBootTest(properties = "app.interactive.mode=DELIVERY_ONLY")
class InteractiveDeliveryOnlyIT extends InteractiveDeliveryFixture {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, InteractiveDeliveryOnlyIT.class);
    }

    @Autowired InteractiveCapabilityPolicy capabilities;
    @Autowired br.com.arenadev.content.interactive.InteractiveResourceService pinnedResources;
    @Autowired ApplicationContext context;

    @Test
    void deliveryOnlyHasNoAuthoringEndpointsAndOrphanMarkersAreUnavailable() throws Exception {
        assertThat(capabilities.deliveryAllowed()).isTrue();
        assertThat(capabilities.publicationAllowed()).isFalse();
        assertThat(context.getBeansOfType(br.com.arenadev.journey.JourneyInteractiveCompositionController.class)).isEmpty();
        assertThat(context.getBeansOfType(br.com.arenadev.content.interactive.InteractiveResourceController.class)).isEmpty();

        Learner learner = learner();
        var journey = published(learner.classroomId(), "# Um");
        UUID stage = journey.stages().getFirst().id();
        addMarker(journey, 0);
        var detail = study.content(journey.id(), stage, learner.device());
        assertThat(detail.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.UNAVAILABLE);
        assertThat(detail.interactiveNotice()).contains("sem recurso associado");
        assertThatThrownBy(() -> study.start(journey.id(), stage, learner.device()))
                .isInstanceOf(InteractiveUnavailableException.class);
        assertThat(progressRows(stage)).isZero();
    }

    @Test
    void previouslyPublishedPinnedRevisionRemainsUsableWithoutAuthoring() throws Exception {
        Learner learner=learner();
        var journey=previouslyPublished(learner,pinnedResources);
        UUID stage=journey.stages().getFirst().id();
        assertThat(capabilities.authoringAllowed()).isFalse();
        var detail=study.content(journey.id(),stage,learner.device());
        assertThat(detail.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.AVAILABLE);
        assertThat(detail.interactive().getFirst().documentJson()).contains("Texto fixado");
        study.start(journey.id(),stage,learner.device());
        study.complete(journey.id(),stage,learner.device());
        assertThat(completedRows(stage)).isEqualTo(1);
    }
}
