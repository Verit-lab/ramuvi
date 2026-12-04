package br.com.arenadev.team;

import org.junit.jupiter.api.Test;

import java.util.HashSet;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class TeamIdentityTest {

    @Test
    void sequenceGivesTwelveDistinctIdentitiesAndTheFirstSixDifferInColorAndShape() {
        List<TeamIdentity> identities = TeamIdentity.sequence(12);

        assertThat(new HashSet<>(identities)).hasSize(12);
        List<TeamIdentity> firstSix = identities.subList(0, 6);
        assertThat(firstSix.stream().map(TeamIdentity::color).distinct()).hasSize(6);
        assertThat(firstSix.stream().map(TeamIdentity::shape).distinct()).hasSize(6);
    }

    @Test
    void parsesOnlyTheClosedVocabulary() {
        assertThat(TeamIdentity.of("petroleo", "circulo"))
                .isEqualTo(new TeamIdentity(TeamIdentity.Color.PETROLEO, TeamIdentity.Shape.CIRCULO));
        assertThatThrownBy(() -> TeamIdentity.of("#ff0000", "circulo"))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> TeamIdentity.of("ouro", null))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void teamNameIsTrimmedCollapsedAndBounded() {
        assertThat(SessionTeam.normalizeName("  Equipe   1 ")).isEqualTo("Equipe 1");
        assertThatThrownBy(() -> SessionTeam.normalizeName("   "))
                .isInstanceOf(IllegalArgumentException.class);
        assertThatThrownBy(() -> SessionTeam.normalizeName("x".repeat(41)))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
