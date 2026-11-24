package br.com.arenadev.identity.account;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * v0.12.4 R-08: AES-256-GCM envelope for NEW classroom join link tokens, so an authorized
 * teacher can show the same link again after a reload. Links issued before this (or with the
 * feature OFF) keep only their SHA-256 hash and are never "recovered".
 *
 * <p>Keys live only in the environment, never in the database or code, as a key ring
 * {@code kid:base64(32 bytes)[,kid:base64...]} plus the active kid used for new links.
 * Older kids only decrypt. When the feature is enabled every misconfiguration fails at
 * startup (fail closed): missing/duplicate kid, non-Base64, not exactly 32 bytes, a
 * degenerate key (all bytes equal) or an active kid absent from the ring.</p>
 *
 * <p>The associated data binds each ciphertext to its link row, classroom and kid: a
 * ciphertext copied to another row or with a swapped kid fails authentication.</p>
 */
@Component
public class JoinLinkSecretCipher {
    static final int IV_BYTES = 12;
    static final int TAG_BITS = 128;
    private static final Pattern KID = Pattern.compile("[a-z0-9][a-z0-9._-]{0,31}");
    private static final String AAD_PREFIX = "ramuvi:classroom-join-link:v1|";

    private final boolean enabled;
    private final String activeKid;
    private final Map<String, SecretKeySpec> ring;
    private final SecureRandom random = new SecureRandom();

    public JoinLinkSecretCipher(
            @Value("${app.student-identity.join-link-recovery.enabled:false}") boolean enabled,
            @Value("${app.student-identity.join-link-recovery.keys:}") String keys,
            @Value("${app.student-identity.join-link-recovery.active-key-id:}") String activeKid
    ) {
        this.enabled = enabled;
        if (!enabled) {
            this.ring = Map.of();
            this.activeKid = null;
            return;
        }
        this.ring = Collections.unmodifiableMap(parseRing(keys));
        String active = activeKid == null ? "" : activeKid.trim();
        if (!ring.containsKey(active)) {
            throw new IllegalStateException(
                    "APP_JOIN_LINK_RECOVERY_ACTIVE_KEY_ID deve apontar para uma chave de APP_JOIN_LINK_RECOVERY_KEYS.");
        }
        this.activeKid = active;
    }

    public boolean enabled() {
        return enabled;
    }

    /** True only when this instance holds the key that sealed the value. */
    public boolean canOpen(String kid) {
        return enabled && kid != null && ring.containsKey(kid);
    }

    Set<String> keyIds() {
        return ring.keySet();
    }

    public Sealed seal(String token, UUID linkId, UUID classroomId) {
        if (!enabled) throw new IllegalStateException("Recuperação de link desabilitada.");
        try {
            byte[] iv = new byte[IV_BYTES];
            random.nextBytes(iv);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, ring.get(activeKid), new GCMParameterSpec(TAG_BITS, iv));
            cipher.updateAAD(aad(linkId, classroomId, activeKid));
            byte[] sealed = cipher.doFinal(token.getBytes(StandardCharsets.US_ASCII));
            byte[] payload = new byte[IV_BYTES + sealed.length];
            System.arraycopy(iv, 0, payload, 0, IV_BYTES);
            System.arraycopy(sealed, 0, payload, IV_BYTES, sealed.length);
            return new Sealed(activeKid, payload);
        } catch (GeneralSecurityException error) {
            // Never include the token or key material in the message.
            throw new IllegalStateException("Falha ao proteger o link de ingresso.", error);
        }
    }

    /**
     * Empty when the feature is OFF, the kid is no longer in the ring or authentication fails
     * (tampered row, wrong key, swapped row): callers must treat that as "not recoverable".
     */
    public Optional<String> open(String kid, byte[] payload, UUID linkId, UUID classroomId) {
        if (!canOpen(kid) || payload == null || payload.length <= IV_BYTES + TAG_BITS / 8) {
            return Optional.empty();
        }
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, ring.get(kid), new GCMParameterSpec(TAG_BITS, payload, 0, IV_BYTES));
            cipher.updateAAD(aad(linkId, classroomId, kid));
            byte[] plain = cipher.doFinal(payload, IV_BYTES, payload.length - IV_BYTES);
            return Optional.of(new String(plain, StandardCharsets.US_ASCII));
        } catch (GeneralSecurityException tamperedOrWrongKey) { // includes AEADBadTagException
            return Optional.empty();
        }
    }

    private static byte[] aad(UUID linkId, UUID classroomId, String kid) {
        return (AAD_PREFIX + linkId + "|" + classroomId + "|" + kid).getBytes(StandardCharsets.US_ASCII);
    }

    static Map<String, SecretKeySpec> parseRing(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalStateException(
                    "APP_JOIN_LINK_RECOVERY_KEYS é obrigatória com a recuperação de link habilitada.");
        }
        Map<String, SecretKeySpec> keys = new LinkedHashMap<>();
        for (String entry : raw.split(",")) {
            String trimmed = entry.trim();
            int separator = trimmed.indexOf(':');
            if (separator <= 0) {
                throw new IllegalStateException("APP_JOIN_LINK_RECOVERY_KEYS deve usar o formato kid:base64[,kid:base64].");
            }
            String kid = trimmed.substring(0, separator);
            if (!KID.matcher(kid).matches()) {
                throw new IllegalStateException(
                        "Identificador de chave inválido em APP_JOIN_LINK_RECOVERY_KEYS (use [a-z0-9._-], até 32).");
            }
            byte[] material;
            try {
                material = Base64.getDecoder().decode(trimmed.substring(separator + 1).trim());
            } catch (IllegalArgumentException error) {
                throw new IllegalStateException("Chave " + kid + " de APP_JOIN_LINK_RECOVERY_KEYS não está em Base64.");
            }
            if (material.length != 32) {
                throw new IllegalStateException("Chave " + kid + " de APP_JOIN_LINK_RECOVERY_KEYS deve ter exatamente 32 bytes.");
            }
            if (degenerate(material)) {
                throw new IllegalStateException("Chave " + kid + " de APP_JOIN_LINK_RECOVERY_KEYS é trivial; gere-a com CSPRNG.");
            }
            if (keys.put(kid, new SecretKeySpec(material, "AES")) != null) {
                throw new IllegalStateException("Identificador de chave duplicado em APP_JOIN_LINK_RECOVERY_KEYS: " + kid);
            }
        }
        return keys;
    }

    private static boolean degenerate(byte[] material) {
        for (byte value : material) {
            if (value != material[0]) return false;
        }
        return true;
    }

    public record Sealed(String kid, byte[] payload) { }
}
