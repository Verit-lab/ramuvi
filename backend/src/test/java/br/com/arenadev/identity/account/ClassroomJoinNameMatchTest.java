package br.com.arenadev.identity.account;

import org.junit.jupiter.api.Test;

import static br.com.arenadev.identity.account.ClassroomJoinLinkService.nameTokens;
import static br.com.arenadev.identity.account.ClassroomJoinLinkService.possibleNameMatch;
import static org.assertj.core.api.Assertions.assertThat;

/** Regra de duplicidade no ingresso (01/12/2026): o que conta como possível correspondência nominal. */
class ClassroomJoinNameMatchTest {

    @Test
    void ignoraAcentosCaixaPontuacaoEConectivos() {
        assertThat(nameTokens("  Ána-Paula  de SOUZA. ")).containsExactly("ana", "paula", "souza");
        assertThat(nameTokens(null)).isEmpty();
        assertThat(nameTokens(" - ")).isEmpty();
        assertThat(possibleNameMatch("Ana de Souza", "ana souza")).isTrue();
        assertThat(possibleNameMatch("João Ribeiro", "Joao  RIBEIRO")).isTrue();
    }

    @Test
    void nomeParcialComMesmoPrimeiroNomeEOutroNomeEmComumEhPossivelCorrespondencia() {
        assertThat(possibleNameMatch("Ana Souza", "Ana Paula Souza")).isTrue();
        assertThat(possibleNameMatch("Ana Paula Souza Lima", "Ana Lima")).isTrue();
    }

    @Test
    void apelidoOuNomeDeUmaPalavraCombinaPeloPrimeiroNome() {
        assertThat(possibleNameMatch("Duda Lima", "Duda")).isTrue();
        assertThat(possibleNameMatch("Ana", "Ana Ribeiro")).isTrue();
    }

    @Test
    void nomesDiferentesNaoSaoCorrespondencia() {
        assertThat(possibleNameMatch("Daniel Novo", "Ana Ribeiro")).isFalse();
        // Mesmo sobrenome com outro primeiro nome (irmãos) não basta.
        assertThat(possibleNameMatch("Pedro Souza", "Ana Souza")).isFalse();
        // Mesmo primeiro nome sem outro nome em comum (homônimos comuns) não basta.
        assertThat(possibleNameMatch("Ana Lima", "Ana Ribeiro")).isFalse();
        // Conectivos não contam como nome em comum.
        assertThat(possibleNameMatch("Ana da Silva", "Ana da Costa")).isFalse();
        assertThat(possibleNameMatch("Ana", null)).isFalse();
        assertThat(possibleNameMatch("", "Ana")).isFalse();
    }
}
