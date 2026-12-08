import Link from "next/link";
import type { LearnEmptyState } from "@/lib/learn-home-state";
import styles from "./study.module.css";

/** R-03: explains an empty dashboard from the account's classrooms, never masking a failed lookup. */
export default function EmptyStudyState({ state, onRetry }: { state: LearnEmptyState; onRetry: () => void }) {
  switch (state.kind) {
    case "loading":
      return <div className={styles.empty} role="status"><strong>Verificando suas turmas…</strong></div>;
    case "unknown-error":
      return <div className={styles.error} role="alert"><strong>Não foi possível verificar suas turmas.</strong><p>Suas Jornadas podem não estar aparecendo enquanto isso não for resolvido.</p>
        <button type="button" className={styles.button} onClick={onRetry}>Verificar turmas novamente</button></div>;
    case "no-classrooms":
      return <div className={styles.empty}><strong>Você ainda não participa de nenhuma turma.</strong><p>Abra o link de ingresso enviado pelo professor. <Link prefetch={false} href="/learn/conta#entrar-em-turma">Entrar em uma turma</Link></p></div>;
    case "study-blocked":
      return <div className={styles.empty}><strong>Acesso aos estudos ainda não liberado.</strong>
        <p>O professor ainda não liberou o acesso a estudos {state.blockedClassroomNames.length === 1 ? "da turma" : "das turmas"} {state.blockedClassroomNames.join(", ")}. Quando liberar, as Jornadas disponíveis aparecerão aqui.</p>
        {state.hasEnabledClassrooms && <p>Nas demais turmas, ainda não há Jornadas disponíveis para você.</p>}</div>;
    case "no-available-journeys":
      return <div className={styles.empty}><strong>Nenhuma Jornada disponível no momento.</strong><p>O acesso a estudos das suas turmas está liberado. Quando houver Jornadas disponíveis para você, elas aparecerão aqui.</p></div>;
    case "unknown":
      return <div className={styles.empty}><strong>Seu espaço de estudo ainda está vazio.</strong><p>Quando uma jornada for publicada em uma das suas turmas, ela aparecerá aqui.</p></div>;
  }
}
