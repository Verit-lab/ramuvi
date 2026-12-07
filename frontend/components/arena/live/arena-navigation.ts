import type { ArenaDynamic, ArenaTool, ArenaGlyphName } from "./arena-types";

export type ArenaNavEntry = {
  id: string;
  label: string;
  icon: ArenaGlyphName;
  wide?: boolean;
  /** I5.6: label shown while the session Teams capability is ON (same action, same target). */
  teamsLabel?: string;
  /** I5.6: native tooltip clarifying where the entry opens; never replaces the accessible name. */
  hint?: string;
} & (
  | {
    kind: "dynamic";
    target: ArenaDynamic;
    /** Further screens reached from this entry (e.g. a mode inside it); keeps the entry marked as current. */
    covers?: readonly ArenaDynamic[];
  }
  | { kind: "tool"; target: Exclude<ArenaTool, null> }
);

export type ArenaNavGroupId = "conduct" | "interactions" | "followup";

export type ArenaNavGroup = {
  id: ArenaNavGroupId;
  label: string;
  entries: readonly ArenaNavEntry[];
};

export type ArenaNavSecondaryId = "tools" | "legacy";

export type ArenaNavSecondarySection = {
  id: ArenaNavSecondaryId;
  label: string;
  /** Collapsed behind an accessible disclosure unless one of its entries is current or in progress. */
  disclosure?: { label: string };
  entries: readonly ArenaNavEntry[];
};

/**
 * I5.6 (curadoria final): the primary catalogue has exactly seven entries,
 * grouped by pedagogical purpose. "Conteúdo" (material, roteiro) and the
 * evidence action stay in the chrome because they render contextual actions.
 */
export const ARENA_NAV_GROUPS: readonly ArenaNavGroup[] = [
  {
    id: "conduct",
    label: "CONDUÇÃO",
    entries: [
      { id: "attendance", label: "Presença e acesso", icon: "attendance", kind: "tool", target: "attendance" },
      { id: "draw", label: "Sorteio", icon: "draw", kind: "dynamic", target: "draw" },
      { id: "groups", label: "Organizar turma", teamsLabel: "Equipes", icon: "groups", kind: "tool", target: "groups" },
    ],
  },
  {
    id: "interactions",
    label: "INTERAÇÕES",
    entries: [
      { id: "quiz", label: "Quiz", icon: "quiz", kind: "dynamic", target: "quiz", covers: ["learning-check"] },
      { id: "poll", label: "Enquete", icon: "poll", kind: "dynamic", target: "poll" },
      { id: "wordcloud", label: "Nuvem de Palavras", icon: "wordcloud", kind: "dynamic", target: "wordcloud", wide: true },
    ],
  },
  {
    id: "followup",
    label: "ACOMPANHAMENTO",
    entries: [
      { id: "ranking", label: "Ranking", teamsLabel: "Placar", icon: "ranking", kind: "tool", target: "ranking" },
    ],
  },
];

/**
 * I5.6: secondary, compact block. Timer and Pontuação rápida are drawers over
 * the current dynamic (they never replace it). Buzzer keeps its existing
 * action: it opens its own screen in the main area — it does not run on top of
 * Quiz. Boss Battle leaves the primary catalogue but stays reachable, with its
 * flow, runbook steps, realtime state, XP and history untouched.
 */
export const ARENA_NAV_SECONDARY: readonly ArenaNavSecondarySection[] = [
  {
    id: "tools",
    label: "FERRAMENTAS",
    entries: [
      { id: "timer", label: "Timer", icon: "timer", kind: "tool", target: "timer", hint: "Abre sobre a dinâmica atual" },
      { id: "score", label: "Pontuação rápida", icon: "score", kind: "tool", target: "score", hint: "Abre sobre a dinâmica atual" },
      { id: "buzzer", label: "Buzzer", icon: "buzzer", kind: "dynamic", target: "buzzer", hint: "Abre o Buzzer na área principal" },
    ],
  },
  {
    id: "legacy",
    label: "LEGADO",
    disclosure: { label: "Dinâmicas legadas" },
    entries: [
      { id: "boss", label: "Boss Battle", icon: "boss", kind: "dynamic", target: "boss", hint: "Dinâmica legada, fora do catálogo principal" },
    ],
  },
];

export const ARENA_NAV_PRIMARY_ENTRIES: readonly ArenaNavEntry[] = ARENA_NAV_GROUPS.flatMap((group) => group.entries);
export const ARENA_NAV_SECONDARY_ENTRIES: readonly ArenaNavEntry[] = ARENA_NAV_SECONDARY.flatMap((section) => section.entries);
/** Every reachable entry, primary first. */
export const ARENA_NAV_ENTRIES: readonly ArenaNavEntry[] = [...ARENA_NAV_PRIMARY_ENTRIES, ...ARENA_NAV_SECONDARY_ENTRIES];

/** A dynamic entry is current for its own screen and the screens it covers; a tool only while its drawer is open. */
export function arenaNavEntryActive(entry: ArenaNavEntry, activeDynamic: ArenaDynamic, activeTool: ArenaTool) {
  if (entry.kind === "tool") return activeTool === entry.target;
  return activeDynamic === entry.target || Boolean(entry.covers?.includes(activeDynamic));
}

export function arenaNavEntryLabel(entry: ArenaNavEntry, teamsEnabled: boolean) {
  return teamsEnabled && entry.teamsLabel ? entry.teamsLabel : entry.label;
}

/** Name of the screen in the main area, primary or secondary (mobile selector and assistive description). */
export function arenaCurrentDynamicLabel(activeDynamic: ArenaDynamic, wheel = false) {
  if (activeDynamic === "draw") return wheel ? "Sorteio Inteligente" : "Sorteio da turma";
  if (activeDynamic === "runbook") return "Roteiro da Arena";
  if (activeDynamic === "learning-check") return "Verificar aprendizagem";
  return ARENA_NAV_ENTRIES.find((entry) => entry.kind === "dynamic" && arenaNavEntryActive(entry, activeDynamic, null))?.label ?? "Sorteio";
}

/** A disclosure section must stay expanded while its entry is current or still running. */
export function arenaNavSectionPinned(
  section: ArenaNavSecondarySection,
  activeDynamic: ArenaDynamic,
  activeTool: ArenaTool,
  inProgress: readonly ArenaDynamic[] = [],
) {
  return section.entries.some((entry) => arenaNavEntryActive(entry, activeDynamic, activeTool)
    || (entry.kind === "dynamic" && inProgress.includes(entry.target)));
}
