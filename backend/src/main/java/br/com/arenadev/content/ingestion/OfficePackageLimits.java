package br.com.arenadev.content.ingestion;

import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;
import java.util.zip.ZipInputStream;

/**
 * Bounded preflight for the outer OOXML package before Tika/POI parses it.
 * Counts actual decompressed bytes, including entries with data descriptors.
 * Does not extract anything to disk or replace parser-level security limits.
 */
final class OfficePackageLimits {
    static final int MAX_ENTRIES = 4096;
    static final long MAX_PART_BYTES = 32L * 1024 * 1024;
    static final long MAX_EXPANDED_BYTES = 100L * 1024 * 1024;

    private OfficePackageLimits() {}

    static void requireValid(MultipartFile file, String extension) {
        String mainPart = switch (extension) {
            case ".docx" -> "word/document.xml";
            case ".pptx" -> "ppt/presentation.xml";
            default -> throw new IllegalArgumentException("Formato Office não suportado.");
        };
        Set<String> names = new HashSet<>();
        long total = 0;
        byte[] buffer = new byte[8192];
        try (var input = new ZipInputStream(file.getInputStream(), StandardCharsets.UTF_8)) {
            for (var entry = input.getNextEntry(); entry != null; entry = input.getNextEntry()) {
                if (!names.add(entry.getName()) || names.size() > MAX_ENTRIES) {
                    throw new IllegalArgumentException("O documento Office contém partes duplicadas ou em quantidade excessiva.");
                }
                if (entry.getSize() > MAX_PART_BYTES) {
                    throw new IllegalArgumentException("Uma parte do documento Office excede o limite descompactado.");
                }
                long part = 0;
                for (int read; (read = input.read(buffer)) != -1;) {
                    part += read;
                    total += read;
                    if (part > MAX_PART_BYTES || total > MAX_EXPANDED_BYTES) {
                        throw new IllegalArgumentException("O documento Office excede o limite descompactado.");
                    }
                }
            }
        } catch (IOException error) {
            throw new IllegalArgumentException("Não foi possível validar o pacote Office.", error);
        }
        if (!names.contains("[Content_Types].xml") || !names.contains(mainPart)) {
            throw new IllegalArgumentException("O conteúdo do arquivo não corresponde à extensão Office informada.");
        }
    }
}
