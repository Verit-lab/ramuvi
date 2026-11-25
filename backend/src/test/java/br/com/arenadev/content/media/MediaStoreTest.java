package br.com.arenadev.content.media;

import br.com.arenadev.content.ContentCanonicalizer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class MediaStoreTest {
    @TempDir Path root;

    @Test
    void storesImmutableObjectsByHashAndDetectsCorruption() throws Exception {
        MediaStore store = new MediaStore(root.toString());
        byte[] bytes = "conteúdo".getBytes(StandardCharsets.UTF_8);
        String sha = store.put(bytes);
        assertThat(store.put(bytes)).isEqualTo(sha);
        Path object = store.objectPath(sha);
        assertThat(object).startsWith(root.resolve("objects"));
        assertThat(Files.readAllBytes(object)).isEqualTo(bytes);
        assertThat(store.verify(sha)).isTrue();

        object.toFile().setWritable(true);
        Files.writeString(object, "adulterado");
        assertThat(store.verify(sha)).isFalse();
    }

    @Test
    void storageKeysCannotEscapeTheVolume() {
        MediaStore store = new MediaStore(root.toString());
        for (String hostile : new String[] {"../../etc/passwd", "ab/../../x", "A".repeat(64), "", null}) {
            assertThatThrownBy(() -> store.objectPath(hostile)).isInstanceOf(IllegalArgumentException.class);
        }
        assertThat(store.exists("0".repeat(64))).isFalse();
    }

    @Test
    void onlyManagedImageDestinationsOutsideCodeAreReferences() {
        UUID a = UUID.randomUUID();
        UUID b = UUID.randomUUID();
        UUID c = UUID.randomUUID();
        String body = """
                # Título

                ![Figura](ramuvi-asset:%s "Legenda")

                [link não é imagem](ramuvi-asset:%s)

                ```
                ![em código](ramuvi-asset:%s)
                ```

                `![inline](ramuvi-asset:%s)` ![malformado](ramuvi-asset:nao-e-uuid) ![externa](https://x/y.png)

                <aside>
                ![no destaque](ramuvi-asset:%s)
                </aside>
                """.formatted(a, b, c, c, b);
        assertThat(ContentCanonicalizer.assetReferences(body)).containsExactly(a, b);
        assertThat(ContentCanonicalizer.assetReferences(null)).isEmpty();
        assertThat(ContentCanonicalizer.assetReferences("![x](ramuvi-asset:1-1-1-1-1)")).as("non-canonical UUID").isEmpty();
    }
}
