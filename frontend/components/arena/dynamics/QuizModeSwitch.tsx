import { Tabs } from "@/components/ui";
import type { QuizMode } from "@/lib/quiz-modes";
import styles from "./QuizModeSwitch.module.css";

const IN_PROGRESS = " · em andamento";

/**
 * Chooses which existing Quiz runtime the teacher is driving. A round still
 * running in the other mode is announced so it is never left open unnoticed.
 */
export default function QuizModeSwitch({ mode, onChange, quizInProgress, checkInProgress }: {
  mode: QuizMode;
  onChange: (mode: QuizMode) => void;
  quizInProgress: boolean;
  checkInProgress: boolean;
}) {
  return (
    <div className={styles.switch} data-testid="quiz-mode-switch">
      <Tabs
        label="Modalidade do Quiz"
        activeId={mode}
        onChange={(id) => onChange(id as QuizMode)}
        items={[
          {
            id: "quiz",
            label: "Competitivo",
            description: `Questões da atividade · vale XP${quizInProgress && mode !== "quiz" ? IN_PROGRESS : ""}`,
          },
          {
            id: "learning-check",
            label: "Formativo",
            description: `Verificar aprendizagem · evidência, sem XP${checkInProgress && mode !== "learning-check" ? IN_PROGRESS : ""}`,
          },
        ]}
      />
      {mode === "learning-check" && (
        <p className={styles.note} data-testid="quiz-mode-projector-note">
          A verificação formativa ainda não aparece no projetor; os alunos respondem pelo próprio dispositivo.
        </p>
      )}
    </div>
  );
}
