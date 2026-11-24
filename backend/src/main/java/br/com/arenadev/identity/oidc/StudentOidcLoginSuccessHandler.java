package br.com.arenadev.identity.oidc;

import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import org.springframework.security.core.Authentication;
import org.springframework.security.web.authentication.SimpleUrlAuthenticationSuccessHandler;

import java.io.IOException;
import java.time.Duration;

/**
 * v0.12.4 PR D. Runs once per successful student OIDC login, after Spring Security has already
 * rotated the session ID (session fixation protection):
 * <ul>
 *   <li>R-05: sets the student's explicit inactivity timeout, instead of the 30-minute default
 *   kept for anonymous/pre-login sessions. Set only here, never per request.</li>
 *   <li>R-27: redirects to the validated public origin, not to the host the backend sees (which,
 *   without a reverse proxy, was the internal :8080).</li>
 * </ul>
 */
public class StudentOidcLoginSuccessHandler extends SimpleUrlAuthenticationSuccessHandler {
    public static final int MIN_TIMEOUT_MINUTES = 30;
    public static final int MAX_TIMEOUT_MINUTES = 7 * 24 * 60;

    private final int timeoutSeconds;

    public StudentOidcLoginSuccessHandler(String publicOrigin, int timeoutMinutes) {
        super(publicOrigin + "/learn?connected=1");
        this.timeoutSeconds = Math.toIntExact(validTimeout(timeoutMinutes).toSeconds());
    }

    public static Duration validTimeout(int minutes) {
        if (minutes < MIN_TIMEOUT_MINUTES || minutes > MAX_TIMEOUT_MINUTES) {
            throw new IllegalArgumentException(
                    "APP_STUDENT_SESSION_TIMEOUT_MINUTES deve estar entre 30 e 10080 minutos.");
        }
        return Duration.ofMinutes(minutes);
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
                                        Authentication authentication) throws IOException, ServletException {
        HttpSession session = request.getSession(false);
        if (session != null) session.setMaxInactiveInterval(timeoutSeconds);
        super.onAuthenticationSuccess(request, response, authentication);
    }
}
