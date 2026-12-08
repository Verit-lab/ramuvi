/** New downloads and synchronization require the current revision-bound protocol. */
export function supportsOfflineV3(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const capabilities = value as {enabled?: unknown; schemaVersions?: unknown};
  return capabilities.enabled === true && Array.isArray(capabilities.schemaVersions) && capabilities.schemaVersions.includes(3);
}
