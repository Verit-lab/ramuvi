import { parseTeacherLocation } from "./teacher-location";

type Marker = { id: string; index: number };
const KEY = "ramuviTeachGesture";
function marker(state: unknown): Marker | undefined {
  if (!state || typeof state !== "object") return;
  const value = (state as Record<string, unknown>)[KEY];
  if (!value || typeof value !== "object") return;
  const { id, index } = value as Partial<Marker>;
  if (typeof id === "string" && typeof index === "number" && Number.isSafeInteger(index) && index >= 0) return { id, index };
}

/** Only entries observed in this document; never guess from history.length.
 * Browser history remains authoritative. The ledger only authorizes gestures.
 */
export class TeacherGestureHistory {
  private entries = new Map<number, string>();
  private index = 0;
  constructor(private id: string, search: string) { this.entries.set(0, search); }
  state() { return { [KEY]: { id: this.id, index: this.index } }; }
  owns(state: unknown) {
    const value = marker(state);
    return value?.id === this.id && this.entries.has(value.index);
  }
  restore(state: unknown, search: string) {
    const value = marker(state);
    if (!value || !this.owns(state)) return false;
    this.index = value.index;
    this.entries.set(this.index, search);
    return true;
  }
  push(search: string) {
    for (const key of this.entries.keys()) if (key > this.index) this.entries.delete(key);
    this.entries.set(++this.index, search);
    return this.state();
  }
  replace(search: string) { this.entries.set(this.index, search); return this.state(); }
  canTravel(delta: -1 | 1, state: unknown, search: string) {
    const value = marker(state);
    if (!value || value.id !== this.id || value.index !== this.index || this.entries.get(this.index) !== search) return false;
    const target = this.entries.get(this.index + delta);
    if (target === undefined) return false;
    const from = parseTeacherLocation(search);
    const to = parseTeacherLocation(target);
    if (!from.classroomId || from.classroomId !== to.classroomId) return false;
    // Deliberately not a global navigation gesture: no editors, other classes or external URLs.
    return delta === -1
      ? from.view === "arena" && to.view === "classroom" && to.tab === "home"
      : from.view === "classroom" && from.tab === "home" && to.view === "arena";
  }
}

export function gestureDirection(dx: number, dy: number): -1 | 1 | null {
  return Math.abs(dx) >= 76 && Math.abs(dx) >= 1.6 * Math.abs(dy) ? dx > 0 ? -1 : 1 : null;
}
