import { useEffect, useRef, useState } from "react";
import { availabilityInstant, fetchAvailability, publishAvailability, revokeAvailability, type ActivityAvailability } from "@/lib/activity-availability-api";
import { errorMessage } from "./format";

const labels = {DRAFT:"Não publicada",SCHEDULED:"Agendada",AVAILABLE:"Janela aberta",CLOSED:"Encerrada",REVOKED:"Retirada"};
const dateLabel = (v: string | null, fallback: string) => v ? new Date(v).toLocaleString("pt-BR") : fallback;

export default function ActivityAvailabilityPanel({activityId, dirty, onBusyChange}: {activityId:string;dirty:boolean;onBusyChange?:(busy:boolean)=>void}) {
  const [value,setValue]=useState<ActivityAvailability|null>(null);
  const [error,setError]=useState("");
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [opens,setOpens]=useState("");
  const [closes,setCloses]=useState("");
  const [revision,setRevision]=useState(0);
  const active=useRef<AbortController|null>(null);
  const inFlight=useRef(false);

  useEffect(()=>{
    const controller=new AbortController();
    active.current=controller;
    void fetchAvailability(activityId,controller.signal).then(data=>{
      if(!controller.signal.aborted){setValue(data);setError("");}
    }).catch(e=>{
      if(!controller.signal.aborted){setValue(null);setError(errorMessage(e));}
    }).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[activityId,revision]);

  function refresh(){
    setValue(null);setError("");setLoading(true);setRevision(v=>v+1);
  }

  async function change(revoke: boolean){
    if(inFlight.current || !value) return;
    if(!revoke && (dirty || !value.canPublish)) return;
    if(revoke && (value.version===null || value.state==="REVOKED")) return;
    let opensAt:string|null=null, closesAt:string|null=null;
    if(!revoke){
      try{
        opensAt=availabilityInstant(opens);closesAt=availabilityInstant(closes);
        if(opensAt && closesAt && opensAt>=closesAt) throw new Error("A abertura deve anteceder o encerramento.");
      }catch(e){setError(errorMessage(e));return;}
    }
    if(!window.confirm(revoke ? "Retirar a disponibilização? Esta operação não apaga entregas e não permite republicar nesta versão." :
      "Publicar esta janela para a atividade salva? Com o acesso por conta habilitado, os alunos poderão iniciar tentativas durante a janela.")) return;
    const controller=new AbortController();
    active.current?.abort();
    active.current=controller;
    inFlight.current=true;setBusy(true);onBusyChange?.(true);setError("");
    try{
      const data = revoke
        ? await revokeAvailability(activityId,value.version!,controller.signal)
        : await publishAvailability(activityId,opensAt,closesAt,controller.signal);
      if(!controller.signal.aborted)setValue(data);
    }catch(e){
      if(!controller.signal.aborted){setError(errorMessage(e));setValue(null);}
    }finally{
      inFlight.current=false;
      if(!controller.signal.aborted){setBusy(false);onBusyChange?.(false);}
    }
  }
  // Cancel a command response on navigation (server may already have committed).
  useEffect(()=>()=>active.current?.abort(),[]);
  return <fieldset className="activity-order-settings activity-availability-panel">
    <legend>Disponibilização assíncrona</legend>
    <small>Define quando alunos com conta vinculada podem realizar a atividade fora da Arena, se esse acesso estiver habilitado. Esta publicação é independente de salvar a atividade.</small>
    {loading && <p role="status">Consultando disponibilidade…</p>}
    {error && <p role="alert">{error}</p>}
    {!loading && !busy && !value && <button type="button" className="button" onClick={refresh}>Consultar novamente</button>}
    {value && <>
      <p role="status"><strong>{labels[value.state]}</strong></p>
      {value.state==="DRAFT" ? <>
        {dirty && <small>Salve as alterações da atividade antes de publicar.</small>}
        {!value.canPublish && <small>É necessário salvar uma atividade interna com questões em uma turma ativa e com estudos habilitados.</small>}
        <div className="activity-availability-dates">
          <label>Abertura (opcional)<input className="input" type="datetime-local" value={opens} onChange={e=>setOpens(e.target.value)} disabled={busy || dirty || !value.canPublish}/></label>
          <label>Encerramento (opcional)<input className="input" type="datetime-local" value={closes} onChange={e=>setCloses(e.target.value)} disabled={busy || dirty || !value.canPublish}/></label>
        </div>
        <small>Fuso do dispositivo: {Intl.DateTimeFormat().resolvedOptions().timeZone}. Sem abertura: imediata. Sem encerramento: sem prazo coletivo.</small>
        <button type="button" className="button" disabled={busy||dirty||!value.canPublish} onClick={()=>void change(false)}>Publicar janela</button>
      </> : <>
        <small>Abertura: {dateLabel(value.opensAt,"Imediata na publicação")}</small>
        <small>Encerramento: {dateLabel(value.closesAt,"Sem prazo coletivo")}</small>
        <small>Publicada em: {dateLabel(value.publishedAt,"—")}</small>
        {value.revokedAt && <small>Retirada em: {dateLabel(value.revokedAt,"—")}</small>}
        {value.state!=="REVOKED" && <button type="button" className="button" disabled={busy} onClick={()=>void change(true)}>Retirar janela</button>}
      </>}
      <button type="button" className="button ghost" disabled={busy} onClick={refresh}>Atualizar disponibilidade</button>
    </>}
  </fieldset>;
}
