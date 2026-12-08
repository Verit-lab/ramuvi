package br.com.arenadev.config;

import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class RequestIdFilterTest {
    private final RequestIdFilter filter = new RequestIdFilter();

    private String run(String incoming, AtomicReference<String> seenInMdc) throws Exception {
        var request = new MockHttpServletRequest("GET", "/api/health");
        if (incoming != null) request.addHeader(RequestIdFilter.HEADER, incoming);
        var response = new MockHttpServletResponse();
        filter.doFilter(request, response, (req, res) -> seenInMdc.set(MDC.get("requestId")));
        assertThat(MDC.get("requestId")).isNull();
        return response.getHeader(RequestIdFilter.HEADER);
    }

    @Test
    void safeIncomingIdIsPropagatedToResponseAndMdc() throws Exception {
        var mdc = new AtomicReference<String>();
        assertThat(run("edge-1234.abc:def_9", mdc)).isEqualTo("edge-1234.abc:def_9");
        assertThat(mdc.get()).isEqualTo("edge-1234.abc:def_9");
    }

    @Test
    void unsafeIncomingIdsAreReplacedNotReflected() throws Exception {
        String[] hostile = {
                "abc\r\nrequestId=forged INFO admin login",   // log/header injection
                "canary.student@example.invalid",             // PII canary
                "Bearer SYNTH-CANARY-TOKEN-7f3a",             // secret canary (space)
                "x".repeat(101),                                // oversize
                ""
        };
        for (String value : hostile) {
            var mdc = new AtomicReference<String>();
            String echoed = run(value, mdc);
            assertThat(echoed).isNotEqualTo(value);
            assertThat(UUID.fromString(echoed)).isNotNull();
            assertThat(mdc.get()).isEqualTo(echoed);
        }
    }

    @Test
    void missingIdGetsGeneratedUuid() throws Exception {
        var mdc = new AtomicReference<String>();
        assertThat(UUID.fromString(run(null, mdc))).isNotNull();
    }
}
