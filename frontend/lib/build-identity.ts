/**
 * v0.12.7 (ADR-0079): public identification of the deployed frontend build,
 * "<artifact version>+<short git SHA>". Both values are public by nature (the
 * repository and its tags are); anything that is not a plain semver or a hex
 * SHA is replaced by "unknown" so nothing else can leak through build args.
 */
export function buildIdentity(version: string | undefined, sha: string | undefined): string {
  const safeVersion = version && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/.test(version) ? version : "unknown";
  const safeSha = sha && /^[0-9a-f]{7,40}$/i.test(sha) ? sha.slice(0, 12).toLowerCase() : "unknown";
  return `${safeVersion}+${safeSha}`;
}
