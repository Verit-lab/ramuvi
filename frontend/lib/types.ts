export type ScoreSource = "ARENA" | "ACTIVITY" | "QUIZ" | "BUZZER" | "BOSS" | "MANUAL";

export type ScoreCategory =
  | "QUESTION"
  | "DEBUG"
  | "CHALLENGE"
  | "SUBMISSION"
  | "COLLABORATION"
  | "BONUS"
  | "ADJUSTMENT";


export type QuestionType =
  | "MULTIPLE_CHOICE"
  | "OPEN"
  | "TRUE_FALSE"
  | "BUG_FIX"
  | "ANALYSIS"
  | "PRACTICAL"
  | "SCENARIO";

export type QuestionDifficulty = "EASY" | "INTERMEDIATE" | "HARD";

export interface QuestionOption {
  id: string;
  text: string;
}

export interface ActivityQuestion {
  id: string;
  keyRevision?: number;
  individuallyAnnulled?: boolean;
  type: QuestionType;
  statement: string;
  difficulty: QuestionDifficulty;
  points: number;
  options?: QuestionOption[];
  answer?: string | boolean;
  expectedAnswer?: string;
  explanation?: string;
  code?: string;
  language?: string;
  expectedOutcome?: string;
  evaluationCriteria?: string[];
}

export interface ActivityResource {
  kind: "INTERNAL" | "EXTERNAL";
  platform?: string;
  url?: string;
}

export type ActivityStepType = "SLIDE" | "QUESTION" | "WORD_CLOUD" | "POLL";

export interface PollOption {
  id: string;
  text: string;
}

export interface ActivityStep {
  id?: string;
  position: number;
  type: ActivityStepType;
  title?: string;
  instructions?: string;
  questionId?: string;
  slideContent?: string;
  wordCloud?: {
    prompt: string;
    maxWordsPerParticipant: number;
    liveReveal: boolean;
  };
  poll?: {
    prompt: string;
    options: PollOption[];
    liveResults: boolean;
  };
}

export interface QuestionPackage {
  version: "1.0";
  activity?: {
    title?: string;
    topic?: string;
    difficulty?: QuestionDifficulty;
  };
  questions: ActivityQuestion[];
}

export type ClassroomThemeColor =
  | "emerald"
  | "teal"
  | "blue"
  | "indigo"
  | "violet"
  | "amber"
  | "orange"
  | "rose";

export type ClassroomThemeIcon =
  | "code"
  | "terminal"
  | "database"
  | "network"
  | "computer"
  | "project"
  | "business"
  | "math"
  | "security"
  | "food"
  | "health"
  | "education"
  | "design"
  | "languages"
  | "environment"
  | "industry";

export interface Classroom {
  id: string;
  name: string;
  code: string;
  active?: boolean;
  themeColor?: ClassroomThemeColor;
  themeIcon?: ClassroomThemeIcon;
  studentStudyAccessEnabled?: boolean;
  createdAt: string;
}

export interface Student {
  id: string;
  registration?: string;
  name: string;
  nickname: string;
  active?: boolean;
  createdAt: string;
  /** Teacher-provided or student-declared; not verified in this version. */
  email?: string;
  /** Registered by e-mail only: the name is a placeholder until the student completes it. */
  namePending?: boolean;
}

export interface Enrollment {
  id: string;
  classroomId: string;
  studentId: string;
  preferredName: string;
  active: boolean;
  joinedAt: string;
}

export interface BossState {
  name: string;
  maxHp: number;
  currentHp: number;
}

export type ParticipantSelectorPresentation = "GRID_SPOTLIGHT" | "WHEEL";

export interface SessionRuntimeState {
  sessionId: string;
  drawCounts: Record<string, number>;
  lastDrawnStudentId?: string;
  selectorPresentation?: ParticipantSelectorPresentation;
  boss?: BossState;
  activityId?: string;
  currentQuestionId?: string;
  answeredQuestionIds?: string[];
  currentStepId?: string;
  currentStepPosition?: number;
  groups?: string[][];
  groupSize?: number;
}

export interface SessionParticipant {
  id: string;
  sessionId: string;
  studentId: string;
  registration?: string;
  name: string;
  nickname: string;
  preferredName: string;
  displayName: string;
  present: boolean;
  connected: boolean;
}

export interface GameSession {
  id: string;
  classroomId: string;
  title: string;
  status?: "ACTIVE" | "FINISHED";
  startedAt: string;
  endedAt?: string;
  presentStudentIds: string[];
  drawCounts: Record<string, number>;
  lastDrawnStudentId?: string;
  selectorPresentation?: ParticipantSelectorPresentation;
  boss?: BossState;
  activityId?: string;
  currentQuestionId?: string;
  answeredQuestionIds?: string[];
  currentStepId?: string;
  currentStepPosition?: number;
  groups?: string[][];
  groupSize?: number;
}

export interface ScoreEvent {
  id: string;
  classroomId: string;
  studentId: string;
  sessionId?: string;
  points: number;
  category: ScoreCategory;
  description: string;
  source?: ScoreSource;
  activityId?: string;
  questionId?: string;
  createdAt: string;
  reversalOf?: string;
  reversed?: boolean;
}

export interface Activity {
  id: string;
  classroomId: string;
  title: string;
  topic?: string;
  points: number;
  onTimeBonus: number;
  /** Nulo: atividade sem limite. Limites configuráveis são aplicados no servidor. */
  timeLimitMinutes?: number | null;
  resource?: ActivityResource;
  questions?: ActivityQuestion[];
  createdAt: string;
  updatedAt?: string;
  copiedFromActivityId?: string;
  copiedFromClassroomId?: string;
  individualOptionOrder?: boolean;
  individualQuestionOrder?: boolean;
  /** Um aluno já iniciou: a ordem individual não pode mais mudar. */
  orderLocked?: boolean;
}

export interface GroupHistory {
  id: string;
  classroomId: string;
  sessionId?: string;
  createdAt: string;
  groups: string[][];
}

export interface ArenaData {
  classrooms: Classroom[];
  students: Student[];
  enrollments: Enrollment[];
  sessions: GameSession[];
  sessionParticipants: SessionParticipant[];
  sessionRuntime: SessionRuntimeState[];
  scoreEvents: ScoreEvent[];
  activities: Activity[];
  groupHistory: GroupHistory[];
  activeClassroomId?: string;
  currentSessionId?: string;
}
