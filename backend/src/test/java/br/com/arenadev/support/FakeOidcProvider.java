package br.com.arenadev.support;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLEncoder;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Test-only OpenID Provider on loopback: JWKS + token endpoint signing RS256 ID Tokens.
 * Lets HTTP ITs drive the REAL Spring Security OIDC pipeline (state, PKCE, nonce,
 * signature, issuer, audience, expiry) and StudentOidcUserService without network
 * access or extra dependencies. Never used outside src/test.
 */
public final class FakeOidcProvider implements AutoCloseable {
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();
    private final HttpServer server;
    private final KeyPair keys;
    private final Map<String, Map<String, Object>> codes = new ConcurrentHashMap<>();
    private final Map<String, String> challenges = new ConcurrentHashMap<>();
    private final java.util.Set<String> invalidSignatures = ConcurrentHashMap.newKeySet();
    private final Map<String, TokenPause> pauses = new ConcurrentHashMap<>();
    private final String clientId;

    public enum InvalidProof { AUDIENCE, EXPIRED, SIGNATURE }
    public record TokenPause(java.util.concurrent.CountDownLatch entered, java.util.concurrent.CountDownLatch release) { }

    public TokenPause pauseToken(String code) {
        var pause = new TokenPause(new java.util.concurrent.CountDownLatch(1), new java.util.concurrent.CountDownLatch(1));
        pauses.put(code, pause);
        return pause;
    }

    public String prepareInvalidProof(String issuer, String subject, String nonce, long authTime, String challenge, InvalidProof fault) {
        String code = prepareCode(issuer, subject, nonce, null, null, "Synthetic", authTime, challenge);
        switch (fault) {
            case AUDIENCE -> codes.get(code).put("aud", "other-client");
            case EXPIRED -> codes.get(code).put("exp", Instant.now().minusSeconds(3600).getEpochSecond());
            case SIGNATURE -> invalidSignatures.add(code);
        }
        return code;
    }

    public FakeOidcProvider(String clientId) {
        this.clientId = clientId;
        try {
            KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
            generator.initialize(2048);
            keys = generator.generateKeyPair();
            server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
        server.createContext("/jwks", this::jwks);
        server.createContext("/token", this::token);
        server.start();
    }

    public String baseUrl() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    /** Authorization code bound to the nonce Spring put in the authorization redirect. */
    public String prepareCode(String issuer, String subject, String nonce, String email,
                              Boolean emailVerified, String name) {
        return prepareCode(issuer, subject, nonce, email, emailVerified, name, null, null);
    }

    /**
     * Link-proof variant: optional signed {@code auth_time} (epoch seconds, null = claim absent) and optional
     * PKCE S256 {@code code_challenge}; when given, the token endpoint rejects a wrong/missing code_verifier.
     */
    public String prepareCode(String issuer, String subject, String nonce, String email,
                              Boolean emailVerified, String name, Long authTime, String codeChallenge) {
        Map<String, Object> claims = new LinkedHashMap<>();
        if (authTime != null) claims.put("auth_time", authTime);
        Instant now = Instant.now();
        claims.put("iss", issuer);
        claims.put("sub", subject);
        claims.put("aud", clientId);
        claims.put("iat", now.getEpochSecond());
        claims.put("exp", now.plusSeconds(300).getEpochSecond());
        claims.put("nonce", nonce);
        if (email != null) claims.put("email", email);
        if (emailVerified != null) claims.put("email_verified", emailVerified);
        if (name != null) claims.put("name", name);
        String code = "code-" + UUID.randomUUID();
        codes.put(code, claims);
        if (codeChallenge != null) challenges.put(code, codeChallenge);
        return code;
    }

    private static boolean pkceMatches(String challenge, String verifier) {
        if (challenge == null) return true;
        if (verifier == null) return false;
        try {
            byte[] digest = java.security.MessageDigest.getInstance("SHA-256")
                    .digest(verifier.getBytes(StandardCharsets.US_ASCII));
            return URL.encodeToString(digest).equals(challenge);
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    /** Opt-in browser fixture only. Use a single loopback callback and synthetic identity.
     * Ordinary HTTP ITs still prepare codes directly and never expose this endpoint. */
    public AutoCloseable browserAuthorization(String issuer, String subject, String email,
                                               String name, String callback) {
        server.createContext("/authorize", exchange -> {
            try {
                Map<String, String> query = new LinkedHashMap<>();
                for (String pair : exchange.getRequestURI().getRawQuery().split("&")) {
                    String[] parts = pair.split("=", 2);
                    if (parts.length == 2) query.put(URLDecoder.decode(parts[0], StandardCharsets.UTF_8),
                            URLDecoder.decode(parts[1], StandardCharsets.UTF_8));
                }
                URI redirect = URI.create(callback);
                if (!"GET".equals(exchange.getRequestMethod()) || !"http".equals(redirect.getScheme())
                        || !"127.0.0.1".equals(redirect.getHost())
                        || !callback.equals(query.get("redirect_uri"))
                        || !clientId.equals(query.get("client_id")) || !"code".equals(query.get("response_type"))
                        || !query.containsKey("state") || !query.containsKey("nonce")
                        || !query.containsKey("code_challenge")) {
                    respond(exchange, 400, "{\"error\":\"invalid_request\"}");
                    return;
                }
                String code = prepareCode(issuer, subject, query.get("nonce"), email, true, name);
                exchange.getResponseHeaders().set("Location", callback + "?code=" + code + "&state="
                        + URLEncoder.encode(query.get("state"), StandardCharsets.UTF_8));
                exchange.sendResponseHeaders(302, -1);
            } catch (RuntimeException error) {
                respond(exchange, 400, "{\"error\":\"invalid_request\"}");
            } finally {
                exchange.close();
            }
        });
        return () -> server.removeContext("/authorize");
    }

    private void jwks(HttpExchange exchange) throws IOException {
        RSAPublicKey key = (RSAPublicKey) keys.getPublic();
        String body = "{\"keys\":[{\"kty\":\"RSA\",\"kid\":\"test-key\",\"use\":\"sig\",\"alg\":\"RS256\","
                + "\"n\":\"" + URL.encodeToString(unsigned(key.getModulus().toByteArray())) + "\","
                + "\"e\":\"" + URL.encodeToString(unsigned(key.getPublicExponent().toByteArray())) + "\"}]}";
        respond(exchange, 200, body);
    }

    private void token(HttpExchange exchange) throws IOException {
        String form = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
        String code = null, verifier = null;
        for (String pair : form.split("&")) {
            String[] parts = pair.split("=", 2);
            if (parts.length == 2 && parts[0].equals("code")) {
                code = URLDecoder.decode(parts[1], StandardCharsets.UTF_8);
            }
            if (parts.length == 2 && parts[0].equals("code_verifier")) {
                verifier = URLDecoder.decode(parts[1], StandardCharsets.UTF_8);
            }
        }
        Map<String, Object> claims = code == null ? null : codes.remove(code); // single use
        String challenge = code == null ? null : challenges.remove(code);
        if (claims != null && !pkceMatches(challenge, verifier)) claims = null;
        if (claims == null) {
            respond(exchange, 400, "{\"error\":\"invalid_grant\"}");
            return;
        }
        TokenPause pause = pauses.remove(code);
        if (pause != null) {
            pause.entered().countDown();
            try {
                if (!pause.release().await(4, java.util.concurrent.TimeUnit.SECONDS)) {
                    respond(exchange, 503, "{}"); return;
                }
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt(); respond(exchange, 503, "{}"); return;
            }
        }
        String signed = sign(claims);
        if (invalidSignatures.remove(code)) {
            int offset = signed.lastIndexOf('.') + 1;
            signed = signed.substring(0, offset) + (signed.charAt(offset) == 'A' ? 'B' : 'A') + signed.substring(offset + 1);
        }
        respond(exchange, 200, "{\"access_token\":\"at-" + UUID.randomUUID() + "\",\"token_type\":\"Bearer\","
                + "\"expires_in\":300,\"scope\":\"openid profile email\",\"id_token\":\"" + signed + "\"}");
    }

    private String sign(Map<String, Object> claims) {
        try {
            String header = URL.encodeToString("{\"alg\":\"RS256\",\"kid\":\"test-key\",\"typ\":\"JWT\"}"
                    .getBytes(StandardCharsets.UTF_8));
            String payload = URL.encodeToString(json(claims).getBytes(StandardCharsets.UTF_8));
            Signature signature = Signature.getInstance("SHA256withRSA");
            signature.initSign(keys.getPrivate());
            signature.update((header + "." + payload).getBytes(StandardCharsets.US_ASCII));
            return header + "." + payload + "." + URL.encodeToString(signature.sign());
        } catch (Exception error) {
            throw new IllegalStateException(error);
        }
    }

    private static String json(Map<String, Object> claims) {
        StringBuilder out = new StringBuilder("{");
        claims.forEach((key, value) -> {
            if (out.length() > 1) out.append(',');
            out.append('"').append(key).append("\":");
            if (value instanceof Number || value instanceof Boolean) out.append(value);
            else out.append('"').append(value.toString().replace("\\", "\\\\").replace("\"", "\\\"")).append('"');
        });
        return out.append('}').toString();
    }

    private static byte[] unsigned(byte[] value) {
        if (value.length > 1 && value[0] == 0) {
            byte[] trimmed = new byte[value.length - 1];
            System.arraycopy(value, 1, trimmed, 0, trimmed.length);
            return trimmed;
        }
        return value;
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().add("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var stream = exchange.getResponseBody()) {
            stream.write(bytes);
        }
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
