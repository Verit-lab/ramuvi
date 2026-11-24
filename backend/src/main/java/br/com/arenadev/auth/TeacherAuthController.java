package br.com.arenadev.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Locale;

@RestController
@RequestMapping("/api/auth")
public class TeacherAuthController {
    private final AuthenticationManager authenticationManager;
    private final LoginRateLimitService loginRateLimitService;
    private final TeacherPreferenceService preferences;

    public TeacherAuthController(
            AuthenticationManager authenticationManager,
            @org.springframework.beans.factory.annotation.Qualifier("loginRateLimitService")
            LoginRateLimitService loginRateLimitService,
            TeacherPreferenceService preferences
    ) {
        this.authenticationManager = authenticationManager;
        this.loginRateLimitService = loginRateLimitService;
        this.preferences = preferences;
    }

    @GetMapping("/csrf")
    public CsrfTokenView csrf(CsrfToken token) {
        return new CsrfTokenView(token.getToken());
    }

    @PostMapping("/login")
    public TeacherSessionView login(@Valid @RequestBody LoginRequest request, HttpServletRequest servletRequest) {
        String rateLimitKey = loginRateLimitKey(servletRequest, request.username());
        LoginRateLimitService.Decision decision = loginRateLimitService.beforeAttempt(rateLimitKey);
        if (!decision.allowed()) {
            throw new LoginRateLimitExceededException(decision.retryAfterSeconds());
        }

        Authentication authentication;
        try {
            authentication = authenticationManager.authenticate(
                    UsernamePasswordAuthenticationToken.unauthenticated(request.username(), request.password())
            );
        } catch (AuthenticationException exception) {
            loginRateLimitService.recordFailure(rateLimitKey);
            throw exception;
        }
        loginRateLimitService.recordSuccess(rateLimitKey);

        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(authentication);
        SecurityContextHolder.setContext(context);
        // Session fixation: a pre-existing (now durable) session ID never becomes the teacher's.
        if (servletRequest.getSession(false) != null) servletRequest.changeSessionId();
        HttpSession session = servletRequest.getSession(true);
        session.setAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY, context);
        session.setMaxInactiveInterval(preferences.get(authentication.getName()).sessionTimeoutMinutes() * 60);
        return TeacherSessionView.from(authentication);
    }

    @GetMapping("/session")
    public TeacherSessionView session(Authentication authentication) {
        return TeacherSessionView.from(authentication);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void logout(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) session.invalidate();
        SecurityContextHolder.clearContext();
    }

    // getRemoteAddr() is the real client: the Next.js proxy forwards
    // X-Forwarded-For and Tomcat trusts it only from the Compose network
    // (server.tomcat.remoteip.internal-proxies), so one student's failures
    // no longer lock the teacher out through the shared proxy address.
    private String loginRateLimitKey(HttpServletRequest request, String username) {
        String remoteAddress = request.getRemoteAddr() == null ? "unknown" : request.getRemoteAddr();
        return remoteAddress + "|" + username.trim().toLowerCase(Locale.ROOT);
    }

    public record LoginRequest(@NotBlank String username, @NotBlank String password) {}

    public record CsrfTokenView(String token) {}

    public record TeacherSessionView(String username, String role) {
        static TeacherSessionView from(Authentication authentication) {
            return new TeacherSessionView(authentication.getName(), "TEACHER");
        }
    }
}
