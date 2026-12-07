package br.com.arenadev.identity.oidc;

import br.com.arenadev.identity.account.StudentAccountService;
import br.com.arenadev.identity.account.StudentAccountService.VerifiedIdentity;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.client.authentication.OAuth2LoginAuthenticationToken;
import org.springframework.security.oauth2.client.endpoint.RestClientAuthorizationCodeTokenResponseClient;
import org.springframework.security.oauth2.client.oidc.authentication.OidcAuthorizationCodeAuthenticationProvider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationExchange;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationResponse;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.DefaultOidcUser;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * I01 dual-proof link adapter (ADR-0105, docs/v0.14/V0141_I01_*). Dedicated Spring OIDC pipeline,
 * isolated from the login chain: NEVER touches the SecurityContext, NEVER provisions an account,
 * NEVER stores a token or authorized client. Spring validates signature, iss, aud, exp, nonce, state and
 * PKCE ({@link OidcAuthorizationCodeAuthenticationProvider}); this class only adds the signed
 * {@code auth_time} freshness check (no {@code iat} fallback) and the intent state machine
 * REAUTH (original identity) -> TARGET (different identity) -> CONFIRM.
 *
 * <p>Intent storage: one in-memory {@link Intent} per HTTP session, in a {@link ConcurrentHashMap} so the
 * SAME object is seen by concurrent requests; every transition runs under {@code synchronized(intent)}
 * and removal is conditional ({@code remove(key, intent)}). The intent carries an absolute TTL.
 * <b>Restriction:</b> state is local to one JVM (single instance, no distribution; lost on restart, which
 * fails closed). A multi-instance deployment needs sticky sessions or a shared store BEFORE enabling.
 * The flag stays OFF until Google/Entra emit {@code auth_time} in a real test.
 */
@Component
@ConditionalOnProperty(prefix = "app.student-identity", name = {"oidc.enabled", "account-link.enabled"},
        havingValue = "true")
public class StudentOidcLinkAdapter {
    static final Duration TTL = Duration.ofMinutes(5);
    static final Duration MAX_AUTH_AGE = Duration.ofMinutes(5);
    static final Duration SKEW = Duration.ofSeconds(60);
    static final String CALLBACK = "/api/student-account/link/callback/";
    private static final List<String> PROVIDERS = List.of("google", "microsoft");

    public enum Phase { REAUTH, TARGET, CONFIRM }

    /** LINK adds an unused identity; REMOVE revokes a different active identity of the same account. */
    public enum Operation { LINK, REMOVE }

    public record Status(UUID intentId, UUID accountId, Phase phase, String targetProvider, String targetName,
                         Instant expiresAt, Operation operation) {
        public Status(UUID intentId, UUID accountId, Phase phase, String targetProvider, String targetName, Instant expiresAt) {
            this(intentId, accountId, phase, targetProvider, targetName, expiresAt, Operation.LINK);
        }
    }

    private static final class Intent {
        final UUID id = UUID.randomUUID();
        final Operation operation;
        final String sessionKey;
        final UUID accountId;
        final VerifiedIdentity original;
        final String originalRegistration;
        final String targetRegistration;
        final Instant expiresAt;
        Phase phase = Phase.REAUTH;
        OAuth2AuthorizationRequest pending;
        int step;
        boolean dead;
        VerifiedIdentity target;
        String targetName;

        Intent(String sessionKey, UUID accountId, VerifiedIdentity original, String originalRegistration,
               String targetRegistration, Instant expiresAt, Operation operation) {
            this.sessionKey = sessionKey;
            this.accountId = accountId;
            this.original = original;
            this.originalRegistration = originalRegistration;
            this.targetRegistration = targetRegistration;
            this.expiresAt = expiresAt;
            this.operation = operation;
        }
    }

    private record Taken(Intent intent, Phase phase, int step, OAuth2AuthorizationRequest request) { }

    private final StudentAccountService accounts;
    private final ClientRegistrationRepository linkClients;
    private final DefaultOAuth2AuthorizationRequestResolver resolver;
    private final OidcAuthorizationCodeAuthenticationProvider provider;
    private final String publicOrigin;
    private final Clock clock;
    private final Map<String, Intent> intents = new ConcurrentHashMap<>();

    @org.springframework.beans.factory.annotation.Autowired
    public StudentOidcLinkAdapter(StudentAccountService accounts, ClientRegistrationRepository loginClients,
                                  @Value("${app.student-identity.oidc.public-base-url}") String publicBaseUrl,
                                  @Value("${server.servlet.session.cookie.secure:false}") boolean secureCookie) {
        this(accounts, loginClients, publicBaseUrl, secureCookie, Clock.systemUTC());
    }

    StudentOidcLinkAdapter(StudentAccountService accounts, ClientRegistrationRepository loginClients,
                           String publicBaseUrl, boolean secureCookie, Clock clock) {
        this.accounts = accounts;
        this.clock = clock;
        this.publicOrigin = StudentOidcConfiguration.requirePublicOrigin(publicBaseUrl, secureCookie);
        // Cloned registrations: fixed absolute redirect URI, distinct from the login callback.
        List<ClientRegistration> clones = PROVIDERS.stream()
                .map(loginClients::findByRegistrationId)
                .filter(java.util.Objects::nonNull)
                .map(registration -> ClientRegistration.withClientRegistration(registration)
                        .redirectUri(publicOrigin + CALLBACK + registration.getRegistrationId()).build())
                .toList();
        if (clones.isEmpty()) throw new IllegalStateException("Vínculo OIDC sem provedor configurado.");
        this.linkClients = new InMemoryClientRegistrationRepository(clones);
        this.resolver = new DefaultOAuth2AuthorizationRequestResolver(linkClients, "/api/student-account/link/authorization");
        this.resolver.setAuthorizationRequestCustomizer(builder -> {
            OAuth2AuthorizationRequestCustomizers.withPkce().accept(builder);
            builder.additionalParameters(parameters -> {
                // Requests only; trust comes from the signed auth_time claim checked after the exchange.
                parameters.put("max_age", "0");
                parameters.put("prompt", "login");
            });
        });
        // No userinfo call (registrations carry no userinfo URI); the principal is discarded after the proof.
        this.provider = new OidcAuthorizationCodeAuthenticationProvider(
                boundedTokenClient(),
                request -> new DefaultOidcUser(
                        List.<GrantedAuthority>of(new SimpleGrantedAuthority("OIDC_LINK_PROOF")), request.getIdToken()));
    }

    /** Token exchange with bounded connect/read timeouts (a hung provider must not pin a request thread). */
    private static RestClientAuthorizationCodeTokenResponseClient boundedTokenClient() {
        var factory = new org.springframework.http.client.SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofSeconds(3));
        factory.setReadTimeout(Duration.ofSeconds(5));
        var restClient = org.springframework.web.client.RestClient.builder()
                .requestFactory(factory)
                .messageConverters(converters -> {
                    converters.clear();
                    converters.add(new org.springframework.http.converter.FormHttpMessageConverter());
                    converters.add(new org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter());
                })
                .defaultStatusHandler(new org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler())
                .build();
        var client = new RestClientAuthorizationCodeTokenResponseClient();
        client.setRestClient(restClient);
        return client;
    }

    public boolean supports(String provider) {
        return PROVIDERS.contains(provider) && linkClients.findByRegistrationId(provider) != null;
    }

    public boolean available() {
        return linkClients.findByRegistrationId("google") != null || linkClients.findByRegistrationId("microsoft") != null;
    }

    public List<String> targetProviders() {
        return PROVIDERS.stream().filter(id -> linkClients.findByRegistrationId(id) != null).toList();
    }

    // ---------------------------------------------------------------- start

    /** Creates (replacing any previous) the single intent of this session; returns the REAUTH redirect URL. */
    public String start(HttpServletRequest request, VerifiedIdentity original, UUID expectedOwner, String targetRegistration) {
        return start(request, original, expectedOwner, targetRegistration, Operation.LINK);
    }

    public String start(HttpServletRequest request, VerifiedIdentity original, UUID expectedOwner,
                        String targetRegistration, Operation operation) {
        if (operation == null) throw refused();
        String key = sessionKey(request);
        if (targetRegistration == null || !PROVIDERS.contains(targetRegistration)
                || linkClients.findByRegistrationId(targetRegistration) == null) throw refused();
        String originalRegistration = StudentOidcConfiguration.GOOGLE_ISSUER.equals(original.issuer())
                ? "google" : "microsoft";
        if (linkClients.findByRegistrationId(originalRegistration) == null) throw refused();
        var account = accounts.findActiveVerifiedOidcAccount(original.issuer(), original.subject())
                .filter(view -> view.studentId() != null && view.accountId().equals(expectedOwner)).orElseThrow(StudentOidcLinkAdapter::refused);
        purgeExpired();
        Intent intent = new Intent(key, account.accountId(), original, originalRegistration, targetRegistration,
                clock.instant().plus(TTL), operation);
        OAuth2AuthorizationRequest authorization = authorize(request, originalRegistration);
        intent.pending = authorization;
        Intent previous = intents.put(key, intent);
        if (previous != null) synchronized (previous) { previous.dead = true; }
        return authorization.getAuthorizationRequestUri();
    }

    // ------------------------------------------------------------- callback

    /** Handles both provider callbacks. Always returns a redirect location; never throws on bad input. */
    public String callback(HttpServletRequest request, String registrationId, String code, String state,
                           String providerError, VerifiedIdentity current) {
        Intent intent = intents.get(sessionKey(request));
        if (intent == null) return failure();
        Taken taken;
        synchronized (intent) {
            // Wrong/missing state or registration neither consumes nor kills the intent (cannot be abused to cancel).
            if (!live(request, intent, current) || intent.pending == null || state == null
                    || !state.equals(intent.pending.getState())
                    || !registrationId.equals(intent.pending.getAttribute("registration_id"))
                    || intent.phase == Phase.CONFIRM) return failure();
            taken = new Taken(intent, intent.phase, ++intent.step, intent.pending);
            intent.pending = null; // single use: a replay finds no pending request
        }
        if (providerError != null || code == null || code.isBlank()) return kill(intent, cancelled());

        OidcIdToken idToken;
        String name;
        try {
            var exchange = new OAuth2AuthorizationExchange(taken.request(), OAuth2AuthorizationResponse
                    .success(code).state(state).redirectUri(taken.request().getRedirectUri()).build());
            var registration = linkClients.findByRegistrationId(registrationId);
            var result = (OAuth2LoginAuthenticationToken) provider.authenticate(
                    new OAuth2LoginAuthenticationToken(registration, exchange));
            if (result == null) return kill(intent, failure());
            OidcUser user = (OidcUser) result.getPrincipal();
            idToken = user.getIdToken();
            name = limited(user.getFullName(), 80);
            // access/refresh tokens in `result` are dropped here; nothing is stored.
        } catch (RuntimeException invalid) {
            return kill(intent, failure());
        }
        if (!freshAuthTime(idToken)) return kill(intent, failure());
        String iss = idToken.getClaimAsString("iss"), sub = idToken.getClaimAsString("sub");
        VerifiedIdentity proven;
        try {
            proven = new VerifiedIdentity(StudentAccountService.Method.OIDC, iss, sub);
        } catch (RuntimeException invalid) {
            return kill(intent, failure());
        }

        synchronized (intent) {
            if (!live(request, intent, current) || intent.step != taken.step() || intent.phase != taken.phase()
                    || !stillActive(intent)) return kill(intent, failure());
            if (taken.phase() == Phase.REAUTH) {
                if (!intent.original.equals(proven)) return kill(intent, failure());
                OAuth2AuthorizationRequest next = authorize(request, intent.targetRegistration);
                intent.phase = Phase.TARGET;
                intent.pending = next;
                intent.step++;
                return next.getAuthorizationRequestUri();
            }
            boolean targetOk = intent.operation == Operation.REMOVE
                    ? accounts.isRemovableIdentityOf(intent.accountId, iss, sub)
                    : accounts.isLinkTargetUnused(iss, sub);
            if (intent.original.equals(proven) || !targetOk) {
                return kill(intent, failure());
            }
            intent.target = proven;
            intent.targetName = name;
            intent.phase = Phase.CONFIRM;
            intent.step++;
            return publicOrigin + "/learn/conta?link=confirm";
        }
    }

    // ------------------------------------------------- status / confirm / cancel

    public Optional<Status> status(HttpServletRequest request, VerifiedIdentity current) {
        Intent intent = intents.get(sessionKey(request));
        if (intent == null) return Optional.empty();
        synchronized (intent) {
            if (!live(request, intent, current) || !stillActive(intent)) return Optional.empty();
            return Optional.of(new Status(intent.id, intent.accountId, intent.phase,
                    intent.phase == Phase.CONFIRM ? intent.targetRegistration : null,
                    intent.phase == Phase.CONFIRM ? intent.targetName : null, intent.expiresAt, intent.operation));
        }
    }

    /** Consumes the intent BEFORE the mutation; any concurrent/repeated confirm finds nothing. */
    public UUID confirm(HttpServletRequest request, VerifiedIdentity current, UUID expectedIntent) {
        Intent intent = intents.get(sessionKey(request));
        if (intent == null) throw refused();
        VerifiedIdentity target;
        Operation operation;
        synchronized (intent) {
            // A stale tab cannot confirm or consume a different intent.
            if (!intent.id.equals(expectedIntent)) throw refused();
            if (!live(request, intent, current) || intent.phase != Phase.CONFIRM || intent.target == null
                    || !stillActive(intent)) {
                intent.dead = true;
                intents.remove(intent.sessionKey, intent);
                throw refused();
            }
            intent.dead = true;
            if (!intents.remove(intent.sessionKey, intent)) throw refused();
            target = intent.target;
            operation = intent.operation;
        }
        // Transactional re-validation of original and target happens inside the service.
        return operation == Operation.REMOVE
                ? accounts.removeVerifiedOidcIdentity(current, target)
                : accounts.linkVerifiedOidcIdentity(current, target);
    }

    public void cancel(HttpServletRequest request, VerifiedIdentity current, UUID expectedIntent) {
        Intent intent = intents.get(sessionKey(request));
        if (intent == null) return;
        synchronized (intent) {
            if (!intent.id.equals(expectedIntent) || !live(request, intent, current)) throw refused();
            kill(intent, null);
        }
    }

    /** Explicit logout must invalidate an in-flight proof before the session is destroyed. */
    public void invalidateSession(HttpServletRequest request) {
        if (request.getSession(false) == null) return;
        Intent intent = intents.get(sessionKey(request));
        if (intent != null) kill(intent, null);
    }

    // -------------------------------------------------------------- internals

    private OAuth2AuthorizationRequest authorize(HttpServletRequest request, String registrationId) {
        OAuth2AuthorizationRequest authorization = resolver.resolve(request, registrationId);
        if (authorization == null) throw refused();
        return authorization;
    }

    private boolean live(HttpServletRequest request, Intent intent, VerifiedIdentity current) {
        if (intent.dead || intents.get(intent.sessionKey) != intent
                || !clock.instant().isBefore(intent.expiresAt) || !intent.original.equals(current)) return false;
        // Re-read the session after the token exchange, not only the request's captured principal.
        try {
            if (!intent.sessionKey.equals(sessionKey(request))) return false;
            var session = request.getSession(false);
            if (session == null) return false;
            Object stored = session.getAttribute(org.springframework.security.web.context.HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
            if (!(stored instanceof org.springframework.security.core.context.SecurityContext context)) return false;
            var authentication = context.getAuthentication();
            if (authentication == null || !authentication.isAuthenticated()
                    || authentication.getAuthorities().stream().noneMatch(a -> "ROLE_STUDENT".equals(a.getAuthority()))
                    || !(authentication.getPrincipal() instanceof OidcUser user)) return false;
            return intent.original.issuer().equals(user.getIdToken().getClaimAsString("iss"))
                    && intent.original.subject().equals(user.getIdToken().getClaimAsString("sub"));
        } catch (IllegalArgumentException | IllegalStateException ended) {
            return false;
        }
    }

    private boolean stillActive(Intent intent) {
        return accounts.findActiveVerifiedOidcAccount(intent.original.issuer(), intent.original.subject())
                .filter(view -> view.studentId() != null && view.accountId().equals(intent.accountId)).isPresent();
    }

    private String kill(Intent intent, String location) {
        synchronized (intent) {
            intent.dead = true;
            intent.pending = null;
            intents.remove(intent.sessionKey, intent);
        }
        return location;
    }

    // Do not retain expired proof identities until a new learner starts a link.
    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 60_000, initialDelay = 60_000)
    void purgeExpired() {
        Instant now = clock.instant();
        intents.forEach((key, intent) -> {
            if (now.isBefore(intent.expiresAt)) return;
            synchronized (intent) { intent.dead = true; intents.remove(key, intent); }
        });
    }

    /** Signed auth_time only (never iat). Absent, non-numeric, stale or future => refuse. */
    boolean freshAuthTime(OidcIdToken token) {
        Object raw = token.getClaims().get("auth_time");
        Instant authTime;
        try {
            if (raw instanceof Instant instant) authTime = instant;
            else if (raw instanceof Number number && Double.isFinite(number.doubleValue())
                    && number.doubleValue() == Math.rint(number.doubleValue())) authTime = Instant.ofEpochSecond(number.longValue());
            else return false;
        } catch (java.time.DateTimeException invalid) { return false; }
        Instant now = clock.instant();
        return !authTime.isBefore(now.minus(MAX_AUTH_AGE)) && !authTime.isAfter(now.plus(SKEW));
    }

    private String failure() { return publicOrigin + "/learn/conta?link=error"; }
    private String cancelled() { return publicOrigin + "/learn/conta?link=cancelled"; }

    private static IllegalArgumentException refused() {
        return new IllegalArgumentException("Vínculo indisponível.");
    }

    private static String sessionKey(HttpServletRequest request) {
        var session = request.getSession(false);
        if (session == null) throw refused();
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(session.getId().getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException impossible) {
            throw new IllegalStateException(impossible);
        }
    }

    private static String limited(String value, int max) {
        if (value == null || value.isBlank()) return null;
        String trimmed = value.strip();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }
}
