"use client";

import { useEffect, useState } from "react";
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

  useEffect(() => {
    let active = true;
    fetchTeacherPreferences()
      .then((value) => { if (active) setPreferences(value); })
      .catch((error: unknown) => {
        if (active) setStatus({ tone: "error", text: error instanceof Error ? error.message : "Não foi possível carregar a duração da sessão." });
      });
    return () => { active = false; };
  }, []);

  async function choose(minutes: number) {
    setSaving(true);
    setStatus(null);
    try {
      setPreferences(await saveSessionTimeout(minutes));
      setStatus({ tone: "ok", text: `Duração salva: ${formatSessionTimeout(minutes)}. Já vale para este acesso.` });
    } catch (error) {
      setStatus({ tone: "error", text: error instanceof Error ? error.message : "Não foi possível salvar a duração da sessão." });
    } finally {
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
          disabled={!preferences || saving}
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
        A contagem começa na última ação. A preferência vale em todos os dispositivos da conta. {preferences && `Padrão da instalação: ${formatSessionTimeout(preferences.defaultSessionTimeoutMinutes)}.`}
      </small>
      {status && (
        <p className={status.tone === "error" ? "api-alert" : "settings-theme-note"} role={status.tone === "error" ? "alert" : "status"}>
          {status.text}
        </p>
      )}
    </div>
  );
}
