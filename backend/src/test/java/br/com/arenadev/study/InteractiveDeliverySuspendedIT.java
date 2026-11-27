package br.com.arenadev.study;

import br.com.arenadev.content.interactive.InteractiveCapabilityPolicy;
import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** B04/B05: operational suspension is explicit, keeps progress and conventional study. */
@SpringBootTest(properties = "app.interactive.mode=DELIVERY_SUSPENDED")
class InteractiveDeliverySuspendedIT extends InteractiveDeliveryFixture {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, InteractiveDeliverySuspendedIT.class);
    }

    @Autowired InteractiveCapabilityPolicy capabilities;
    @Autowired br.com.arenadev.content.interactive.InteractiveResourceService pinnedResources;

    @Test
    void suspensionExplainsUnavailabilityBlocksProgressAndPreservesConventionalStudy() throws Exception {
        assertThat(capabilities.mode()).isEqualTo(InteractiveCapabilityPolicy.Mode.DELIVERY_SUSPENDED);
        assertThat(capabilities.authoringAllowed()).isFalse();
        Learner learner = learner();
        var journey = published(learner.classroomId(), "# Um", "# Dois");
        UUID first = journey.stages().getFirst().id();
        UUID second = journey.stages().get(1).id();
        study.complete(journey.id(), first, learner.device());
        addMarker(journey, 0);

        var detail = study.content(journey.id(), first, learner.device());
        assertThat(detail.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.UNAVAILABLE);
        assertThat(detail.interactiveNotice()).contains("suspensa");
        assertThat(detail.interactive()).isEmpty();
        assertThat(study.previewContent(journey.id(), first).interactiveStatus())
                .isEqualTo(JourneyStudyService.InteractiveStatus.UNAVAILABLE);
        assertThatThrownBy(() -> study.complete(journey.id(), first, learner.device()))
                .isInstanceOf(InteractiveUnavailableException.class)
                .hasMessageContaining("suspensa");
        assertThat(completedRows(first)).isEqualTo(1);

        assertThat(study.content(journey.id(), second, learner.device()).interactiveStatus())
                .isEqualTo(JourneyStudyService.InteractiveStatus.NONE);
        assertThat(study.complete(journey.id(), second, learner.device()).progress().percent()).isEqualTo(100);
    }

    @Test
    void previouslyPublishedPinnedRevisionIsExplicitlySuspendedWithoutNewProgress() throws Exception {
        Learner learner=learner();
        var journey=previouslyPublished(learner,pinnedResources);
        UUID stage=journey.stages().getFirst().id();
        var detail=study.content(journey.id(),stage,learner.device());
        assertThat(detail.interactiveStatus()).isEqualTo(JourneyStudyService.InteractiveStatus.UNAVAILABLE);
        assertThat(detail.interactive()).isEmpty();
        assertThat(detail.interactiveNotice()).contains("suspensa");
        assertThatThrownBy(()->study.start(journey.id(),stage,learner.device())).isInstanceOf(InteractiveUnavailableException.class);
        assertThatThrownBy(()->study.complete(journey.id(),stage,learner.device())).isInstanceOf(InteractiveUnavailableException.class);
        assertThat(progressRows(stage)).isZero();
    }
}
