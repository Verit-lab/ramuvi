/**
 * Projector presentation chrome (header/footer) policy. Local UI only: nothing
 * here is persisted server-side or changes the public projector contract.
 */

/** Bars retract this long after the pointer/keyboard leaves them. */
export const PROJECTOR_CHROME_IDLE_MS = 3_000;

export type ProjectorChromeBar = "header" | "footer";

/**
 * Height of the invisible reveal strip at the top/bottom edge. Only an
 * intentional move to the edge reveals a bar; reading (scroll, wheel, pointer
 * moves over the text) never does. Touch gets a larger, finger-sized strip.
 */
export function projectorHotZonePx(viewportHeight: number, touch = false) {
  const ratio = touch ? 0.12 : 0.07;
  const [min, max] = touch ? [64, 120] : [40, 72];
  return Math.round(Math.min(max, Math.max(min, viewportHeight * ratio)));
}

/** Which bar, if any, an edge position asks for. */
export function projectorHotZoneBar(clientY: number, viewportHeight: number, touch = false): ProjectorChromeBar | null {
  if (!(viewportHeight > 0) || !Number.isFinite(clientY)) return null;
  const zone = projectorHotZonePx(viewportHeight, touch);
  if (clientY <= zone) return "header";
  if (clientY >= viewportHeight - zone) return "footer";
  return null;
}

/**
 * Inputs that may express intent to reach the controls. Scrolling (wheel,
 * scroll, touchmove, reading keys) is deliberately absent: it must never
 * bring the bars back while the room is reading.
 */
export const PROJECTOR_CHROME_REVEAL_EVENTS = ["pointermove", "pointerup", "keydown"] as const;

export function projectorChromeRevealsOn(eventType: string) {
  return (PROJECTOR_CHROME_REVEAL_EVENTS as readonly string[]).includes(eventType);
}

/** Only Tab (keyboard navigation) reveals the controls; reading keys do not. */
export function projectorKeyRevealsHeader(key: string) {
  return key === "Tab";
}

/** Each bar is independent: hovering the header never opens the footer. */
export function projectorBarVisible({ autoHide, engaged, focused }: {
  /** projectorChromeCanAutoHide(); false means both bars stay put. */
  autoHide: boolean;
  /** Pointer is in the bar's hot zone/over the bar, or its linger timer runs. */
  engaged: boolean;
  /** Keyboard (focus-visible) focus is inside the bar. */
  focused: boolean;
}) {
  return !autoHide || engaged || focused;
}

export type ProjectorConnection = "offline" | "connecting" | "reconnecting" | "online";

export type ProjectorChromeInput = {
  /** The audience chose to keep the bars visible. */
  pinned: boolean;
  sessionFinished: boolean;
  /** A presentation or dynamic occupies the stage (not "waiting"). */
  stageActive: boolean;
  connection: ProjectorConnection;
};

/** A real, unexpected connection problem must stay visible to the room. */
export function projectorConnectionFailure({ sessionFinished, connection }: Pick<ProjectorChromeInput, "sessionFinished" | "connection">) {
  return !sessionFinished && (connection === "offline" || connection === "reconnecting");
}

/**
 * Bars may retract only while something is presented (or after the session
 * ended), never while waiting for the next dynamic, while pinned or while a
 * connection failure must be communicated.
 */
export function projectorChromeCanAutoHide(input: ProjectorChromeInput) {
  if (input.pinned || projectorConnectionFailure(input)) return false;
  return input.sessionFinished || (input.stageActive && input.connection === "online");
}

/** Ended sessions are not "offline": the room must not try to reconnect. */
export function projectorConnectionLabel(connection: ProjectorConnection, sessionFinished: boolean) {
  if (sessionFinished) return "Encerrada";
  if (connection === "online") return "Sincronizado";
  if (connection === "connecting") return "Conectando";
  if (connection === "reconnecting") return "Reconectando";
  return "Offline";
}

/** The join QR/code is never offered for an ended session. */
export function projectorJoinVisible(sessionFinished: boolean, joinEnabled: boolean) {
  return !sessionFinished && joinEnabled;
}

export const PROJECTOR_FONT_SCALES = [0.85, 1, 1.15, 1.3, 1.5, 1.75] as const;
export const PROJECTOR_FONT_SCALE_KEY = "ramuvi.projector.materialScale";
export const PROJECTOR_PIN_KEY = "ramuvi.projector.chromePinned";

/**
 * v0.14 (decisão de 02/12): projeção escura por padrão, com alternativa clara
 * reversível, guardada só neste aparelho e independente do tema pessoal.
 */
export type ProjectorTheme = "dark" | "light";
export const PROJECTOR_THEME_KEY = "ramuvi.projector.theme";

export function normalizeProjectorTheme(value: unknown): ProjectorTheme {
  return value === "light" ? "light" : "dark";
}

export function normalizeProjectorFontScale(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return (PROJECTOR_FONT_SCALES as readonly number[]).includes(parsed) ? parsed : 1;
}

export function stepProjectorFontScale(current: number, direction: 1 | -1): number {
  const scales = PROJECTOR_FONT_SCALES as readonly number[];
  const index = Math.max(0, scales.indexOf(normalizeProjectorFontScale(current)));
  return scales[Math.min(scales.length - 1, Math.max(0, index + direction))];
}
