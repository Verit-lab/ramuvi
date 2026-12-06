"use client";

import Link from "next/link";
import { FormEvent, useId, useRef, useState } from "react";
import RamuviLockup from "@/components/brand/RamuviLockup";
import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import LegalLinks from "@/components/legal/LegalLinks";
import { loginTeacher, type TeacherSession } from "@/lib/auth-api";
import { BRAND, ENTRY_ROUTES } from "@/lib/brand";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";

type Props = {
  onAuthenticated: (session: TeacherSession) => void;
  /** "dialog": the login expired mid-use; re-authenticate over the open screen. */
  mode?: "page" | "dialog";
};

export default function TeacherLogin({ onAuthenticated, mode = "page" }: Props) {
  // No pre-filled account name: the login screen is public and must not
  // disclose which username the instance uses.
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const passwordId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLElement>(null);
  const usernameRef = useRef<HTMLInputElement>(null);
  const pending = useRef(false);
  useBodyScrollLock(mode === "dialog");
  useModalKeyboard(mode === "dialog", () => {}, dialogRef, usernameRef, 10);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending.current || !username.trim() || !password) return;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      onAuthenticated(await loginTeacher(username.trim(), password));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível autenticar.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  const passwordField = (
    <div className="login-password-field">
      <label htmlFor={passwordId}>Senha</label>
      <div className="login-password-control">
        <input id={passwordId} className="input" type={passwordVisible ? "text" : "password"}
          autoComplete="current-password" disabled={busy} value={password} onChange={(event) => setPassword(event.target.value)} required />
        <button type="button" className="login-password-toggle" aria-label={passwordVisible ? "Ocultar senha" : "Mostrar senha"}
          disabled={busy} onClick={() => setPasswordVisible(value => !value)}>
          <InterfaceSymbol icon={passwordVisible ? "eye-off" : "eye"} size={20} />
        </button>
      </div>
    </div>
  );

  if (mode === "dialog") {
    return (
      <div className="teacher-relogin-backdrop">
        <section ref={dialogRef} tabIndex={-1} className="teacher-login-card" role="dialog" aria-modal="true" aria-labelledby="teacher-relogin-title">
          <h2 id="teacher-relogin-title">Entre de novo para continuar</h2>
          <p>O acesso expirou por tempo sem uso. A tela continua aberta: depois de entrar, repita a última ação.</p>
          <form onSubmit={submit} className="teacher-login-form">
            <label>Usuário<input className="input" ref={usernameRef} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} required /></label>
            {passwordField}
            {error && <div className="api-alert teacher-login-error" role="alert"><strong>Acesso negado.</strong><span>{error}</span></div>}
            <button className="button primary large" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
          </form>
        </section>
      </div>
    );
  }

  return (
    <main className="teacher-login-shell">
      <section className="teacher-login-card" aria-labelledby="teacher-login-title">
        <p className="teacher-login-product">
          <Link href={ENTRY_ROUTES.landing} prefetch={false} className="login-brand-home" aria-label={`Voltar para a ${BRAND.name}`}><RamuviLockup environment="teach" className="login-brand-lockup" /></Link>
        </p>
        <h1 id="teacher-login-title">Acesso do professor</h1>
        <p>Organize turmas, prepare jornadas e conduza sessões da Arena.</p>
        <form onSubmit={submit} className="teacher-login-form">
          <label>Usuário<input className="input" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} autoFocus required /></label>
          {passwordField}
          {error && <div className="api-alert teacher-login-error" role="alert"><strong>Acesso negado.</strong><span>{error}</span></div>}
          <button className="button primary large" type="submit" disabled={busy}>{busy ? "Entrando…" : "Entrar"}</button>
        </form>
        <p className="teacher-login-alt">
          Sou aluno · <Link href={ENTRY_ROUTES.learn} prefetch={false}>Entrar no {BRAND.learn}</Link>
        </p>
      </section>
      <div className="login-footer"><Link href={ENTRY_ROUTES.landing} prefetch={false} className="login-home-link"><InterfaceSymbol icon="home" size={16} /> Página inicial</Link><LegalLinks className="teacher-login-legal" /></div>
    </main>
  );
}
