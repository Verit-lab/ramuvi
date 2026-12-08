"use client";

import RamuviMark from "@/components/brand/RamuviMark";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { normalizeJoinCode } from "@/lib/app-state";
import { reconcileStageVersion, stageFromEvent } from "@/lib/material-section-sync";
import ProjectedMaterialReader from "@/components/ProjectedMaterialReader";
import { projectorAssets } from "@/lib/content-media";
import {
  fetchPublicPresentedMaterial, type PublicPresentedMaterial,
} from "@/lib/material-presentation-api";
import {
  connectProjectorSocket,
  fetchProjectorSnapshot,
  projectorQrImageUrl,
  type ProjectorSnapshot,
} from "@/lib/projector-api";
import type { SessionRealtimeEvent } from "@/lib/realtime-api";
import { emptyLiveStageState, type LiveStageState } from "@/lib/live-stage-api";
import type { TimerState } from "@/lib/timer-api";
import type { WordCloudState } from "@/lib/word-cloud-api";
import type { PollState } from "@/lib/poll-api";
import { quizOptionMatchesAnswer, type QuizState } from "@/lib/quiz-api";
import { emptyPublicRankingState, reconcileRankingState, type PublicRankingState } from "@/lib/ranking-api";
import { TeamMark } from "@/components/arena/teams/TeamIdentityEditor";
import { reconnectDelayMs, type PublicBossState, type PublicBuzzerState, type PublicRuntimeSnapshot } from "@/lib/runtime-snapshot";
import WordCloudTerms from "./WordCloudTerms";
import {
  effectiveTimerStatus,
  formatTimer,
  timerRemainingSeconds,
  timerStatusLabel,
} from "@/lib/timer-clock";
import styles from "./ProjectorView.module.css";
import { bossPhase, learningCheckPhase, pollPhase, quizPhase, wordCloudPhase } from "@/lib/interaction-lifecycle";
import { emptyLearningCheckProjectorState, type LearningCheckProjectorState } from "@/lib/learning-check-api";
import { learningCheckIsProjectable, projectedCheckOptions } from "@/lib/learning-check-projection";
import {
  normalizeProjectorFontScale,
  PROJECTOR_CHROME_IDLE_MS,
  PROJECTOR_FONT_SCALE_KEY,
  PROJECTOR_FONT_SCALES,
  PROJECTOR_PIN_KEY,
  PROJECTOR_THEME_KEY,
  normalizeProjectorTheme,
  type ProjectorTheme,
  projectorBarVisible,
  projectorChromeCanAutoHide,
  projectorConnectionLabel,
  projectorHotZoneBar,
  projectorJoinVisible,
  projectorKeyRevealsHeader,
  stepProjectorFontScale,
  type ProjectorChromeBar,
} from "@/lib/projector-chrome";
import { CollapseIcon, ExpandIcon, MinusIcon, MoonIcon, PinIcon, PlusIcon, QrIcon, SunIcon } from "@/components/ProjectorChromeIcons";
import { projectorCommandKey, projectorPresenceKey, PROJECTOR_HEARTBEAT_MS, type ProjectorCloseCommand, type ProjectorPresence } from "@/lib/projector-window-control";

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Não foi possível abrir o modo projetor.";
}

// Projector-only wording: a closed buzzer round shows its official order as the result.
function buzzerLifecycleLabel(status: string) {
  if (status === "OPEN") return "EM ANDAMENTO";
  if (status === "CLOSED") return "RESULTADO";
  return "PREPARAR";
}

function slideLines(content: string) {
  return content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const subscribeBrowser = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;
function initialProjectorCode(browser: boolean) {
  return browser ? normalizeJoinCode(new URLSearchParams(window.location.search).get("code") ?? "") : "";
}
function storedProjectorPreference(browser: boolean, key: string) {
  if (!browser) return null;
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export default function ProjectorView() {
  const browser = useSyncExternalStore(subscribeBrowser, browserSnapshot, serverSnapshot);
  // The SSR shell uses defaults. Mount the actual device workspace once the
  // browser is available, so URL/storage initialization never needs an effect.
  return <ProjectorRuntime key={browser ? "browser" : "server"} browser={browser} />;
}

function ProjectorRuntime({browser}: {browser: boolean}) {
  const [code, setCode] = useState(() => initialProjectorCode(browser));
  const projectorMedia = useMemo(() => projectorAssets(code), [code]);
  const [draftCode, setDraftCode] = useState(code);
  const [origin] = useState(() => browser ? window.location.origin : "");
  const [snapshot, setSnapshot] = useState<ProjectorSnapshot | null>(null);
  const [timerState, setTimerState] = useState<TimerState>({ timer: null });
  const [wordCloudState, setWordCloudState] = useState<WordCloudState>({ round: null });
  const [pollState, setPollState] = useState<PollState>({ round: null });
  const [quizState, setQuizState] = useState<QuizState>({ round: null });
  const [learningCheckState, setLearningCheckState] = useState<LearningCheckProjectorState>(emptyLearningCheckProjectorState);
  const [liveStage, setLiveStage] = useState<LiveStageState>(() => emptyLiveStageState());
  const [buzzerState, setBuzzerState] = useState<PublicBuzzerState>({ status: "IDLE", presses: [] });
  const [bossState, setBossState] = useState<PublicBossState | null>(null);
  const [rankingState, setRankingState] = useState<PublicRankingState>(() => emptyPublicRankingState());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [connection, setConnection] = useState<"offline" | "connecting" | "reconnecting" | "online">(code ? "connecting" : "offline");
  const [realtimeVersion, setRealtimeVersion] = useState(0);
  const [materialResult, setMaterialResult] = useState<{key: string; value: PublicPresentedMaterial | null; error: string} | null>(null);
  const [error, setError] = useState("");
  const [sessionFinished, setSessionFinished] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const reconnectAttemptRef = useRef(0);
  // Presentation chrome: local, per-device preferences only.
  const [chromePinned, setChromePinned] = useState(() => storedProjectorPreference(browser, PROJECTOR_PIN_KEY) === "true");
  const [joinEnabled, setJoinEnabled] = useState(true);
  const [fontScale, setFontScale] = useState(() => normalizeProjectorFontScale(storedProjectorPreference(browser, PROJECTOR_FONT_SCALE_KEY)));
  const [projectorTheme, setProjectorTheme] = useState<ProjectorTheme>(() => normalizeProjectorTheme(storedProjectorPreference(browser, PROJECTOR_THEME_KEY)));
  const [fullscreen, setFullscreen] = useState(() => browser && Boolean(document.fullscreenElement));
  const [fullscreenSupported] = useState(() => browser && Boolean(document.fullscreenEnabled));
  // Each bar is revealed independently: pointer in its edge hot zone (or over
  // it) or keyboard focus inside it. Reading never brings either one back.
  const [chromeEngaged, setChromeEngaged] = useState<Record<ProjectorChromeBar, boolean>>({ header: true, footer: true });
  const [chromeFocused, setChromeFocused] = useState<Record<ProjectorChromeBar, boolean>>({ header: false, footer: false });
  const headerSlotRef = useRef<HTMLDivElement>(null);
  const footerSlotRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const chromeControl = useRef<{ open: (bar: ProjectorChromeBar) => void; retract: (bar: ProjectorChromeBar) => void } | null>(null);
  const headerFocusPending = useRef<"first" | "last" | null>(null);

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () => document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  // Only the actual projector tab may acknowledge activation. The teacher
  // receives presence updates through same-origin storage events (HTTP LAN-safe).
  useEffect(() => {
    if (!code) return;
    const instanceId = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const launchTime = Date.now();
    const presenceKey = projectorPresenceKey(code);
    const commandKey = projectorCommandKey(code);
    let closingByCommand = false;
    const heartbeat = () => {
      try {
        window.localStorage.setItem(presenceKey, JSON.stringify({ instanceId, observedAt: Date.now() } satisfies ProjectorPresence));
      } catch { /* Storage blocked: teacher will keep projection inactive rather than inventing state. */ }
    };
    const release = () => {
      try {
        const existing = window.localStorage.getItem(presenceKey);
        if (existing && (JSON.parse(existing) as ProjectorPresence).instanceId === instanceId) {
          window.localStorage.removeItem(presenceKey);
        }
      } catch { /* The heartbeat will expire if storage is unavailable during unload. */ }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key !== commandKey || !event.newValue || closingByCommand) return;
      try {
        const command = JSON.parse(event.newValue) as ProjectorCloseCommand;
        if (command.kind !== "close" || command.issuedAt < launchTime) return;
        closingByCommand = true;
        window.close();
        window.setTimeout(() => {
          if (!window.closed) {
            closingByCommand = false;
            setError("O navegador impediu o fechamento automático. Feche esta aba para desativar o projetor.");
          }
        }, 300);
      } catch { /* Ignore invalid messages from stale storage. */ }
    };
    heartbeat();
    const interval = window.setInterval(heartbeat, PROJECTOR_HEARTBEAT_MS);
    window.addEventListener("storage", onStorage);
    window.addEventListener("pagehide", release);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, [code]);

  useEffect(() => {
    if (!code) return;
    let active = true;
    void fetchProjectorSnapshot(code)
      .then((next) => {
        if (!active) return;
        setSnapshot(next);
        setTimerState({
          ...next.runtime.timer,
          serverOccurredAt: next.serverTime,
          receivedAtMs: Date.now(),
        });
        setLiveStage((previous) => reconcileStageVersion(previous,
          next.runtime.stage ?? emptyLiveStageState(next.sessionId)));
        setBuzzerState(next.runtime.buzzer ?? { status: "IDLE", presses: [] });
        setWordCloudState(next.runtime.wordCloud ?? { round: null });
        setPollState(next.runtime.poll ?? { round: null });
        setQuizState(next.runtime.quiz ?? { round: null });
        setLearningCheckState(next.runtime.learningCheck ?? emptyLearningCheckProjectorState());
        setBossState(next.runtime.boss ?? null);
        setRankingState(next.runtime.ranking ?? emptyPublicRankingState(next.sessionId));
      })
      .catch((failure) => {
        if (!active) return;
        setSnapshot(null);
        setConnection("offline");
        setError(errorMessage(failure));
      });

    return () => {
      active = false;
    };
  }, [code, loadAttempt]);

  const snapshotSessionId = snapshot?.sessionId;
  useEffect(() => {
    if (!snapshotSessionId || !code || sessionFinished) return;

    let active = true;
    let finished = false;
    let authFailed = false;
    let authenticated = false;
    let receivedSnapshot = false;
    let networkLost = false;
    let reconnectTimer: number | undefined;

    const socket = connectProjectorSocket(
      snapshotSessionId,
      code,
      (event: SessionRealtimeEvent) => {
        if (!active || networkLost || !navigator.onLine || event.sessionId !== snapshotSessionId) return;

        if (event.type === "AUTH_OK") {
          // Do not show previously delivered material until server authorization
          // and a fresh runtime snapshot have been checked after reconnection.
          authenticated = true;
          setMaterialResult(null);
          reconnectAttemptRef.current = 0;
          setError("");
          if (receivedSnapshot) setConnection("online");
          return;
        }

        if (event.type === "RUNTIME_SNAPSHOT") {
          receivedSnapshot = true;
          const runtime = event.payload as PublicRuntimeSnapshot;
          setLiveStage((previous) => stageFromEvent(previous, event));
          setBuzzerState(runtime.buzzer);
          setTimerState({
            ...runtime.timer,
            serverOccurredAt: event.occurredAt,
            receivedAtMs: Date.now(),
          });
          setWordCloudState(runtime.wordCloud);
          setPollState(runtime.poll);
          setQuizState(runtime.quiz);
          setLearningCheckState(runtime.learningCheck ?? emptyLearningCheckProjectorState());
          setBossState(runtime.boss ?? null);
          setRankingState(runtime.ranking ?? emptyPublicRankingState(snapshotSessionId));
          if (authenticated) setConnection("online");
          return;
        }

        if (event.type === "LIVE_STAGE_STATE") {
          setLiveStage((previous) => stageFromEvent(previous, event));
          return;
        }

        if (event.type === "BUZZER_STATE") {
          setBuzzerState(event.payload as PublicBuzzerState);
          return;
        }

        if (event.type === "TIMER_STATE") {
          setTimerState({
            ...(event.payload as TimerState),
            serverOccurredAt: event.occurredAt,
            receivedAtMs: Date.now(),
          });
          return;
        }

        if (event.type === "WORD_CLOUD_STATE") {
          setWordCloudState(event.payload as WordCloudState);
          return;
        }

        if (event.type === "POLL_STATE") {
          setPollState(event.payload as PollState);
          return;
        }

        if (event.type === "QUIZ_STATE") {
          setQuizState(event.payload as QuizState);
          return;
        }

        if (event.type === "LEARNING_CHECK_STATE") {
          setLearningCheckState(event.payload as LearningCheckProjectorState);
          return;
        }

        if (event.type === "BOSS_STATE") {
          setBossState(event.payload as PublicBossState);
          return;
        }

        if (event.type === "PUBLIC_RANKING_STATE") {
          if (authenticated && receivedSnapshot) {
            const incoming = event.payload as PublicRankingState;
            if (incoming.sessionId === snapshotSessionId) setRankingState(previous => reconcileRankingState(previous, incoming));
          }
          return;
        }

        if (event.type === "AUTH_FAILED") {
          authFailed = true;
          setConnection("offline");
          const payload = event.payload as { message?: string };
          setError(payload.message || "O código do projetor não é mais válido.");
          return;
        }

        if (event.type === "SESSION_FINISHED") {
          finished = true;
          setSessionFinished(true);
          setConnection("offline");
          socket.close();
          return;
        }

        if (event.type === "ERROR") {
          const payload = event.payload as { message?: string };
          setError(payload.message || "Falha no canal público da sessão.");
          socket.close();
        }
      },
    );

    socket.onerror = () => {
      if (active && !networkLost) { setMaterialResult(null); setConnection("offline"); }
    };

    socket.onclose = () => {
      if (!active || finished || authFailed || networkLost) return;
      setMaterialResult(null);
      if (!navigator.onLine) {
        setConnection("offline");
        return;
      }
      setConnection("reconnecting");
      const delay = reconnectDelayMs(reconnectAttemptRef.current);
      reconnectAttemptRef.current += 1;
      reconnectTimer = window.setTimeout(
        () => setRealtimeVersion((value) => value + 1),
        delay,
      );
    };

    const onOffline = () => {
      networkLost = true;
      authenticated = false;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      setMaterialResult(null);
      setConnection("offline");
      socket.close();
    };
    const onOnline = () => {
      if (!active || finished || authFailed) return;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      setMaterialResult(null);
      setConnection("connecting");
      reconnectAttemptRef.current = 0;
      setRealtimeVersion(value => value + 1);
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    if (!navigator.onLine) onOffline();

    return () => {
      active = false;
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      socket.close();
    };
  }, [snapshotSessionId, code, realtimeVersion, sessionFinished]);

  const publicationId = liveStage.primary.type === "MATERIAL" ? liveStage.primary.sourceId : undefined;
  const materialKey = code && snapshotSessionId && !sessionFinished && publicationId && connection === "online"
    ? JSON.stringify([code, snapshotSessionId, publicationId, realtimeVersion, loadAttempt]) : null;
  const [previousMaterialKey, setPreviousMaterialKey] = useState(materialKey);
  if (previousMaterialKey !== materialKey) {
    setPreviousMaterialKey(materialKey);
    setMaterialResult(null);
  }
  // The render itself fails closed, not a later cleanup. A cached response
  // cannot be displayed while disconnected or for another publication.
  const currentMaterial = materialKey && materialResult?.key === materialKey ? materialResult : null;
  const presentedMaterial = currentMaterial?.value ?? null;
  const materialLoading = Boolean(materialKey && !currentMaterial);
  const materialError = currentMaterial?.error ?? "";
  useEffect(() => {
    if (!materialKey || !publicationId) return;
    let active = true;
    const controller = new AbortController();
    void fetchPublicPresentedMaterial(code, controller.signal)
      .then(resource => {
        if (!active) return;
        setMaterialResult(resource.publicationId === publicationId
          ? {key: materialKey, value: resource, error: ""}
          : {key: materialKey, value: null, error: "A publicação mudou. Aguardando a versão atual do palco."});
      })
      .catch((cause: unknown) => {
        if (active) setMaterialResult({key: materialKey, value: null,
          error: cause instanceof Error ? cause.message : "O material não está disponível para esta sessão."});
      });
    return () => { active = false; controller.abort(); };
  }, [code, materialKey, publicationId]);

  useEffect(() => {
    if (timerState.timer?.status !== "RUNNING") return;
    const interval = window.setInterval(() => setNowMs(Date.now()), 250);
    return () => window.clearInterval(interval);
  }, [timerState.timer?.id, timerState.timer?.status]);

  const timer = timerState.timer;
  const remaining = useMemo(
    () => timerRemainingSeconds(timerState, nowMs),
    [timerState, nowMs],
  );
  const status = timer
    ? effectiveTimerStatus(timer, remaining)
    : undefined;
  const progress = timer?.durationSeconds
    ? Math.max(0, Math.min(100, (remaining / timer.durationSeconds) * 100))
    : 0;

  const wordCloudRound = wordCloudState.round;
  const primaryType = liveStage.primary.type;
  const showMaterial = primaryType === "MATERIAL";
  const materialReady = connection === "online" && presentedMaterial?.publicationId === liveStage.primary.sourceId;
  const timerCanTakeFocus = Boolean(
    timer
      && status
      && !["FINISHED", "CANCELLED"].includes(status),
  );
  const teamRanking = rankingState.mode === "TEAMS";
  const publicTeams = teamRanking ? rankingState.teams ?? [] : [];
  const showRanking = connection === "online" && !sessionFinished && rankingState.visible
    && rankingState.mode !== "OFF" && (!teamRanking || publicTeams.length > 0);
  const showWordCloud = primaryType === "WORD_CLOUD" && Boolean(wordCloudRound);
  const pollRound = pollState.round;
  const showPoll = primaryType === "POLL" && Boolean(pollRound);
  // v0.12.7 (R-1): the formative check, only for the run the stage points at.
  const showLearningCheck = primaryType === "LEARNING_CHECK"
    && learningCheckIsProjectable(learningCheckState)
    && liveStage.primary.sourceId === learningCheckState.runId;
  const quizRound = quizState.round;
  const showQuiz = primaryType === "QUIZ" && Boolean(quizRound?.question);
  const preparedStep = liveStage.primary.step;
  const showSlide = primaryType === "SLIDE" && Boolean(preparedStep?.slideContent);
  const showQuestion = primaryType === "QUESTION" && Boolean(preparedStep?.question);
  const showBoss = primaryType === "BOSS_BATTLE";
  const showBuzzer = primaryType === "BUZZER";
  const showDraw = primaryType === "DRAW" && Boolean(liveStage.primary.displayName);
  const showTimerPrimary = primaryType === "TIMER" || (primaryType === "IDLE" && timerCanTakeFocus);
  const showTimerOverlay = liveStage.overlays.timer && Boolean(
    timer && status && ["RUNNING", "PAUSED"].includes(status),
  );

  // Mirrors the stage branches below: anything but the "waiting" placeholder.
  const stageActive = showMaterial || showRanking || showDraw || showSlide || showQuestion
    || showQuiz || showBoss || showBuzzer || showWordCloud || showPoll || showLearningCheck
    || (showTimerPrimary && Boolean(timer));
  const chromeAutoHide = Boolean(snapshot) && projectorChromeCanAutoHide({
    pinned: chromePinned, sessionFinished, stageActive, connection,
  });
  const headerVisible = projectorBarVisible({ autoHide: chromeAutoHide, engaged: chromeEngaged.header, focused: chromeFocused.header });
  const footerVisible = projectorBarVisible({ autoHide: chromeAutoHide, engaged: chromeEngaged.footer, focused: chromeFocused.footer });
  const chromeState = headerVisible && footerVisible ? "visible" : !headerVisible && !footerVisible ? "hidden" : "partial";
  const joinVisible = projectorJoinVisible(sessionFinished, joinEnabled);

  // Overlay bars: revealed only by intent (edge hot zone, hovering the bar,
  // a tap on the edge, Tab). Scroll, wheel, reading keys and pointer moves
  // over the text never reveal them. Retract ~3s after the intent ends.
  useEffect(() => {
    if (!chromeAutoHide) return;
    const timers: Record<ProjectorChromeBar, number> = { header: 0, footer: 0 };
    const inside: Record<ProjectorChromeBar, boolean> = { header: false, footer: false };
    const bars = ["header", "footer"] as const;
    const slot = (bar: ProjectorChromeBar) => (bar === "header" ? headerSlotRef : footerSlotRef).current;
    const open = (bar: ProjectorChromeBar) => {
      window.clearTimeout(timers[bar]);
      setChromeEngaged((current) => (current[bar] ? current : { ...current, [bar]: true }));
    };
    const retract = (bar: ProjectorChromeBar) => {
      window.clearTimeout(timers[bar]);
      timers[bar] = window.setTimeout(() => {
        if (inside[bar]) return;
        const container = slot(bar);
        const active = document.activeElement;
        // Never strand focus inside controls that become inert.
        if (container && active && container.contains(active)) {
          if (active.matches(":focus-visible")) return;
          stageRef.current?.focus({ preventScroll: true });
        }
        setChromeEngaged((current) => (current[bar] ? { ...current, [bar]: false } : current));
      }, PROJECTOR_CHROME_IDLE_MS);
    };
    chromeControl.current = { open, retract };

    let cursorTimer = 0;
    const main = mainRef.current;
    const wakeCursor = () => {
      window.clearTimeout(cursorTimer);
      if (main?.dataset.cursor) delete main.dataset.cursor;
      cursorTimer = window.setTimeout(() => { if (main) main.dataset.cursor = "idle"; }, PROJECTOR_CHROME_IDLE_MS);
    };

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      wakeCursor();
      const zone = projectorHotZoneBar(event.clientY, window.innerHeight);
      const target = event.target instanceof Node ? event.target : null;
      for (const bar of bars) {
        const over = zone === bar || Boolean(target && slot(bar)?.contains(target));
        if (over && !inside[bar]) { inside[bar] = true; open(bar); }
        else if (!over && inside[bar]) { inside[bar] = false; retract(bar); }
      }
    };
    // A completed tap (scroll gestures end in pointercancel, not pointerup).
    const onPointerUp = (event: PointerEvent) => {
      if (event.pointerType !== "touch") return;
      const target = event.target instanceof Node ? event.target : null;
      const zone = projectorHotZoneBar(event.clientY, window.innerHeight, true);
      for (const bar of bars) {
        if (zone === bar || (target && slot(bar)?.contains(target))) { open(bar); retract(bar); }
      }
    };
    const onLeaveWindow = () => {
      for (const bar of bars) if (inside[bar]) { inside[bar] = false; retract(bar); }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (!projectorKeyRevealsHeader(event.key) || headerSlotRef.current?.dataset.state !== "hidden") return;
      // Hidden controls are inert: reveal the toolbar and move focus into it.
      event.preventDefault();
      headerFocusPending.current = event.shiftKey ? "last" : "first";
      open("header");
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    document.documentElement.addEventListener("mouseleave", onLeaveWindow);
    // Bars start visible when a presentation starts, then retract.
    for (const bar of bars) retract(bar);
    wakeCursor();
    return () => {
      for (const bar of bars) window.clearTimeout(timers[bar]);
      window.clearTimeout(cursorTimer);
      if (main?.dataset.cursor) delete main.dataset.cursor;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      document.documentElement.removeEventListener("mouseleave", onLeaveWindow);
      chromeControl.current = null;
      // Bars always come back when auto-hide stops applying (pin, waiting,
      // connection failure) and start visible when it applies again.
      setChromeEngaged({ header: true, footer: true });
    };
  }, [chromeAutoHide]);

  // Keyboard reveal: focus lands in the toolbar once it is no longer inert.
  useEffect(() => {
    const edge = headerFocusPending.current;
    if (!headerVisible || !edge) return;
    headerFocusPending.current = null;
    const controls = headerSlotRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
    if (!controls?.length) return;
    controls[edge === "first" ? 0 : controls.length - 1].focus();
  }, [headerVisible]);

  // The stage timer floats above the footer instead of hiding under it.
  useEffect(() => {
    const footer = footerSlotRef.current;
    const main = mainRef.current;
    if (!footer || !main) return;
    const observer = new ResizeObserver(() => {
      main.style.setProperty("--projector-footer-h", `${footer.getBoundingClientRect().height}px`);
    });
    observer.observe(footer);
    return () => observer.disconnect();
  }, [snapshot]);

  function updateChromePinned(next: boolean) {
    setChromePinned(next);
    try { window.localStorage.setItem(PROJECTOR_PIN_KEY, String(next)); } catch { /* local only */ }
  }

  function updateProjectorTheme(next: ProjectorTheme) {
    setProjectorTheme(next);
    try { window.localStorage.setItem(PROJECTOR_THEME_KEY, next); } catch { /* local only */ }
  }

  function updateFontScale(next: number) {
    setFontScale(next);
    try { window.localStorage.setItem(PROJECTOR_FONT_SCALE_KEY, String(next)); } catch { /* local only */ }
  }

  // Keyboard focus keeps a bar open; a mouse click on a control does not.
  // Focusing a footer-related control (QR toggle) also shows the footer.
  function chromeBarsFor(target: EventTarget | null): ProjectorChromeBar[] {
    if (!(target instanceof Element)) return [];
    const bars: ProjectorChromeBar[] = [];
    if (headerSlotRef.current?.contains(target)) bars.push("header");
    if (footerSlotRef.current?.contains(target) || target.closest("[data-reveals=footer]")) bars.push("footer");
    return bars;
  }

  function onChromeFocus(event: React.FocusEvent<HTMLElement>) {
    const keyboard = event.target.matches(":focus-visible");
    const bars = chromeBarsFor(event.target);
    setChromeFocused({ header: keyboard && bars.includes("header"), footer: keyboard && bars.includes("footer") });
    if (keyboard && bars.includes("footer")) chromeControl.current?.open("footer");
  }

  function onChromeBlur(event: React.FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    const stays = next instanceof Element && next.matches(":focus-visible") ? chromeBarsFor(next) : [];
    for (const bar of chromeBarsFor(event.target)) {
      if (stays.includes(bar)) continue;
      setChromeFocused((current) => ({ ...current, [bar]: false }));
      chromeControl.current?.retract(bar);
    }
  }

  function openCode(nextCode: string) {
    const normalized = normalizeJoinCode(nextCode);
    if (!normalized) return;
    window.history.replaceState(
      null,
      "",
      `/projector?code=${encodeURIComponent(normalized)}`,
    );
    // Explicit submission is the context boundary, including same-code retry.
    setSnapshot(null);
    setTimerState({timer: null});
    setWordCloudState({round: null});
    setPollState({round: null});
    setQuizState({round: null});
    setLearningCheckState(emptyLearningCheckProjectorState());
    setLiveStage(emptyLiveStageState());
    setBuzzerState({status: "IDLE", presses: []});
    setBossState(null);
    setRankingState(emptyPublicRankingState());
    setMaterialResult(null);
    setError("");
    setSessionFinished(false);
    setConnection("connecting");
    reconnectAttemptRef.current = 0;
    setCode(normalized);
    setDraftCode(normalized);
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function requestFullscreen() {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setError("O navegador não permitiu alternar para tela cheia.");
    }
  }

  if (!code || (!snapshot && error)) {
    return (
      <main className={styles.accessPage} data-projector-theme={projectorTheme}>
        <section className={styles.accessCard}>
          <div className={styles.brandMark} aria-hidden="true"><RamuviMark size={28} /></div>
          <span className={styles.eyebrow}>RAMUVI · MODO PROJETOR</span>
          <h1>Abra a sessão no projetor</h1>
          <p>
            Informe o mesmo código temporário exibido pelo professor.
            Nenhum controle administrativo fica disponível nesta tela.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              openCode(draftCode);
            }}
          >
            <input
              autoFocus
              value={draftCode}
              onChange={(event) => setDraftCode(event.target.value.toUpperCase())}
              maxLength={8}
              placeholder="ABC123"
              aria-label="Código da sessão"
            />
            <button type="submit">Abrir projetor</button>
          </form>
          {error && <div className={styles.error}>{error}</div>}
        </section>
      </main>
    );
  }

  if (!snapshot) {
    return (
      <main className={styles.accessPage}>
        <div className={styles.loading}>Preparando modo projetor...</div>
      </main>
    );
  }

  return (
    <main ref={mainRef}
      className={`${styles.projector} ${showMaterial ? styles.materialProjector : ""} ${chromeAutoHide ? styles.chromeOverlay : ""}`}
      data-testid="projector-view"
      data-projector-theme={projectorTheme}
      data-chrome={chromeState}
      data-header={headerVisible ? "visible" : "hidden"}
      data-footer={footerVisible ? "visible" : "hidden"}
    >
      <div ref={headerSlotRef} className={`${styles.chromeSlot} ${styles.headerSlot}`}
        data-state={headerVisible ? "visible" : "hidden"}
        inert={!headerVisible} aria-hidden={!headerVisible || undefined} onFocus={onChromeFocus} onBlur={onChromeBlur}>
          <header className={styles.header} data-testid="projector-header">
            <div className={styles.brand}>
              <div className={styles.brandMark} aria-hidden="true"><RamuviMark size={28} /></div>
              <div>
                <strong>RAMUVI</strong>
                <span>Modo Projetor</span>
              </div>
            </div>

            <div className={styles.sessionMeta}>
              <span>{snapshot.classroomName}</span>
              <strong>{snapshot.sessionTitle}</strong>
            </div>

            <div className={styles.headerActions}>
              <span className={`${styles.connection} ${sessionFinished ? styles.ended : styles[connection]}`}
                data-testid="projector-connection" role="status">
                <i aria-hidden="true" />
                {projectorConnectionLabel(connection, sessionFinished)}
              </span>
              <div className={styles.toolbar} role="toolbar" aria-label="Controles do projetor">
                {showMaterial && materialReady && (
                  <div className={styles.toolGroup} role="group" aria-label="Tamanho do texto do material">
                    <button type="button" className={styles.tool} aria-label="Diminuir texto do material"
                      data-tooltip="Diminuir texto"
                      disabled={fontScale <= PROJECTOR_FONT_SCALES[0]}
                      onClick={() => updateFontScale(stepProjectorFontScale(fontScale, -1))}><MinusIcon /></button>
                    <button type="button" className={`${styles.tool} ${styles.fontValue}`}
                      aria-label={`Restaurar tamanho padrão do texto (atual ${Math.round(fontScale * 100)}%)`}
                      data-tooltip="Restaurar 100%"
                      onClick={() => updateFontScale(1)}>{Math.round(fontScale * 100)}%</button>
                    <button type="button" className={styles.tool} aria-label="Aumentar texto do material"
                      data-tooltip="Aumentar texto"
                      disabled={fontScale >= PROJECTOR_FONT_SCALES[PROJECTOR_FONT_SCALES.length - 1]}
                      onClick={() => updateFontScale(stepProjectorFontScale(fontScale, 1))}><PlusIcon /></button>
                  </div>
                )}
                <div className={styles.toolGroup}>
                  {!sessionFinished && (
                    <button type="button" className={styles.tool} aria-pressed={joinEnabled} data-reveals="footer"
                      aria-label={joinEnabled ? "Ocultar QR de ingresso" : "Mostrar QR de ingresso"}
                      data-tooltip={joinEnabled ? "Ocultar QR de ingresso" : "Mostrar QR de ingresso"}
                      onClick={() => setJoinEnabled((value) => !value)}><QrIcon /></button>
                  )}
                  <button type="button" className={styles.tool} aria-pressed={chromePinned}
                    aria-label={chromePinned ? "Liberar barras para ocultar automaticamente" : "Fixar barras visíveis"}
                    data-tooltip={chromePinned ? "Liberar barras" : "Fixar barras"}
                    onClick={() => updateChromePinned(!chromePinned)}><PinIcon /></button>
                  <button type="button" className={styles.tool} aria-pressed={projectorTheme === "light"}
                    aria-label={projectorTheme === "light" ? "Voltar à projeção escura" : "Usar projeção clara"}
                    data-tooltip={projectorTheme === "light" ? "Projeção escura" : "Projeção clara"}
                    data-testid="projector-theme-toggle"
                    onClick={() => updateProjectorTheme(projectorTheme === "light" ? "dark" : "light")}>
                    {projectorTheme === "light" ? <MoonIcon /> : <SunIcon />}
                  </button>
                  {fullscreenSupported && (
                    <button type="button" className={styles.tool} aria-pressed={fullscreen}
                      aria-label={fullscreen ? "Sair da tela cheia" : "Entrar em tela cheia"}
                      data-tooltip={fullscreen ? "Sair da tela cheia" : "Tela cheia"}
                      onClick={() => void requestFullscreen()}>
                      {fullscreen ? <CollapseIcon /> : <ExpandIcon />}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </header>
      </div>

      {connection === "reconnecting" && !sessionFinished && (
        <div className={`public-live-reconnect ${styles.reconnectNotice}`} role="status">
          Conexão interrompida. Mantendo o último palco enquanto reconectamos.
        </div>
      )}

      <section ref={stageRef} tabIndex={-1} aria-label="Palco da sessão"
        className={`${styles.stage} ${showMaterial ? styles.materialFocus : ""} ${showRanking && !showMaterial ? styles.rankingFocus : ""} ${showWordCloud ? styles.wordCloudFocus : ""} ${showPoll ? styles.pollFocus : ""} ${showQuiz ? styles.quizFocus : ""}`}>
        {sessionFinished ? (
          <div className={styles.waiting}>
            <span className={styles.eyebrow}>SESSÃO ENCERRADA</span>
            <h1>A sessão foi encerrada</h1>
            <p>O modo projetor pode ser fechado com segurança.</p>
          </div>
        ) : showMaterial ? (
          materialReady && presentedMaterial ? (
            <ProjectedMaterialReader material={presentedMaterial}
              anchor={liveStage.primary.sectionAnchor ?? null}
              stageVersion={liveStage.stageVersion ?? 0}
              fontScale={fontScale} resolveAsset={projectorMedia} />
          ) : (
            <div className={styles.waiting} role="status" aria-live="polite"
              data-testid="projector-material-unavailable">
              <span className={styles.eyebrow}>MATERIAL DA SESSÃO</span>
              <h1>{connection !== "online" ? "Reconectando à sessão" :
                materialLoading ? "Preparando a leitura" : "Material indisponível"}</h1>
              <p>{connection !== "online"
                ? "O conteúdo permanece oculto até a conexão ser restabelecida."
                : materialLoading ? "Validando a publicação autorizada pelo professor."
                  : materialError || "A apresentação foi retirada ou não pode ser carregada."}</p>
            </div>
          )
        ) : showRanking ? (
          <div className={styles.rankingStage} data-testid="projector-session-ranking">
            <div className={styles.rankingHeading}>
              <div>
                <span className={styles.eyebrow}>{teamRanking ? "PLACAR DA SESSÃO" : "RANKING DA SESSÃO"}</span>
                <h1>{teamRanking ? "Placar por equipes" : rankingState.limit === "TOP_5" ? "Top 5 da sessão" : "Classificação da sessão"}</h1>
                <p>
                  {teamRanking ? "Pontuação coletiva acumulada nesta sessão." : rankingState.anonymized
                    ? "Identidades reduzidas no modo projetor."
                    : "Pontuação acumulada nas dinâmicas desta sessão."}
                </p>
              </div>
              {!teamRanking && <span className={styles.rankingMeta}>
                {rankingState.scoredParticipantCount} participante(s) pontuado(s)
              </span>}
            </div>

            {teamRanking ? (
              <ol className={`${styles.rankingList} ${styles.teamRankingList}`}>
                {publicTeams.map((team,index) => <li key={`${team.name}-${index}`} className={`${styles.rankingRow} ${styles.teamRankingRow}`}>
                  <strong className={styles.rankingPosition}>#{team.position}</strong>
                  <span className={styles.teamRankingName}><TeamMark colorKey={team.colorKey} shapeKey={team.shapeKey}/><span>{team.name}</span></span>
                  <strong className={styles.rankingScore}>{team.score} pts</strong>
                </li>)}
              </ol>
            ) : rankingState.entries.length > 0 ? (
              <ol className={styles.rankingList}>
                {rankingState.entries.map((entry) => (
                  <li key={`${entry.position}-${entry.displayName}-${entry.score}`} className={styles.rankingRow}>
                    <strong className={styles.rankingPosition}>#{entry.position}</strong>
                    <span className={styles.rankingName}>{entry.displayName}</span>
                    <strong className={styles.rankingScore}>{entry.score} pts</strong>
                  </li>
                ))}
              </ol>
            ) : (
              <div className={styles.rankingEmpty}>
                <strong>Ainda não há pontuação nesta sessão.</strong>
                <p>O ranking será atualizado quando a Arena registrar pontos.</p>
              </div>
            )}
          </div>
        ) : showDraw ? (
          <div
            className={styles.drawStage}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-testid="projector-draw-stage"
          >
            <span className={styles.eyebrow}>SORTEIO DA TURMA</span>
            <p>Participante selecionado</p>
            <h1>{liveStage.primary.displayName}</h1>
            {showTimerOverlay && timer && status && (
              <div className={styles.miniTimer}>
                <span>{timer.title}</span>
                <strong>{formatTimer(remaining)}</strong>
              </div>
            )}
          </div>
        ) : showSlide && preparedStep?.slideContent ? (
          <div className={styles.preparedStage}>
            <div className={styles.preparedHeading}>
              <div>
                <span className={styles.eyebrow}>ROTEIRO DA ARENA · SLIDE</span>
                <h1>{preparedStep.title || "Conteúdo da aula"}</h1>
                {preparedStep.instructions && <p>{preparedStep.instructions}</p>}
              </div>
              {showTimerOverlay && timer && status && (
                <div className={styles.miniTimer}>
                  <span>{timer.title}</span>
                  <strong>{formatTimer(remaining)}</strong>
                </div>
              )}
            </div>
            <div className={styles.slideContent}>
              {slideLines(preparedStep.slideContent).map((line, index) => {
                if (line.startsWith("### ")) return <h3 key={`${index}-${line}`}>{line.slice(4)}</h3>;
                if (line.startsWith("## ")) return <h2 key={`${index}-${line}`}>{line.slice(3)}</h2>;
                if (line.startsWith("# ")) return <h2 key={`${index}-${line}`}>{line.slice(2)}</h2>;
                if (line.startsWith("- ")) return <p className={styles.slideBullet} key={`${index}-${line}`}>• {line.slice(2)}</p>;
                return <p key={`${index}-${line}`}>{line}</p>;
              })}
            </div>
          </div>
        ) : showQuestion && preparedStep?.question ? (
          <div className={styles.preparedStage}>
            <div className={styles.preparedHeading}>
              <div>
                <span className={styles.eyebrow}>ROTEIRO DA ARENA · QUESTÃO</span>
                <h1>{preparedStep.question.statement}</h1>
                {preparedStep.instructions && <p>{preparedStep.instructions}</p>}
              </div>
              {showTimerOverlay && timer && status && (
                <div className={styles.miniTimer}>
                  <span>{timer.title}</span>
                  <strong>{formatTimer(remaining)}</strong>
                </div>
              )}
            </div>
            {preparedStep.question.code && (
              <pre className={styles.questionCode}><code>{preparedStep.question.code}</code></pre>
            )}
            {preparedStep.question.options.length > 0 && (
              <div className={styles.questionOptions}>
                {preparedStep.question.options.map((option, index) => (
                  <div key={option.id}>
                    <b>{String.fromCharCode(65 + index)}</b>
                    <span>{option.text}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : showQuiz && quizRound?.question ? (
          <div className={styles.quizStage}>
            <div className={styles.quizTop}>
              <div>
                <span className={styles.eyebrow}>QUIZ DA ARENA</span>
                <h1>{quizRound.question.statement}</h1>
              </div>
              <div className={styles.quizMeta}>
                <strong>{quizRound.totalAnswers} resposta(s)</strong>
                <span>{quizPhase(quizRound.status)}</span>
              </div>
            </div>

            {showTimerOverlay && timer && status && (
              <div className={styles.miniTimer}>
                <span>{timer.title}</span>
                <strong>{formatTimer(remaining)}</strong>
              </div>
            )}

            {quizRound.question.code && (
              <pre className={styles.questionCode}><code>{quizRound.question.code}</code></pre>
            )}

            {quizRound.publicResultsVisible ? (
              <div className={styles.quizResults}>
                {quizRound.distribution.map((option, index) => {
                  const correct = quizOptionMatchesAnswer(option.optionId, quizRound.correctAnswer);
                  return (
                    <div
                      className={`${styles.quizOption} ${correct ? styles.quizCorrect : ""}`}
                      key={option.optionId}
                    >
                      <div className={styles.quizOptionHead}>
                        <span>
                          <b>
                            {quizRound.question?.type === "TRUE_FALSE"
                              ? (option.optionId === "true" ? "V" : "F")
                              : String.fromCharCode(65 + index)}
                          </b>
                          {option.label}
                          {correct && <em>RESPOSTA CORRETA</em>}
                        </span>
                        <strong>{option.answerCount ?? 0} · {(option.percentage ?? 0).toFixed(0)}%</strong>
                      </div>
                      <div className={styles.quizBar}>
                        <span style={{ width: `${option.percentage ?? 0}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className={styles.quizProtected}>
                <div className={styles.quizChoices}>
                  {quizRound.question.options.map((option, index) => (
                    <div key={option.id}>
                      <b>
                        {quizRound.question?.type === "TRUE_FALSE"
                          ? (option.id === "true" ? "V" : "F")
                          : String.fromCharCode(65 + index)}
                      </b>
                      <span>{option.text}</span>
                    </div>
                  ))}
                </div>
                <strong>Resultados protegidos</strong>
                <p>O professor ainda não revelou a distribuição nem a resposta correta.</p>
                <span>{quizRound.totalAnswers} resposta(s) recebida(s)</span>
              </div>
            )}
          </div>
        ) : showBoss ? (
          <div className={styles.bossStage}>
            <span className={styles.eyebrow}>BOSS BATTLE · {bossPhase(bossState)}</span>
            <h1>{bossState?.name || "Desafio em andamento"}</h1>
            {bossState ? (
              <div className="public-live-boss">
                <div className="public-live-boss__meta">
                  <strong>{bossState.currentHp} HP</strong>
                  <span>de {bossState.maxHp} HP</span>
                </div>
                <div className="public-live-boss__track" aria-label={`${bossState.currentHp} de ${bossState.maxHp} pontos de vida`}>
                  <span style={{ "--boss-progress": `${Math.max(0, Math.min(100, (bossState.currentHp / bossState.maxHp) * 100))}%` } as React.CSSProperties} />
                </div>
                {bossState.currentHp === 0 && <div className="public-live-boss__defeated">BOSS DERROTADO · objetivo coletivo concluído</div>}
              </div>
            ) : (
              <p>O Boss está ativo na Arena. O professor controla o progresso e a pontuação.</p>
            )}
            {showTimerOverlay && timer && status && (
              <div className={styles.miniTimer}>
                <span>{timer.title}</span>
                <strong>{formatTimer(remaining)}</strong>
              </div>
            )}
          </div>
        ) : showBuzzer ? (
          <div className={styles.buzzerStage}>
            <div className={styles.buzzerHeading}>
              <div>
                <span className={styles.eyebrow}>BUZZER · {buzzerLifecycleLabel(buzzerState.status)}</span>
                <h1>{buzzerState.status === "OPEN" ? "Valendo!" : buzzerState.status === "CLOSED" ? "Rodada encerrada" : "Aguardando rodada"}</h1>
              </div>
              {showTimerOverlay && timer && status && (
                <div className={styles.miniTimer}>
                  <span>{timer.title}</span>
                  <strong>{formatTimer(remaining)}</strong>
                </div>
              )}
            </div>
            {buzzerState.presses.length > 0 ? (
              <div className={styles.buzzerRanking}>
                {buzzerState.presses.slice(0, 8).map((press) => (
                  <div key={`${press.position}-${press.receivedAt}`} className={press.position === 1 ? styles.buzzerWinner : undefined}>
                    <b>#{press.position}</b>
                    <strong>{press.displayName}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <div className={styles.buzzerWaiting}>
                <strong>{buzzerState.status === "OPEN" ? "Aguardando o primeiro clique" : "O professor abrirá a próxima rodada."}</strong>
              </div>
            )}
          </div>
        ) : showWordCloud && wordCloudRound ? (
          <div className={styles.wordCloudStage}>
            <div className={styles.wordCloudTop}>
              <div>
                <span className={styles.eyebrow}>NUVEM DE PALAVRAS</span>
                <h1>{wordCloudRound.prompt}</h1>
              </div>
              <div className={styles.wordCloudTopMeta}>
                <span className={`${styles.wordCloudStatus} ${styles[wordCloudRound.status.toLowerCase()]}`}>
                  {wordCloudPhase(wordCloudRound.status)}
                </span>
                <small>
                  {wordCloudRound.participantCount} responderam · {wordCloudRound.submissionCount} respostas
                </small>
              </div>
            </div>

            {showTimerOverlay && timer && status && (
              <div className={styles.miniTimer}>
                <span>{timer.title}</span>
                <strong>{formatTimer(remaining)}</strong>
              </div>
            )}

            <div className={styles.wordCloudCanvas}>
              {wordCloudRound.terms.length > 0 ? (
                <WordCloudTerms terms={wordCloudRound.terms} projector />
              ) : wordCloudRound.status === "COLLECTING" && !wordCloudRound.liveReveal ? (
                <div className={styles.wordCloudCollecting}>
                  <strong>Respostas sendo coletadas</strong>
                  <p>As palavras permanecem protegidas até o professor revelar a nuvem.</p>
                  <span>{wordCloudRound.participantCount} aluno(s) já participaram</span>
                </div>
              ) : (
                <div className={styles.wordCloudCollecting}>
                  <strong>Aguardando respostas</strong>
                  <p>As palavras aparecerão aqui conforme a turma participar.</p>
                </div>
              )}
            </div>

            <div className={styles.wordCloudLegend}>
              <span>Quanto maior a repetição, maior o destaque da palavra.</span>
              {wordCloudRound.status === "CLOSED" && <strong>Rodada encerrada</strong>}
            </div>
          </div>
        ) : showLearningCheck ? (
          <div className={styles.pollStage} data-testid="projector-learning-check">
            <div className={styles.pollTop}>
              <div>
                <span className={styles.eyebrow}>VERIFICAR APRENDIZAGEM</span>
                <h1>{learningCheckState.prompt}</h1>
                {learningCheckState.learningTargetTitle && <p className={styles.checkTarget}>Objetivo: {learningCheckState.learningTargetTitle}</p>}
              </div>
              <div className={styles.pollMeta}>
                <strong>{learningCheckState.responseCount} resposta(s)</strong>
                <span>{learningCheckPhase(learningCheckState.status ? {
                  status: learningCheckState.status,
                  acceptsResponses: learningCheckState.acceptsResponses,
                  resultsVisiblePublicly: learningCheckState.resultsVisiblePublicly,
                } : null)}</span>
              </div>
            </div>
            {showTimerOverlay && timer && status && <div className={styles.miniTimer}><span>{timer.title}</span><strong>{formatTimer(remaining)}</strong></div>}
            <div className={styles.pollResults}>
              {projectedCheckOptions(learningCheckState).map((option) => (
                <div className={`${styles.pollOption} ${option.correct ? styles.checkCorrect : ""}`} key={option.key} data-correct={option.correct || undefined}>
                  <div>
                    <span>{option.letter}. {option.label}{option.correct && <span className={styles.checkCorrectMark}> · resposta correta</span>}</span>
                    {option.count !== null && <strong>{option.count} · {option.percent}%</strong>}
                  </div>
                  {option.percent !== null && <div className={styles.pollBar}><span style={{ width: `${option.percent}%` }}/></div>}
                </div>
              ))}
            </div>
            {!learningCheckState.resultsVisiblePublicly && (
              <div className={`${styles.pollProtected} ${styles.checkNote}`}>
                <strong>{learningCheckState.acceptsResponses ? "Responda pelo seu dispositivo" : "Respostas encerradas"}</strong>
                <p>Verificação formativa: não vale XP. A correção será revelada pelo professor.</p>
              </div>
            )}
          </div>
        ) : showPoll && pollRound ? (
          <div className={styles.pollStage}>
            <div className={styles.pollTop}>
              <div><span className={styles.eyebrow}>ENQUETE</span><h1>{pollRound.prompt}</h1></div>
              <div className={styles.pollMeta}><strong>{pollRound.totalVotes} voto(s)</strong><span>{pollPhase(pollRound.status)}</span></div>
            </div>
            {showTimerOverlay && timer && status && <div className={styles.miniTimer}><span>{timer.title}</span><strong>{formatTimer(remaining)}</strong></div>}
            {pollRound.publicResultsVisible ? (
              <div className={styles.pollResults}>
                {pollRound.options.map((option) => <div className={styles.pollOption} key={option.id}>
                  <div><span>{String.fromCharCode(65 + option.position)}. {option.label}</span><strong>{option.voteCount ?? 0} · {(option.percentage ?? 0).toFixed(0)}%</strong></div>
                  <div className={styles.pollBar}><span style={{ width: `${option.percentage ?? 0}%` }}/></div>
                </div>)}
              </div>
            ) : (
              <div className={styles.pollProtected}><strong>Enquete em andamento</strong><p>Os resultados serão revelados pelo professor.</p><span>{pollRound.totalVotes} voto(s) recebido(s)</span></div>
            )}
          </div>
        ) : showTimerPrimary && timer ? (
          <div className={styles.timerStage}>
            <span className={`${styles.status} ${styles[status?.toLowerCase() ?? "ready"]}`}>
              <i />
              {status ? timerStatusLabel(status) : "Pronto"}
            </span>
            <div className={styles.clock}>{formatTimer(remaining)}</div>
            <h1>{timer.title}</h1>
            {timer.instructions && <p>{timer.instructions}</p>}
            <div className={styles.progress} aria-hidden="true">
              <span style={{ width: `${progress}%` }} />
            </div>
          </div>
        ) : (
          <div className={styles.waiting}>
            <span className={styles.eyebrow}>ARENA</span>
            <h1>Aguardando próxima dinâmica</h1>
            <p>Slides, questões, Sorteio, Nuvem, Poll, Buzzer e outras dinâmicas aparecerão aqui quando o professor as colocar no palco.</p>
          </div>
        )}
        {/* Lives in the stage, not in the footer, so it stays visible when bars retract. */}
        {!sessionFinished && showMaterial && showTimerOverlay && timer && status && (
          <strong className={styles.materialTimer} role="timer" data-testid="projector-material-timer"
            aria-label={`Tempo restante em ${timer.title}: ${formatTimer(remaining)}`}>
            {timer.title} · {formatTimer(remaining)}
          </strong>
        )}
      </section>

      <div ref={footerSlotRef} className={`${styles.chromeSlot} ${styles.footerSlot}`}
        data-state={footerVisible ? "visible" : "hidden"}
        inert={!footerVisible} aria-hidden={!footerVisible || undefined} onFocus={onChromeFocus} onBlur={onChromeBlur}>
          <footer className={styles.footer} data-testid="projector-footer">
            {joinVisible ? (
              <>
                <div className={styles.footerJoin} data-testid="projector-join">
                  {origin && (
                    // eslint-disable-next-line @next/next/no-img-element -- PNG generated per session by the API.
                    <img className={styles.footerQr} src={projectorQrImageUrl(snapshot.code, origin)}
                      width={96} height={96} alt={`QR Code para entrar na sessão ${snapshot.code}`} />
                  )}
                  <div>
                    <span>Código da sessão</span>
                    <strong>{snapshot.code}</strong>
                  </div>
                </div>
                <p>Aponte a câmera para o QR ou acesse <b>{origin}/join</b></p>
              </>
            ) : (
              <p className={styles.footerNotice}>
                {sessionFinished ? "Sessão encerrada · ingresso indisponível" : "QR de ingresso oculto neste projetor"}
              </p>
            )}
            <small>Visualização pública · somente leitura</small>
          </footer>
      </div>

      {error && <div className={styles.floatingError}>{error}</div>}
    </main>
  );
}
