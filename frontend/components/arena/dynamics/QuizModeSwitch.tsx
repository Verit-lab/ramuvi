import type { ReactNode } from "react";
import { Tabs } from "@/components/ui";
import type { QuizMode } from "@/lib/quiz-modes";
import styles from "./QuizModeSwitch.module.css";

const inProgress = (show: boolean) => show
  ? <span className={styles.live} data-testid="quiz-mode-in-progress"> · em andamento</span>
  : null;

/**
 * Chooses which existing Quiz runtime the teacher is driving. A round still
 * running in the other mode is announced so it is never left open unnoticed.
 * `children` is the selected mode's panel; it is rendered as the tabpanel the
 * selected tab controls (v0.12.7, R-4).
 */
export default function QuizModeSwitch({ mode, onChange, quizInProgress, checkInProgress, children }: {
  mode: QuizMode;
  onChange: (mode: QuizMode) => void;
  quizInProgress: boolean;
  checkInProgress: boolean;
  children: ReactNode;
}) {
  return (
    <div className={styles.switch} data-testid="quiz-mode-switch">
      <Tabs
        className={styles.tabs}
        panelClassName={styles.panel}
        label="Modalidade do Quiz"
        activeId={mode}
        onChange={(id) => onChange(id as QuizMode)}
        items={[
          {
            id: "quiz",
            label: "Competitivo",
            description: <>Questões da atividade · vale XP{inProgress(quizInProgress && mode !== "quiz")}</>,
          },
          {
            id: "learning-check",
            label: "Formativo",
            description: <>Verificar aprendizagem · evidência, sem XP{inProgress(checkInProgress && mode !== "learning-check")}</>,
          },
        ]}
      >
        {children}
      </Tabs>
    </div>
  );
}
