package br.com.arenadev.team;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * ADR-0099: cor + forma. A forma garante que a cor nunca seja o único indicador da equipe.
 * As chaves são contrato com o frontend (tokens C4.3); não carregam valores de cor.
 */
public record TeamIdentity(Color color, Shape shape) {
    public enum Color {
        PETROLEO, OURO, CORAL, VIOLETA, CEU, OLIVA;
        public String key() { return name().toLowerCase(Locale.ROOT); }
    }

    public enum Shape {
        CIRCULO, QUADRADO, TRIANGULO, LOSANGO, HEXAGONO, ESTRELA;
        public String key() { return name().toLowerCase(Locale.ROOT); }
    }

    public TeamIdentity {
        if (color == null || shape == null) throw new IllegalArgumentException("Identidade da equipe incompleta.");
    }

    public static TeamIdentity of(String colorKey, String shapeKey) {
        try {
            return new TeamIdentity(
                    Color.valueOf(colorKey.toUpperCase(Locale.ROOT)),
                    Shape.valueOf(shapeKey.toUpperCase(Locale.ROOT))
            );
        } catch (RuntimeException error) {
            throw new IllegalArgumentException("Identidade da equipe inválida.");
        }
    }

    /** Sequência determinística: cor e forma avançam juntas, então as primeiras 6 equipes diferem nas duas. */
    public static List<TeamIdentity> sequence(int count) {
        if (count < 0 || count > Color.values().length * Shape.values().length) {
            throw new IllegalArgumentException("Quantidade de equipes fora do limite.");
        }
        List<TeamIdentity> identities = new ArrayList<>(count);
        int colors = Color.values().length;
        int shapes = Shape.values().length;
        for (int index = 0; index < count; index++) {
            identities.add(new TeamIdentity(
                    Color.values()[index % colors],
                    Shape.values()[(index + index / colors) % shapes]
            ));
        }
        return identities;
    }
}
