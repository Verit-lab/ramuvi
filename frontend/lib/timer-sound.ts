import type { TimerStatus } from "./timer-api";

export type TimerSoundSample = { id: string; status: TimerStatus; remaining: number; deadline: number };
export type TimerSoundCue = "tick" | "end";

/** No historical replay or catch-up bursts, even if the browser throttles intervals. */
export function timerSoundCue(previous: TimerSoundSample | null, current: TimerSoundSample | null, now: number): TimerSoundCue | null {
  if (!current) return null;
  const same = previous?.id === current.id;
  if (same && previous.status === "RUNNING" && previous.remaining > 0 &&
      ((current.status === "RUNNING" && current.remaining === 0) ||
       (current.status === "FINISHED" && Number.isFinite(previous.deadline) && now >= previous.deadline))) return "end";
  if (current.status !== "RUNNING" || current.remaining < 1 || current.remaining > 5) return null;
  if (same && previous.status === "RUNNING" && current.remaining < previous.remaining) return "tick";
  if (same && previous.status === "READY") return "tick";
  return null;
}
