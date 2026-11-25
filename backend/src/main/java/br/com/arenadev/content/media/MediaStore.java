package br.com.arenadev.content.media;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.channels.FileChannel;
import java.nio.file.FileAlreadyExistsException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.nio.file.StandardOpenOption;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Immutable, hash-addressed media objects on the persistent media volume (ADR-0081).
 *
 * <p>A write goes to {@code tmp/} on the same filesystem, is flushed to disk and only then
 * atomically renamed to {@code objects/ab/cd/<sha256>}. An interrupted write leaves at most a
 * temporary file, never a partial object. Objects are never overwritten or deleted here.</p>
 */
@Component
public class MediaStore {
    private static final Pattern SHA256 = Pattern.compile("[0-9a-f]{64}");

    private final Path root;

    public MediaStore(@Value("${app.media.root}") String root) {
        this.root = Path.of(root).toAbsolutePath().normalize();
    }

    /** Stores bytes and returns their sha256; storing identical bytes again is a no-op. */
    public String put(byte[] bytes) {
        String sha256 = sha256(bytes);
        Path target = objectPath(sha256);
        if (Files.isRegularFile(target)) return sha256;
        Path tmpDir = root.resolve("tmp");
        Path temporary = tmpDir.resolve(UUID.randomUUID() + ".part");
        try {
            Files.createDirectories(tmpDir);
            Files.createDirectories(target.getParent());
            try (FileChannel channel = FileChannel.open(temporary, StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE);
                 OutputStream out = java.nio.channels.Channels.newOutputStream(channel)) {
                out.write(bytes);
                out.flush();
                channel.force(true);
            }
            try {
                Files.move(temporary, target, StandardCopyOption.ATOMIC_MOVE);
            } catch (FileAlreadyExistsException concurrent) {
                // Same bytes finalized by a concurrent writer: content-addressed, nothing to do.
            }
            target.toFile().setReadOnly();
            return sha256;
        } catch (IOException error) {
            throw new MediaStorageException("Não foi possível gravar o arquivo de mídia.", error);
        } finally {
            try {
                Files.deleteIfExists(temporary);
            } catch (IOException ignored) {
                // A leftover .part file is reported by the orphan inventory; never fatal.
            }
        }
    }

    public boolean exists(String sha256) {
        return Files.isRegularFile(objectPath(sha256));
    }

    public InputStream open(String sha256) throws IOException {
        return Files.newInputStream(objectPath(sha256));
    }

    /** True when the stored object still hashes to its name. */
    public boolean verify(String sha256) {
        try (InputStream in = open(sha256)) {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] buffer = new byte[64 * 1024];
            for (int read; (read = in.read(buffer)) != -1; ) digest.update(buffer, 0, read);
            return HexFormat.of().formatHex(digest.digest()).equals(sha256);
        } catch (Exception error) {
            return false;
        }
    }

    /** Usable bytes on the volume; 0 when the volume cannot be inspected. */
    public long usableBytes() {
        try {
            Files.createDirectories(root);
            return Files.getFileStore(root).getUsableSpace();
        } catch (IOException error) {
            return 0;
        }
    }

    Path objectPath(String sha256) {
        if (sha256 == null || !SHA256.matcher(sha256).matches()) {
            throw new IllegalArgumentException("Identificador de armazenamento inválido.");
        }
        return root.resolve("objects").resolve(sha256.substring(0, 2)).resolve(sha256.substring(2, 4)).resolve(sha256);
    }

    static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }

    public static class MediaStorageException extends IllegalStateException {
        public MediaStorageException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
