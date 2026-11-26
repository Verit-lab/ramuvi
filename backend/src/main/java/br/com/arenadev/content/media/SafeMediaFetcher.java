package br.com.arenadev.content.media;

import io.netty.channel.ChannelOption;
import io.netty.resolver.AddressResolver;
import io.netty.resolver.AddressResolverGroup;
import io.netty.resolver.InetNameResolver;
import io.netty.resolver.InetSocketAddressResolver;
import io.netty.util.concurrent.EventExecutor;
import io.netty.util.concurrent.Promise;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;
import reactor.netty.http.client.HttpClient;
import reactor.netty.resources.ConnectionProvider;

import java.io.ByteArrayOutputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Downloads import media without opening an SSRF path (v0.13.0 I4, MEDIA_SECURITY.md §2).
 *
 * <ul>
 *   <li>HTTPS only, default port, no user info, host in an explicit allowlist;</li>
 *   <li>the connection resolves the host through {@link PublicOnlyResolverGroup}: any non-public
 *       answer (loopback, private, link-local, CGNAT, metadata, ULA, NAT64/6to4 wrapping an
 *       internal IPv4, multicast…) refuses the host, and the socket connects to exactly the
 *       validated addresses — DNS rebinding cannot swap in an internal address;</li>
 *   <li>redirects are followed manually (max 3) and every hop is validated again;</li>
 *   <li>no cookies, credentials or internal headers; TLS hostname verification; timeouts and a
 *       byte ceiling.</li>
 * </ul>
 *
 * <p>Built on Reactor Netty, already the platform HTTP client, so this importer does not change
 * how any existing {@code RestClient} (OAuth, OIDC, integrations) talks to the network.</p>
 */
@Component
public class SafeMediaFetcher implements DisposableBean {
    private static final int MAX_REDIRECTS = 3;

    public record Fetched(byte[] bytes, String contentType) {
    }

    /** Refusal with a teacher-readable reason; never contains the (possibly signed) URL. */
    public static class FetchRejected extends IllegalArgumentException {
        public FetchRejected(String message) {
            super(message);
        }
    }

    /** Raw DNS lookup; every answer still goes through {@link #requirePublic}. */
    @FunctionalInterface
    interface Dns {
        InetAddress[] lookup(String host) throws UnknownHostException;
    }

    private record Redirect(String location) {
    }

    private final Set<String> allowedHosts;
    private final long maxBytes;
    private final ConnectionProvider connections;
    private final HttpClient client;

    @Autowired
    public SafeMediaFetcher(@Value("${app.media.import.allowed-hosts}") List<String> allowedHosts,
                            @Value("${app.media.max-raster-bytes}") long maxBytes) {
        this(allowedHosts, maxBytes, InetAddress::getAllByName);
    }

    SafeMediaFetcher(List<String> allowedHosts, long maxBytes, Dns dns) {
        this.allowedHosts = allowedHosts.stream().map(host -> host.trim().toLowerCase(Locale.ROOT))
                .filter(host -> !host.isEmpty()).collect(Collectors.toUnmodifiableSet());
        this.maxBytes = maxBytes;
        this.connections = ConnectionProvider.builder("ramuvi-media-import").maxConnections(4)
                .pendingAcquireMaxCount(16).build();
        this.client = HttpClient.create(connections)
                .resolver(new PublicOnlyResolverGroup(dns))
                .followRedirect(false)
                .option(ChannelOption.CONNECT_TIMEOUT_MILLIS, 5_000)
                .responseTimeout(Duration.ofSeconds(15))
                .headers(headers -> headers
                        .set("User-Agent", "Ramuvi-Media-Import/1")
                        .set("Accept", "image/png,image/jpeg,image/webp"));
    }

    public Fetched fetch(String url) {
        URI current = requireAllowed(url);
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            Object result;
            try {
                result = client.get().uri(current).response((response, content) -> {
                    int status = response.status().code();
                    if (status >= 300 && status < 400) {
                        String location = response.responseHeaders().get("Location");
                        if (location == null) return Mono.error(new FetchRejected("Redirecionamento inválido na origem da imagem."));
                        return Mono.just((Object) new Redirect(location));
                    }
                    if (status != 200) return Mono.error(new FetchRejected("A origem da imagem respondeu HTTP " + status + "."));
                    String length = response.responseHeaders().get("Content-Length");
                    if (length != null && length.matches("\\d{1,18}") && Long.parseLong(length) > maxBytes) {
                        return Mono.error(new FetchRejected("A imagem excede o tamanho máximo permitido."));
                    }
                    String type = response.responseHeaders().get("Content-Type", "").toLowerCase(Locale.ROOT);
                    if (!(type.isEmpty() || type.startsWith("image/") || type.startsWith("application/octet-stream")
                            || type.startsWith("binary/octet-stream"))) {
                        return Mono.error(new FetchRejected("A origem não respondeu com uma imagem."));
                    }
                    return content.asByteArray().reduce(new ByteArrayOutputStream(), (out, chunk) -> {
                        if (out.size() + chunk.length > maxBytes) throw new FetchRejected("A imagem excede o tamanho máximo permitido.");
                        out.write(chunk, 0, chunk.length);
                        return out;
                    }).map(out -> (Object) new Fetched(out.toByteArray(), type));
                }).next().block(Duration.ofSeconds(30));
            } catch (RuntimeException failure) {
                throw translate(failure);
            }
            if (result instanceof Fetched fetched) return fetched;
            if (!(result instanceof Redirect redirect)) throw new FetchRejected("A origem não enviou a imagem.");
            current = nextHop(current, redirect.location());
        }
        throw new FetchRejected("Redirecionamentos demais na origem da imagem.");
    }

    private static FetchRejected translate(Throwable failure) {
        for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
            if (cause instanceof FetchRejected rejected) return rejected;
            if (cause instanceof BlockedAddress) return new FetchRejected("O endereço da imagem não é permitido.");
        }
        return new FetchRejected("Não foi possível baixar a imagem (tempo esgotado ou conexão recusada).");
    }

    URI requireAllowed(String url) {
        URI uri;
        try {
            uri = URI.create(url == null ? "" : url.trim());
        } catch (IllegalArgumentException malformed) {
            throw new FetchRejected("URL de imagem inválida.");
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) throw new FetchRejected("Somente imagens por HTTPS são importadas.");
        if (uri.getRawUserInfo() != null) throw new FetchRejected("URL de imagem com credenciais não é permitida.");
        if (uri.getPort() != -1 && uri.getPort() != 443) throw new FetchRejected("Porta não permitida para imagens.");
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
        if (!allowedHosts.contains(host)) {
            throw new FetchRejected("Imagens externas não são baixadas automaticamente. Envie a imagem pelo editor.");
        }
        return uri;
    }

    URI nextHop(URI from, String location) {
        URI next;
        try {
            next = from.resolve(location.trim());
        } catch (IllegalArgumentException malformed) {
            throw new FetchRejected("Redirecionamento inválido na origem da imagem.");
        }
        return requireAllowed(next.toString());
    }

    @Override
    public void destroy() {
        connections.dispose();
    }

    /** Signals a refused (non-public) DNS answer through Netty's resolver promise. */
    static final class BlockedAddress extends UnknownHostException {
        BlockedAddress() {
            super("endereço não público bloqueado");
        }
    }

    /** Netty resolver used by the connection itself: answers only validated public addresses. */
    static final class PublicOnlyResolverGroup extends AddressResolverGroup<InetSocketAddress> {
        private final Dns dns;

        PublicOnlyResolverGroup(Dns dns) {
            this.dns = dns;
        }

        @Override
        protected AddressResolver<InetSocketAddress> newResolver(EventExecutor executor) {
            return new InetSocketAddressResolver(executor, new InetNameResolver(executor) {
                @Override
                protected void doResolve(String host, Promise<InetAddress> promise) {
                    try {
                        promise.setSuccess(requirePublic(dns.lookup(host))[0]);
                    } catch (UnknownHostException failure) {
                        promise.setFailure(failure);
                    }
                }

                @Override
                protected void doResolveAll(String host, Promise<List<InetAddress>> promise) {
                    try {
                        promise.setSuccess(Arrays.asList(requirePublic(dns.lookup(host))));
                    } catch (UnknownHostException failure) {
                        promise.setFailure(failure);
                    }
                }
            });
        }
    }

    static InetAddress[] requirePublic(InetAddress[] addresses) throws UnknownHostException {
        if (addresses == null || addresses.length == 0) throw new UnknownHostException("sem endereço");
        for (InetAddress address : addresses) {
            if (!isPublic(address)) throw new BlockedAddress();
        }
        return addresses;
    }

    static boolean isPublic(InetAddress address) {
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return false;
        }
        byte[] b = address.getAddress();
        if (address instanceof Inet4Address) return isPublicV4(b);
        if (address instanceof Inet6Address) {
            int first = b[0] & 0xFF;
            if ((first & 0xFE) == 0xFC) return false;                       // fc00::/7 unique local
            if (first == 0xFE && (b[1] & 0xC0) == 0xC0) return false;       // fec0::/10 site local (deprecated)
            if (first == 0x20 && b[1] == 0x01 && (b[2] & 0xFF) == 0x0D && (b[3] & 0xFF) == 0xB8) return false; // 2001:db8::/32
            // v0.13.1 (review P3-5): Teredo 2001:0::/32 tunnels an obfuscated IPv4 we cannot trust;
            // 2001:2::/48 benchmarking; 2001:10::/28 and 2001:20::/28 ORCHID identifiers (not routable).
            if (first == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0) return false;
            if (first == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0x02 && b[4] == 0 && b[5] == 0) return false;
            if (first == 0x20 && b[1] == 0x01 && b[2] == 0 && ((b[3] & 0xF0) == 0x10 || (b[3] & 0xF0) == 0x20)) return false;
            // 64:ff9b:1::/48 local-use NAT64 (RFC 8215): translator internal to some network.
            if (b[0] == 0 && (b[1] & 0xFF) == 0x64 && (b[2] & 0xFF) == 0xFF && (b[3] & 0xFF) == 0x9B
                    && b[4] == 0 && b[5] == 0x01) return false;
            // 100::/64 discard-only.
            if (b[0] == 0x01 && b[1] == 0 && b[2] == 0 && b[3] == 0 && b[4] == 0 && b[5] == 0 && b[6] == 0 && b[7] == 0) return false;
            if (first == 0x20 && b[1] == 0x02) {                             // 2002::/16 6to4 wraps an IPv4
                return isPublicV4(new byte[] {b[2], b[3], b[4], b[5]});
            }
            boolean nat64 = b[0] == 0 && (b[1] & 0xFF) == 0x64 && (b[2] & 0xFF) == 0xFF && (b[3] & 0xFF) == 0x9B;
            boolean compatOrMapped = true;                                   // ::/96 and ::ffff:0:0/96
            for (int i = 0; i < 10; i++) if (b[i] != 0) compatOrMapped = false;
            if (nat64 || (compatOrMapped && (b[10] == 0 || (b[10] & 0xFF) == 0xFF) && b[10] == b[11])) {
                return isPublicV4(new byte[] {b[12], b[13], b[14], b[15]});
            }
            return true;
        }
        return false;
    }

    private static boolean isPublicV4(byte[] b) {
        int a0 = b[0] & 0xFF, a1 = b[1] & 0xFF, a2 = b[2] & 0xFF;
        if (a0 == 0 || a0 == 10 || a0 == 127 || a0 >= 224) return false;      // this-net, private, loopback, multicast/reserved
        if (a0 == 100 && a1 >= 64 && a1 <= 127) return false;                 // 100.64/10 CGNAT
        if (a0 == 169 && a1 == 254) return false;                             // link local / cloud metadata
        if (a0 == 172 && a1 >= 16 && a1 <= 31) return false;                  // private
        if (a0 == 192 && a1 == 168) return false;                             // private
        if (a0 == 192 && a1 == 0 && (a2 == 0 || a2 == 2)) return false;       // IETF / TEST-NET-1
        if (a0 == 198 && (a1 == 18 || a1 == 19)) return false;                // benchmarking
        if (a0 == 198 && a1 == 51 && a2 == 100) return false;                 // TEST-NET-2
        if (a0 == 203 && a1 == 0 && a2 == 113) return false;                  // TEST-NET-3
        return true;
    }
}
