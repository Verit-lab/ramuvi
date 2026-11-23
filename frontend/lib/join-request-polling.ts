import type { OwnJoinRequest } from "./student-oidc-api";

/**
 * R-06: a student with a PENDING join request sees the teacher's decision without reloading.
 * Pure scheduling logic, kept outside React so it can be tested with fake timers and a fake
 * visibility source. A failed request never changes the known statuses: only a successful
 * backend answer can move a request from PENDING to APPROVED or REJECTED.
 */
export const JOIN_REQUEST_POLL_INTERVAL_MS = 25_000;
/** focus and visibilitychange usually fire together; a second trigger this close is ignored. */
export const JOIN_REQUEST_MIN_TRIGGER_GAP_MS = 2_000;

export function hasPendingJoinRequest(requests: readonly OwnJoinRequest[] | null | undefined): boolean {
  return Boolean(requests?.some((item) => item.status === "PENDING"));
}

export type JoinRequestTransitions = { approved: OwnJoinRequest[]; rejected: OwnJoinRequest[] };

/** Requests that were PENDING before and now carry a final decision (matched by requestId). */
export function joinRequestTransitions(
  previous: readonly OwnJoinRequest[],
  next: readonly OwnJoinRequest[],
): JoinRequestTransitions {
  const wasPending = new Set(previous.filter((item) => item.status === "PENDING").map((item) => item.requestId));
  const decided = next.filter((item) => wasPending.has(item.requestId));
  return {
    approved: decided.filter((item) => item.status === "APPROVED"),
    rejected: decided.filter((item) => item.status === "REJECTED"),
  };
}

export type VisibilitySource = {
  isVisible: () => boolean;
  /** Called when the page may have become visible again (visibilitychange, focus). */
  subscribe: (listener: () => void) => () => void;
};

export type PollTimers = {
  setTimeout: (callback: () => void, ms: number) => unknown;
  clearTimeout: (handle: unknown) => void;
  now: () => number;
};

export type JoinRequestPoller = { start: () => void; stop: () => void; refreshNow: () => void };

export function createJoinRequestPoller(options: {
  load: () => Promise<OwnJoinRequest[]>;
  onResult: (requests: OwnJoinRequest[]) => void;
  onError?: (error: unknown) => void;
  visibility: VisibilitySource;
  timers?: PollTimers;
  intervalMs?: number;
  minTriggerGapMs?: number;
}): JoinRequestPoller {
  const timers: PollTimers = options.timers ?? {
    setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
    clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>),
    now: () => Date.now(),
  };
  const intervalMs = options.intervalMs ?? JOIN_REQUEST_POLL_INTERVAL_MS;
  const minGap = options.minTriggerGapMs ?? JOIN_REQUEST_MIN_TRIGGER_GAP_MS;
  let running = false;
  let inFlight = false;
  let timer: unknown = null;
  let lastStartedAt = Number.NEGATIVE_INFINITY;
  let unsubscribe: (() => void) | null = null;

  function clearTimer() {
    if (timer !== null) timers.clearTimeout(timer);
    timer = null;
  }

  function schedule() {
    clearTimer();
    // Hidden tab: no timer at all; the next visibility/focus event resumes polling.
    if (running && options.visibility.isVisible()) timer = timers.setTimeout(tick, intervalMs);
  }

  async function tick() {
    timer = null;
    if (!running || inFlight || !options.visibility.isVisible()) return;
    inFlight = true;
    lastStartedAt = timers.now();
    try {
      const requests = await options.load();
      if (running) options.onResult(requests);
    } catch (error) {
      if (running) options.onError?.(error);
    } finally {
      inFlight = false;
      schedule();
    }
  }

  function refreshNow() {
    if (!running || inFlight || !options.visibility.isVisible()) return;
    if (timers.now() - lastStartedAt < minGap) return;
    clearTimer();
    void tick();
  }

  return {
    start() {
      if (running) return;
      running = true;
      unsubscribe = options.visibility.subscribe(() => {
        if (options.visibility.isVisible()) refreshNow();
        else clearTimer();
      });
      schedule();
    },
    stop() {
      running = false;
      clearTimer();
      unsubscribe?.();
      unsubscribe = null;
    },
    refreshNow,
  };
}

/** Browser visibility: document.visibilityState plus window focus. */
export function documentVisibility(): VisibilitySource {
  return {
    isVisible: () => typeof document === "undefined" || document.visibilityState === "visible",
    subscribe(listener) {
      document.addEventListener("visibilitychange", listener);
      window.addEventListener("focus", listener);
      return () => {
        document.removeEventListener("visibilitychange", listener);
        window.removeEventListener("focus", listener);
      };
    },
  };
}
