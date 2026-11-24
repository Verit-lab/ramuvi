/**
 * Projector presentation chrome (header/footer) policy. Local UI only: nothing
 * here is persisted server-side or changes the public projector contract.
 */

export const PROJECTOR_CHROME_IDLE_MS = 5_000;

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

export function normalizeProjectorFontScale(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return (PROJECTOR_FONT_SCALES as readonly number[]).includes(parsed) ? parsed : 1;
}

export function stepProjectorFontScale(current: number, direction: 1 | -1): number {
  const scales = PROJECTOR_FONT_SCALES as readonly number[];
  const index = Math.max(0, scales.indexOf(normalizeProjectorFontScale(current)));
  return scales[Math.min(scales.length - 1, Math.max(0, index + direction))];
}
