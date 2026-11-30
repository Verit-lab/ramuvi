import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * Test-only loopback origin for genuine transport loss. WebKit's Playwright
 * setOffline() can abort navigation before the worker receives its fetch.
 * Here the worker stays installed and its actual network fetch fails.
 * No API mocking, service-worker changes, or fallback response injection.
 */
export async function createPwaNetwork(upstream: string) {
  const target = new URL(upstream);
  if (target.protocol !== "http:" || !["127.0.0.1", "localhost"].includes(target.hostname)
      || target.username || target.password || target.pathname !== "/") {
    throw new Error("PWA network fixture requires a local HTTP origin");
  }
  let disconnected = false;
  const refused = new Set<string>();
  const server: Server = createServer((incoming, outgoing) => {
    if (disconnected) {
      refused.add(incoming.url ?? "/");
      incoming.socket.destroy();
      return;
    }
    const path = incoming.url ?? "/";
    if (!path.startsWith("/") || path.startsWith("//") || !["GET", "HEAD"].includes(incoming.method ?? "")) {
      outgoing.writeHead(405).end();
      return;
    }
    const forwarded = request({
      protocol: "http:", hostname: target.hostname, port: target.port || 80,
      path, method: incoming.method, headers: { ...incoming.headers, host: target.host },
    }, (response) => {
      outgoing.writeHead(response.statusCode ?? 502, response.headers);
      response.pipe(outgoing);
    });
    forwarded.on("error", () => outgoing.destroy());
    outgoing.on("close", () => forwarded.destroy());
    incoming.pipe(forwarded);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = (server.address() as AddressInfo).port;
  return {
    origin: `http://127.0.0.1:${port}`,
    disconnect() { disconnected = true; server.closeAllConnections(); },
    reconnect() { disconnected = false; },
    refusedRequest(path: string) { return refused.has(path); },
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
    },
  };
}
