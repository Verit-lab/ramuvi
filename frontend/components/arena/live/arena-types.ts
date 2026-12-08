/** Pure navigation vocabulary of the live Arena, free of UI/CSS dependencies (testable in node). */
export type ArenaDynamic = "runbook" | "draw" | "wordcloud" | "poll" | "quiz" | "learning-check" | "buzzer" | "boss";
export type ArenaTool = "timer" | "groups" | "attendance" | "ranking" | "score" | null;

export type ArenaGlyphName =
  | "arena"
  | "draw"
  | "quiz"
  | "learning-check"
  | "poll"
  | "wordcloud"
  | "buzzer"
  | "boss"
  | "runbook"
  | "timer"
  | "groups"
  | "attendance"
  | "ranking"
  | "score"
  | "material"
  | "evidence"
  | "settings"
  | "logout"
  | "stop"
  | "copy"
  | "qr"
  | "clock"
  | "close"
  | "play"
  | "resume"
  | "plug"
  | "chevron-down"
  // 11.7: shared with the teacher shell (classroom tabs and global nav).
  | "home"
  | "activities"
  | "journeys"
  | "history"
  | "classrooms";
