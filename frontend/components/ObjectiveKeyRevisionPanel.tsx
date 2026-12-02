"use client";

import { useEffect, useState } from "react";
import type { ActivityQuestion } from "@/lib/types";
import { applyKey, keyHistory, previewKey, scoreHistory, type Impact, type KeyChange, type KeyHistory, type ScoreChange } from "@/lib/objective-key-api";

const label = (value: unknown) => typeof value === "boolean" ? value ? "Verdadeiro" : "Falso" : String(value ?? "—");

export default function ObjectiveKeyRevisionPanel({activityId, questions, onRevised}: {
  activityId: string; questions: ActivityQuestion[]; onRevised: (questionId: string, answer: string | boolean, annulled: boolean, revision: number) => void;
}) {
  const objective = questions.filter(q => q.type === "MULTIPLE_CHOICE" || q.type === "TRUE_FALSE");
  const [selected, setSelected] = useState("");
  const [answer, setAnswer] = useState<string | boolean>("");
  const [annulled, setAnnulled] = useState(false);
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<Impact | null>(null);
  const [history, setHistory] = useState<KeyHistory[]>([]);
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState<Record<string,ScoreChange[]>>({});
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const q = objective.find(item => item.id === selected);
  const change: KeyChange = {answer, annulled, expectedRevision: q?.keyRevision ?? 0};
  useEffect(() => {
    let active = true;
    void keyHistory(activityId).then(rows => { if (active) setHistory(rows); }).catch(() => { if (active) setError("Não foi possível carregar o histórico."); });
    return () => { active = false; };
  }, [activityId]);

  function select(id: string) {
    const next = objective.find(item => item.id === id);
    setSelected(id); setAnswer(next?.answer ?? ""); setAnnulled(next?.individuallyAnnulled ?? false);
    setPreview(null); setReason(""); setError(""); setNotice("");
  }
  async function prepare() {
    if (!q || busy) return;
    setBusy(true); setError(""); setNotice(""); setPreview(null);
    try { setPreview(await previewKey(activityId, q.id, change)); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível calcular o impacto."); }
    finally { setBusy(false); }
  }
  async function apply() {
    if (!q || !preview || !reason.trim() || busy) return;
    setBusy(true); setError("");
    try {
      const result = await applyKey(activityId,q.id,change,preview.fingerprint,reason.trim());
      onRevised(q.id,answer,annulled,result.revision);
      setPreview(null); setReason("");
      setNotice(result.impact.affected + " notas atualizadas; " + result.impact.preserved + " entregas preservadas.");
      try { setHistory(await keyHistory(activityId)); }
      catch { setError("Gabarito salvo. Reabra a atividade para atualizar o histórico."); }
    } catch(e) {
      setPreview(null); setError(e instanceof Error ? e.message : "Não foi possível revisar o gabarito.");
    } finally { setBusy(false); }
  }
  if (!objective.length) return <p>Nenhuma questão objetiva nesta atividade.</p>;
  return <section className="classroom-settings-card stack-sm" aria-label="Revisar gabarito e recorrigir turma">
    <h3>Gabarito e recorreção</h3>
    <p>Altere uma questão por vez. Respostas e notas manuais são preservadas. O gabarito revisado vale para novas rodadas da Arena; a anulação vale somente para atividades individuais.</p>
    <label className="field"><span>Questão objetiva</span><select className="select" value={selected} disabled={busy} onChange={e=>select(e.target.value)}>
      <option value="">Selecione</option>{objective.map(item=><option key={item.id} value={item.id}>{questions.indexOf(item)+1}. {item.statement}</option>)}
    </select></label>
    {q && <>
      <p><strong>{q.statement}</strong></p>
      <small>Gabarito atual: {label(q.answer)}{q.individuallyAnnulled ? " · Anulada" : ""} · Revisão {q.keyRevision ?? 0}</small>
      <fieldset className="stack-sm" disabled={busy}><legend>Resposta correta</legend>
      {(q.type === "TRUE_FALSE" ? [{id:"true",text:"Verdadeiro"},{id:"false",text:"Falso"}] : q.options ?? []).map(option=><label key={option.id}>
        <input type="radio" name={"key-"+q.id} checked={String(answer)===option.id} onChange={()=>{setAnswer(q.type==="TRUE_FALSE"?option.id==="true":option.id);setPreview(null);}}/> {option.text}
      </label>)}</fieldset>
      <label><input type="checkbox" checked={annulled} disabled={busy} onChange={e=>{setAnnulled(e.target.checked);setPreview(null);}}/> Anular para atividades individuais (crédito integral, inclusive sem resposta)</label>
      <button className="button" type="button" disabled={busy || answer==="" || (answer===q.answer && annulled===!!q.individuallyAnnulled)} onClick={()=>void prepare()}>Visualizar impacto</button>
      {preview && <div className="stack-sm" role="region" aria-label="Impacto da recorreção">
        <p>{preview.affected} notas alteradas: {preview.increased} aumentam, {preview.decreased} diminuem. {preview.published} já publicadas.</p>
        <p>{preview.preserved} entregas sem critério automático compatível serão preservadas. Para entregas antigas, use Corrigir objetivas pendentes.</p>
        <label className="field"><span>Justificativa obrigatória</span><textarea className="textarea" maxLength={500} value={reason} disabled={busy} onChange={e=>setReason(e.target.value)}/></label>
        <button type="button" className="button primary" disabled={busy || !reason.trim()} onClick={()=>void apply()}>Salvar gabarito e recorrigir turma</button>
      </div>}
    </>}
    {notice && <p role="status">{notice}</p>}{error && <p role="alert" className="validation-box">{error}</p>}
    <details><summary>Histórico de revisões ({history.length})</summary>
      {history.map(row=><div className="stack-sm" key={row.id}><strong>Questão {questions.findIndex(item=>item.id===row.questionId)+1} · revisão {row.revision}</strong><p>{label(row.previousAnswer)}{row.previousAnnulled?" (anulada)":""} → {label(row.answer)}{row.annulled?" (anulada)":""} · {row.affected} notas alteradas · {row.preserved} preservadas</p><small>{row.reason} · {row.actor} · {new Date(row.createdAt).toLocaleString("pt-BR")}</small>
        <button className="button" type="button" disabled={busy} onClick={async()=>{
          setBusy(true); setError("");
          try { const scores=await scoreHistory(activityId,row.id); setDetails(current=>({...current,[row.id]:scores})); }
          catch(e) { setError(e instanceof Error?e.message:"Falha ao consultar notas."); }
          finally { setBusy(false); }
        }}>Consultar notas alteradas</button>
        {details[row.id]?.map(score=><p key={score.submissionId}>{score.studentName} · tentativa {score.attempt} · {score.previousPoints} → {score.newPoints} pontos nesta questão{score.wasPublished?" · nota já publicada":""}</p>)}
        {details[row.id]?.length===0 && <small>Nenhuma nota alterada.</small>}
      </div>)}
    </details>
  </section>;
}
