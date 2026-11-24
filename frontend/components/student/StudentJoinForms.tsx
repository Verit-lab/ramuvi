"use client";

import { useId, useState, type FormEvent } from "react";
import { claimStudentEnrollment, joinLinkTokenFromInput, type ClaimedEnrollment } from "@/lib/student-oidc-api";
import styles from "./student-account.module.css";

/**
 * Paste a classroom join link (or its 32-character code). Only validates the format locally:
 * the classroom is revealed by the authenticated preview, and nothing changes before the
 * student confirms (ADR-0074). The administrative classroom code is refused here.
 */
export function JoinLinkEntryForm({ onToken, submitLabel = "Continuar" }: {
  onToken: (token: string) => void;
  submitLabel?: string;
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const errorId = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const token = joinLinkTokenFromInput(value);
    if (!token) {
      setError("Cole o link completo ou o código de ingresso de 32 caracteres enviado pelo professor.");
      return;
    }
    setError("");
    setValue(""); // the bearer token is not kept in component state after use
    onToken(token);
  }

  return (
    <form onSubmit={submit} className={styles.claimForm}>
      <label htmlFor="classroom-join-link">Link ou código de ingresso da turma</label>
      <input id="classroom-join-link" className={styles.inviteInput} type="text"
        autoComplete="off" autoCapitalize="characters" spellCheck={false}
        placeholder="Cole o link enviado pelo professor"
        aria-describedby={error ? errorId : undefined} aria-invalid={error ? true : undefined}
        value={value} onChange={(event) => setValue(event.target.value)}
        maxLength={200} required />
      {error && <p id={errorId} role="alert" className={styles.error}>{error}</p>}
      <p className={styles.inviteHelp}>O código administrativo da turma não serve para entrar. Use o link de ingresso; você confirma a turma antes de entrar.</p>
      <button type="submit" className={styles.primary} disabled={!value.trim()}>{submitLabel}</button>
    </form>
  );
}

/** Exception path: an invitation issued for ONE enrollment. POST body only; never stored. */
export function IndividualInviteForm({ onClaimed }: { onClaimed: (claimed: ClaimedEnrollment) => Promise<void> | void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const claimed = await claimStudentEnrollment(code.trim());
      setCode(""); // Do not retain the bearer invitation after redemption.
      await onClaimed(claimed);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Não foi possível vincular a matrícula.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className={styles.exception}>
      <summary>Tenho um convite individual do professor</summary>
      <form onSubmit={(event) => { void submit(event); }} className={styles.claimForm}>
        <label htmlFor="enrollment-invite-code">Código individual do convite</label>
        <input id="enrollment-invite-code" className={styles.inviteInput} type="text"
          aria-describedby="enrollment-invite-help"
          autoComplete="off" autoCapitalize="none" spellCheck={false}
          placeholder="Cole o código recebido do professor"
          value={code} onChange={(event) => setCode(event.target.value)}
          maxLength={43} required disabled={busy} />
        <p id="enrollment-invite-help" className={styles.inviteHelp}>Exceção: use somente quando o professor enviar um convite só para você. Ele é diferente do link de ingresso da turma.</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <button type="submit" className={styles.primary}
          disabled={busy || !/^[A-Za-z0-9_-]{43}$/.test(code.trim())}>
          {busy ? "Confirmando..." : "Vincular matrícula"}
        </button>
      </form>
    </details>
  );
}
