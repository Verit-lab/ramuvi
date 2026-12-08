"use client";

import { useEffect, useRef, useState } from "react";
import { fetchStudentLinkStatus, fetchStudentOidcProviders, startStudentIdentityLink,
  finishStudentIdentityLink, StudentAccountSessionUnavailable, type StudentLinkStatus,
  type StudentOidcProvider, type StudentIdentityOperation, type StudentAccessMethod } from "@/lib/student-oidc-api";
import styles from "@/components/study/study.module.css";

type Props = { owner: string; original: "google" | "microsoft"; removableProviders: StudentAccessMethod["provider"][]; onChanged: () => void; onRevoked: () => void };
const providerLabel = (provider: string | null) => provider === "google" ? "Google" : provider === "microsoft" ? "Microsoft" : "Provedor";

/** Only mounted when the authenticated server advertises canLink. No proof in browser storage. */
export default function StudentIdentityLinkControls({ owner, original, removableProviders, onChanged, onRevoked }: Props) {
  const [ready, setReady] = useState(false);
  const [providers, setProviders] = useState<StudentOidcProvider[]>([]);
  const [intent, setIntent] = useState<StudentLinkStatus | null>(null);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const callbacks = useRef({ onChanged, onRevoked });
  useEffect(() => { callbacks.current = { onChanged, onRevoked }; }, [onChanged, onRevoked]);
  const alive = useRef(false);
  const inFlight = useRef(false);
  useEffect(() => {
    alive.current = true;
    let active = true;
    void Promise.all([fetchStudentLinkStatus(owner), fetchStudentOidcProviders()]).then(([current, choices]) => {
      if (!active) return;
      setIntent(current); setProviders(choices); setReady(true);
      const result = new URLSearchParams(window.location.search).get("link");
      if (result === "error") setMessage("Não foi possível comprovar as duas identidades. Nenhuma vinculação foi realizada.");
      else if (result === "cancelled") setMessage("Vinculação cancelada.");
      else if (result === "confirm" && current?.phase !== "CONFIRM") setMessage("A vinculação expirou ou não está mais disponível.");
    }).catch(error => {
      if (!active) return;
      if (error instanceof StudentAccountSessionUnavailable) callbacks.current.onRevoked();
      else { setFailed(true); setReady(true); }
    });
    return () => { active = false; alive.current = false; };
  }, [owner, retry]);

  async function start(provider: StudentOidcProvider["id"], operation: StudentIdentityOperation = "LINK") {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      const url = await startStudentIdentityLink(owner, provider, original, operation);
      if (alive.current) window.location.assign(url);
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof StudentAccountSessionUnavailable) callbacks.current.onRevoked();
      else setMessage("Não foi possível iniciar a vinculação. Nenhuma conta foi alterada.");
      inFlight.current = false; setBusy(false);
    }
  }

  async function finish(action: "confirm" | "cancel") {
    if (!intent || inFlight.current) return;
    inFlight.current = true; setBusy(true); setMessage("");
    try {
      await finishStudentIdentityLink(action, intent.intentId);
      if (!alive.current) return;
      setIntent(null);
      setMessage(action === "confirm" ? (intent.operation === "REMOVE" ? "Forma de acesso revogada. Sua conta atual permanece ativa." : "Forma de acesso vinculada à sua conta.") : "Vinculação cancelada.");
      window.history.replaceState(window.history.state, "", "/learn/conta");
      callbacks.current.onChanged();
    } catch (error) {
      if (!alive.current) return;
      if (error instanceof StudentAccountSessionUnavailable) callbacks.current.onRevoked();
      else { setIntent(null); setMessage("Não foi possível concluir a operação. Atualize a página para conferir o estado antes de tentar novamente."); }
    } finally { inFlight.current = false; if (alive.current) setBusy(false); }
  }

  if (!ready) return <p role="status">Verificando opções de vinculação…</p>;
  if (failed) return <div role="alert"><p>Não foi possível verificar a vinculação.</p>
    <button type="button" className={styles.academicSecondary} onClick={() => { setFailed(false); setReady(false); setRetry(v => v + 1); }}>Tentar novamente</button></div>;
  return <div data-testid="identity-link-controls">
    <h3 className={styles.accountSubheading}>Vincular outra forma de acesso</h3>
    <p>Confirme sua conta atual e autentique a outra conta. Seus registros acadêmicos permanecem na mesma conta Ramuvi.</p>
    {message && <p role="status">{message}</p>}
    {intent ? <div>
      {intent.phase === "CONFIRM" ? <>
        <p>Você está prestes a {intent.operation === "REMOVE" ? "revogar" : "vincular"} a identidade {providerLabel(intent.targetProvider)}{intent.targetName ? <>: <strong>{intent.targetName}</strong></> : " autenticada no provedor"}. Confirme apenas se esta conta é sua.</p>
        <button type="button" className={styles.button} disabled={busy} onClick={() => { void finish("confirm"); }}>{intent.operation === "REMOVE" ? "Confirmar remoção" : "Confirmar vinculação"}</button>
      </> : <p>Há uma vinculação em andamento. Cancele para iniciar outra.</p>}
      <button type="button" className={styles.academicSecondary} disabled={busy} onClick={() => { void finish("cancel"); }}>Cancelar vinculação</button>
    </div> : providers.map(provider => <button key={provider.id} type="button" className={styles.academicSecondary}
      disabled={busy} onClick={() => { void start(provider.id); }}>Vincular com {providerLabel(provider.id)}</button>)}
    {!intent && removableProviders.length > 0 && <div>
      <h3 className={styles.accountSubheading}>Remover outra forma de acesso</h3>
      <p>Você precisa comprovar as duas identidades. A credencial em uso permanece ativa. A revogada não poderá ser vinculada novamente por este fluxo.</p>
      {providers.filter(provider => removableProviders.includes(provider.id)).map(provider => <button key={provider.id} type="button" className={styles.academicSecondary}
        disabled={busy} onClick={() => { void start(provider.id, "REMOVE"); }}>Remover acesso com {providerLabel(provider.id)}</button>)}
    </div>}
  </div>;
}
