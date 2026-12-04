"use client";

import Link from "next/link";
import { useShellStudentCapabilities } from "./StudentCapabilitiesContext";
import styles from "./study.module.css";

/** Contextual route navigation, not a second primary navigation or ARIA tab widget. */
export default function AcademicWorkNavigation({ current }: { current: "activities" | "submissions" }) {
  const capabilities = useShellStudentCapabilities();
  if (!capabilities?.asyncActivityCatalog || !capabilities.submissionHistory) return null;
  return <nav className={styles.academicNavigation} aria-label="Atividades e entregas">
    <Link prefetch={false} href="/learn/activities" aria-current={current === "activities" ? "page" : undefined}>Atividades disponíveis</Link>
    <Link prefetch={false} href="/learn/submissions" aria-current={current === "submissions" ? "page" : undefined}>Minhas entregas</Link>
  </nav>;
}

export function AcademicWorkPagination({ page, hasNext, onLoad, label }: {
  page: number; hasNext: boolean; onLoad: (page: number) => void; label: string;
}) {
  if (page === 0 && !hasNext) return null;
  return <nav className={styles.historyPagination} aria-label={label}>
    <button type="button" className={styles.academicSecondary} disabled={page === 0} onClick={() => onLoad(page - 1)}>Anterior</button>
    <span aria-current="page">Página {page + 1}</span>
    <button type="button" className={styles.academicSecondary} disabled={!hasNext} onClick={() => onLoad(page + 1)}>Próxima</button>
  </nav>;
}
