/**
 * Proposed I7 wire contract, independent of any renderer.
 * All events are untrusted presentation hints, never learning evidence.
 * Transport/instance authentication and lifecycle belong to the future runtime.
 */
export const INTERACTIVE_PROTOCOL_VERSION = 1;
export type InteractiveEvent =
  | { version: 1; type: "ready" }
  | { version: 1; type: "resize"; height: number }
  | { version: 1; type: "completed" };

const MAX_HEIGHT = 1600;
const MIN_HEIGHT = 160;
const MAX_EVENTS_PER_SECOND = 10;

/** Only the exact, small, scalar-only schema is accepted. */
export function decodeInteractiveEvent(input: unknown): InteractiveEvent | null {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const record = input as Record<string, unknown>;
  const keys = Object.keys(record);
  if (record.version !== INTERACTIVE_PROTOCOL_VERSION) return null;
  if (record.type === "resize") {
    if (keys.length !== 3 || !keys.includes("height") || !keys.includes("type") || !keys.includes("version")
      || typeof record.height !== "number" || !Number.isInteger(record.height)
      || record.height < MIN_HEIGHT || record.height > MAX_HEIGHT) return null;
    return { version: 1, type: "resize", height: record.height };
  }
  if ((record.type === "ready" || record.type === "completed") && keys.length === 2
    && keys.includes("version") && keys.includes("type")) {
    return { version: 1, type: record.type };
  }
  return null;
}

/**
 * One receiver per dedicated MessagePort, after the runtime binds it to a verified instance.
 * The supplied clock is monotonic (performance.now). Dispose closes the receiver logically.
 * No callback here performs persistence, analytics, scoring, or progress updates.
 */
export function createInteractiveEventReceiver(onEvent: (event: InteractiveEvent) => void, now = () => performance.now()) {
  let closed = false;
  let ready = false;
  let completed = false;
  let windowStart = now();
  let count = 0;
  return {
    receive(input: unknown): boolean {
      if (closed) return false;
      const time = now();
      if (time - windowStart >= 1000) {
        count = 0;
        windowStart = time;
      }
      if (++count > MAX_EVENTS_PER_SECOND) return false;
      const event = decodeInteractiveEvent(input);
      if (!event) return false;
      if (event.type === "ready") {
        if (ready) return false;
        ready = true;
      } else {
        if (!ready) return false;
        if (event.type === "completed") {
          if (completed) return false;
          completed = true;
        }
      }
      onEvent(event);
      return true;
    },
    dispose() { closed = true; },
  };
}
