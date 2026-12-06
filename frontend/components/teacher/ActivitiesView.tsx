import { useEffect, useMemo, useRef, useState } from "react";
import ActivityAvailabilityPanel from "./ActivityAvailabilityPanel";
import ActivityQuestionBuilder from "@/components/ActivityQuestionBuilder";
import { parseActivityImport } from "@/lib/activity-import";
import { CLIPBOARD_FORMATTING_WARNING } from "@/lib/activity-questions";
import ActivityStepEditor from "@/components/ActivityStepEditor";
import ActivitySubmissionDashboard from "@/components/ActivitySubmissionDashboard";
import ObjectiveKeyRevisionPanel from "@/components/ObjectiveKeyRevisionPanel";
import ExternalResultImportModal from "@/components/ExternalResultImportModal";
import { Menu, MenuItem, type Notify } from "@/components/ui";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import { StatusFilter } from "@/components/ui/StatusFilter";
import { copyActivity as copyActivityApi, createActivity as createActivityApi, fetchActivity, updateActivity as updateActivityApi, type ActivityUpsertInput } from "@/lib/activity-api";
import { fetchActivitySteps, replaceActivitySteps } from "@/lib/activity-step-api";
import { validateActivitySteps } from "@/lib/activity-steps";
import { createScoreEvents as createScoreEventsApi, ScoreApiError, type CreateScoreEventInput } from "@/lib/score-api";
import { prepareScoreBatch, type PendingScoreBatch } from "@/lib/score-batch-idempotency";
import { errorMessage } from "./format";
import { Avatar, EmptyState, MiniEmpty, Modal, Panel } from "./ui";
import type { Activity, ActivityQuestion, ActivityStep, ArenaData, Student } from "@/lib/types";
import ToggleField from "@/components/arena/dynamics/ToggleField";
import { INDIVIDUAL_OPTION_ORDER_LABEL, INDIVIDUAL_ORDER_HELP, INDIVIDUAL_ORDER_LOCKED, INDIVIDUAL_ORDER_SECTION, INDIVIDUAL_QUESTION_ORDER_LABEL, individualOrderLabel } from "@/lib/activity-order";

export function ActivitiesView({ asyncActivities, data, classroomId, classroomName, students, onUseInArena, patch, notify }: {
  asyncActivities: boolean;
  data: ArenaData;
  classroomId: string;
  classroomName: string;
  students: Student[];
  onUseInArena: (activityId: string) => void;
  patch: (updater: (current: ArenaData) => ArenaData) => void;
  notify: Notify;
}) {
  type ActivityModal = "delivery" | "import" | "external-results" | null;
  type EditorTab = "general" | "questions" | "review" | "flow";

  const [modal, setModal] = useState<ActivityModal>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [pasteImportOpen, setPasteImportOpen] = useState(false);
  const [pasteImport, setPasteImport] = useState("");
  const [pasteError, setPasteError] = useState("");
  const editorBaseline = useRef("");
  const [editorTab, setEditorTab] = useState<EditorTab>("general");
  const [importNotice, setImportNotice] = useState<string | null>(null);
  const [pendingManualQuestion, setPendingManualQuestion] = useState(false);
  const [activityId, setActivityId] = useState<string | undefined>();
  const [title, setTitle] = useState("");
  const [topic, setTopic] = useState("");
  const [points, setPoints] = useState(10);
  const [bonus, setBonus] = useState(5);
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(0);
  const [resourceKind, setResourceKind] = useState<"INTERNAL" | "EXTERNAL">("INTERNAL");
  const [platform, setPlatform] = useState("");
  const [resourceUrl, setResourceUrl] = useState("");
  const [questions, setQuestions] = useState<ActivityQuestion[]>([]);
  const [individualOptionOrder, setIndividualOptionOrder] = useState(false);
  const [individualQuestionOrder, setIndividualQuestionOrder] = useState(false);
  const [orderLocked, setOrderLocked] = useState(false);
  const [activitySteps, setActivitySteps] = useState<ActivityStep[]>([]);
  const [stepsActivityId, setStepsActivityId] = useState<string | undefined>();
  const [stepsLoading, setStepsLoading] = useState(false);
  const [stepsError, setStepsError] = useState("");
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [stepsDirty, setStepsDirty] = useState(false);
  const [deliveryActivityId, setDeliveryActivityId] = useState<string | undefined>();
  const [dashboardActivityId, setDashboardActivityId] = useState<string | undefined>();
  const [externalResultActivityId, setExternalResultActivityId] = useState<string | undefined>();
  const [delivered, setDelivered] = useState<string[]>([]);
  const [onTime, setOnTime] = useState<string[]>([]);
  const [deliveryBusy, setDeliveryBusy] = useState(false);
  const deliveryInFlightRef = useRef(false);
  const pendingDeliveryRef = useRef<(PendingScoreBatch & {
    activityId: string; delivered: string[]; onTime: string[];
  }) | null>(null);
  const [sourceClassroomId, setSourceClassroomId] = useState("");
  const [sourceActivityId, setSourceActivityId] = useState("");
  const [activityBusy, setActivityBusy] = useState(false);
  const editorBusy = activityBusy || stepsLoading || availabilityBusy;
  const [catalogQuery, setCatalogQuery] = useState("");
  const [catalogKind, setCatalogKind] = useState<"all" | "internal" | "external">("all");
  const lastClassroomId = useRef(classroomId);
  useEffect(() => {
    // Do not carry an unfinished draft to a different classroom.
    if (lastClassroomId.current !== classroomId) {
      lastClassroomId.current = classroomId;
      setCatalogQuery("");
      setCatalogKind("all");
      resetDraft();
      setEditorOpen(false);
      setModal(null);
    }
  }, [classroomId]);

  const classActivities = useMemo(
    () => data.activities.filter((activity) => activity.classroomId === classroomId).slice().sort((a, b) => new Date(b.updatedAt ?? b.createdAt).getTime() - new Date(a.updatedAt ?? a.createdAt).getTime()),
    [data.activities, classroomId],
  );
  const otherClassrooms = data.classrooms.filter((classroom) => classroom.id !== classroomId);
  const sourceActivities = data.activities.filter((activity) => activity.classroomId === sourceClassroomId);
  const deliveryActivity = classActivities.find((activity) => activity.id === deliveryActivityId);
  const dashboardActivity = classActivities.find((activity) => activity.id === dashboardActivityId);
  const externalResultActivity = classActivities.find((activity) => activity.id === externalResultActivityId);
  const activityEvents = data.scoreEvents.filter((event) => event.classroomId === classroomId && (event.source === "ACTIVITY" || event.category === "SUBMISSION"));
  const totalQuestions = classActivities.reduce((sum, activity) => sum + (activity.questions?.length ?? 0), 0);
  const activityXp = activityEvents.reduce((sum, event) => sum + event.points, 0);
  // Contagem deriva de registros de entrega ("Entrega:"), não de conclusão curricular.
  const deliveredStudentsByActivity = new Map<string, Set<string>>();
  for (const event of activityEvents) {
    if (!event.activityId || !event.description.startsWith("Entrega:")) continue;
    const set = deliveredStudentsByActivity.get(event.activityId) ?? new Set<string>();
    set.add(event.studentId);
    deliveredStudentsByActivity.set(event.activityId, set);
  }
  const normalizedQuery = catalogQuery.trim().toLocaleLowerCase("pt-BR");
  const visibleActivities = classActivities.filter((activity) => {
    const isExternal = activity.resource?.kind === "EXTERNAL";
    if (catalogKind === "internal" && isExternal) return false;
    if (catalogKind === "external" && !isExternal) return false;
    if (!normalizedQuery) return true;
    return [activity.title, activity.topic, activity.resource?.platform]
      .some((value) => value?.toLocaleLowerCase("pt-BR").includes(normalizedQuery));
  });

  function draftInput(): ActivityUpsertInput {
    return {
      classroomId,
      title: title.trim(),
      topic: topic.trim() || undefined,
      points,
      onTimeBonus: bonus,
      timeLimitMinutes,
      resource: {
        kind: resourceKind,
        platform: resourceKind === "EXTERNAL" ? platform.trim() || undefined : undefined,
        url: resourceKind === "EXTERNAL" ? resourceUrl.trim() || undefined : undefined,
      },
      questions,
      individualOptionOrder,
      individualQuestionOrder: individualOptionOrder && individualQuestionOrder,
    };
  }

  function baselineActivityInput(activity?: Activity): ActivityUpsertInput {
    const kind = activity?.resource?.kind ?? "INTERNAL";
    const order = activity?.individualOptionOrder ?? false;
    return {
      classroomId,
      title: activity?.title ?? "",
      topic: activity?.topic ?? undefined,
      points: activity?.points ?? 10,
      onTimeBonus: activity?.onTimeBonus ?? 5,
      timeLimitMinutes: activity?.timeLimitMinutes ?? 0,
      resource: {
        kind,
        platform: kind === "EXTERNAL" ? activity?.resource?.platform ?? undefined : undefined,
        url: kind === "EXTERNAL" ? activity?.resource?.url ?? undefined : undefined,
      },
      questions: activity?.questions ?? [],
      individualOptionOrder: order,
      individualQuestionOrder: order && Boolean(activity?.individualQuestionOrder),
    };
  }

  function resetDraft() {
    setActivityId(undefined);
    setTitle("");
    setTopic("");
    setPoints(10);
    setBonus(5);
    setTimeLimitMinutes(0);
    setResourceKind("INTERNAL");
    setPlatform("");
    setResourceUrl("");
    setQuestions([]);
    setIndividualOptionOrder(false);
    setIndividualQuestionOrder(false);
    setOrderLocked(false);
    setActivitySteps([]);
    setStepsActivityId(undefined);
    setStepsLoading(false);
    setStepsError("");
    setStepsDirty(false);
    setEditorTab("general");
    setImportNotice(null);
    setPendingManualQuestion(false);
  }

  function openNewActivity() {
    resetDraft();
    editorBaseline.current = JSON.stringify(baselineActivityInput());
    setEditorOpen(true);
  }

  function closeEditor() {
    if (editorBusy) return;
    if ((JSON.stringify(draftInput()) !== editorBaseline.current || stepsDirty || pendingManualQuestion)
      && !window.confirm("Voltar às atividades? Alterações não salvas serão descartadas.")) return;
    setEditorOpen(false);
    resetDraft();
  }

  function goToEditorStep(step: "general" | "questions" | "review") {
    if (editorBusy) return;
    if (step === "review" && pendingManualQuestion) { notify("Conclua a questão ou a importação pendente antes de conferir.", "error"); return; }
    if (editorTab === "flow" && stepsDirty) {
      if (!window.confirm("Descartar as alterações não salvas do roteiro?")) return;
      setActivitySteps([]); setStepsActivityId(undefined); setStepsDirty(false);
    }
    setEditorTab(step);
  }

  async function importQuestionFile(file?: File) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".json")) {
      notify("Escolha um arquivo .json de questões no formato da plataforma.", "error");
      return;
    }
    if (file.size > 1024 * 1024) {
      notify("O arquivo JSON deve ter no máximo 1 MB.", "error");
      return;
    }
    try {
      applyImportedJson(await file.text(), file.name, file.name);
    } catch {
      notify("Não foi possível ler o arquivo. Verifique o JSON e tente novamente.", "error");
    }
  }

  function applyImportedJson(raw: string, filename: string, label: string) {
    const result = parseActivityImport(raw, filename);
    if (result.errors.length || !result.activity) {
      const error = result.errors.slice(0, 2).join(" ") || "Não foi possível importar o JSON.";
      if (pasteImportOpen) setPasteError(error); else notify(error, "error");
      return false;
    }
    resetDraft();
    editorBaseline.current = JSON.stringify(baselineActivityInput());
    setTitle(result.activity.title);
    setTopic(result.activity.topic);
    setQuestions(result.activity.questions);
    setEditorTab("questions");
    setImportNotice(`${result.activity.questions.length} ${result.activity.questions.length === 1 ? "questão importada" : "questões importadas"} de ${label}. Revise o conteúdo antes de salvar.${result.warnings.length ? ` ${result.warnings.length} aviso(s) na validação.` : ""}${result.warnings.includes(CLIPBOARD_FORMATTING_WARNING) ? ` ${CLIPBOARD_FORMATTING_WARNING}` : ""}`);
    setEditorOpen(true);
    setPasteImportOpen(false); setPasteImport(""); setPasteError("");
    notify(result.warnings.length
      ? "Importadas " + result.activity.questions.length + " questões como rascunho. Revise as respostas e " + result.warnings.length + " avisos antes de salvar."
      : "Importadas " + result.activity.questions.length + " questões como rascunho. Revise e salve a atividade.");
    return true;
  }

  async function openFreshActivity(activity: Activity) {
    if (activityBusy) return;
    setActivityBusy(true);
    try {
      const fresh = await fetchActivity(activity.id);
      if (lastClassroomId.current !== activity.classroomId || fresh.classroomId !== activity.classroomId) return;
      patch(current => ({...current, activities: current.activities.map(item => item.id === fresh.id ? fresh : item)}));
      openActivity(fresh);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setActivityBusy(false);
    }
  }

  function openActivity(activity: Activity, tab: EditorTab = "general") {
    editorBaseline.current = JSON.stringify(baselineActivityInput(activity));
    setActivityId(activity.id);
    setTitle(activity.title);
    setTopic(activity.topic ?? "");
    setPoints(activity.points);
    setBonus(activity.onTimeBonus);
    setTimeLimitMinutes(activity.timeLimitMinutes ?? 0);
    setResourceKind(activity.resource?.kind ?? "INTERNAL");
    setPlatform(activity.resource?.platform ?? "");
    setResourceUrl(activity.resource?.url ?? "");
    setQuestions(activity.questions ?? []);
    setPendingManualQuestion(false);
    setImportNotice(null);
    setIndividualOptionOrder(activity.individualOptionOrder ?? false);
    setIndividualQuestionOrder(activity.individualQuestionOrder ?? false);
    setOrderLocked(activity.orderLocked ?? false);
    setActivitySteps([]);
    setStepsActivityId(undefined);
    setStepsLoading(false);
    setStepsError("");
    setStepsDirty(false);
    setEditorTab(tab);
    setEditorOpen(true);
  }

  function validateDraft() {
    if (pendingManualQuestion) {
      notify("Conclua a questão ou a importação pendente antes de salvar.", "error");
      setEditorTab("questions");
      return false;
    }
    if (!title.trim()) {
      notify("Informe o título da atividade.");
      return false;
    }
    if (![points, bonus].every(value => Number.isInteger(value) && value >= 0 && value <= 2147483647)) {
      notify("XP e bônus devem ser números inteiros não negativos.", "error");
      return false;
    }
    if (!Number.isInteger(timeLimitMinutes) || timeLimitMinutes < 0 || timeLimitMinutes > 480) {
      notify("O tempo total deve ser de 1 a 480 minutos ou 0 para não limitar.", "error");
      return false;
    }
    if (resourceKind === "EXTERNAL" && resourceUrl.trim()) {
      try {
        const url = new URL(resourceUrl.trim());
        if (!["http:", "https:"].includes(url.protocol)) throw new Error("Protocolo inválido");
      } catch {
        notify("Informe um link externo válido.", "error");
        return false;
      }
    }
    return true;
  }

  async function saveActivity(closeAfter = true): Promise<Activity | undefined> {
    if (editorBusy || !validateDraft()) return undefined;
    setActivityBusy(true);
    try {
      const existing = activityId ? data.activities.find((activity) => activity.id === activityId) : undefined;
      if (activityId && !existing) {
        notify("A atividade não está mais disponível. Volte ao catálogo e atualize os dados.", "error");
        return undefined;
      }
      const saved = existing
        ? await updateActivityApi(existing.id, draftInput())
        : await createActivityApi(draftInput());
      patch((current) => ({
        ...current,
        activities: existing
          ? current.activities.map((item) => item.id === saved.id ? saved : item)
          : [...current.activities, saved],
      }));
      openActivity(saved, editorTab);
      setImportNotice(null);
      notify(existing ? "Atividade atualizada." : "Atividade criada.");
      if (closeAfter) setEditorOpen(false);
      return saved;
    } catch (error) {
      notify(errorMessage(error), "error");
      return undefined;
    } finally {
      setActivityBusy(false);
    }
  }

  async function loadFlow(activityIdToLoad: string) {
    setStepsLoading(true);
    setStepsError("");
    setActivitySteps([]);
    setStepsActivityId(undefined);
    setStepsDirty(false);
    try {
      const steps = await fetchActivitySteps(activityIdToLoad);
      setActivitySteps(steps);
      setStepsActivityId(activityIdToLoad);
    } catch (error) {
      setStepsError(errorMessage(error));
    } finally {
      setStepsLoading(false);
    }
  }

  async function openFlowTab() {
    if (editorBusy || !validateDraft()) return;
    const unchanged = activityId && JSON.stringify(draftInput()) === editorBaseline.current;
    const savedId = unchanged ? activityId : (await saveActivity(false))?.id;
    if (!savedId) return;
    setEditorTab("flow");
    await loadFlow(savedId);
  }

  async function saveFlow() {
    if (!activityId || editorBusy || stepsActivityId !== activityId || stepsError || !stepsDirty) return;

    const errors = validateActivitySteps(activitySteps, questions);
    if (errors.length) {
      notify(errors[0], "error");
      return;
    }

    setActivityBusy(true);
    try {
      const saved = await replaceActivitySteps(activityId, activitySteps);
      setActivitySteps(saved);
      setStepsActivityId(activityId);
      setStepsDirty(false);
      notify("Roteiro da Arena salvo.");
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setActivityBusy(false);
    }
  }

  function openDelivery(activity: Activity) {
    if (deliveryInFlightRef.current) return;
    setDeliveryActivityId(activity.id);
    const pending = pendingDeliveryRef.current;
    setDelivered(pending?.activityId === activity.id ? pending.delivered : []);
    setOnTime(pending?.activityId === activity.id ? pending.onTime : []);
    setModal("delivery");
  }

  async function registerDelivery() {
    if (!deliveryActivity || !delivered.length || deliveryInFlightRef.current) return;
    deliveryInFlightRef.current = true;
    setDeliveryBusy(true);
    try {
      const inputs = delivered.flatMap((studentId) => {
        const rows: CreateScoreEventInput[] = [];
        if (deliveryActivity.points) {
          rows.push({
            classroomId,
            studentId,
            points: deliveryActivity.points,
            category: "SUBMISSION" as const,
            description: `Entrega: ${deliveryActivity.title}`,
            source: "ACTIVITY" as const,
            activityId: deliveryActivity.id,
          });
        }
        if (onTime.includes(studentId) && deliveryActivity.onTimeBonus) {
          rows.push({
            classroomId,
            studentId,
            points: deliveryActivity.onTimeBonus,
            category: "BONUS" as const,
            description: `Bônus no prazo: ${deliveryActivity.title}`,
            source: "ACTIVITY" as const,
            activityId: deliveryActivity.id,
          });
        }
        return rows;
      });
      if (!inputs.length) {
        notify("A atividade não possui XP configurado para registrar.");
        return;
      }
      const pending = prepareScoreBatch(inputs, pendingDeliveryRef.current);
      if (!pendingDeliveryRef.current) {
        pendingDeliveryRef.current = {
          ...pending, activityId: deliveryActivity.id,
          delivered: [...delivered], onTime: [...onTime],
        };
      }
      const events = await createScoreEventsApi(pending.inputs);
      patch((current) => {
        const known = new Set(current.scoreEvents.map((event) => event.id));
        return { ...current, scoreEvents: [
          ...current.scoreEvents, ...events.filter((event) => !known.has(event.id)),
        ] };
      });
      pendingDeliveryRef.current = null;
      setModal(null);
      notify(`XP persistido para ${delivered.length} aluno(s).`);
    } catch (error) {
      // An expired session, rate limit or lost response may follow a committed
      // first attempt. Preserve its keys rather than risking a new XP award.
      const rejected = error instanceof ScoreApiError
        && [400, 404, 409, 422].includes(error.status);
      if (rejected) {
        pendingDeliveryRef.current = null;
        notify(errorMessage(error), "error");
      } else {
        notify(
          "Resultado do XP incerto. Reenvie exatamente o mesmo lote ou confira o histórico antes de registrar outro.",
          "error",
        );
      }
    } finally {
      deliveryInFlightRef.current = false;
      setDeliveryBusy(false);
    }
  }


  function openExternalResults(activity: Activity) {
    setExternalResultActivityId(activity.id);
    setModal("external-results");
  }

  function handleExternalImported(events: ArenaData["scoreEvents"]) {
    if (!events.length) return;
    patch((current) => ({ ...current, scoreEvents: [...current.scoreEvents, ...events] }));
  }

  function openImport() {
    const firstClassroom = otherClassrooms[0]?.id ?? "";
    setSourceClassroomId(firstClassroom);
    setSourceActivityId(data.activities.find((activity) => activity.classroomId === firstClassroom)?.id ?? "");
    setModal("import");
  }

  function changeSourceClassroom(nextClassroomId: string) {
    setSourceClassroomId(nextClassroomId);
    setSourceActivityId(data.activities.find((activity) => activity.classroomId === nextClassroomId)?.id ?? "");
  }

  async function importActivityCopy() {
    const source = data.activities.find((activity) => activity.id === sourceActivityId && activity.classroomId === sourceClassroomId);
    if (!source || activityBusy) {
      if (!source) notify("Selecione uma atividade de origem.");
      return;
    }
    setActivityBusy(true);
    try {
      const copy = await copyActivityApi(source.id, classroomId);
      patch((current) => ({ ...current, activities: [...current.activities, copy] }));
      setModal(null);
      notify(`Atividade "${source.title}" copiada para ${classroomName}.`);
    } catch (error) {
      notify(errorMessage(error), "error");
    } finally {
      setActivityBusy(false);
    }
  }

  return (
    <div className="stack-lg teach-activities-workspace">
      {!editorOpen && <>
      <header className="teach-catalog-header">
        <h1 className="sr-only">Atividades</h1>
        <p className="teach-class-context"><InterfaceSymbol icon="people" size={18} /> <span>{classroomName}</span></p>
        <div className="teach-catalog-actions">
          <button type="button" className="button primary teach-primary-action" onClick={openNewActivity}>+ Nova atividade</button>
          <input ref={fileInputRef} type="file" accept=".json,application/json" hidden aria-label="Arquivo JSON para importar atividade"
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; void importQuestionFile(file); }} />
          <Menu align="start" trigger={props => <button {...props} type="button" className="button teach-secondary-action"><InterfaceSymbol icon="upload" size={18} /> Importar <InterfaceSymbol icon={props["aria-expanded"] ? "collapse" : "expand"} size={18} /></button>}>
            <MenuItem icon={<InterfaceSymbol icon="upload" />} description="Selecionar arquivo JSON" onSelect={() => fileInputRef.current?.click()}>Importar arquivo</MenuItem>
            <MenuItem icon={<InterfaceSymbol icon="clipboard" />} description="Colar pacote de questões" onSelect={() => { setPasteImportOpen(true); setPasteError(""); }}>Colar JSON</MenuItem>
          </Menu>
          <button type="button" className="button teach-secondary-action" aria-label="Copiar de outra turma" onClick={openImport}><InterfaceSymbol icon="copy" size={18} /> Copiar de turma</button>
        </div>
      </header>

      <dl className="teach-metric-group" aria-label="Indicadores de atividades">
        {([
          { label: "Atividades", value: classActivities.length, icon: "activities" },
          { label: "Questões", value: totalQuestions, icon: "question" },
          { label: "XP", value: activityXp, icon: "xp" },
        ] as const).map(metric => <div key={metric.label}>
          <dt>{metric.label === "XP" ? <><span aria-hidden="true">XP</span><span className="sr-only">XP de atividades</span></> : metric.label}</dt>
          <dd><InterfaceSymbol icon={metric.icon} size={18} /><strong>{metric.value.toLocaleString("pt-BR")}</strong></dd>
        </div>)}
      </dl>

      {dashboardActivity && (
        <ActivitySubmissionDashboard
          activityId={dashboardActivity.id}
          activityTitle={dashboardActivity.title}
          onClose={() => setDashboardActivityId(undefined)}
        />
      )}

      <Panel title="Atividades da turma">
        {classActivities.length ? (<>
          <div className="activity-catalog-filters" role="search" aria-label="Filtrar atividades da turma">
            <label className="teach-catalog-search">
              <span className="sr-only">Buscar atividades</span>
              <InterfaceSymbol icon="search" size={18} />
              <input type="search" value={catalogQuery} placeholder="Buscar atividades..."
                onChange={(event) => setCatalogQuery(event.currentTarget.value)} />
            </label>
            <StatusFilter label="Tipo de atividade" groupLabel="Tipo" value={catalogKind} defaultValue="all"
              options={[{ value: "all", label: "Todos" }, { value: "internal", label: "Internas" }, { value: "external", label: "Externas" }]}
              onChange={setCatalogKind} />
            {(catalogQuery || catalogKind !== "all") && <button type="button" className="button ghost" onClick={() => { setCatalogQuery(""); setCatalogKind("all"); }}>Limpar filtros</button>}
            <p className="activity-catalog-count" aria-live="polite">{catalogQuery.trim() || catalogKind !== "all" ? `${visibleActivities.length} de ${classActivities.length} atividades` : `${classActivities.length} ${classActivities.length === 1 ? "atividade" : "atividades"}`}</p>
          </div>
          {visibleActivities.length ? (
          <div className="activity-catalog">
            {visibleActivities.map((activity) => {
              const submissionCount = deliveredStudentsByActivity.get(activity.id)?.size ?? 0;
              return (
                <article className="activity-catalog-card" key={activity.id}>
                  <div className="activity-card-head">
                    <div>
                      <div className="activity-card-kicker">{activity.resource?.kind === "EXTERNAL" ? activity.resource.platform || "Recurso externo" : "Atividade interna"}</div>
                      <h3>{activity.title}</h3>
                      <p>{activity.topic || "Sem tópico definido"}</p>
                    </div>
                    <div className="activity-xp"><strong>{activity.points} XP</strong><span>+{activity.onTimeBonus} prazo</span></div>
                  </div>
                  <div className="activity-card-stats">
                    <span>{activity.questions?.length ?? 0} questões</span>
                    {(activity.timeLimitMinutes ?? 0) > 0 && <span>{activity.timeLimitMinutes} min por tentativa</span>}
                    {activity.individualOptionOrder && <span>{individualOrderLabel(activity.individualQuestionOrder)}</span>}
                    <span title="Alunos com registro de entrega; não indica conclusão curricular">{submissionCount}/{students.length} com entrega registrada</span>
                    {activity.copiedFromClassroomId && <span>Cópia reutilizada</span>}
                  </div>
                  {activity.resource?.kind === "EXTERNAL" && activity.resource.url && <a className="activity-resource-link" href={activity.resource.url} target="_blank" rel="noreferrer">Abrir recurso externo ↗</a>}
                  <div className="activity-card-actions">
                    <button className="button ghost" disabled={activityBusy} onClick={() => void openFreshActivity(activity)}>Abrir / editar</button>
                    <button className="button" onClick={() => setDashboardActivityId(activity.id)}>Entregas</button>
                    <button className="button" onClick={() => openDelivery(activity)}>Registrar XP manual</button>
                    {activity.resource?.kind === "EXTERNAL" && <button className="button" onClick={() => openExternalResults(activity)}>Importar resultados</button>}
                    <button className="button primary" disabled={!(activity.questions?.length)} onClick={() => onUseInArena(activity.id)}>Usar na Arena</button>
                  </div>
                </article>
              );
            })}
          </div>
          ) : (
            <MiniEmpty text="Nenhuma atividade corresponde à busca ou ao filtro selecionado." />
          )}
        </>) : (
          <EmptyState title="Nenhuma atividade nesta turma" text="Crie uma atividade do zero ou importe uma cópia de outra turma. Questões podem ser reutilizadas depois na Arena." actionLabel="Criar atividade" onAction={openNewActivity} />
        )}
      </Panel>
      </>}

      {editorOpen && <section className="activity-editor-page" aria-label={activityId ? "Editor de atividade" : "Criação de atividade"}>
        <header className="activity-editor-header classroom-page-header">
          <div>
            <span className="eyebrow accent">ATIVIDADES · {classroomName}</span>
            <h2>{activityId ? "Editar atividade" : "Nova atividade"}</h2>
            <p>Cadastre os dados, adicione questões e confira antes de salvar. Roteiro da Arena é opcional.</p>
          </div>
          <span className="activity-editor-count">{questions.length} questões</span>
        </header>
        <fieldset className="activity-editor-body activity-editor-interaction" disabled={editorBusy}>
        <nav className="activity-editor-steps" aria-label="Etapas do cadastro">
          {([
            ["general", "1", "Dados da atividade"],
            ["questions", "2", "Preparar questões"],
            ["review", "3", "Conferir e salvar"],
          ] as const).map(([step, number, label]) => (
            <button key={step} type="button" className={editorTab === step ? "active" : ""}
              aria-current={editorTab === step ? "step" : undefined}
              onClick={() => goToEditorStep(step)}>
              <span className="activity-editor-step-number">{number}</span><span>{label}</span>
            </button>
          ))}
          {editorTab === "flow" && <span className="activity-editor-flow-indicator">Roteiro da Arena (opcional)</span>}
        </nav>
        {importNotice && <div className="activity-import-notice" role="status"><span>{importNotice}</span><button type="button" className="button" onClick={() => { setEditorTab("questions"); requestAnimationFrame(() => document.getElementById("activity-existing-questions")?.scrollIntoView({ block: "start" })); }}>Revisar questões importadas</button></div>}
        {editorTab === "general" ? (
          <div className="modal-section-stack">
            <div className="context-lock"><span>Turma</span><strong>{classroomName}</strong><small>A atividade será salva somente neste contexto.</small></div>
            <div className="activity-editor-general-fields">
              <div className="activity-editor-core-fields">
                <label htmlFor="activity-editor-title">Título
                  <input id="activity-editor-title" className="input" placeholder="Ex.: Atividade 07 — Funções" value={title} onChange={(e) => setTitle(e.target.value)} />
                </label>
                <label>Tema / tópico
                  <input className="input" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Ex.: Estruturas de repetição" />
                </label>
                <label>Tipo
                  <select aria-label="Tipo" className="select full" value={resourceKind} onChange={(e) => setResourceKind(e.target.value as "INTERNAL" | "EXTERNAL")}><option value="INTERNAL">Atividade interna</option><option value="EXTERNAL">Atividade / recurso externo</option></select>
                </label>
              </div>
              {resourceKind === "EXTERNAL" && <div className="activity-editor-external-fields form-two">
                <label>Plataforma<input className="input" value={platform} onChange={(e) => setPlatform(e.target.value)} placeholder="Wayground, Forms, Kahoot..." /></label>
                <label>Link<input className="input" type="url" value={resourceUrl} onChange={(e) => setResourceUrl(e.target.value)} placeholder="https://..." /></label>
              </div>}
            </div>
          </div>
        ) : editorTab === "review" ? (
          <div className="activity-editor-review">
            <div className="activity-editor-review-intro">
              <h3>Confira antes de salvar</h3>
              <p>Revise os dados e configure XP, prazo e embaralhamento. A atividade será salva somente na turma selecionada.</p>
            </div>
            <div className="activity-editor-review-columns">
              <section className="activity-editor-review-summary" aria-label="Resumo da atividade">
                <h4>Dados da atividade</h4>
                <dl>
                  <div><dt>Turma</dt><dd>{classroomName}</dd></div>
                  <div><dt>Título</dt><dd>{title.trim() || "Ainda não informado"}</dd></div>
                  <div><dt>Tópico</dt><dd>{topic.trim() || "Não informado"}</dd></div>
                  <div><dt>Modalidade</dt><dd>{resourceKind === "INTERNAL" ? "Atividade interna" : "Recurso externo"}</dd></div>
                  <div><dt>Questões</dt><dd>{questions.length}</dd></div>
                  {resourceKind === "EXTERNAL" && <>
                    <div><dt>Plataforma</dt><dd>{platform.trim() || "Não informada"}</dd></div>
                    <div><dt>Link</dt><dd>{resourceUrl.trim() || "Não informado"}</dd></div>
                  </>}
                </dl>
                {!title.trim() && <p className="activity-editor-warning">Para salvar, preencha o título na etapa Dados.</p>}
                {resourceKind === "INTERNAL" && questions.length === 0 && <p className="activity-editor-warning">Nenhuma questão adicionada. Você pode salvar uma atividade vazia, mas os alunos ainda não terão questões para responder.</p>}
              </section>
              <section className="activity-editor-review-settings" aria-label="Configurações da atividade">
                <h4>Configurações da atividade</h4>
                <p>Valores iniciais preenchidos. Ajuste conforme a proposta pedagógica antes de salvar.</p>
                <div className="activity-editor-settings-fields">
                  <label>XP da entrega
                    <input className="input" type="number" min="0" value={points} onChange={(e) => setPoints(Math.max(0, Number(e.target.value) || 0))} />
                  </label>
                  <label>Bônus no prazo
                    <input className="input" type="number" min="0" value={bonus} onChange={(e) => setBonus(Math.max(0, Number(e.target.value) || 0))} />
                  </label>
                </div>
                <fieldset className="activity-order-settings">
                  <legend>Prazo da resolução</legend>
                  <label>Tempo total da tentativa (minutos)
                    <input className="input" type="number" min="0" max="480" step="1" value={timeLimitMinutes}
                      disabled={orderLocked} onChange={(event) => setTimeLimitMinutes(Number(event.target.value))} />
                  </label>
                  <small>0 = sem limite (padrão). De 1 a 480 minutos a partir do primeiro início da tentativa. O prazo não reinicia ao atualizar a página.</small>
                  {orderLocked && <small>Uma tentativa já foi iniciada; a duração não pode ser alterada.</small>}
                </fieldset>
                <fieldset className="activity-order-settings" disabled={orderLocked}>
                  <legend>{INDIVIDUAL_ORDER_SECTION}</legend>
                  <ToggleField label={INDIVIDUAL_OPTION_ORDER_LABEL} description={INDIVIDUAL_ORDER_HELP} checked={individualOptionOrder} disabled={orderLocked} onChange={(checked) => { setIndividualOptionOrder(checked); if (!checked) setIndividualQuestionOrder(false); }} />
                  <label className="activity-order-questions"><input type="checkbox" checked={individualOptionOrder && individualQuestionOrder} disabled={orderLocked || !individualOptionOrder} onChange={(e) => setIndividualQuestionOrder(e.target.checked)} /> {INDIVIDUAL_QUESTION_ORDER_LABEL}</label>
                  {orderLocked && <small className="activity-order-locked">{INDIVIDUAL_ORDER_LOCKED}</small>}
                </fieldset>
              </section>
            </div>
            {asyncActivities && activityId && <ActivityAvailabilityPanel key={activityId} activityId={activityId}
              dirty={JSON.stringify(draftInput()) !== editorBaseline.current || pendingManualQuestion || activityBusy} onBusyChange={setAvailabilityBusy}/>}
            {asyncActivities && !activityId && resourceKind === "INTERNAL" && <p className="activity-editor-warning">Salve a atividade antes de configurar a disponibilização assíncrona.</p>}
            <div className="activity-editor-optional">
              <div><strong>Roteiro da Arena (opcional)</strong><p>Organize a sequência de apresentação apenas se for conduzir esta atividade na Arena. O cadastro comum não exige roteiro.</p></div>
              <button type="button" className="button" disabled={activityBusy || stepsLoading} onClick={() => { void openFlowTab(); }}>
                {activityId && JSON.stringify(draftInput()) === editorBaseline.current ? "Editar roteiro da Arena" : "Salvar dados e preparar roteiro"}
              </button>
            </div>
          </div>
        ) : editorTab === "flow" && stepsLoading ? (
          <div className="loading-screen compact">Carregando roteiro...</div>
        ) : editorTab === "flow" && stepsError ? (
          <div className="activity-flow-error" role="alert"><p>Não foi possível carregar o roteiro: {stepsError}</p><button type="button" className="button" disabled={editorBusy} onClick={() => activityId && void loadFlow(activityId)}>Tentar novamente</button></div>
        ) : editorTab === "flow" && activityId && stepsActivityId === activityId ? (
          <ActivityStepEditor
            steps={activitySteps}
            questions={questions}
            disabled={activityBusy}
            onChange={(steps) => {
              setActivitySteps(steps);
              setStepsDirty(true);
            }}
          />
        ) : null}
        {/* Keep this mounted across steps so an unfinished manually typed question is not lost. */}
        <div hidden={editorTab !== "questions"} className="activity-editor-question-step">
          {orderLocked && activityId && resourceKind === "INTERNAL" ? <>
            <p>As questões já foram utilizadas. A estrutura permanece bloqueada; revise apenas o gabarito objetivo.</p>
            <ObjectiveKeyRevisionPanel key={activityId} activityId={activityId} questions={questions} onRevised={(id, answer, individuallyAnnulled, keyRevision) => {
              const next = questions.map(item => item.id === id ? {...item, answer, individuallyAnnulled, keyRevision} : item);
              setQuestions(next);
              patch(current => ({...current, activities: current.activities.map(item => item.id === activityId ? {...item, questions: next} : item)}));
              const baseline = JSON.parse(editorBaseline.current) as ActivityUpsertInput;
              editorBaseline.current = JSON.stringify({...baseline, questions: next});
            }} />
          </> : <>
          <div className="activity-editor-step-intro"><h3>Como você deseja preparar as questões?</h3><p>Você pode criá-las diretamente, importar um JSON validado ou preparar um prompt para IA. Tudo fica em rascunho até salvar.</p></div>
          <ActivityQuestionBuilder questions={questions} setQuestions={setQuestions} defaultTheme={topic || title} notify={notify} onPendingManualChange={setPendingManualQuestion} />
          </>}

        </div>
        </fieldset>
        <div className="modal-footer activity-editor-footer">
          {editorTab !== "flow" && <button type="button" className="button ghost" disabled={editorBusy} onClick={closeEditor}>Cancelar</button>}
          {editorTab === "general" ? (
            <button type="button" className="button primary" disabled={editorBusy} onClick={() => {
                if (!title.trim()) { notify("Informe o título para continuar.", "error"); document.getElementById("activity-editor-title")?.focus(); return; }
                if (resourceKind === "EXTERNAL") goToEditorStep("review");
                else goToEditorStep("questions");
              }}>{resourceKind === "EXTERNAL" ? "Conferir atividade" : "Continuar para questões"} <InterfaceSymbol icon="forward" /></button>
          ) : editorTab === "questions" ? (
            <><button type="button" className="button ghost" disabled={editorBusy} onClick={() => goToEditorStep("general")}><InterfaceSymbol icon="back" /> Dados</button>
              <button type="button" className="button primary" disabled={editorBusy} onClick={() => goToEditorStep("review")}>Conferir atividade <InterfaceSymbol icon="forward" /></button></>
          ) : editorTab === "review" ? (
            <><button type="button" className="button ghost" disabled={editorBusy} onClick={() => goToEditorStep(resourceKind === "EXTERNAL" ? "general" : "questions")}><InterfaceSymbol icon="back" /> {resourceKind === "EXTERNAL" ? "Dados" : "Questões"}</button>
              <button type="button" className="button primary" disabled={editorBusy} onClick={() => {
                if (!title.trim()) { setEditorTab("general"); notify("Informe o título da atividade para salvar.", "error"); return; }
                void saveActivity(true);
              }}>{activityBusy ? "Salvando..." : title.trim() ? "Salvar atividade" : "Definir título e salvar"}</button></>
          ) : (
            <><button type="button" className="button ghost" disabled={editorBusy} onClick={() => goToEditorStep("review")}><InterfaceSymbol icon="back" /> Voltar à revisão</button>
              <button type="button" className="button primary" disabled={!activityId || editorBusy || stepsActivityId !== activityId || Boolean(stepsError) || !stepsDirty} onClick={() => { void saveFlow(); }}>
                {activityBusy ? "Salvando..." : stepsLoading ? "Carregando..." : stepsError ? "Roteiro não carregado" : stepsDirty ? "Salvar roteiro" : "Roteiro salvo"}
              </button></>
          )}
        </div>
      </section>}

      <Modal open={modal === "delivery"} title="Registrar entrega / participação" subtitle={deliveryActivity?.title} size="medium" onClose={() => { if (!deliveryInFlightRef.current) setModal(null); }}>
        {deliveryActivity && <>
          <div className="delivery-summary"><div><span>XP da entrega</span><strong>+{deliveryActivity.points}</strong></div><div><span>Bônus no prazo</span><strong>+{deliveryActivity.onTimeBonus}</strong></div><div><span>Selecionados</span><strong>{delivered.length}</strong></div></div>
          <div className="delivery-list modal-delivery-list">
            {students.map((student) => (
              <div className="delivery-row" key={student.id}>
                <label><input type="checkbox" disabled={deliveryBusy} checked={delivered.includes(student.id)} onChange={(e) => { setDelivered((current) => e.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id)); if (!e.target.checked) setOnTime((current) => current.filter((id) => id !== student.id)); }} /><Avatar student={student} /><span>{student.name}</span></label>
                <label className="on-time"><input type="checkbox" disabled={deliveryBusy || !delivered.includes(student.id)} checked={onTime.includes(student.id)} onChange={(e) => setOnTime((current) => e.target.checked ? [...current, student.id] : current.filter((id) => id !== student.id))} />No prazo</label>
              </div>
            ))}
          </div>
          <div className="modal-footer"><button className="button ghost" disabled={deliveryBusy} onClick={() => setModal(null)}>Cancelar</button><button className="button primary" disabled={!delivered.length || deliveryBusy} onClick={() => { void registerDelivery(); }}>{deliveryBusy ? "Registrando..." : "Registrar e aplicar XP"}</button></div>
        </>}
      </Modal>

      <ExternalResultImportModal
        open={modal === "external-results"}
        activity={externalResultActivity}
        students={students}
        onClose={() => setModal(null)}
        onImported={handleExternalImported}
        notify={notify}
      />

      <Modal open={pasteImportOpen} title="Colar JSON da atividade" subtitle="Cole o pacote da IA. Nenhuma atividade será salva automaticamente." size="medium" onClose={() => setPasteImportOpen(false)}>
        <label>JSON da atividade<textarea className="input textarea json-area" rows={12} spellCheck={false} value={pasteImport} onChange={event => { setPasteImport(event.target.value); setPasteError(""); }} /></label>
        {pasteError && <p role="alert">{pasteError}</p>}
        <div className="inline-actions solid-actions"><button type="button" className="button" onClick={() => setPasteImportOpen(false)}>Cancelar</button>
          <button type="button" className="button primary" disabled={!pasteImport.trim()} onClick={() => applyImportedJson(pasteImport, "Nova atividade.json", "JSON colado")}>Validar e importar</button></div>
      </Modal>

      <Modal open={modal === "import"} title="Importar atividade de outra turma" subtitle={`Destino: ${classroomName}`} size="medium" onClose={() => setModal(null)}>
        {otherClassrooms.length ? (
          <div className="modal-section-stack">
            <div className="form-grid">
              <label className="field-label">Turma de origem</label>
              <select className="select full" value={sourceClassroomId} onChange={(e) => changeSourceClassroom(e.target.value)}>{otherClassrooms.map((classroom) => <option key={classroom.id} value={classroom.id}>{classroom.name}</option>)}</select>
              <label className="field-label">Atividade</label>
              <select className="select full" value={sourceActivityId} onChange={(e) => setSourceActivityId(e.target.value)}><option value="">Selecione</option>{sourceActivities.map((activity) => <option key={activity.id} value={activity.id}>{activity.title} · {activity.questions?.length ?? 0} questões</option>)}</select>
            </div>
            <div className="copy-policy"><strong>Será criada uma cópia independente.</strong><p>Conteúdo, questões, roteiro, XP e recurso externo são copiados. Entregas, alunos, resultados, ScoreEvents e histórico não são copiados.</p></div>
            <div className="modal-footer"><button className="button ghost" onClick={() => setModal(null)}>Cancelar</button><button className="button primary" disabled={!sourceActivityId || activityBusy} onClick={() => { void importActivityCopy(); }}>Importar cópia</button></div>
          </div>
        ) : <div className="modal-section-stack">
          <MiniEmpty text="Não há outra turma para copiar. Para usar um arquivo de questões, feche esta janela e escolha Importar JSON." />
          <button className="button" onClick={() => { setModal(null); fileInputRef.current?.click(); }}>Selecionar arquivo JSON</button>
        </div>}
      </Modal>
    </div>
  );
}
