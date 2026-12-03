"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchStudentActivityCatalog, type ActivityCatalogPage, type CatalogActivity } from "@/lib/student-activity-catalog-api";
import { useShellStudentCapabilities } from "@/components/study/StudentCapabilitiesContext";
import { StudentAccountSessionUnavailable } from "@/lib/student-oidc-api";
import { StudyApiError } from "@/lib/study-api";
import styles from "@/components/study/study.module.css";

const labels = {NOT_STARTED:"Não iniciada",IN_PROGRESS:"Em andamento",SUBMITTED:"Entregue",UNDER_REVIEW:"Em correção",GRADED:"Corrigida",RETURNED:"Devolvida"};
type State = {kind:"loading"} | {kind:"ready";data:ActivityCatalogPage} | {kind:"error";message:string;accountRequired:boolean};
const dateLabel = (value:string) => new Date(value).toLocaleString("pt-BR",{dateStyle:"short",timeStyle:"short"});

function statusLabel(item:CatalogActivity, serverNow:string) {
  return item.submissionStatus==="IN_PROGRESS" && item.deadlineAt && Date.parse(item.deadlineAt)<=Date.parse(serverNow)
    ? "Prazo individual encerrado" : labels[item.submissionStatus];
}

function Catalog() {
  const [page,setPage]=useState(0);
  const [retry,setRetry]=useState(0);
  const [state,setState]=useState<State>({kind:"loading"});
  useEffect(()=>{
    const controller=new AbortController();
    void fetchStudentActivityCatalog(page,controller.signal).then(data=>{
      if(!controller.signal.aborted)setState({kind:"ready",data});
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
  function load(next:number){
    setState({kind:"loading"});
    if(next===page)setRetry(n=>n+1);else setPage(next);
  }
  return <>
    <p className={styles.lead}>Nesta etapa, você pode consultar as atividades publicadas. A realização fora da Arena ainda não está habilitada.</p>
    {state.kind==="loading" && <p role="status" className={styles.empty}>Carregando atividades…</p>}
    {state.kind==="error" && <div role="alert" className={styles.error}><p>{state.message}</p><div className={styles.journeyRecovery}>
      <button type="button" className={styles.button} onClick={()=>load(page)}>Tentar novamente</button>
      {state.accountRequired && <Link href="/learn?account=1">Verificar minha conta</Link>}
    </div></div>}
    {state.kind==="ready" && <>
      {state.data.items.length===0 && <p role="status" className={styles.empty}>{page===0?"Nenhuma atividade disponível nas suas turmas.":"Nenhuma atividade nesta página."}</p>}
      <div className={styles.list}>
        {state.data.items.map(item=><article key={item.id} className={styles.historyItem}>
          <div className={styles.historyHeading}><div><span className={styles.muted}>{item.classroomName}</span>
            <h2>{item.title}</h2>{item.topic && <p>{item.topic}</p>}</div><span className={styles.journeyStatus}>{statusLabel(item,state.data.serverNow)}</span></div>
          <p>Prazo coletivo: {item.closesAt?<time dateTime={item.closesAt}>{dateLabel(item.closesAt)}</time>:"Sem prazo coletivo"}</p>
          <p>Tempo individual: {item.timeLimitMinutes===null?"Sem limite":`${item.timeLimitMinutes} min`}</p>
          {item.submissionStatus==="IN_PROGRESS" && item.deadlineAt && <p>Prazo da tentativa: <time dateTime={item.deadlineAt}>{dateLabel(item.deadlineAt)}</time></p>}
        </article>)}
      </div>
      <div className={styles.historyPagination} aria-label="Paginação das atividades">
        <button type="button" className={styles.button} disabled={page===0} onClick={()=>load(page-1)}>Anterior</button>
        <span>Página {page+1}</span>
        <button type="button" className={styles.button} disabled={!state.data.hasNext} onClick={()=>load(page+1)}>Próxima</button>
      </div>
      <button type="button" className={styles.sectionLink} onClick={()=>load(page)}>Atualizar atividades</button>
    </>}
  </>;
}

export default function StudentActivitiesPage(){
  const capabilities=useShellStudentCapabilities();
  return <div className={styles.submissionHistory}>
    <Link href="/learn" prefetch={false} className={styles.sectionLink}>Voltar ao início</Link>
    <h1 className={styles.title}>Atividades disponíveis</h1>
    {capabilities?.submissionHistory && <Link href="/learn/submissions" prefetch={false} className={styles.sectionLink}>Minhas entregas</Link>}
    {capabilities===null ? <p role="status" className={styles.empty}>Verificando disponibilidade…</p> :
      capabilities?.asyncActivityCatalog ? <Catalog/> : <div role="status" className={styles.empty}>
        <p>O catálogo de atividades ainda não está disponível para este acesso.</p>
        <Link href="/learn?account=1">Verificar minha conta</Link>
      </div>}
  </div>;
}
