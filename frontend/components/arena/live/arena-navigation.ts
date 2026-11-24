import type { ArenaDynamic, ArenaTool, ArenaGlyphName } from "./arena-types";

export type ArenaNavEntry = {
  id: string;
  label: string;
  icon: ArenaGlyphName;
} & (
  | {
    kind: "dynamic";
    target: ArenaDynamic;
    /** Further screens reached from this entry (e.g. a mode inside it); keeps the entry marked as current. */
    covers?: readonly ArenaDynamic[];
  }
  | { kind: "tool"; target: Exclude<ArenaTool, null> }
);

export type ArenaNavGroupId = "interactions" | "gamification" | "conduct";

export type ArenaNavGroup = {
  id: ArenaNavGroupId;
  label: string;
  entries: readonly ArenaNavEntry[];
};

/**
 * v0.12.6: one set of identifiers, labels and groups for both the persistent
 * desktop and the mobile navigation, grouped by pedagogical purpose instead of
 * by implementation (dynamic × drawer tool). "Conteúdo" (material, roteiro) and
 * "Acompanhamento" stay in the chrome because they render contextual actions.
 */
export const ARENA_NAV_GROUPS: readonly ArenaNavGroup[] = [
  {
    id: "interactions",
    label: "INTERAÇÕES",
    entries: [
      { id: "quiz", label: "Quiz", icon: "quiz", kind: "dynamic", target: "quiz" },
      { id: "learning-check", label: "Verificar aprendizagem", icon: "learning-check", kind: "dynamic", target: "learning-check" },
      { id: "poll", label: "Votação", icon: "poll", kind: "dynamic", target: "poll" },
      { id: "wordcloud", label: "Nuvem de Palavras", icon: "wordcloud", kind: "dynamic", target: "wordcloud" },
      { id: "buzzer", label: "Buzzer", icon: "buzzer", kind: "dynamic", target: "buzzer" },
    ],
  },
  {
    id: "gamification",
    label: "GAMIFICAÇÃO",
    entries: [
      { id: "boss", label: "Boss Battle", icon: "boss", kind: "dynamic", target: "boss" },
      { id: "ranking", label: "Ranking", icon: "ranking", kind: "tool", target: "ranking" },
      { id: "score", label: "Pontuação rápida", icon: "score", kind: "tool", target: "score" },
    ],
  },
  {
    id: "conduct",
    label: "CONDUÇÃO",
    entries: [
      { id: "attendance", label: "Presença e acesso", icon: "attendance", kind: "tool", target: "attendance" },
      { id: "draw", label: "Sorteio", icon: "draw", kind: "dynamic", target: "draw" },
      { id: "timer", label: "Timer", icon: "timer", kind: "tool", target: "timer" },
      { id: "groups", label: "Organizar turma", icon: "groups", kind: "tool", target: "groups" },
    ],
  },
];

export const ARENA_NAV_ENTRIES: readonly ArenaNavEntry[] = ARENA_NAV_GROUPS.flatMap((group) => group.entries);

/** A dynamic entry is current for its own screen and the screens it covers; a tool only while its drawer is open. */
export function arenaNavEntryActive(entry: ArenaNavEntry, activeDynamic: ArenaDynamic, activeTool: ArenaTool) {
  if (entry.kind === "tool") return activeTool === entry.target;
  return activeDynamic === entry.target || Boolean(entry.covers?.includes(activeDynamic));
}
