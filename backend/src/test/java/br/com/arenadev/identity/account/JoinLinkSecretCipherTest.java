package br.com.arenadev.identity.account;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.util.Base64;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** v0.12.4 R-08: key ring validation (fail closed), AEAD binding and rotation. */
class JoinLinkSecretCipherTest {
    static final String KEY_A = key(1);
    static final String KEY_B = key(2);
    static final String TOKEN = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    static String key(int seed) {
        byte[] raw = new byte[32];
        for (int i = 0; i < raw.length; i++) raw[i] = (byte) (seed * 31 + i * 7);
        return Base64.getEncoder().encodeToString(raw);
    }

    @Test
    void disabledNeverSealsOrOpensAndIgnoresKeys() {
        var off = new JoinLinkSecretCipher(false, "garbage", "");
        assertThat(off.enabled()).isFalse();
        assertThat(off.canOpen("k1")).isFalse();
        assertThat(off.open("k1", new byte[64], UUID.randomUUID(), UUID.randomUUID())).isEmpty();
        assertThatThrownBy(() -> off.seal(TOKEN, UUID.randomUUID(), UUID.randomUUID()))
                .isInstanceOf(IllegalStateException.class);
    }

    @Test
    void enabledFailsClosedOnAnyInadequateKeyRing() {
        String shortKey = Base64.getEncoder().encodeToString(new byte[16]);
        String zeroKey = Base64.getEncoder().encodeToString(new byte[32]);
        for (String[] invalid : new String[][] {
                {"", "k1"},                                  // missing ring
                {"k1:" + KEY_A, ""},                          // missing active kid
                {"k1:" + KEY_A, "k2"},                        // active kid absent
                {"k1:not base64!!", "k1"},                    // not Base64
                {"k1:" + shortKey, "k1"},                     // AES-128, not 256
                {"k1:" + zeroKey, "k1"},                      // degenerate key
                {"k1:" + KEY_A + ",k1:" + KEY_B, "k1"},       // duplicate kid
                {"K1:" + KEY_A, "K1"},                        // kid outside [a-z0-9._-]
                {KEY_A, "k1"},                                // no kid
        }) {
            assertThatThrownBy(() -> new JoinLinkSecretCipher(true, invalid[0], invalid[1]))
                    .as(invalid[0] + " / " + invalid[1])
                    .isInstanceOf(IllegalStateException.class)
                    .hasMessageNotContaining(KEY_A).hasMessageNotContaining(KEY_B);
        }
    }

    @Test
    void sealsWithRandomIvAndOpensOnlyForTheSameRowAndClassroom() {
        var cipher = new JoinLinkSecretCipher(true, "k1:" + KEY_A, "k1");
        UUID link = UUID.randomUUID();
        UUID room = UUID.randomUUID();
        var first = cipher.seal(TOKEN, link, room);
        var second = cipher.seal(TOKEN, link, room);
        assertThat(first.kid()).isEqualTo("k1");
        assertThat(first.payload()).isNotEqualTo(second.payload());
        assertThat(new String(first.payload(), java.nio.charset.StandardCharsets.ISO_8859_1)).doesNotContain(TOKEN);
        assertThat(cipher.open("k1", first.payload(), link, room)).contains(TOKEN);

        // AAD binding: another row/classroom, or a forged kid, never decrypts.
        assertThat(cipher.open("k1", first.payload(), UUID.randomUUID(), room)).isEmpty();
        assertThat(cipher.open("k1", first.payload(), link, UUID.randomUUID())).isEmpty();
        assertThat(cipher.open("k2", first.payload(), link, room)).isEmpty();
        // Tampering with any byte fails authentication.
        byte[] tampered = first.payload().clone();
        tampered[tampered.length - 1] ^= 1;
        assertThat(cipher.open("k1", tampered, link, room)).isEmpty();
        assertThat(cipher.open("k1", new byte[5], link, room)).isEmpty();
        assertThat(cipher.open("k1", null, link, room)).isEmpty();
    }

    @Test
    void rotationKeepsOldKidsDecryptingAndDroppingAKidMakesItsLinksUnrecoverable() {
        UUID link = UUID.randomUUID();
        UUID room = UUID.randomUUID();
        var before = new JoinLinkSecretCipher(true, "k1:" + KEY_A, "k1").seal(TOKEN, link, room);

        var rotated = new JoinLinkSecretCipher(true, "k1:" + KEY_A + ", k2:" + KEY_B, "k2");
        assertThat(rotated.keyIds()).containsExactly("k1", "k2");
        assertThat(rotated.seal(TOKEN, link, room).kid()).isEqualTo("k2");
        assertThat(rotated.open("k1", before.payload(), link, room)).contains(TOKEN);

        var retired = new JoinLinkSecretCipher(true, "k2:" + KEY_B, "k2");
        assertThat(retired.canOpen("k1")).isFalse();
        assertThat(retired.open("k1", before.payload(), link, room)).isEmpty();

        // Same kid name but a different key (misprovisioned) fails authentication, not garbage.
        var wrongMaterial = new JoinLinkSecretCipher(true, "k1:" + KEY_B, "k1");
        assertThat(wrongMaterial.open("k1", before.payload(), link, room)).isEmpty();
    }

    @Test
    void springContextRefusesToStartWithRecoveryOnAndAnInadequateKey() {
        var runner = new ApplicationContextRunner().withBean(JoinLinkSecretCipher.class);
        runner.withPropertyValues("app.student-identity.join-link-recovery.enabled=true")
                .run(context -> assertThat(context).hasFailed());
        runner.withPropertyValues("app.student-identity.join-link-recovery.enabled=true",
                        "app.student-identity.join-link-recovery.keys=k1:" + Base64.getEncoder().encodeToString(new byte[16]),
                        "app.student-identity.join-link-recovery.active-key-id=k1")
                .run(context -> assertThat(context).hasFailed());
        // Default OFF starts without any key and never seals.
        runner.run(context -> assertThat(context.getBean(JoinLinkSecretCipher.class).enabled()).isFalse());
        runner.withPropertyValues("app.student-identity.join-link-recovery.enabled=true",
                        "app.student-identity.join-link-recovery.keys=k1:" + KEY_A,
                        "app.student-identity.join-link-recovery.active-key-id=k1")
                .run(context -> assertThat(context.getBean(JoinLinkSecretCipher.class).enabled()).isTrue());
    }
}
