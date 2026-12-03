import { useState } from "react";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import type { Notify } from "@/components/ui";
import { createAndEnrollStudent, createClassroom as createClassroomApi } from "@/lib/classroom-api";
import { createScoreEvents as createScoreEventsApi } from "@/lib/score-api";
import type { ArenaData, Student } from "@/lib/types";
import { errorMessage } from "./format";

export function BackupView({ data, setData, notify, refreshClassroomDomain }: {
  data: ArenaData;
  setData: React.Dispatch<React.SetStateAction<ArenaData>>;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);

  function exportData() {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `ramuvi-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function importData(file?: File) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Partial<ArenaData>;
        if (!Array.isArray(parsed.classrooms) || !Array.isArray(parsed.activities)) throw new Error();
        notify("Estrutura básica do snapshot validada. Nenhum dado foi importado ou restaurado.");
      } catch {
        notify("Arquivo de snapshot inválido.", "error");
      }
    };
    reader.onerror = () => notify("Não foi possível ler o arquivo.", "error");
    reader.readAsText(file);
  }

  async function loadDemo() {
    if (busy) return;
    setBusy(true);
    try {
      const classroom = await createClassroomApi({ name: `Desenvolvimento de Sistemas · Demo ${new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` });
      const names = ["Ana Luiza", "Carlos Henrique", "João Pedro", "Maria Francisca", "Pedro Augusto", "Rafael Lima"];
      const createdStudents: Student[] = [];
      for (const name of names) {
        const result = await createAndEnrollStudent(classroom.id, { name, preferredName: name.split(" ")[0] });
        createdStudents.push(result.student);
      }

      const demoEvents = await createScoreEventsApi(createdStudents.slice(0, 4).map((student, index) => ({
        classroomId: classroom.id,
        studentId: student.id,
        points: (index + 1) * 20,
        category: "BONUS" as const,
        description: "Dados de demonstração",
        source: "MANUAL" as const,
      })));
      await refreshClassroomDomain(classroom.id);
      setData((current) => ({
        ...current,
        activeClassroomId: classroom.id,
        scoreEvents: [...current.scoreEvents.filter((event) => event.classroomId !== classroom.id), ...demoEvents],
      }));
      notify("Demonstração criada no PostgreSQL, incluindo XP.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="settings-data-stack">
      <div className="panel settings-content-panel">
        <div className="backup-card"><span className="backup-icon"><InterfaceSymbol icon="download"/></span><div><h4>Exportar snapshot</h4><p>Exporta a visão atualmente carregada da aplicação em JSON. Não é um backup completo do banco de dados.</p></div><button className="button primary" onClick={exportData}>Exportar JSON</button></div>
        <div className="backup-card"><span className="backup-icon"><InterfaceSymbol icon="validate"/></span><div><h4>Validar arquivo</h4><p>Verifica a estrutura básica do JSON exportado. Não restaura nem altera os dados.</p></div><label className="button file-button">Validar JSON<input aria-label="Validar JSON" type="file" accept="application/json,.json" onChange={(e) => { importData(e.target.files?.[0]); e.target.value = ""; }} /></label></div>
      </div>
      {process.env.NODE_ENV === "development" && <details className="panel settings-content-panel">
        <summary>Ferramentas de desenvolvimento</summary>
        <div className="demo-block"><h3>Carregar turma demonstrativa</h3><p>Cria turma, alunos e XP no banco conectado. Utilize somente com dados de teste.</p><button className="button" disabled={busy} onClick={() => { void loadDemo(); }}>{busy ? "Criando…" : "Carregar demonstração"}</button></div>
      </details>}
    </div>
  );
}
