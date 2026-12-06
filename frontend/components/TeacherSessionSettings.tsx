"use client";

import { useEffect, useRef, useState } from "react";
import {
  fetchTeacherPreferences,
  formatSessionTimeout,
  saveSessionTimeout,
  SESSION_TIMEOUT_OPTIONS,
  type TeacherPreferences,
} from "@/lib/teacher-preferences-api";

/** Lets the teacher choose how long an idle login lasts (applies now and on the next login). */
export default function TeacherSessionSettings() {
  const [preferences, setPreferences] = useState<TeacherPreferences | null>(null);
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [retry, setRetry] = useState(0);
  const [needsVerification, setNeedsVerification] = useState(false);

  useEffect(() => {
    let active = true;
    fetchTeacherPreferences()
      .then((value) => { if (active) { setPreferences(value); setNeedsVerification(false); } })
      .catch((error: unknown) => {
        if (active) setStatus({ tone: "error", text: error instanceof Error ? error.message : "Não foi possível carregar o limite de inatividade." });
      });
    return () => { active = false; };
  }, [retry]);

  async function choose(minutes: number) {
    if (pending.current || !preferences || needsVerification || preferences.sessionTimeoutMinutes === minutes) return;
    pending.current = true;
    setSaving(true);
    setStatus(null);
    try {
      const saved = await saveSessionTimeout(minutes);
      setPreferences(saved);
      setStatus({ tone: "ok", text: `Duração salva: ${formatSessionTimeout(saved.sessionTimeoutMinutes)}. Já vale para este acesso.` });
    } catch {
      setNeedsVerification(true);
      setStatus({ tone: "error", text: "Não foi possível confirmar a alteração. Consulte a preferência atual antes de tentar novamente." });
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  const options = preferences && !SESSION_TIMEOUT_OPTIONS.includes(preferences.sessionTimeoutMinutes as (typeof SESSION_TIMEOUT_OPTIONS)[number])
    ? [...SESSION_TIMEOUT_OPTIONS, preferences.sessionTimeoutMinutes].sort((a, b) => a - b)
    : SESSION_TIMEOUT_OPTIONS;

  return (
    <div className="teacher-session-settings">
      <label className="field" htmlFor="teacher-session-timeout">
        <span>Encerrar o acesso após inatividade</span>
        <select
          id="teacher-session-timeout"
          className="select"
          value={preferences?.sessionTimeoutMinutes ?? ""}
          disabled={!preferences || saving || needsVerification}
          onChange={(event) => { void choose(Number(event.target.value)); }}
        >
          {!preferences && <option value="">{status?.tone === "error" ? "Não foi possível carregar" : "Carregando…"}</option>}
          {options.map((minutes) => (
            <option key={minutes} value={minutes}>
              {formatSessionTimeout(minutes)}
            </option>
          ))}
        </select>
      </label>
      <small className="settings-theme-note">
        A contagem começa na última ação. A preferência vale neste acesso e nos próximos logins da conta. {preferences && `Padrão da instalação: ${formatSessionTimeout(preferences.defaultSessionTimeoutMinutes)}.`}
      </small>
      {saving && <p role="status" className="settings-theme-note">Salvando preferência…</p>}
      {status && (
        <p className={status.tone === "error" ? "api-alert" : "settings-theme-note"} role={status.tone === "error" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
      {status?.tone === "error" && (!preferences || needsVerification) && <button type="button" className="button ghost settings-retry" onClick={() => { setStatus(null); setPreferences(null); setRetry(value => value + 1); }}>Consultar preferência novamente</button>}
    </div>
  );
}
