import type { NextConfig } from "next";
import { readFileSync } from "node:fs";
import { browserSecurityHeaders } from "./lib/security-headers";
import { buildIdentity } from "./lib/build-identity";

const packageVersion = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

const internalApiUrl = (process.env.INTERNAL_API_URL ?? "http://localhost:8080").replace(/\/$/, "");

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  // v0.12.7 (ADR-0079): rendered as <meta name="ramuvi-build"> so the deployed
  // frontend can be matched to its commit (the backend reports it on /api/health).
  env: { RAMUVI_BUILD_IDENTITY: buildIdentity(packageVersion, process.env.RAMUVI_BUILD_SHA) },
  // The app serves no optimized images; turning the optimizer off removes the
  // /_next/image endpoint and its sharp/librsvg decoder from the attack surface.
  images: { unoptimized: true },
  async headers() {
    return [{
      source: "/:path*",
      headers: browserSecurityHeaders(),
    }];
  },
  async rewrites() {
    return [
      {
        source: "/api/:path*",
        destination: `${internalApiUrl}/api/:path*`,
      },
      {
        source: "/ws/:path*",
        destination: `${internalApiUrl}/ws/:path*`,
      },
    ];
  },
};

export default nextConfig;
