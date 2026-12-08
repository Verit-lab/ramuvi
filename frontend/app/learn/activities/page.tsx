"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ActivityRunner } from "@/components/StudentActivitiesPanel";
import { accountActivityRunnerClient } from "@/lib/account-activity-runner-client";
import { fetchStudentActivityCatalog, type ActivityCatalogPage, type CatalogActivity } from "@/lib/student-activity-catalog-api";
import { useShellStudentCapabilities } from "@/components/study/StudentCapabilitiesContext";
import { StudentAccountSessionUnavailable } from "@/lib/student-oidc-api";
import { StudyApiError } from "@/lib/study-api";
import styles from "@/components/study/study.module.css";
import AcademicWorkNavigation, { AcademicWorkPagination } from "@/components/study/AcademicWorkNavigation";

const labels = {NOT_STARTED:"Não iniciada",IN_PROGRESS:"Em andamento",SUBMITTED:"Entregue",UNDER_REVIEW:"Em correção",GRADED:"Corrigida",RETURNED:"Devolvida"};
type State = {kind:"loading"} | {kind:"ready";data:ActivityCatalogPage & {accountId:string}} | {kind:"error";message:string;accountRequired:boolean};
const dateLabel = (value:string) => new Date(value).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

function statusLabel(item:CatalogActivity, serverNow:number) {
  return item.submissionStatus==="IN_PROGRESS" && item.deadlineAt && Date.parse(item.deadlineAt)<=serverNow
    ? "Prazo individual encerrado" : labels[item.submissionStatus];
}

/** Opening never starts an attempt: a new one still needs the runner's own start button. */
function actionLabel(item:CatalogActivity, serverNow:number) {
  if(item.submissionStatus==="NOT_STARTED") return "Abrir atividade";
  const expired=!!item.deadlineAt && Date.parse(item.deadlineAt)<=serverNow;
  return item.submissionStatus==="IN_PROGRESS" && !expired ? "Continuar" : "Visualizar";
}

function Catalog() {
  const [page,setPage]=useState(0);
  const [retry,setRetry]=useState(0);
  const [state,setState]=useState<State>({kind:"loading"});
  const [serverNow,setServerNow]=useState(0);
  const clockAnchor=useRef<{server:number;received:number}|null>(null);
  const [selected,setSelected]=useState<{item:CatalogActivity;accountId:string}|null>(null);
  const client=useMemo(()=>selected?accountActivityRunnerClient(selected.item.id,selected.accountId):null,[selected]);
  useEffect(()=>{
    const controller=new AbortController();
    void fetchStudentActivityCatalog(page,controller.signal).then(data=>{
      if (!controller.signal.aborted) {
        const server=Date.parse(data.serverNow);
        clockAnchor.current=Number.isFinite(server)?{server,received:performance.now()}:null;
        setServerNow(server);
        setState({kind:"ready",data});
      }
    }).catch(error=>{
      if(controller.signal.aborted)return;
      const accountRequired=error instanceof StudentAccountSessionUnavailable ||
        (error instanceof StudyApiError && [401,403].includes(error.status));
      setState({kind:"error",accountRequired,message:accountRequired?"Verifique o acesso da sua conta.":
        error instanceof StudyApiError && error.status===404?"O catálogo ainda não está disponível.":
          "Não foi possível consultar suas atividades. Tente novamente."});
    });
    return ()=>controller.abort();
  },[page,retry]);
  useEffect(()=>{
    if(state.kind!=="ready")return;
    const tick=()=>{
      const anchor=clockAnchor.current;
      if(anchor) setServerNow(anchor.server+Math.max(0,performance.now()-anchor.received));
    };
    const interval=window.setInterval(tick,1000);
    document.addEventListener("visibilitychange",tick);
    return ()=>{window.clearInterval(interval);document.removeEventListener("visibilitychange",tick);};
  },[state]);
  function load(next:number){
    setState({kind:"loading"});
    if(next===page)setRetry(n=>n+1);else setPage(next);
  }
  // The runner and its opener unmount on exit; focus returns to this activity's catalog entry.
  const returnFocusId=useRef<string|null>(null);
  function backToCatalog(){ returnFocusId.current=selected?.item.id??null; setSelected(null); load(page); }
  if(selected && client) return <ActivityRunner key={selected.accountId+":"+selected.item.id} client={client} classroomName={selected.item.classroomName} account={{onClose:backToCatalog,backClassName:styles.sectionLink}}/>;
  return <>
    <div className={styles.academicToolbar}>
      <p className={styles.lead}>A tentativa só começa quando você escolher iniciar.</p>
      <button type="button" className={styles.academicSecondary} disabled={state.kind==="loading"} onClick={()=>load(page)}>Atualizar atividades</button>
    </div>
    {state.kind==="loading" && <p role="status" className={styles.empty}>Carregando atividades…</p>}
    {state.kind==="error" && <div role="alert" className={styles.error}><p>{state.message}</p><div className={styles.journeyRecovery}>
      <button type="button" className={styles.button} onClick={()=>load(page)}>Tentar novamente</button>
      {state.accountRequired && <Link prefetch={false} href="/learn?account=1">Verificar minha conta</Link>}
    </div></div>}
    {state.kind==="ready" && <>
      {state.data.items.length===0 && <p role="status" className={styles.empty}>{page===0?"Nenhuma atividade disponível nas suas turmas.":"Nenhuma atividade nesta página."}</p>}
      <div className={styles.list}>
        {state.data.items.map(item=><article key={item.id} className={styles.historyItem}>
          <div className={styles.historyHeading}><div><span className={styles.academicClassroom}>{item.classroomName}</span>
            <h2>{item.title}</h2>{item.topic && <p className={styles.academicTopic}>{item.topic}</p>}</div>
            <span className={styles.academicStatus} data-status={statusLabel(item,serverNow)==="Prazo individual encerrado"?"EXPIRED":item.submissionStatus}>{statusLabel(item,serverNow)}</span></div>
          <div className={styles.academicItemBody}>
            <dl className={styles.academicMetadata}>
              <div><dt>Prazo coletivo</dt><dd>{item.closesAt?<time dateTime={item.closesAt}>{dateLabel(item.closesAt)}</time>:"Sem prazo coletivo"}</dd></div>
              <div><dt>Tempo individual</dt><dd>{item.timeLimitMinutes===null?"Sem limite":`${item.timeLimitMinutes} min`}</dd></div>
              {item.submissionStatus==="IN_PROGRESS" && item.deadlineAt && <div><dt>Prazo da tentativa</dt><dd><time dateTime={item.deadlineAt}>{dateLabel(item.deadlineAt)}</time></dd></div>}
            </dl>
            <button type="button" ref={element=>{if(element && returnFocusId.current===item.id){returnFocusId.current=null;element.focus();}}} className={item.submissionStatus==="NOT_STARTED" || actionLabel(item,serverNow)==="Continuar"?styles.academicPrimary:styles.academicSecondary} onClick={()=>setSelected({item,accountId:state.data.accountId})}>{actionLabel(item,serverNow)}</button>
          </div>
        </article>)}
      </div>
      <AcademicWorkPagination page={page} hasNext={state.data.hasNext} onLoad={load} label="Paginação das atividades"/>
    </>}
  </>;
}

export default function StudentActivitiesPage(){
  const capabilities=useShellStudentCapabilities();
  return <div className={styles.submissionHistory}>
    <Link href="/learn" prefetch={false} className={styles.sectionLink}>Voltar ao início</Link>
    <h1 className={styles.title}>Atividades disponíveis</h1>
    <AcademicWorkNavigation current="activities"/>
    {capabilities?.submissionHistory && !capabilities.asyncActivityCatalog && <Link href="/learn/submissions" prefetch={false} className={styles.sectionLink}>Minhas entregas</Link>}
    {capabilities===null ? <p role="status" className={styles.empty}>Verificando disponibilidade…</p> :
      capabilities?.asyncActivityCatalog ? <Catalog/> : <div role="status" className={styles.empty}>
        <p>O catálogo de atividades ainda não está disponível para este acesso.</p>
        <Link prefetch={false} href="/learn?account=1">Verificar minha conta</Link>
      </div>}
  </div>;
}
