export function wordCloudFontSize(
  count: number,
  maxCount: number,
  minSize = 34,
  maxSize = 112,
) {
  const safeCount = Math.max(1, Math.trunc(count));
  const safeMax = Math.max(1, Math.trunc(maxCount));

  if (safeMax <= 1) {
    return Math.round(minSize + (maxSize - minSize) * 0.22);
  }

  const ratio = Math.min(
    1,
    Math.max(0, (safeCount - 1) / (safeMax - 1)),
  );
  const weighted = Math.sqrt(ratio);

  return Math.round(minSize + (maxSize - minSize) * weighted);
}

export function wordCloudStatusLabel(status: string) {
  if (status === "COLLECTING") return "Coletando";
  if (status === "REVEALED") return "Revelada";
  if (status === "CLOSED") return "Encerrada";
  return status;
}

/** Reconcile only responses actually acknowledged by the server, not an entire draft batch. */
export function reconcileWordCloudDrafts(
  drafts: string[], previous: string[], accepted: string[], maxWords: number,
): string[] {
  const pending = drafts.filter((word) => word.trim());
  for (const word of accepted.slice(previous.length)) {
    const index = pending.findIndex((draft) => draft.trim().replace(/\s+/g, " ") === word);
    if (index >= 0) pending.splice(index, 1);
  }
  const remaining = Math.max(0, maxWords - accepted.length);
  return Array.from({ length: remaining }, (_, index) => pending[index] ?? "");
}
