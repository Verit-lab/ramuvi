"use client";

import { useEffect, useState } from "react";
import { updateClassroom as updateClassroomApi } from "@/lib/classroom-api";
import { fetchJourneys, type Journey } from "@/lib/journey-api";
import { teacherStudyVisibilityWarning } from "@/lib/teacher-study-visibility";
import type { Classroom } from "@/lib/types";
import type { Notify } from "@/components/ui";
import { Modal } from "./ui";
import { errorMessage } from "./format";
import styles from "./ClassroomStudyAccessNotice.module.css";

/** R-03: published is not visible until classroom study access is explicitly enabled. */
type Props = {
  classroom: Classroom;
  notify: Notify;
  onUpdated: () => Promise<void>;
};

export function ClassroomStudyAccessNotice(props: Props) {
  const {classroom} = props;
  if (classroom.active === false || classroom.studentStudyAccessEnabled === true) return null;
  return <StudyAccessNotice key={classroom.id} {...props} />;
}

function StudyAccessNotice({classroom, notify, onUpdated}: Props) {
  const [journeys, setJourneys] = useState<Journey[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void fetchJourneys(classroom.id)
      .then((items) => { if (mounted) setJourneys(items); })
      .catch(() => { if (mounted) setError("Não foi possível consultar a visibilidade das Jornadas."); });
    return () => { mounted = false; };
  }, [classroom.id]);

  const warning = journeys ? teacherStudyVisibilityWarning(classroom, journeys) : null;
  if (!warning && !error) return null;

  async function releaseStudy() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await updateClassroomApi({
        id: classroom.id,
        name: classroom.name,
        code: classroom.code,
        active: classroom.active !== false,
        themeColor: classroom.themeColor ?? "emerald",
        themeIcon: classroom.themeIcon ?? "code",
        studentStudyAccessEnabled: true,
      });
      await onUpdated();
      notify("Jornadas publicadas agora estão disponíveis para os alunos.");
      setConfirm(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  if (!warning) return error ? <p role="status" className={styles.copy}>{error}</p> : null;

  return (
    <>
      <section className={styles.notice} data-testid="classroom-study-visibility-warning"
               aria-label="Acesso às Jornadas">
        <div className={styles.copy}>
          <strong>{warning.publishedCount} {warning.publishedCount === 1 ? "Jornada publicada" : "Jornadas publicadas"}, mas os alunos ainda não podem visualizar.</strong>
          <p>Os estudos da turma {warning.classroomName} estão desabilitados.</p>
        </div>
        <div className={styles.actions}>
          <button className="button secondary small" type="button" disabled={busy}
                  onClick={() => setConfirm(true)}>Liberar para alunos</button>
        </div>
      </section>
      <Modal open={confirm} title="Disponibilizar Jornadas?" onClose={() => { if (!busy) setConfirm(false); }}>
        <div className={styles.dialogCopy}>
          <p>As Jornadas já publicadas desta turma ficarão visíveis no Ramuvi Learn. O progresso atual será preservado.</p>
          <p>Esta configuração afeta toda a turma, não apenas uma Jornada.</p>
          {error && <p role="alert">{error}</p>}
          <div className={styles.dialogActions}>
            <button type="button" className="button ghost" onClick={() => setConfirm(false)}
                    disabled={busy}>Cancelar</button>
            <button type="button" className="button primary" disabled={busy}
                    onClick={() => { void releaseStudy(); }}>
              {busy ? "Liberando..." : "Liberar Jornadas"}
            </button>
          </div>
        </div>
      </Modal>
    </>
  );
}
