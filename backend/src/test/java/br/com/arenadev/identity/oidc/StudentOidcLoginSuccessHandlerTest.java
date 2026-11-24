package br.com.arenadev.identity.oidc;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.authentication.TestingAuthenticationToken;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** v0.12.4 PR D: R-05 explicit student timeout bounds and R-27 public-origin redirect. */
class StudentOidcLoginSuccessHandlerTest {
    @Test
    void setsTheConfiguredTimeoutAndRedirectsToThePublicOriginNotTheBackendHost() throws Exception {
        var handler = new StudentOidcLoginSuccessHandler("https://ramuvi.example", 720);
        var request = new MockHttpServletRequest("GET", "/api/student-oidc/callback/google");
        request.setServerName("backend");
        request.setServerPort(8080);
        request.getSession(true).setMaxInactiveInterval(1800);
        var response = new MockHttpServletResponse();

        handler.onAuthenticationSuccess(request, response, new TestingAuthenticationToken("sub", null, "ROLE_STUDENT"));

        assertThat(request.getSession(false).getMaxInactiveInterval()).isEqualTo(720 * 60);
        assertThat(response.getRedirectedUrl()).isEqualTo("https://ramuvi.example/learn?connected=1");
    }

    @Test
    void rejectsTimeoutsOutsideTheDocumentedRange() {
        assertThatThrownBy(() -> new StudentOidcLoginSuccessHandler("https://ramuvi.example", 29))
                .isInstanceOf(IllegalArgumentException.class).hasMessageContaining("APP_STUDENT_SESSION_TIMEOUT_MINUTES");
        assertThatThrownBy(() -> new StudentOidcLoginSuccessHandler("https://ramuvi.example", 10081))
                .isInstanceOf(IllegalArgumentException.class);
        new StudentOidcLoginSuccessHandler("https://ramuvi.example", 30);
        new StudentOidcLoginSuccessHandler("https://ramuvi.example", 10080);
    }
}
