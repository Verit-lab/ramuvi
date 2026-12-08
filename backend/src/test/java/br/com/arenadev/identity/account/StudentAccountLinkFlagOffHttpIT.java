package br.com.arenadev.identity.account;

import br.com.arenadev.support.SharedPostgres;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** I01 flag default OFF (OIDC ON): no adapter bean, no routes, no capability. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "app.student-identity.oidc.enabled=true",
        "app.student-identity.oidc.google-client-id=unused",
        "app.student-identity.oidc.google-client-secret=unused",
        "app.student-identity.oidc.public-base-url=http://localhost:3000",
        "app.teacher.username=" + OidcHttpSupport.TEACHER_USER,
        "app.teacher.password=" + OidcHttpSupport.TEACHER_PASSWORD
})
@Import(OidcHttpSupport.FakeProviderRegistrations.class)
class StudentAccountLinkFlagOffHttpIT extends OidcHttpSupport {
    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        SharedPostgres.register(registry, StudentAccountLinkFlagOffHttpIT.class);
    }

    @LocalServerPort private int port;
    @Autowired private ApplicationContext context;
    @Override int port() { return port; }

    @Test
    void flagOffExposesNoLinkBeanRouteOrCapability() throws Exception {
        assertThat(context.getBeanNamesForType(br.com.arenadev.identity.oidc.StudentOidcLinkAdapter.class)).isEmpty();
        var browser = student("microsoft", "ms-" + UUID.randomUUID(), null, false, "Synthetic Student");
        assertThat(post(browser, "/api/student-account/link/start", "{\"provider\":\"google\"}").statusCode()).isEqualTo(404);
        assertThat(get(browser, "/api/student-account/link/status").statusCode()).isEqualTo(404);
        assertThat(get(browser, "/api/student-account/link/callback/google?code=x&state=y").statusCode()).isEqualTo(404);
        assertThat(get(browser, "/api/student-account/access-methods").body()).contains("\"canLink\":false");
    }
}
