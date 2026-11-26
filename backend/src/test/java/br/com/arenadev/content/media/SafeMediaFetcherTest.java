package br.com.arenadev.content.media;

import org.junit.jupiter.api.Test;

import java.net.InetAddress;
import java.net.URI;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** SSRF controls for import downloads (v0.13.0 I4). Synthetic hosts only; no real egress. */
class SafeMediaFetcherTest {
    private static final String HOST = "files.example.test";

    private static SafeMediaFetcher.Dns resolvingTo(AtomicInteger lookups, String... ips) {
        return host -> {
            lookups.incrementAndGet();
            InetAddress[] out = new InetAddress[ips.length];
            for (int i = 0; i < ips.length; i++) out[i] = InetAddress.getByName(ips[i]);
            return out;
        };
    }

    private static SafeMediaFetcher fetcher(SafeMediaFetcher.Dns dns) {
        return new SafeMediaFetcher(List.of(HOST, "prod-files-secure.s3.us-west-2.amazonaws.com"), 1024, dns);
    }

    @Test
    void onlyHttpsAllowlistedHostsWithoutCredentialsOrOddPorts() {
        var fetcher = fetcher(resolvingTo(new AtomicInteger(), "93.184.216.34"));
        assertThat(fetcher.requireAllowed("https://FILES.example.test/a.png").getHost()).isEqualTo("FILES.example.test");
        for (String hostile : new String[] {
                "http://files.example.test/a.png", "https://evil.example/a.png", "file:///etc/passwd",
                "https://user:pass@files.example.test/a.png", "https://files.example.test:8443/a.png",
                "https://files.example.test.evil.example/a.png", "gopher://files.example.test/", "", "javascript:alert(1)"}) {
            assertThatThrownBy(() -> fetcher.requireAllowed(hostile)).as(hostile).isInstanceOf(SafeMediaFetcher.FetchRejected.class);
        }
    }

    @Test
    void everyRedirectHopIsValidatedAgain() {
        var fetcher = fetcher(resolvingTo(new AtomicInteger(), "93.184.216.34"));
        URI from = URI.create("https://files.example.test/a.png");
        assertThat(fetcher.nextHop(from, "/b.png")).isEqualTo(URI.create("https://files.example.test/b.png"));
        assertThat(fetcher.nextHop(from, "https://prod-files-secure.s3.us-west-2.amazonaws.com/x").getHost())
                .isEqualTo("prod-files-secure.s3.us-west-2.amazonaws.com");
        for (String hostile : new String[] {"http://files.example.test/b.png", "https://169.254.169.254/latest/meta-data",
                "https://localhost/a", "//internal.example/x"}) {
            assertThatThrownBy(() -> fetcher.nextHop(from, hostile)).as(hostile).isInstanceOf(SafeMediaFetcher.FetchRejected.class);
        }
    }

    @Test
    void defaultAllowlistNamesOnlyNotionFileHostsNotTheGenericS3Endpoint() throws Exception {
        String config = new String(getClass().getResourceAsStream("/application.yml").readAllBytes(),
                java.nio.charset.StandardCharsets.UTF_8);
        String line = config.lines().filter(value -> value.contains("allowed-hosts:")).findFirst().orElseThrow();
        assertThat(line).contains("prod-files-secure.s3.us-west-2.amazonaws.com", "file.notion.so")
                .doesNotContain(":s3.us-west-2.amazonaws.com", ",s3.us-west-2.amazonaws.com");
        // A path-style URL on the generic endpoint would reach any bucket: refused unless configured.
        var fetcher = new SafeMediaFetcher(List.of("prod-files-secure.s3.us-west-2.amazonaws.com"), 1024,
                resolvingTo(new AtomicInteger(), "93.184.216.34"));
        assertThatThrownBy(() -> fetcher.requireAllowed("https://s3.us-west-2.amazonaws.com/any-bucket/x.png"))
                .isInstanceOf(SafeMediaFetcher.FetchRejected.class);
    }

    @Test
    void internalAddressesAreRefusedBeforeAnyConnection() {
        for (String internal : new String[] {"127.0.0.1", "10.1.2.3", "172.20.0.5", "192.168.1.1", "169.254.169.254",
                "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:a00:1::1"}) {
            var lookups = new AtomicInteger();
            var fetcher = fetcher(resolvingTo(lookups, internal));
            assertThatThrownBy(() -> fetcher.fetch("https://files.example.test/a.png")).as(internal)
                    .isInstanceOf(SafeMediaFetcher.FetchRejected.class).hasMessageContaining("não é permitido");
            assertThat(lookups.get()).as(internal).isPositive();
        }
    }

    @Test
    void aSingleInternalAnswerAmongPublicOnesBlocksTheHost() {
        // DNS rebinding style answer: public + internal. The host is refused as a whole.
        var fetcher = fetcher(resolvingTo(new AtomicInteger(), "93.184.216.34", "10.0.0.1"));
        assertThatThrownBy(() -> fetcher.fetch("https://files.example.test/a.png"))
                .isInstanceOf(SafeMediaFetcher.FetchRejected.class).hasMessageContaining("não é permitido");
    }

    @Test
    void addressClassification() throws Exception {
        for (String ok : new String[] {"93.184.216.34", "8.8.8.8", "2606:4700:4700::1111", "64:ff9b::808:808",
                "2001:4860:4860::8888", "2002:808:808::1"}) {
            assertThat(SafeMediaFetcher.isPublic(InetAddress.getByName(ok))).as(ok).isTrue();
        }
        for (String blocked : new String[] {"127.0.0.1", "10.0.0.1", "172.31.255.255", "192.168.0.1", "169.254.1.1",
                "100.127.0.1", "224.0.0.1", "255.255.255.255", "198.18.0.1", "192.0.2.1", "198.51.100.7", "203.0.113.9",
                "::", "::1", "fc00::1", "fe80::1", "ff02::1", "2001:db8::1", "64:ff9b::7f00:1", "2002:c0a8:101::1",
                // v0.13.1: Teredo, local-use NAT64 (even wrapping a public IPv4), ORCHID, benchmarking, discard.
                "2001:0:4136:e378:8000:63bf:3fff:fdd2", "64:ff9b:1::808:808", "2001:10::1", "2001:20::1",
                "2001:2::1", "100::1"}) {
            assertThat(SafeMediaFetcher.isPublic(InetAddress.getByName(blocked))).as(blocked).isFalse();
        }
    }
}
