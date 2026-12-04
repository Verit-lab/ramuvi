import { useEffect, useRef, useState } from "react";
import { planStudentImport, type StudentImportStatus } from "@/lib/student-import";
import { type Notify } from "@/components/ui";
import { buildClassroomRoster, filterRoster, type RosterStatusFilter } from "@/lib/classroom-roster";
import {
  invitationIssuanceEnabled,
  issueEnrollmentInvitation,
  revokeEnrollmentInvitation,
  type IssuedEnrollmentInvite,
} from "@/lib/student-invitation-api";
import { anonymizeStudent, createAndEnrollStudent, enrollStudent, removeEnrollment, setEnrollmentActive, updateEnrollmentPreferredName, updateStudentEmail } from "@/lib/classroom-api";
import { errorMessage } from "./format";
import { Avatar, MiniEmpty, Modal } from "./ui";
import type { ArenaData } from "@/lib/types";

const IMPORT_STATUS_LABEL: Record<StudentImportStatus, string> = {
  new: "Novo cadastro",
  link: "Vincular cadastro de outra turma",
  enrolled: "Já está na turma (ignorado)",
  duplicate: "Repetido na lista (ignorado)",
  "invalid-email": "E-mail inválido (ignorado)",
};

export function StudentManager({
  data,
  classroomId,
  notify,
  refreshClassroomDomain,
  showSummary = false,
  showPageHeader = false,
}: {
  data: ArenaData;
  classroomId: string;
  notify: Notify;
  refreshClassroomDomain: (preferredClassroomId?: string) => Promise<void>;
  showSummary?: boolean;
  showPageHeader?: boolean;
}) {
  const [entryMode, setEntryMode] = useState<"add" | "import" | null>(null);
  const [removeTarget, setRemoveTarget] = useState<{ id: string; name: string } | null>(null);
  const [anonymizeTarget, setAnonymizeTarget] = useState<{ id: string; name: string } | null>(null);
  const [anonymizeConfirmation, setAnonymizeConfirmation] = useState("");
  const [emailTarget, setEmailTarget] = useState<{ id: string; name: string } | null>(null);
  const [emailDraft, setEmailDraft] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [preferredName, setPreferredName] = useState("");
  const [preferredDrafts, setPreferredDrafts] = useState<
    Record<string, string>
  >({});
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null);
  const [menuStudentId, setMenuStudentId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuTriggerRef = useRef<HTMLButtonElement>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<RosterStatusFilter>("all");
  const [bulk, setBulk] = useState("");
  const [busy, setBusy] = useState(false);
  const [canIssueInvites, setCanIssueInvites] = useState(false);
  const [inviteTarget, setInviteTarget] = useState<{ name: string; enrollmentId: string } | null>(null);
  const [issuedInvite, setIssuedInvite] = useState<IssuedEnrollmentInvite | null>(null);

  useEffect(() => {
    let mounted = true;
    void invitationIssuanceEnabled().then((enabled) => {
      if (mounted) setCanIssueInvites(enabled);
    }).catch(() => { if (mounted) setCanIssueInvites(false); });
    return () => { mounted = false; };
  }, []);

  const allRows = buildClassroomRoster(data, classroomId);
  const activeCount = allRows.filter((row) => row.enrollment.active).length;
  const inactiveCount = allRows.length - activeCount;
  const visibleRows = filterRoster(allRows, searchQuery, statusFilter);
  const hasSearch = searchQuery.trim().length > 0;
  const importPlan = planStudentImport(
    bulk,
    data.students,
    new Set(allRows.map((row) => row.student.id)),
  );
  const importable = importPlan.filter((row) => row.status === "new" || row.status === "link");
  const importSkipped = importPlan.length - importable.length;
  useEffect(() => {
    if (!menuStudentId) return;
    const trigger = menuTriggerRef.current;
    const menu = menuRef.current;
    const actions = Array.from(menu?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []).filter(action => action.getClientRects().length > 0);
    actions[0]?.focus();

    function onPointerDown(event: PointerEvent) {
      if (event.target instanceof Node && !menu?.contains(event.target) && !trigger?.contains(event.target)) {
        setMenuStudentId(null);
      }
    }
    function onFocusIn(event: FocusEvent) {
      if (event.target instanceof Node && !menu?.contains(event.target) && !trigger?.contains(event.target)) {
        setMenuStudentId(null);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setMenuStudentId(null);
        trigger?.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      if (!(event.target instanceof Node) || !menu?.contains(event.target) || !actions.length) return;
      event.preventDefault();
      const currentIndex = actions.indexOf(document.activeElement as HTMLButtonElement);
      const targetIndex = event.key === "Home" ? 0
        : event.key === "End" ? actions.length - 1
        : event.key === "ArrowDown" ? (currentIndex + 1) % actions.length
        : (currentIndex + actions.length - 1) % actions.length;
      actions[targetIndex]?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuStudentId]);

  async function addStudent(
    studentName: string,
    studentPreferredName = "",
    silent = false,
    studentEmail = "",
  ) {
    if ((!studentName.trim() && !studentEmail.trim()) || (!silent && busy)) return false;
    if (!silent) setBusy(true);
    try {
      await createAndEnrollStudent(classroomId, {
        name: studentName.trim(),
        preferredName: studentPreferredName.trim(),
        email: studentEmail.trim(),
      });
      if (!silent) {
        await refreshClassroomDomain(classroomId);
        notify("Aluno adicionado à turma.");
      }
      return true;
    } catch (error) {
      if (!silent) notify(errorMessage(error), "error");
      return false;
    } finally {
      if (!silent) setBusy(false);
    }
  }

  async function submitSingleStudent() {
    const created = await addStudent(name, preferredName, false, email);
    if (!created) return;
    setName("");
    setEmail("");
    setPreferredName("");
    setEntryMode(null);
  }

  async function importStudents() {
    if (!importable.length || busy) return;
    setBusy(true);
    const failed: { line: string; reason: string }[] = [];
    try {
      for (const row of importable) {
        try {
          if (row.status === "link" && row.studentId) await enrollStudent(classroomId, row.studentId);
          else await createAndEnrollStudent(classroomId, { name: row.name, preferredName: "", email: row.email });
        } catch (error) {
          failed.push({ line: row.line, reason: errorMessage(error) });
        }
      }
      await refreshClassroomDomain(classroomId);
      const imported = importable.length - failed.length;
      if (failed.length) {
        // Keep only the lines that failed, so the teacher can fix and retry them.
        setBulk(failed.map((item) => item.line).join("\n"));
        notify(`${imported} de ${importable.length} aluno(s) importados. ${failed[0].reason}`, "error");
      } else {
        setBulk("");
        setEntryMode(null);
        notify(`${imported} aluno(s) importado(s).`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function removeStudent() {
    if (busy || !removeTarget) return;
    setBusy(true);
    try {
      await removeEnrollment(classroomId, removeTarget.id);
      await refreshClassroomDomain(classroomId);
      setRemoveTarget(null);
      notify("Aluno removido da turma. Seu cadastro e histórico global foram preservados.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function confirmAnonymize() {
    if (busy || !anonymizeTarget) return;
    setBusy(true);
    try {
      await anonymizeStudent(anonymizeTarget.id, anonymizeConfirmation);
      await refreshClassroomDomain(classroomId);
      notify("Dados pessoais do aluno removidos. O histórico da turma foi preservado.");
      setAnonymizeTarget(null);
      setAnonymizeConfirmation("");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function saveStudentEmail() {
    if (busy || !emailTarget) return;
    setBusy(true);
    try {
      await updateStudentEmail(emailTarget.id, emailDraft);
      await refreshClassroomDomain(classroomId);
      notify(emailDraft.trim() ? "E-mail do aluno atualizado." : "E-mail do aluno removido.");
      setEmailTarget(null);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function savePreferredName(studentId: string, currentValue: string) {
    if (busy) return;
    setBusy(true);
    try {
      await updateEnrollmentPreferredName(classroomId, studentId, currentValue);
      await refreshClassroomDomain(classroomId);
      setPreferredDrafts((current) => {
        const next = { ...current };
        delete next[studentId];
        return next;
      });
      setEditingStudentId(null);
      notify("Nome de exibição atualizado.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function toggleStudent(studentId: string, active: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      await setEnrollmentActive(classroomId, studentId, !active);
      await refreshClassroomDomain(classroomId);
      notify(
        active ? "Aluno inativado na turma." : "Aluno reativado na turma.",
      );
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function issueIndividualInvite(enrollmentId: string, studentName: string) {
    if (busy) return;
    setBusy(true);
    setMenuStudentId(null);
    setInviteTarget({ name: studentName, enrollmentId });
    setIssuedInvite(null);
    try {
      const issued = await issueEnrollmentInvitation(enrollmentId);
      setIssuedInvite(issued);
      notify("Convite criado. Compartilhe o código apenas com o aluno correspondente.");
    } catch (error) {
      setInviteTarget(null);
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function revokeCurrentInvite() {
    if (!issuedInvite || busy) return;
    setBusy(true);
    try {
      await revokeEnrollmentInvitation(issuedInvite.inviteId);
      setInviteTarget(null);
      setIssuedInvite(null);
      notify("Convite revogado.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setBusy(false);
    }
  }

  const actions = (
    <div className="student-manager-header-actions">
      <button
        className="button ghost"
        type="button"
        onClick={() => setEntryMode("import")}
      >
        Importar
      </button>
      <button
        className="button primary"
        type="button"
        onClick={() => setEntryMode("add")}
      >
        + Adicionar aluno
      </button>
    </div>
  );

  return (
    <div className="student-manager stack-lg">
      {showPageHeader ? (
        <div className="student-page-header">
          <div className="student-page-heading">
            <div className="student-page-title-row">
              <h2>Alunos da turma</h2>
              <span className="student-count-badge">
                {allRows.length} {allRows.length === 1 ? "aluno" : "alunos"}
              </span>
            </div>
            <p>Gerencie quem participa da turma e como aparece na Arena.</p>
          </div>
          {actions}
        </div>
      ) : (
        <div className="student-manager-compact-actions">
          <div>
            <strong>Participantes</strong>
            <small>{allRows.length} cadastrados</small>
          </div>
          {actions}
        </div>
      )}

      {(showSummary || allRows.length > 0) && (
        <section className="student-roster" aria-label="Participantes da turma">
          {allRows.length > 0 && (
            <div className="student-roster-toolbar">
              <label className="student-search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg>
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => { setSearchQuery(event.target.value); setMenuStudentId(null); }}
                  placeholder="Buscar aluno"
                  aria-label="Buscar participante"
                />
              </label>
              <label className="student-status-filter">
                <span>Situação</span>
                <select
                  value={statusFilter}
                  onChange={(event) => { setStatusFilter(event.target.value as RosterStatusFilter); setMenuStudentId(null); }}
                  aria-label="Filtrar participantes por situação"
                >
                  <option value="all">Todos ({allRows.length})</option>
                  <option value="active">Ativos ({activeCount})</option>
                  <option value="inactive">Inativos ({inactiveCount})</option>
                </select>
              </label>
              {inactiveCount > 0 && (
                <span className="student-active-summary">
                  {activeCount} ativos · {inactiveCount} inativos
                </span>
              )}
            </div>
          )}

          {!allRows.length ? (
            <MiniEmpty text="Nenhum participante nesta turma. Adicione um aluno ou importe uma lista." />
          ) : !visibleRows.length ? (
            <div className="student-search-empty" role="status">
              <strong>Nenhum participante encontrado</strong>
              <span>
                {hasSearch
                  ? `Não encontramos resultados para “${searchQuery.trim()}”${statusFilter === "all" ? "" : statusFilter === "active" ? " entre os ativos" : " entre os inativos"}.`
                  : statusFilter === "active" ? "Nenhum participante ativo nesta turma." : "Nenhum participante inativo nesta turma."}
              </span>
              <button
                className="text-button"
                type="button"
                onClick={() => { setSearchQuery(""); setStatusFilter("all"); }}
              >
                {hasSearch && statusFilter === "all" ? "Limpar busca" : "Limpar filtros"}
              </button>
            </div>
          ) : (
            <div className="student-table student-table-v3 student-table-v4">
              <div className="table-head student-table-head-v3">
                <span>Participante</span>
                <span>Nome de exibição</span>
                <span>Status</span>
                <span>XP acumulado</span>
                <span><span className="sr-only">Ações</span></span>
              </div>
              {visibleRows.map(({ student, enrollment, xp }) => {
                const draft =
                  preferredDrafts[student.id] ?? enrollment.preferredName;
                const dirty = draft !== enrollment.preferredName;
                const isEditing = editingStudentId === student.id;
                const displayName = enrollment.preferredName || student.nickname;
                const menuOpen = menuStudentId === student.id;
                return (
                  <div
                    className={`table-row student-table-row-v3${enrollment.active ? "" : " is-inactive"}`}
                    key={enrollment.id}
                  >
                    <div className="student-cell student-identity-v3">
                      <Avatar student={student} />
                      <div className="student-identity-copy">
                        <strong title={student.name}>{student.name}</strong>
                        <small className={student.email ? "student-email-line" : "student-email-line is-empty"} title={student.email || undefined}>
                          {student.email || "sem e-mail"}
                        </small>
                      </div>
                    </div>
                    <div className="student-class-name-cell">
                      {isEditing ? (
                        <div className="student-display-name-editor">
                          <input
                            className="input"
                            autoFocus
                            aria-label={`Nome de exibição de ${student.name}`}
                            value={draft}
                            onChange={(event) =>
                              setPreferredDrafts((current) => ({
                                ...current,
                                [student.id]: event.target.value,
                              }))
                            }
                            onKeyDown={(event) => {
                              if (event.key === "Enter" && dirty && !busy) {
                                event.preventDefault();
                                void savePreferredName(student.id, draft);
                              }
                              if (event.key === "Escape") {
                                event.preventDefault();
                                setPreferredDrafts((current) => ({
                                  ...current,
                                  [student.id]: enrollment.preferredName,
                                }));
                                setEditingStudentId(null);
                              }
                            }}
                            placeholder="Como aparece na Arena"
                            disabled={busy}
                          />
                          <button
                            className="button ghost student-inline-save"
                            type="button"
                            disabled={busy || !dirty}
                            onClick={() => {
                              void savePreferredName(student.id, draft);
                            }}
                          >
                            {busy ? "Salvando..." : "Salvar"}
                          </button>
                          <button
                            className="text-button"
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setPreferredDrafts((current) => ({
                                ...current,
                                [student.id]: enrollment.preferredName,
                              }));
                              setEditingStudentId(null);
                            }}
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          className={displayName ? "student-display-name" : "student-display-name is-empty"}
                          type="button"
                          onClick={() => setEditingStudentId(student.id)}
                          aria-label={`Editar nome de exibição de ${student.name}`}
                          title="Editar o nome exibido somente nesta turma"
                        >
                          <span>{displayName || "—"}</span>
                          <span className="student-edit-icon" aria-hidden="true">✎</span>
                        </button>
                      )}
                    </div>
                    <div className="student-status-cell">
                      <span className={enrollment.active ? "student-badge is-active" : "student-badge is-inactive"}>{enrollment.active ? "Ativo" : "Inativo"}</span>
                      {student.namePending && <span className="student-badge is-pending" title="O aluno ainda não informou o nome completo">Cadastro pendente</span>}
                    </div>
                    <b className="student-xp" title="XP acumulado na turma (não é progresso curricular)">{xp} XP</b>
                    <div className="student-row-actions">
                      <button
                        type="button"
                        className="student-row-action student-direct-action"
                        aria-label={enrollment.active ? `Desativar ${student.name}` : `Reativar ${student.name}`}
                        title={enrollment.active ? "Desativar participante" : "Reativar participante"}
                        onClick={() => { void toggleStudent(student.id, enrollment.active); }}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2v10M6.3 5.7a8 8 0 1 0 11.4 0" /></svg>
                      </button>
                      <button
                        type="button"
                        className="student-row-action student-direct-action"
                        aria-label={`E-mail de ${student.name}`}
                        title="E-mail do aluno"
                        onClick={() => { setEmailDraft(student.email ?? ""); setEmailTarget({ id: student.id, name: student.name }); }}
                      >
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h17v11h-17zM3.5 7l8.5 6.5L20.5 7" /></svg>
                      </button>
                      <div className="student-row-more">
                        <button
                          type="button"
                          className="student-row-action"
                          ref={menuOpen ? menuTriggerRef : undefined}
                          aria-label={`Mais ações para ${student.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menuOpen}
                          aria-controls={menuOpen ? `student-actions-${student.id}` : undefined}
                          title="Mais ações"
                          onClick={(event) => {
                            menuTriggerRef.current = event.currentTarget;
                            setMenuStudentId(menuOpen ? null : student.id);
                          }}
                        >
                          <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="5.5" cy="12" r="1.4" fill="currentColor" /><circle cx="12" cy="12" r="1.4" fill="currentColor" /><circle cx="18.5" cy="12" r="1.4" fill="currentColor" /></svg>
                        </button>
                        {menuOpen && (
                          <div id={`student-actions-${student.id}`} ref={menuRef} className="student-row-menu" role="menu" aria-label={`Ações para ${student.name}`}>
                            <button type="button" role="menuitem" className="student-compact-action"
                              onClick={() => { setMenuStudentId(null); setEditingStudentId(student.id); }}>Editar nome de exibição</button>
                            <button type="button" role="menuitem" className="student-compact-action"
                              onClick={() => { setMenuStudentId(null); setEmailDraft(student.email ?? ""); setEmailTarget({ id: student.id, name: student.name }); }}>Editar e-mail</button>
                            <button type="button" role="menuitem" className="student-compact-action"
                              onClick={() => { setMenuStudentId(null); void toggleStudent(student.id, enrollment.active); }}>{enrollment.active ? "Desativar participante" : "Reativar participante"}</button>
                            {canIssueInvites && enrollment.active && student.active && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => { void issueIndividualInvite(enrollment.id, student.name); }}
                              >
                                Gerar convite de acesso
                              </button>
                            )}
                            <button
                              type="button"
                              role="menuitem"
                              title="Remover da turma"
                              onClick={() => { setMenuStudentId(null); setRemoveTarget({ id: student.id, name: student.name }); }}
                            >
                              Remover da turma
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              className="danger"
                              title="Apagar dados pessoais (LGPD)"
                              onClick={() => { setMenuStudentId(null); setAnonymizeConfirmation(""); setAnonymizeTarget({ id: student.id, name: student.name }); }}
                            >
                              Apagar dados pessoais (LGPD)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {inviteTarget && (
        <Modal
          open
          title="Convite individual de conta"
          subtitle={inviteTarget.name}
          onClose={() => {
            if (!busy) { setInviteTarget(null); setIssuedInvite(null); }
          }}
          size="medium"
        >
          <div className="modal-section-stack">
            <p>Este código permite vincular uma conta autenticada ao cadastro deste aluno.
              Confira o destinatário antes de compartilhar. Um novo convite revoga o anterior pendente.</p>
            {issuedInvite ? (
              <>
                <label className="field">
                  <span>Código individual, válido até {new Date(issuedInvite.expiresAt).toLocaleString("pt-BR")}</span>
                  <input aria-label="Código individual do convite" className="input"
                    readOnly value={issuedInvite.token} autoComplete="off" onFocus={(event) => event.currentTarget.select()} />
                </label>
                <small>O aluno deve acessar /learn, autenticar-se com Google/Microsoft e colar este código.
                  Não encaminhe publicamente nem confunda com o código da sessão.</small>
                <div className="modal-footer">
                  <button type="button" className="button ghost" disabled={busy}
                    onClick={() => { void revokeCurrentInvite(); }}>Revogar convite</button>
                  <button type="button" className="button primary"
                    onClick={() => {
                      if (!navigator.clipboard?.writeText) {
                        notify("Selecione e copie o código manualmente.", "error");
                        return;
                      }
                      void navigator.clipboard.writeText(issuedInvite.token)
                        .then(() => notify("Código copiado. Compartilhe somente com o aluno."))
                        .catch(() => notify("Selecione e copie o código manualmente.", "error"));
                    }}>Copiar código</button>
                  <button type="button" className="button ghost" disabled={busy}
                    onClick={() => { setInviteTarget(null); setIssuedInvite(null); }}>Fechar</button>
                </div>
              </>
            ) : <p role="status">Criando convite...</p>}
          </div>
        </Modal>
      )}

      {removeTarget && (
        <Modal
          open
          title="Remover aluno da turma?"
          subtitle={removeTarget.name}
          onClose={() => { if (!busy) setRemoveTarget(null); }}
          size="medium"
        >
          <div className="stack-lg">
            <p>O aluno deixará de participar desta turma. Seu cadastro global e os dados das outras turmas serão preservados.</p>
            <div className="confirm-actions">
              <button type="button" className="button ghost" disabled={busy}
                onClick={() => setRemoveTarget(null)}>Cancelar</button>
              <button type="button" className="button danger-outline" disabled={busy}
                onClick={() => { void removeStudent(); }}>
                {busy ? "Removendo..." : "Confirmar remoção"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {anonymizeTarget && (
        <Modal
          open
          title="Apagar dados pessoais"
          subtitle="Ação definitiva"
          onClose={() => { if (!busy) setAnonymizeTarget(null); }}
        >
          <div className="stack-lg">
            <p>
              Nome, matrícula, apelido, aparelhos lembrados e vínculos com o Teams de <strong>{anonymizeTarget.name}</strong> serão apagados.
              O histórico da turma (XP, participação e evidências) continua, sob um nome genérico como “Aluno removido”.
              Respostas escritas pelo aluno continuam como evidência de aprendizagem.
            </p>
            <label className="field">
              <span>Digite o nome do aluno para confirmar</span>
              <input
                className="input"
                autoComplete="off"
                spellCheck={false}
                value={anonymizeConfirmation}
                onChange={(event) => setAnonymizeConfirmation(event.target.value)}
              />
            </label>
            <div className="confirm-actions">
              <button type="button" className="button ghost" disabled={busy} onClick={() => setAnonymizeTarget(null)}>Cancelar</button>
              <button
                type="button"
                className="button danger-outline"
                disabled={busy || anonymizeConfirmation.trim().toLowerCase() !== anonymizeTarget.name.trim().toLowerCase()}
                onClick={() => { void confirmAnonymize(); }}
              >
                {busy ? "Apagando…" : "Apagar dados pessoais"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {emailTarget && (
        <Modal
          open
          title="E-mail do aluno"
          subtitle={emailTarget.name}
          onClose={() => { if (!busy) setEmailTarget(null); }}
          size="medium"
        >
          <div className="modal-section-stack">
            <label className="field">
              <span>E-mail</span>
              <input
                className="input"
                type="email"
                autoComplete="off"
                autoFocus
                value={emailDraft}
                onChange={(event) => setEmailDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !busy) {
                    event.preventDefault();
                    void saveStudentEmail();
                  }
                }}
                disabled={busy}
              />
              <small>O e-mail cadastrado aqui substitui o informado pelo aluno, e ele não poderá alterá-lo. Deixe vazio para remover.</small>
            </label>
            <div className="modal-footer">
              <button className="button ghost" onClick={() => setEmailTarget(null)} disabled={busy}>Cancelar</button>
              <button className="button primary" disabled={busy} onClick={() => { void saveStudentEmail(); }}>
                {busy ? "Salvando..." : "Salvar e-mail"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {entryMode === "add" && (
        <Modal
          open
          title="Adicionar aluno"
          subtitle="Cadastro individual"
          onClose={() => {
            if (!busy) setEntryMode(null);
          }}
          size="medium"
        >
          <div className="modal-section-stack">
            <label className="field">
              <span>Nome completo</span>
              <input
                className="input"
                autoFocus
                placeholder="Ex.: Ana Luiza de Sousa"
                value={name}
                onChange={(event) => setName(event.target.value)}
                disabled={busy}
              />
            </label>
            <label className="field">
              <span>E-mail</span>
              <input
                className="input"
                type="email"
                autoComplete="off"
                placeholder="Ex.: ana.sousa@escola.edu.br"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={busy}
              />
              <small>Informe o nome, o e-mail ou os dois. Com só o e-mail, o aluno completa o nome no primeiro acesso.</small>
            </label>
            <label className="field">
              <span>
                Nome de exibição <small>opcional</small>
              </span>
              <input
                className="input"
                placeholder="Como aparecerá nesta turma"
                value={preferredName}
                onChange={(event) => setPreferredName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (name.trim() || email.trim()) && !busy) {
                    event.preventDefault();
                    void submitSingleStudent();
                  }
                }}
                disabled={busy}
              />
            </label>
            <div className="modal-footer">
              <button
                className="button ghost"
                onClick={() => setEntryMode(null)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                className="button primary"
                disabled={busy || (!name.trim() && !email.trim())}
                onClick={() => {
                  void submitSingleStudent();
                }}
              >
                {busy ? "Adicionando..." : "Adicionar aluno"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {entryMode === "import" && (
        <Modal
          open
          title="Importar alunos"
          subtitle="Um aluno por linha"
          onClose={() => {
            if (!busy) setEntryMode(null);
          }}
          size="medium"
        >
          <div className="modal-section-stack">
            <label className="field">
              <span>Lista de alunos</span>
              <textarea
                className="textarea student-import-textarea"
                rows={10}
                placeholder={"Ana Luiza\nCarlos Henrique, carlos@escola.edu.br\njoao.pedro@escola.edu.br"}
                value={bulk}
                onChange={(event) => setBulk(event.target.value)}
                disabled={busy}
              />
            </label>
            {importPlan.length > 0 ? (
              <div className="student-import-preview" aria-label="Prévia da importação">
                <div className="student-import-preview-head">
                  <span>Nome</span>
                  <span>E-mail</span>
                  <span>O que acontece</span>
                </div>
                <ol>
                  {importPlan.map((row, index) => (
                    <li key={`${index}-${row.line}`} className={`is-${row.status}`}>
                      <span>{row.name || <em>definido pelo aluno</em>}</span>
                      <span>{row.email || <em>sem e-mail</em>}</span>
                      <span className="student-import-status">{IMPORT_STATUS_LABEL[row.status]}</span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : (
              <div className="inline-note">
                <span>
                  Cole um aluno por linha: nome, e-mail ou “nome, e-mail”. Também
                  dá para colar as colunas Nome e E-mail direto de uma planilha.
                </span>
              </div>
            )}
            <div className="modal-footer">
              <button
                className="button ghost"
                onClick={() => setEntryMode(null)}
                disabled={busy}
              >
                Cancelar
              </button>
              <button
                className="button primary"
                disabled={busy || !importable.length}
                onClick={() => {
                  void importStudents();
                }}
              >
                {busy
                  ? "Importando..."
                  : `Importar ${importable.length} aluno(s)${importSkipped ? ` · ${importSkipped} ignorado(s)` : ""}`}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
