package br.com.arenadev.content.interactive;

import tools.jackson.core.StreamReadConstraints;
import tools.jackson.core.StreamReadFeature;
import tools.jackson.core.json.JsonFactory;
import tools.jackson.databind.DeserializationFeature;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * Authoritative ingestion boundary for the inert, declarative v1 profile.
 * No executable expressions, external resources, HTML rendering or persistence.
 * Only canonical output from this validator may reach a future renderer.
 */
public final class DeclarativeInteractiveContract {
    public static final int MAX_BYTES = 64 * 1024;
    public static final int MAX_STATES = 32;
    public static final int MAX_COMPONENTS = 64;
    private static final int MAX_NUMBER = 1_000_000;
    private static final Pattern ID = Pattern.compile("[a-z][a-z0-9_]{0,31}");
    private static final Set<String> RESERVED = Set.of("constructor", "prototype", "__proto__");
    private static final JsonMapper JSON = JsonMapper.builder(JsonFactory.builder()
            .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION)
            .streamReadConstraints(StreamReadConstraints.builder().maxDocumentLength(MAX_BYTES)
                    .maxNestingDepth(12).maxTokenCount(8192).maxNumberLength(16)
                    .maxStringLength(2000).maxNameLength(40).build())
            .build())
            .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS)
            .enable(DeserializationFeature.FAIL_ON_READING_DUP_TREE_KEY)
            .build();

    private DeclarativeInteractiveContract() {}

    /** Validate raw bytes before parsing; never return attacker-controlled error detail. */
    public static String validate(byte[] bytes) {
        require(bytes != null && bytes.length > 0 && bytes.length <= MAX_BYTES, "document", "tamanho inválido (máximo 64 KiB)");
        // Jackson can auto-detect UTF-16/32; this profile accepts strictly UTF-8.
        String input;
        try {
            input = java.nio.charset.StandardCharsets.UTF_8.newDecoder()
                    .onMalformedInput(java.nio.charset.CodingErrorAction.REPORT)
                    .onUnmappableCharacter(java.nio.charset.CodingErrorAction.REPORT)
                    .decode(java.nio.ByteBuffer.wrap(bytes)).toString();
        } catch (java.nio.charset.CharacterCodingException e) {
            throw invalid("document", "UTF-8 inválido");
        }
        JsonNode root;
        try {
            root = JSON.readTree(input);
        } catch (RuntimeException e) {
            throw invalid("document", "JSON inválido ou limite de leitura excedido");
        }
        fields(root, "document", "version", "title", "states", "components");
        require(integer(root.get("version"), "version", 1, 1) == 1, "version", "versão não suportada");
        text(root.get("title"), "title", 180);
        JsonNode states = root.get("states");
        array(states, "states", 0, MAX_STATES);
        Map<String, State> definitions = new HashMap<>();
        for (int i = 0; i < states.size(); i++) {
            String path = "states[" + i + "]";
            JsonNode node = states.get(i);
            require(node.isObject(), path, "objeto esperado");
            String id = identifier(node.get("id"), path + ".id");
            String kind = keyword(node.get("kind"), path + ".kind");
            State state = switch (kind) {
                case "integer" -> {
                    fields(node, path, "id", "kind", "min", "max", "initial");
                    int min = integer(node.get("min"), path + ".min", -MAX_NUMBER, MAX_NUMBER);
                    int max = integer(node.get("max"), path + ".max", min, MAX_NUMBER);
                    integer(node.get("initial"), path + ".initial", min, max);
                    yield new State(kind, min, max, Set.of());
                }
                case "boolean" -> {
                    fields(node, path, "id", "kind", "initial");
                    bool(node.get("initial"), path + ".initial");
                    yield new State(kind, 0, 0, Set.of());
                }
                case "choice" -> {
                    fields(node, path, "id", "kind", "initial", "options");
                    JsonNode options = node.get("options");
                    array(options, path + ".options", 2, 12);
                    Set<String> ids = new HashSet<>();
                    for (int j = 0; j < options.size(); j++) {
                        String optionPath = path + ".options[" + j + "]";
                        JsonNode option = options.get(j);
                        fields(option, optionPath, "id", "label");
                        require(ids.add(identifier(option.get("id"), optionPath + ".id")), optionPath, "identificador duplicado");
                        text(option.get("label"), optionPath + ".label", 180);
                    }
                    require(ids.contains(identifier(node.get("initial"), path + ".initial")), path + ".initial", "opção não cadastrada");
                    yield new State(kind, 0, 0, Set.copyOf(ids));
                }
                default -> throw invalid(path + ".kind", "tipo de estado desconhecido");
            };
            require(definitions.putIfAbsent(id, state) == null, path, "identificador de estado duplicado");
        }

        JsonNode components = root.get("components");
        array(components, "components", 1, MAX_COMPONENTS);
        Set<String> ids = new HashSet<>();
        for (int i = 0; i < components.size(); i++) {
            String path = "components[" + i + "]";
            JsonNode node = components.get(i);
            require(node.isObject(), path, "objeto esperado");
            String id = identifier(node.get("id"), path + ".id");
            require(ids.add(id), path, "identificador de componente duplicado");
            String kind = keyword(node.get("kind"), path + ".kind");
            switch (kind) {
                case "text" -> {
                    fields(node, path, "id", "kind", "text");
                    text(node.get("text"), path + ".text", 2000);
                }
                case "range", "checkbox", "select", "value" -> {
                    fields(node, path, "id", "kind", "label", "state");
                    text(node.get("label"), path + ".label", 180);
                    State state = reference(node.get("state"), definitions, path + ".state");
                    String expected = switch (kind) {
                        case "range" -> "integer";
                        case "checkbox" -> "boolean";
                        case "select" -> "choice";
                        default -> state.kind();
                    };
                    require(state.kind().equals(expected), path + ".state", "tipo incompatível");
                    if (kind.equals("range")) require(state.min() < state.max(), path + ".state", "intervalo sem variação");
                }
                case "button" -> {
                    fields(node, path, "id", "kind", "label", "action");
                    text(node.get("label"), path + ".label", 180);
                    validateAction(node.get("action"), definitions, path + ".action");
                }
                default -> throw invalid(path + ".kind", "componente desconhecido");
            }
        }
        // Compact, validated JSON only, never HTML. Original bytes are not executable.
        String normalized = JSON.writeValueAsString(root);
        require(normalized.getBytes(java.nio.charset.StandardCharsets.UTF_8).length <= MAX_BYTES,
                "document", "JSON validado excede 64 KiB");
        return normalized;
    }

    private static void validateAction(JsonNode action, Map<String, State> definitions, String path) {
        require(action != null && action.isObject(), path, "objeto esperado");
        String kind = keyword(action.get("kind"), path + ".kind");
        State state = reference(action.get("state"), definitions, path + ".state");
        switch (kind) {
            case "set" -> {
                fields(action, path, "kind", "state", "value");
                JsonNode value = action.get("value");
                switch (state.kind()) {
                    case "integer" -> integer(value, path + ".value", state.min(), state.max());
                    case "boolean" -> bool(value, path + ".value");
                    case "choice" -> require(state.options().contains(identifier(value, path + ".value")), path + ".value", "opção não cadastrada");
                    default -> throw invalid(path, "estado desconhecido");
                }
            }
            case "step" -> {
                fields(action, path, "kind", "state", "delta");
                require(state.kind().equals("integer"), path, "step exige inteiro");
                int delta = integer(action.get("delta"), path + ".delta", -1000, 1000);
                require(delta != 0, path + ".delta", "delta zero");
            }
            case "toggle" -> {
                fields(action, path, "kind", "state");
                require(state.kind().equals("boolean"), path, "toggle exige booleano");
            }
            case "reset" -> fields(action, path, "kind", "state");
            default -> throw invalid(path + ".kind", "ação desconhecida");
        }
    }

    private record State(String kind, int min, int max, Set<String> options) {}

    private static State reference(JsonNode value, Map<String, State> states, String path) {
        State state = states.get(identifier(value, path));
        require(state != null, path, "referência inexistente");
        return state;
    }

    private static void fields(JsonNode node, String path, String... keys) {
        require(node != null && node.isObject() && node.size() == keys.length, path, "campos ausentes ou desconhecidos");
        for (String key : keys) require(node.has(key), path, "campos ausentes ou desconhecidos");
    }

    private static void array(JsonNode node, String path, int min, int max) {
        require(node != null && node.isArray() && node.size() >= min && node.size() <= max, path, "quantidade inválida");
    }

    private static int integer(JsonNode node, String path, int min, int max) {
        require(node != null && node.isIntegralNumber() && node.canConvertToInt(), path, "inteiro esperado");
        int value = node.intValue();
        require(value >= min && value <= max, path, "inteiro fora dos limites");
        return value;
    }

    private static void bool(JsonNode node, String path) {
        require(node != null && node.isBoolean(), path, "booleano esperado");
    }

    private static String keyword(JsonNode node, String path) {
        require(node != null && node.isTextual() && node.asText().length() <= 32, path, "tipo inválido");
        return node.asText();
    }

    private static String identifier(JsonNode node, String path) {
        String value = keyword(node, path);
        require(ID.matcher(value).matches() && !RESERVED.contains(value), path, "identificador inválido");
        return value;
    }

    private static void text(JsonNode node, String path, int max) {
        require(node != null && node.isTextual(), path, "texto esperado");
        String value = node.asText();
        require(value.length() <= max && !value.replaceAll("[ \\t\\r\\n]", "").isEmpty(), path, "texto vazio ou acima do limite");
        for (int i = 0; i < value.length(); i++) {
            char c = value.charAt(i);
            require(!(c < 32 && c != '\t' && c != '\n') && !(c >= 127 && c <= 159), path, "caractere de controle");
            if (Character.isHighSurrogate(c)) {
                require(i + 1 < value.length() && Character.isLowSurrogate(value.charAt(i + 1)), path, "Unicode inválido");
                i++;
            } else require(!Character.isLowSurrogate(c), path, "Unicode inválido");
        }
    }

    private static void require(boolean condition, String path, String reason) {
        if (!condition) throw invalid(path, reason);
    }

    private static IllegalArgumentException invalid(String path, String reason) {
        return new IllegalArgumentException("Recurso interativo inválido: " + path + " — " + reason + ".");
    }
}
