"use client";

import { InterfaceSymbol } from "@/components/ui/InterfaceSymbol";
import RamuviMark from "@/components/brand/RamuviMark";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  cancelTimer,
  createTimer,
  extendTimer,
  finishTimer,
  pauseTimer,
  resumeTimer,
  startTimer,
  type SessionTimer,
  type TimerState,
} from "@/lib/timer-api";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { useModalKeyboard } from "@/lib/use-modal-keyboard";
import {
  effectiveTimerStatus,
  formatTimer,
  splitTimerDuration,
  TIMER_PRESETS,
  timerDurationFromParts,
  timerRemainingSeconds,
  timerStatusLabel,
} from "@/lib/timer-clock";
import type { Notify } from "@/components/ui";

type Props = {
  sessionId: string;
  state: TimerState;
  onStateChange: (state: TimerState) => void;
  notify: Notify;
  syncStatus: "loading" | "ready" | "error";
  refreshTimer: () => Promise<void>;
  canRetry: boolean;
  onBusyChange: (busy:boolean) => void;
  sound: { enabled: boolean; toggle: () => void; unlock: (arm?: boolean) => void };
};

type DurationPart = "hours" | "minutes" | "seconds";

function message(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação do Timer.";
}

export default function TimerPanel({ sessionId, state, onStateChange, notify, sound, syncStatus, refreshTimer, canRetry, onBusyChange }: Props) {
  const [title, setTitle] = useState("Atividade cronometrada");
  const [instructions, setInstructions] = useState("");
  const [durationSeconds, setDurationSeconds] = useState(600);
  const [busy, setBusy] = useState(false);
  const [commandError, setCommandError] = useState("");
  const commandPending = useRef(false);
  const blocked = busy || syncStatus !== "ready";
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [focusOpen, setFocusOpen] = useState(false);
  // Automatically compact finished timers; the professor can expand the preview.
  // Running/paused timers stay expanded by default, without changing timer state.
  const [previewChoice, setPreviewChoice] = useState<{ timerId: string; collapsed: boolean } | null>(null);
  const focusDialogRef = useRef<HTMLDivElement>(null);
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const [openFocusOnStart, setOpenFocusOnStart] = useState(true);
  const [alerts, setAlerts] = useState({ five: true, one: true, end: true });
  const previousSample = useRef<{id: string; remaining: number} | null>(null);

  const timer = state.timer;
  const remaining = useMemo(
    () => timerRemainingSeconds(state, nowMs),
    [state, nowMs],
  );
  const effectiveStatus = timer
    ? effectiveTimerStatus(timer, remaining)
    : undefined;
  const previewCollapsed = previewChoice !== null && previewChoice.timerId === timer?.id
    ? previewChoice.collapsed
    : (effectiveStatus === "FINISHED" || effectiveStatus === "CANCELLED");
  const durationParts = useMemo(
    () => splitTimerDuration(durationSeconds),
    [durationSeconds],
  );
  const progress = timer?.durationSeconds
    ? Math.max(0, Math.min(100, (remaining / timer.durationSeconds) * 100))
    : 0;

  // Sample the clock while the drawer is mounted, including before starting a
  // timer, so a new RUNNING state never inherits a long-stale timestamp.
  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, []);

  const focusVisible = focusOpen && Boolean(timer);
  useBodyScrollLock(focusVisible);
  useModalKeyboard(focusVisible, () => setFocusOpen(false), focusDialogRef, minimizeRef);

  const timerId = timer?.id;
  const timerStatus = timer?.status;
  const timerDuration = timer?.durationSeconds ?? 0;
  useEffect(() => {
    if (!timerId) { previousSample.current = null; return; }
    const previous = previousSample.current?.id === timerId ? previousSample.current.remaining : null;
    if (timerStatus === "RUNNING" && previous !== null) {
      if (alerts.five && timerDuration > 300 && previous > 300 && remaining <= 300) {
        notify("Timer: faltam 5 minutos.");
      }
      if (alerts.one && timerDuration > 60 && previous > 60 && remaining <= 60) {
        notify("Timer: falta 1 minuto.");
      }
      if (alerts.end && previous > 0 && remaining <= 0) {
        notify("Timer encerrado.");
      }
    }
    previousSample.current = { id: timerId, remaining };
  }, [alerts.end, alerts.five, alerts.one, notify, remaining, timerDuration, timerId, timerStatus]);

  async function execute(
    action: () => Promise<SessionTimer>,
    options: { openFocus?: boolean; closeFocus?: boolean } = {},
  ) {
    if (blocked || commandPending.current) return;
    commandPending.current = true;
    sound.unlock(true);
    setCommandError("");
    setBusy(true); onBusyChange(true);
    try {
      const next = await action();
      onStateChange({ timer: next });
      if (options.openFocus) setFocusOpen(true);
      if (options.closeFocus) setFocusOpen(false);
    } catch (error) {
      setCommandError(message(error));
      await refreshTimer();
    } finally {
      commandPending.current = false;
      setBusy(false); onBusyChange(false);
    }
  }

  async function prepareTimer() {
    if (blocked || commandPending.current || durationSeconds < 1) return;
    commandPending.current = true;
    setCommandError("");
    setBusy(true); onBusyChange(true);
    try {
      const created = await createTimer(sessionId, {
        title: title.trim() || "Atividade cronometrada",
        instructions: instructions.trim() || undefined,
        durationSeconds,
      });
      onStateChange({ timer: created });
      setNowMs(Date.now());
      notify(`Timer de ${formatTimer(durationSeconds)} preparado.`);
    } catch (error) {
      setCommandError(message(error));
      await refreshTimer();
    } finally {
      commandPending.current = false;
      setBusy(false); onBusyChange(false);
    }
  }

  async function createAndStartTimer() {
    if (blocked || commandPending.current || durationSeconds < 1) return;
    commandPending.current = true;
    sound.unlock(true);
    setCommandError("");
    setBusy(true); onBusyChange(true);
    try {
      const created = await createTimer(sessionId, {
        title: title.trim() || "Atividade cronometrada",
        instructions: instructions.trim() || undefined,
        durationSeconds,
      });
      // Creation is already committed even if the next command fails.
      onStateChange({ timer: created });
      const running = await startTimer(sessionId, created.id);
      onStateChange({ timer: running });
      setNowMs(Date.now());
      if (openFocusOnStart) setFocusOpen(true);
    } catch (error) {
      setCommandError(message(error));
      await refreshTimer();
    } finally {
      commandPending.current = false;
      setBusy(false); onBusyChange(false);
    }
  }

  function choosePreset(seconds: number) {
    setDurationSeconds(seconds);
  }

  function updateDurationPart(part: DurationPart, value: number) {
    setDurationSeconds(
      timerDurationFromParts({
        ...durationParts,
        [part]: Number.isFinite(value) ? value : 0,
      }),
    );
  }

  function soundControl() {
    return <button type="button" className="button ghost timer-sound-toggle" aria-pressed={sound.enabled}
      aria-label="Som do temporizador" title={sound.enabled ? "Desativar som" : "Ativar som"} onClick={sound.toggle}>
      <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 9h4l5-4v14l-5-4H3z"/>
        {sound.enabled ? <><path d="M16 8a6 6 0 0 1 0 8"/><path d="M19 5a10 10 0 0 1 0 14"/></> : <path d="m16 9 5 6m0-6-5 6"/>}
      </svg>
      <span>{sound.enabled ? "Som ativo" : "Sem som"}</span>
    </button>;
  }

  function renderTimerControls(inFocus = false) {
    if (!timer) return null;

    return (
      <div className={inFocus ? "timer-focus-controls" : "timer-action-row"}>
        {timer.status === "READY" && (
          <button
            className="button primary"
            disabled={blocked}
            onClick={() =>
              void execute(() => startTimer(sessionId, timer.id), {
                openFocus: openFocusOnStart,
              })
            }
          >
            <InterfaceSymbol icon="play" size={18} /> Iniciar
          </button>
        )}

        {timer.status === "RUNNING" && remaining > 0 && (
          <button
            className="button"
            disabled={blocked}
            onClick={() => void execute(() => pauseTimer(sessionId, timer.id))}
          >
            <InterfaceSymbol icon="pause" size={18} /> Pausar
          </button>
        )}

        {timer.status === "PAUSED" && (
          <button
            className="button primary"
            disabled={blocked}
            onClick={() => void execute(() => resumeTimer(sessionId, timer.id))}
          >
            <InterfaceSymbol icon="play" size={18} /> Retomar
          </button>
        )}

        {(timer.status === "RUNNING" || timer.status === "PAUSED") && remaining > 0 && (
          <>
            <button
              className="button ghost"
              disabled={blocked}
              onClick={() => void execute(() => extendTimer(sessionId, timer.id, 30))}
            >
              +30 s
            </button>
            <button
              className="button ghost"
              disabled={blocked}
              onClick={() => void execute(() => extendTimer(sessionId, timer.id, 60))}
            >
              +1 min
            </button>
            <button
              className="button ghost"
              disabled={blocked}
              onClick={() => void execute(() => extendTimer(sessionId, timer.id, 300))}
            >
              +5 min
            </button>
            <button
              className="button danger-outline"
              disabled={blocked}
              onClick={() =>
                void execute(() => finishTimer(sessionId, timer.id), {
                  closeFocus: inFocus,
                })
              }
            >
              <InterfaceSymbol icon="stop" size={18} /> Finalizar
            </button>
          </>
        )}

        {(timer.status === "READY" || timer.status === "PAUSED") && !inFocus && (
          <button
            className="button danger-outline"
            disabled={blocked}
            onClick={() => void execute(() => cancelTimer(sessionId, timer.id))}
          >
            Cancelar
          </button>
        )}

        {inFocus && (effectiveStatus === "FINISHED" || effectiveStatus === "CANCELLED") && (
          <button className="button primary" onClick={() => setFocusOpen(false)}>
            Fechar
          </button>
        )}
      </div>
    );
  }

  const showCreate =
    syncStatus === "ready" && (!timer ||
    effectiveStatus === "FINISHED" ||
    effectiveStatus === "CANCELLED");

  return (
    <div className="stack-lg arena-tab-content timer-workspace">
      {commandError && <div role="alert" className="arena-sync-notice"><p>Operação não confirmada: {commandError}</p></div>}
      {syncStatus === "loading" && <p role="status">Consultando temporizador...</p>}
      {syncStatus === "error" && <div role="alert" className="arena-sync-notice"><p>Não foi possível confirmar o temporizador. Sincronize antes de alterar o estado.</p><button type="button" className="button" disabled={busy || !canRetry} onClick={() => void refreshTimer()}>Sincronizar Timer</button></div>}
      {timer && (
        <section className="timer-active-card">
          <div className="timer-active-toolbar">
            <div>
              <span className="eyebrow accent">CONTROLE DE TEMPO</span>
              <strong>{timer.title}</strong>
              {previewCollapsed && (
                <small className="timer-compact-status">
                  {effectiveStatus ? timerStatusLabel(effectiveStatus) : "Pronto"} · {formatTimer(remaining)}
                </small>
              )}
            </div>
            <div className="timer-active-toolbar-actions">
              {soundControl()}
              <button
                type="button"
                className="button ghost timer-preview-toggle"
                aria-expanded={!previewCollapsed}
                aria-controls="timer-active-preview"
                onClick={() => setPreviewChoice({ timerId: timer.id, collapsed: !previewCollapsed })}
              >
                {previewCollapsed ? "Expandir prévia" : "Recolher prévia"}
              </button>
              <button
                type="button"
                className="button ghost timer-focus-launch"
                onClick={() => setFocusOpen(true)}
              >
                ⛶ Tela cheia
              </button>
            </div>
          </div>

          <div id="timer-active-preview" hidden={previewCollapsed}>
          <div className="timer-active-display">
            <span className="live-pill">
              <span />
              {effectiveStatus ? timerStatusLabel(effectiveStatus) : "Pronto"}
            </span>
            <strong aria-label={`Tempo restante ${formatTimer(remaining)}`}>
              {formatTimer(remaining)}
            </strong>
            {timer.instructions && <p>{timer.instructions}</p>}
          </div>

          <div className="timer-progress" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </div>
          </div>

          {renderTimerControls()}
        </section>
      )}

      {showCreate && (
        <section className="timer-setup-card">
          <div className="timer-config-card">
            <section className="timer-config-section timer-config-time" aria-labelledby="timer-config-time-title">
              <div className="timer-config-section-heading">
                <div>
                  <h4 id="timer-config-time-title">Tempo da atividade</h4>
                </div>
                <div className="timer-selected-duration" aria-label={`Duração selecionada ${formatTimer(durationSeconds)}`}>
                  <small>DURAÇÃO</small>
                  <strong>{formatTimer(durationSeconds)}</strong>
                </div>
              </div>

              <div className="timer-duration-editor" aria-label="Duração do temporizador">
                <DurationSegment
                  label="Horas"
                  value={durationParts.hours}
                  max={24}
                  onChange={(value) => updateDurationPart("hours", value)}
                  onDecrease={() => updateDurationPart("hours", durationParts.hours - 1)}
                  onIncrease={() => updateDurationPart("hours", durationParts.hours + 1)}
                />
                <span className="timer-duration-colon">:</span>
                <DurationSegment
                  label="Minutos"
                  value={durationParts.minutes}
                  max={59}
                  onChange={(value) => updateDurationPart("minutes", value)}
                  onDecrease={() => updateDurationPart("minutes", durationParts.minutes - 1)}
                  onIncrease={() => updateDurationPart("minutes", durationParts.minutes + 1)}
                />
                <span className="timer-duration-colon">:</span>
                <DurationSegment
                  label="Segundos"
                  value={durationParts.seconds}
                  max={59}
                  onChange={(value) => updateDurationPart("seconds", value)}
                  onDecrease={() => updateDurationPart("seconds", durationParts.seconds - 1)}
                  onIncrease={() => updateDurationPart("seconds", durationParts.seconds + 1)}
                />
              </div>

              <div className="timer-preset-chips" aria-label="Atalhos de duração">
                {TIMER_PRESETS.map((preset) => (
                  <button
                    key={preset.seconds}
                    type="button"
                    className={durationSeconds === preset.seconds ? "active" : ""}
                    onClick={() => choosePreset(preset.seconds)}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="timer-config-section" aria-labelledby="timer-config-content-title">
              <div className="timer-config-section-heading">
                <div>
                  <h4 id="timer-config-content-title">Conteúdo</h4>
                </div>
              </div>

              <div className="timer-config-fields">
                <label className="field timer-field-block">
                  <span>Título</span>
                  <input
                    className="input"
                    value={title}
                    maxLength={160}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="Ex.: Pesquisa OSI × TCP/IP"
                  />
                </label>

                <label className="field timer-field-block">
                  <span>Instruções <em>(opcional)</em></span>
                  <textarea
                    className="textarea"
                    value={instructions}
                    maxLength={500}
                    rows={2}
                    onChange={(event) => setInstructions(event.target.value)}
                    placeholder="Ex.: Pesquisem e preparem uma síntese para apresentação."
                  />
                  <small className="timer-field-count">{instructions.length}/500</small>
                </label>
              </div>
            </section>

            <section className="timer-config-section timer-config-preferences" aria-labelledby="timer-config-display-title">
              <div className="timer-config-preference-group">
                <div className="timer-config-section-heading">
                  <div>
                    <h4 id="timer-config-display-title">Exibição</h4>
                  </div>
                </div>
                <label className="timer-option-row timer-display-block">
                  <input
                    type="checkbox"
                    checked={openFocusOnStart}
                    onChange={(event) => setOpenFocusOnStart(event.target.checked)}
                  />
                  <div>
                    <strong>Abrir em tela cheia ao iniciar</strong>
                  </div>
                </label>
              </div>

              <div className="timer-config-preference-group">
                <div className="timer-config-section-heading">
                  <div>
                    <h4>Alertas locais</h4>
                    {soundControl()}
                  </div>
                </div>
                <div className="timer-alert-options">
                  <label className="timer-option-row">
                    <input
                      type="checkbox"
                      checked={alerts.five}
                      onChange={(event) =>
                        setAlerts((current) => ({ ...current, five: event.target.checked }))
                      }
                    />
                    <span>5 minutos</span>
                  </label>
                  <label className="timer-option-row">
                    <input
                      type="checkbox"
                      checked={alerts.one}
                      onChange={(event) =>
                        setAlerts((current) => ({ ...current, one: event.target.checked }))
                      }
                    />
                    <span>1 minuto</span>
                  </label>
                  <label className="timer-option-row">
                    <input
                      type="checkbox"
                      checked={alerts.end}
                      onChange={(event) =>
                        setAlerts((current) => ({ ...current, end: event.target.checked }))
                      }
                    />
                    <span>Ao encerrar</span>
                  </label>
                </div>
              </div>
            </section>
          </div>

          <div className="timer-setup-actions timer-actions-block">
            <div className="timer-action-buttons">
              <button
                className="button ghost"
                disabled={blocked || durationSeconds < 1}
                onClick={() => void prepareTimer()}
              >
                Apenas preparar
              </button>
              <button
                className="button primary large"
                disabled={blocked || durationSeconds < 1}
                onClick={() => void createAndStartTimer()}
              >
                {busy ? "Iniciando..." : "Iniciar agora"}
              </button>
            </div>
          </div>
        </section>
      )}

      {focusOpen && timer && (
        <div
          ref={focusDialogRef}
          tabIndex={-1}
          className="timer-focus-overlay"
          role="dialog"
          aria-modal="true"
          aria-label={`Temporizador ${timer.title}`}
        >
          <header className="timer-focus-header">
            <div>
              <span className="brand-mark timer-focus-brand-mark" aria-hidden="true"><RamuviMark size={28} /></span>
              <div>
                <strong>RAMUVI</strong>
                <small>Tempo da atividade</small>
              </div>
            </div>
            <div className="timer-focus-header-actions">{soundControl()}<button
              type="button"
              className="button ghost"
              onClick={() => setFocusOpen(false)}
              ref={minimizeRef}
              aria-label="Minimizar temporizador"
            >
              Minimizar ×
            </button></div>
          </header>

          <main className="timer-focus-main">
            <span className="live-pill">
              <span />
              {effectiveStatus ? timerStatusLabel(effectiveStatus) : "Pronto"}
            </span>
            <div className="timer-focus-time">{formatTimer(remaining)}</div>
            <h2>{timer.title}</h2>
            {timer.instructions && <p>{timer.instructions}</p>}
            <div className="timer-focus-progress" aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
          </main>

          <footer className="timer-focus-footer">
            {renderTimerControls(true)}
            <small>ESC minimiza a tela sem interromper a contagem.</small>
          </footer>
        </div>
      )}
    </div>
  );
}

function DurationSegment({
  label,
  value,
  max,
  onChange,
  onDecrease,
  onIncrease,
}: {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <label className="timer-duration-segment">
      <span>{label}</span>
      <div>
        <button type="button" onClick={onDecrease} aria-label={`Diminuir ${label.toLowerCase()}`}>
          −
        </button>
        <input
          type="number"
          min={0}
          max={max}
          value={value}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label={label}
        />
        <button type="button" onClick={onIncrease} aria-label={`Aumentar ${label.toLowerCase()}`}>
          +
        </button>
      </div>
    </label>
  );
}
