"use client";

import RamuviLockup from "@/components/brand/RamuviLockup";
import { FormEvent, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import StudentPresentedMaterial from "@/components/student/StudentPresentedMaterial";
import StudentLessonMaterials, { useLessonMaterialCatalog } from "@/components/student/StudentLessonMaterials";
import StudentActivitiesPanel from "@/components/StudentActivitiesPanel";
import { useStudentPreferences } from "@/components/student/StudentAccessibilityControls";
import { recordSelfConfidence, type SelfConfidence } from "@/lib/learner-confidence-api";
import {
  connectSessionSocket,
  fetchPublicSession,
  joinRememberedDevice,
  joinSession,
  recognizeRememberedDevice,
  revokeRememberedDevice,
  type DeviceRecognition,
  type PublicSession,
  type SessionRealtimeEvent,
  type StudentJoinAccess,
} from "@/lib/realtime-api";
import { deviceClaimStorageKey, normalizeJoinCode, restoreStudentAccess, studentAccessStorageKey } from "@/lib/app-state";
import { studyDeviceClaims } from "@/lib/study-api";
import { emptyLiveStageState, type LiveStageState } from "@/lib/live-stage-api";
import { stageFromEvent } from "@/lib/material-section-sync";
import {
  emptyWordCloudParticipantState,
  sendWordCloudSubmission,
  type WordCloudParticipantState,
  type WordCloudState,
} from "@/lib/word-cloud-api";
import wordStyles from "./student-join/word-cloud.module.css";
import WordCloudResponseForm from "./student-join/WordCloudResponseForm";
import pollStyles from "./student-join/poll.module.css";
import quizStyles from "./student-join/quiz.module.css";
import learningCheckStyles from "./student-join/learning-check.module.css";
import stepStyles from "./student-join/prepared-step.module.css";
import { emptyPollParticipantState, sendPollVote, type PollParticipantState, type PollState } from "@/lib/poll-api";
import { emptyQuizParticipantState, quizOptionMatchesAnswer, sendQuizAnswer, type QuizParticipantState, type QuizState } from "@/lib/quiz-api";
import { emptyLearningCheckParticipantState, fetchParticipantLearningCheck, submitLearningCheckAnswer, type LearningCheckParticipantSignal, type LearningCheckParticipantState } from "@/lib/learning-check-api";
import { reconnectDelayMs, type BuzzerParticipantState, type OwnTeamState, type ParticipantRuntimeSnapshot, type PublicBossState, type PublicBuzzerState } from "@/lib/runtime-snapshot";

import OwnTeamCard from "@/components/student/OwnTeamCard";

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível concluir a operação.";
}

type JoinProps = {
  embedded?: boolean; initialCode?: string; memberAccess?: StudentJoinAccess; onMemberExit?: (reason?: string) => void;
};
const subscribeBrowser = () => () => {};
const browserSnapshot = () => true;
const serverSnapshot = () => false;
function subscribeOnline(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => { window.removeEventListener("online", listener); window.removeEventListener("offline", listener); };
}
const readOnline = () => navigator.onLine;

type JoinEntry = {
  session: PublicSession; access: StudentJoinAccess | null;
  recognition: DeviceRecognition | null; deviceToken: string | null;
};

async function readJoinEntry(normalized: string, isCurrent: () => boolean): Promise<JoinEntry | null> {
  const result = await fetchPublicSession(normalized);
  if (!isCurrent()) return null;
  const key = studentAccessStorageKey(result.code);
  const saved = window.sessionStorage.getItem(key);
  const restored = restoreStudentAccess(saved, result.sessionId);
  if (saved && !restored) window.sessionStorage.removeItem(key);
  let recognition: DeviceRecognition | null = null;
  let deviceToken: string | null = null;
  if (!restored) {
    const claimKey = deviceClaimStorageKey(result.classroomId);
    const rememberedToken = window.localStorage.getItem(claimKey);
    if (rememberedToken) {
      try {
        const candidate = await recognizeRememberedDevice(result.code, rememberedToken);
        if (!isCurrent()) return null;
        recognition = candidate;
        deviceToken = rememberedToken;
      } catch {
        if (!isCurrent()) return null;
        window.localStorage.removeItem(claimKey);
      }
    }
  }
  return isCurrent() ? {session: result, access: restored, recognition, deviceToken} : null;
}

export default function StudentJoinFlow(props: JoinProps) {
  const browser = useSyncExternalStore(subscribeBrowser, browserSnapshot, serverSnapshot);
  return <JoinRuntime key={JSON.stringify([browser, props.initialCode, props.memberAccess?.token])} browser={browser} {...props} />;
}
function JoinRuntime({ embedded = false, initialCode = "", memberAccess, onMemberExit, browser }: JoinProps & {browser: boolean}) {
  const router = useRouter();
  const memberMode = memberAccess !== undefined;
  const [focusMode, setFocusMode] = useState(false);
  const [entryCode] = useState(() => normalizeJoinCode(browser ? new URLSearchParams(window.location.search).get("code") || initialCode : initialCode));
  const [code, setCode] = useState(entryCode);
  const { scale: studentScale, reducedMotion } = useStudentPreferences();
  const [session, setSession] = useState<PublicSession | null>(null);
  const [identity, setIdentity] = useState("");
  const [access, setAccess] = useState<StudentJoinAccess | null>(memberAccess ?? null);
  const [recognizedDevice, setRecognizedDevice] = useState<DeviceRecognition | null>(null);
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [rememberDevice, setRememberDevice] = useState(true);
  const [hasRememberedClassroom, setHasRememberedClassroom] = useState(() => browser && !embedded && studyDeviceClaims().length > 0);
  const [buzzer, setBuzzer] = useState<PublicBuzzerState>({ status: "IDLE", presses: [] });
  const [buzzerParticipant, setBuzzerParticipant] = useState<BuzzerParticipantState>({ roundId: null, position: null });
  const [boss, setBoss] = useState<PublicBossState | null>(null);
  const [ownTeam, setOwnTeam] = useState<{ owner: StudentJoinAccess; state: OwnTeamState } | null>(null);
  const [wordCloud, setWordCloud] = useState<WordCloudState>({ round: null });
  const [poll, setPoll] = useState<PollState>({ round: null });
  const [quiz, setQuiz] = useState<QuizState>({ round: null });
  const [liveStage, setLiveStage] = useState<LiveStageState>(() => emptyLiveStageState());
  const [wordCloudParticipant, setWordCloudParticipant] = useState<WordCloudParticipantState>(emptyWordCloudParticipantState());
  const [pollParticipant, setPollParticipant] = useState<PollParticipantState>(emptyPollParticipantState());
  const [quizParticipant, setQuizParticipant] = useState<QuizParticipantState>(emptyQuizParticipantState());
  const [learningCheckParticipant, setLearningCheckParticipant] = useState<LearningCheckParticipantState>(emptyLearningCheckParticipantState());
  const [learningCheckSubmitting, setLearningCheckSubmitting] = useState(false);
  const [selfConfidenceSubmitting, setSelfConfidenceSubmitting] = useState(false);
  const [quizDraftAnswer, setQuizDraftAnswer] = useState<string | boolean | null>(null);
  const [quizSubmitting, setQuizSubmitting] = useState(false);
  const [loading, setLoading] = useState(Boolean(browser && entryCode && !memberMode));
  const [error, setError] = useState("");
  const [socketState, setSocketState] = useState<"offline" | "connecting" | "reconnecting" | "online">(memberAccess ? "connecting" : "offline");
  const browserOnline = useSyncExternalStore(subscribeOnline, readOnline, browserSnapshot);
  const [sessionFinished, setSessionFinished] = useState(false);
  const [liveSection, setLiveSection] = useState<"dynamic" | "materials" | "activities">("dynamic");
  const [reconnectVersion, setReconnectVersion] = useState(0);
  const socketRef = useRef<WebSocket | null>(null);
  const reconnectAttemptRef = useRef(0);
  const lookupRevision = useRef(0);
  const [socketScope, setSocketScope] = useState({access, reconnectVersion, sessionFinished});
  if (socketScope.access !== access || socketScope.reconnectVersion !== reconnectVersion || socketScope.sessionFinished !== sessionFinished) {
    setSocketScope({access, reconnectVersion, sessionFinished});
    setOwnTeam(null);
    setSocketState(access && !sessionFinished && browserOnline ? "connecting" : "offline");
    if (socketScope.access !== access) {
      // No private snapshot or pending answer from the prior identity survives.
      setBuzzer({status: "IDLE", presses: []});
      setBuzzerParticipant({roundId: null, position: null});
      setBoss(null);
      setWordCloud({round: null});
      setPoll({round: null});
      setQuiz({round: null});
      setLiveStage(emptyLiveStageState());
      setWordCloudParticipant(emptyWordCloudParticipantState());
      setPollParticipant(emptyPollParticipantState());
      setQuizParticipant(emptyQuizParticipantState());
      setLearningCheckParticipant(emptyLearningCheckParticipantState());
      setQuizDraftAnswer(null);
      setLiveSection("dynamic");
    }
  }

  function applyJoinEntry(entry: JoinEntry) {
    setCode(entry.session.code);
    setSession(entry.session);
    setAccess(entry.access);
    setRecognizedDevice(entry.recognition);
    setDeviceToken(entry.deviceToken);
    if (!embedded) window.history.replaceState(null, "", `/join?code=${encodeURIComponent(entry.session.code)}`);
  }
  function entryFailure(caught: unknown) {
    setSession(null);
    setAccess(null);
    setError(messageOf(caught));
  }

  async function resolveCode(nextCode: string) {
    const normalized = normalizeJoinCode(nextCode);
    if (!normalized) return;
    if (normalized.startsWith("J-")) {
      router.push(`/learn/journeys?redeem=${encodeURIComponent(normalized)}`);
      return;
    }
    const revision = ++lookupRevision.current;
    const isCurrent = () => revision === lookupRevision.current;
    setLoading(true);
    setError("");
    try {
      const result = await readJoinEntry(normalized, isCurrent);
      if (result && isCurrent()) applyJoinEntry(result);
    } catch (caught) {
      if (isCurrent()) entryFailure(caught);
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }

  const acceptInitialEntry = useEffectEvent((entry: JoinEntry) => applyJoinEntry(entry));
  const rejectInitialEntry = useEffectEvent((caught: unknown) => entryFailure(caught));
  const routeJourney = useEffectEvent((normalized: string) => router.push(`/learn/journeys?redeem=${encodeURIComponent(normalized)}`));

  async function recoverParticipantAccess(message: string, isCurrent: () => boolean) {
    if (!isCurrent()) return;
    if (memberMode) { onMemberExit?.(message); return; }
    if (!session) {
      setAccess(null);
      setError(message);
      return;
    }
    window.sessionStorage.removeItem(studentAccessStorageKey(session.code));
    const rememberedToken = window.localStorage.getItem(deviceClaimStorageKey(session.classroomId));
    if (!rememberedToken) {
      setAccess(null);
      setError(`${message} Identifique-se novamente para continuar.`);
      return;
    }
    setSocketState("connecting");
    try {
      const nextAccess = await joinRememberedDevice(session.code, rememberedToken);
      if (!isCurrent()) return;
      window.sessionStorage.setItem(studentAccessStorageKey(session.code), JSON.stringify(nextAccess));
      setDeviceToken(rememberedToken);
      setAccess(nextAccess);
      setError("");
    } catch {
      if (!isCurrent()) return;
      window.localStorage.removeItem(deviceClaimStorageKey(session.classroomId));
      setDeviceToken(null);
      setAccess(null);
      setError(`${message} Identifique-se novamente para continuar.`);
    }
  }

  useEffect(() => {
    const onOffline = () => {
      setSocketState("offline");
      // A formerly connected socket cannot be considered authoritative while offline.
      socketRef.current?.close();
    };
    const onOnline = () => {
      reconnectAttemptRef.current = 0;
      setReconnectVersion((value) => value + 1);
    };
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!browser || memberMode || !entryCode) return;
    if (entryCode.startsWith("J-")) {
      routeJourney(entryCode);
      return;
    }
    let active = true;
    const revision = ++lookupRevision.current;
    const isCurrent = () => active && revision === lookupRevision.current;
    void readJoinEntry(entryCode, isCurrent)
      .then(entry => { if (entry && isCurrent()) acceptInitialEntry(entry); })
      .catch(caught => { if (isCurrent()) rejectInitialEntry(caught); })
      .finally(() => { if (isCurrent()) setLoading(false); });
    return () => { active = false; };
  }, [browser, memberMode, entryCode]);

  const recoverCurrentAccess = useEffectEvent((message: string, isCurrent: () => boolean) => recoverParticipantAccess(message, isCurrent));

  useEffect(() => {
    if (!access || sessionFinished) return;
    let active = true;
    let authFailed = false;
    let reconnectTimer: number | undefined;
    let teamTimer: number | undefined;
    let teamResponseTimer: number | undefined;
    let teamDirty = false;
    let teamInFlight = false;
    let authenticated = false;
    let snapshotSeen = false;
    let pendingTeam: OwnTeamState | null = null;

    function applyTeam(state: OwnTeamState | null) {
      setOwnTeam(state?.sessionId === access!.sessionId ? { owner: access!, state } : null);
    }

    // Coalesce bursts of XP changes. No team identifiers ever leave the learner.
    function requestTeam() {
      if (!active || !authenticated || !snapshotSeen || teamInFlight || teamTimer !== undefined) return;
      teamTimer = window.setTimeout(() => {
        teamTimer = undefined;
        if (!active || socket.readyState !== WebSocket.OPEN) return;
        teamDirty = false;
        teamInFlight = true;
        socket.send(JSON.stringify({ type: "OWN_TEAM_REQUEST" }));
        // A missing response must not keep a stale team visible indefinitely.
        teamResponseTimer = window.setTimeout(() => {
          if (active && teamInFlight) socket.close();
        }, 6000);
      }, 500);
    }

    const socket = connectSessionSocket(access.sessionId, (event: SessionRealtimeEvent) => {
      if (!active || event.sessionId !== access.sessionId) return;
      if (event.type === "AUTH_OK") {
        authenticated = true;
        if (snapshotSeen) {
          if (teamDirty) requestTeam();
          else applyTeam(pendingTeam);
        }
        reconnectAttemptRef.current = 0;
        if (snapshotSeen) setSocketState("online");
        setError("");
      }
      setLiveStage((shown) => stageFromEvent(shown, event));
      if (event.type === "RUNTIME_SNAPSHOT") {
        const runtime = event.payload as ParticipantRuntimeSnapshot;
        if (event.sessionId === access.sessionId) {
          snapshotSeen = true;
          pendingTeam = runtime.ownTeam ?? null;
          if (authenticated) {
            if (teamDirty) requestTeam();
            else applyTeam(pendingTeam);
          }
        }
        setBuzzer(runtime.buzzer);
        setBuzzerParticipant(runtime.buzzerParticipant);
        setWordCloud(runtime.wordCloud);
        setWordCloudParticipant(runtime.wordCloudParticipant);
        setPoll(runtime.poll);
        setPollParticipant(runtime.pollParticipant);
        setQuiz(runtime.quiz);
        setQuizParticipant(runtime.quizParticipant);
        setLearningCheckParticipant(runtime.learningCheckParticipant ?? emptyLearningCheckParticipantState());
        setBoss(runtime.boss ?? null);
        if (authenticated) setSocketState("online");
      }
      if (event.type === "SESSION_TEAM_CHANGED" && event.sessionId === access.sessionId) {
        teamDirty = true;
        setOwnTeam(null);
        requestTeam();
      }
      if (event.type === "OWN_TEAM_STATE" && event.sessionId === access.sessionId && authenticated && snapshotSeen && teamInFlight) {
        teamInFlight = false;
        if (teamResponseTimer !== undefined) window.clearTimeout(teamResponseTimer);
        teamResponseTimer = undefined;
        if (teamDirty) requestTeam();
        else applyTeam(event.payload as OwnTeamState | null);
      }
      if (event.type === "BUZZER_STATE") setBuzzer(event.payload as PublicBuzzerState);
      if (event.type === "BUZZER_PARTICIPANT_STATE") setBuzzerParticipant(event.payload as BuzzerParticipantState);
      if (event.type === "BOSS_STATE") setBoss(event.payload as PublicBossState);
      if (event.type === "WORD_CLOUD_STATE") {
        const state = event.payload as WordCloudState;
        setWordCloud(state);
        setWordCloudParticipant((current) => {
          const round = state.round;
          if (!round || current.roundId === round.id) return current;
          return {
            roundId: round.id,
            canSubmit: round.status === "COLLECTING",
            maxWords: round.maxWordsPerParticipant,
            remainingWords: round.status === "COLLECTING" ? round.maxWordsPerParticipant : 0,
            submittedWords: [],
          };
        });
      }
      if (event.type === "WORD_CLOUD_PARTICIPANT_STATE") {
        setWordCloudParticipant(event.payload as WordCloudParticipantState);
      }
      if (event.type === "POLL_STATE") {
        const state = event.payload as PollState;
        setPoll(state);
        setPollParticipant((current) => state.round && current.roundId !== state.round.id
          ? { roundId: state.round.id, canVote: state.round.status !== "CLOSED", selectedOptionId: null }
          : current);
      }
      if (event.type === "POLL_PARTICIPANT_STATE") {
        setPollParticipant(event.payload as PollParticipantState);
      }
      if (event.type === "LEARNING_CHECK_STATE") {
        const signal = event.payload as LearningCheckParticipantSignal;
        if (signal?.runId) {
          void fetchParticipantLearningCheck(access.code, access.token)
            .then(next => { if (active) setLearningCheckParticipant(next); })
            .catch(caught => { if (active) setError(messageOf(caught)); });
        }
      }
      if (event.type === "QUIZ_STATE") {
        const state = event.payload as QuizState;
        setQuiz(state);
        setQuizParticipant((current) => {
          const round = state.round;
          if (!round) return emptyQuizParticipantState();
          if (current.roundId !== round.id) {
            return {
              ...emptyQuizParticipantState(),
              roundId: round.id,
              status: round.status,
              canAnswer: round.status === "OPEN",
              resultsVisible: round.publicResultsVisible,
              correctAnswer: round.publicResultsVisible ? round.correctAnswer : null,
            };
          }
          return {
            ...current,
            status: round.status,
            canAnswer: round.status === "OPEN",
            resultsVisible: round.publicResultsVisible,
            correctAnswer: round.publicResultsVisible ? round.correctAnswer : null,
          };
        });
      }
      if (event.type === "SESSION_FINISHED") {
        setSessionFinished(true);
        setOwnTeam(null);
        if (!memberMode) window.sessionStorage.removeItem(studentAccessStorageKey(access.code));
        setBuzzer({ status: "CLOSED", presses: [] });
        setPollParticipant(emptyPollParticipantState());
        setQuizParticipant(emptyQuizParticipantState());
        setLearningCheckParticipant(emptyLearningCheckParticipantState());
      }
      if (event.type === "AUTH_FAILED") {
        authFailed = true;
        setSocketState("offline");
        const payload = event.payload as { message?: string };
        void recoverCurrentAccess(payload?.message || "Sua identificação temporária expirou.", () => active);
      }
      if (event.type === "ERROR") {
        const payload = event.payload as { message?: string };
        setError(payload?.message || "Erro na conexão em tempo real.");
      }
    }, access.token);
    socketRef.current = socket;
    socket.onopen = () => { if (active) setSocketState("connecting"); };
    socket.onerror = () => { if (active && !authFailed) setSocketState("reconnecting"); };
    socket.onclose = (event) => {
      if (!active || authFailed) return;
      if (event.code === 1008) {
        authFailed = true;
        setSocketState("offline");
        void recoverCurrentAccess(event.reason || "Sua identificação temporária expirou.", () => active);
        return;
      }
      if (!navigator.onLine) {
        setSocketState("offline");
        return; // Wait for the online event; don't hammer the backend while disconnected.
      }
      setSocketState("reconnecting");
      const delay = reconnectDelayMs(reconnectAttemptRef.current);
      reconnectAttemptRef.current += 1;
      reconnectTimer = window.setTimeout(() => setReconnectVersion((value) => value + 1), delay);
    };
    return () => {
      active = false;
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      if (teamTimer !== undefined) window.clearTimeout(teamTimer);
      if (teamResponseTimer !== undefined) window.clearTimeout(teamResponseTimer);
      socketRef.current = null;
      socket.close();
    };
  }, [access, memberMode, sessionFinished, reconnectVersion]);

  async function submitCode(event: FormEvent) {
    event.preventDefault();
    await resolveCode(code);
  }

  async function submitIdentity(event: FormEvent) {
    event.preventDefault();
    if (!session || !identity.trim()) return;
    setLoading(true);
    setError("");
    try {
      const result = await joinSession(session.code, identity.trim(), rememberDevice);
      window.sessionStorage.setItem(studentAccessStorageKey(session.code), JSON.stringify(result.access));
      if (result.deviceToken) {
        window.localStorage.setItem(deviceClaimStorageKey(session.classroomId), result.deviceToken);
        setDeviceToken(result.deviceToken);
        setHasRememberedClassroom(true);
      }
      setRecognizedDevice(null);
      setAccess(result.access);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setLoading(false);
    }
  }

  async function enterRememberedDevice() {
    if (!session || !deviceToken) return;
    setLoading(true);
    setError("");
    try {
      const result = await joinRememberedDevice(session.code, deviceToken);
      window.sessionStorage.setItem(studentAccessStorageKey(session.code), JSON.stringify(result));
      setAccess(result);
      setRecognizedDevice(null);
    } catch (caught) {
      window.localStorage.removeItem(deviceClaimStorageKey(session.classroomId));
      setRecognizedDevice(null);
      setDeviceToken(null);
      setError(messageOf(caught));
    } finally {
      setLoading(false);
    }
  }

  function forgetRememberedDevice() {
    if (!session) return;
    const token = deviceToken;
    window.localStorage.removeItem(deviceClaimStorageKey(session.classroomId));
    setHasRememberedClassroom(studyDeviceClaims().length > 0);
    setRecognizedDevice(null);
    setDeviceToken(null);
    if (token) void revokeRememberedDevice(token).catch(() => undefined);
  }

  function confirmLeaveSession() {
    if (window.confirm("Sair da sessão? Respostas ainda não salvas podem ser perdidas.")) leaveSession();
  }

  function leaveSession() {
    if (!access) return;
    if (memberMode) { onMemberExit?.(); return; }
    // Leave this short-lived session, while preserving the optional remembered enrolment.
    if (!memberMode) window.sessionStorage.removeItem(studentAccessStorageKey(access.code));
    socketRef.current?.close();
    setAccess(null);
    setSession(null);
    setRecognizedDevice(null);
    setDeviceToken(null);
    setError("");
    setCode("");
    setSessionFinished(false);
    setLiveSection("dynamic");
    if (!embedded) window.history.replaceState(null, "", "/join");
  }

  function reconnectNow() {
    if (!access || sessionFinished || !navigator.onLine) return;
    reconnectAttemptRef.current = 0;
    setError("");
    setSocketState("connecting");
    setReconnectVersion((value) => value + 1);
  }

  function pressBuzzer() {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN || buzzer.status !== "OPEN") return;
    socket.send(JSON.stringify({ type: "BUZZER_PRESS" }));
  }

  function submitWords(words: string[]) {
    const socket = socketRef.current;
    if (!socket || !wordCloud.round || wordCloud.round.status !== "COLLECTING") return;
    if (!sendWordCloudSubmission(socket, words)) {
      setError("A conexão em tempo real ainda não está pronta.");
    }
    // Keep typed values until the authoritative participant state acknowledges new words.
  }

  function votePoll(optionId: string) {
    const socket = socketRef.current;
    if (!socket || !poll.round || !pollParticipant.canVote) return;
    if (!sendPollVote(socket, optionId)) {
      setError("A conexão em tempo real ainda não está pronta.");
    }
  }

  async function answerQuiz(answer: string | boolean) {
    if (!access || !quiz.round || !quizParticipant.canAnswer || quizSubmitting) return;
    const previousAnswer = quizParticipant.answer;
    setQuizDraftAnswer(answer);
    setQuizSubmitting(true);
    setError("");
    try {
      const participantState = await sendQuizAnswer(access.code, quiz.round.id, access.token, answer);
      setQuizParticipant(participantState);
      setQuizDraftAnswer(participantState.answer);
    } catch (caught) {
      setQuizDraftAnswer(previousAnswer);
      setError(messageOf(caught));
    } finally {
      setQuizSubmitting(false);
    }
  }

  async function submitSelfConfidence(level: SelfConfidence) {
    if (!access || !learningCheckParticipant.runId || !learningCheckParticipant.answered
        || !learningCheckParticipant.acceptsResponses || !browserOnline || selfConfidenceSubmitting) return;
    const runId = learningCheckParticipant.runId;
    setSelfConfidenceSubmitting(true);
    setError("");
    try {
      const recorded = await recordSelfConfidence(access.code, runId, access.token, level);
      setLearningCheckParticipant((current) => current.runId === runId
        ? { ...current, selfConfidence: recorded.level } : current);
    } catch (cause) { setError(messageOf(cause)); }
    finally { setSelfConfidenceSubmitting(false); }
  }

  async function answerLearningCheck(optionKey: string) {
    if (!access || !learningCheckParticipant.runId
        || !learningCheckParticipant.acceptsResponses || learningCheckSubmitting) return;
    setLearningCheckSubmitting(true);
    setError("");
    try {
      const next = await submitLearningCheckAnswer(
        access.code,
        learningCheckParticipant.runId,
        access.token,
        optionKey,
      );
      setLearningCheckParticipant(next);
    } catch (caught) {
      setError(messageOf(caught));
    } finally {
      setLearningCheckSubmitting(false);
    }
  }

  const myPress = useMemo(
    () => buzzerParticipant.roundId && buzzerParticipant.roundId === buzzer.roundId && buzzerParticipant.position
      ? { position: buzzerParticipant.position }
      : undefined,
    [buzzer.roundId, buzzerParticipant.roundId, buzzerParticipant.position],
  );
  const materialsOnline = Boolean(access && (session || memberMode) && !sessionFinished && browserOnline && socketState === "online");
  const materialCatalog = useLessonMaterialCatalog(access?.code ?? "", access?.token ?? "", materialsOnline);
  const winner = buzzer.presses[0];
  const activeQuizRound = quiz.round;
  const activeQuizQuestion = activeQuizRound?.question ?? null;

  const [previousQuizRound, setPreviousQuizRound] = useState(activeQuizRound?.id);
  if (previousQuizRound !== activeQuizRound?.id) {
    setPreviousQuizRound(activeQuizRound?.id);
    setQuizDraftAnswer(null);
  }

  const Shell = embedded ? "div" : "main";
  return (
    <Shell className="student-join-shell" data-arena-focus={memberMode && focusMode ? "true" : undefined} data-member-arena={memberMode ? "true" : undefined} data-live-session={access ? "true" : undefined} style={{ "--student-content-scale": studentScale } as React.CSSProperties} data-student-motion={reducedMotion ? "reduce" : undefined}>
      <section className="student-join-card">
        {!embedded && !access && <div className="student-brand"><RamuviLockup className="student-join-lockup" /><small>Participação na Arena</small></div>}

        {!embedded && !session && hasRememberedClassroom && !code.trim() && (
          <section className="student-return-access" aria-label="Voltar para minhas turmas">
            <div>
              <span className="student-return-kicker">ACESSO SALVO NESTE DISPOSITIVO</span>
              <h2>Já estuda por aqui?</h2>
              <p>Retome suas Jornadas ou encontre uma sessão em andamento sem digitar outro código. O vínculo continua sujeito à validade do acesso salvo.</p>
            </div>
            <div className="student-return-actions">
              <Link href="/learn/journeys" className="student-return-primary">Continuar meus estudos</Link>
              <Link href="/learn/live" className="student-return-secondary">Sessões das minhas turmas</Link>
            </div>
          </section>
        )}

        {!session && !memberMode && (
          <form className="student-join-form" onSubmit={submitCode}>
            <div className="student-join-heading"><span>ENTRAR</span><h1>Código de acesso</h1><p>Use o código da sessão da Arena ou o código J-... de uma Jornada compartilhada pelo professor.</p></div>
            <input className="student-code-input" aria-label="Código da sessão" value={code} onChange={(event) => setCode(event.target.value.toUpperCase())} maxLength={8} placeholder="ABC123" autoFocus />
            <button className="student-primary-button" disabled={loading || !code.trim()}>{loading ? "Validando..." : "Continuar"}</button>
          </form>
        )}

        {session && !access && recognizedDevice && (
          <div className="student-join-form">
            <button type="button" className="student-back-button" onClick={() => { setSession(null); setCode(""); setRecognizedDevice(null); setDeviceToken(null); }}>← trocar código</button>
            <div className="student-session-context"><span>{session.classroomName}</span><strong>{session.sessionTitle}</strong><small>Código {session.code}</small></div>
            <div className="student-join-heading"><span>DISPOSITIVO RECONHECIDO</span><h1>Entrar como {recognizedDevice.displayName}?</h1><p>Este dispositivo foi lembrado nesta turma. A aula atual ainda receberá um token temporário próprio.</p></div>
            <button type="button" className="student-primary-button" disabled={loading} onClick={() => void enterRememberedDevice()}>{loading ? "Entrando..." : `Entrar como ${recognizedDevice.displayName}`}</button>
            <button type="button" className="student-secondary-button" disabled={loading} onClick={forgetRememberedDevice}>Não sou {recognizedDevice.displayName}</button>
          </div>
        )}

        {session && !access && !recognizedDevice && (
          <form className="student-join-form" onSubmit={submitIdentity}>
            <button type="button" className="student-back-button" onClick={() => { setSession(null); setCode(""); setDeviceToken(null); }}>← trocar código</button>
            <div className="student-session-context"><span>{session.classroomName}</span><strong>{session.sessionTitle}</strong><small>Código {session.code}</small></div>
            <div className="student-join-heading"><span>IDENTIFICAÇÃO</span><h1>Quem é você?</h1><p>Use sua matrícula, e-mail, nome completo ou nome de exibição cadastrado na turma.</p></div>
            <input className="student-identity-input" value={identity} onChange={(event) => setIdentity(event.target.value)} placeholder="Matrícula, e-mail ou nome" autoComplete="off" autoCapitalize="none" autoFocus />
            <label className="student-remember-device"><input type="checkbox" checked={rememberDevice} onChange={(event) => setRememberDevice(event.target.checked)} /><span><strong>Lembrar neste dispositivo</strong><small>Salva apenas um identificador opaco; seu nome continua no servidor.</small></span></label>
            <button className="student-primary-button" disabled={loading || !identity.trim()}>{loading ? "Entrando..." : "Entrar na sessão"}</button>
          </form>
        )}

        {access && (
          <div className="student-live-view">
            <header className="student-live-header">
              <div className="student-live-brand-row">
                <div className="student-live-brand">{!memberMode && <RamuviLockup className="student-live-lockup" />}<span>Arena</span></div>
                {memberMode && <button type="button" className="student-leave-session" aria-pressed={focusMode} onClick={() => setFocusMode(value => !value)}>{focusMode ? "Sair do modo foco" : "Modo foco"}</button>}
                <span className={`student-connection ${socketState}`} role="status" aria-live="polite"><i aria-hidden="true" />{socketState === "online" ? "Conectado" : socketState === "connecting" ? "Conectando…" : socketState === "reconnecting" ? "Reconectando…" : "Offline"}</span>
                <button type="button" className="student-leave-session student-leave-icon" aria-label="Sair da sessão" title="Sair da sessão" onClick={confirmLeaveSession}>
                  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9" /></svg>
                </button>
              </div>
              <div className="student-live-top">
                <div><span className="student-live-kicker">{access.classroomName}</span><h1>{access.displayName}</h1><p>{access.sessionTitle}</p></div>
              </div>
            </header>

            {!sessionFinished && browserOnline && socketState === "online" && ownTeam?.owner === access && ownTeam.state.team && liveSection === "dynamic" && (
              <OwnTeamCard team={ownTeam.state.team} />
            )}

            {!browserOnline && (
              <div className="student-network-warning" role="status">
                <strong>Sem internet</strong>
                <span>
                  A interface continua disponível, mas respostas e o estado da sessão dependem do servidor.
                </span>
              </div>
            )}

            {browserOnline && (socketState === "reconnecting" || socketState === "offline") && (
              <div className="public-live-reconnect" role="status">
                <span>
                  Conexão interrompida. Mantendo apenas a interface enquanto buscamos o estado autoritativo.
                </span>
                <button type="button" onClick={reconnectNow}>Tentar agora</button>
              </div>
            )}

            {access.profileComplete === false && deviceToken && (
              <a className="student-profile-prompt" href="/learn/conta">
                <strong>Complete seu cadastro</strong>
                <span>Informe seu nome completo no perfil.</span>
              </a>
            )}


            <nav className="student-live-sections" aria-label="Seções da sessão">
              {([["dynamic", "Dinâmica"], ["materials", "Materiais"], ["activities", "Atividades"]] as const).map(([id, label]) => (
                <button type="button" key={id} aria-pressed={liveSection === id}
                  onClick={() => setLiveSection(id)} aria-describedby={id === "materials" && materialsOnline && !materialCatalog.error && !materialCatalog.loading ? "student-material-count" : undefined}>{label}{id === "materials" && materialsOnline && !materialCatalog.error && !materialCatalog.loading && materialCatalog.items.length > 0 && <span className="student-material-count" aria-hidden="true">{materialCatalog.items.length}</span>}</button>
              ))}
            </nav>
            <span className="sr-only" id="student-material-count">{materialCatalog.items.length === 1 ? "1 material disponível" : materialCatalog.items.length + " materiais disponíveis"}</span>
            <div className={materialCatalog.notice && liveSection !== "materials" ? "student-material-notice" : "sr-only"}><span role="status" aria-live="polite">{materialCatalog.notice}</span>{materialCatalog.notice && liveSection !== "materials" && <button type="button" onClick={() => setLiveSection("materials")}>Ver materiais</button>}</div>

            <div className="student-live-section" hidden={liveSection !== "dynamic" || liveStage.primary.type !== "MATERIAL"}>
              {!sessionFinished && liveStage.sessionId === access.sessionId
                && liveStage.primary.type === "MATERIAL" && liveStage.primary.sourceId && (
                <StudentPresentedMaterial key={access.sessionId + ":" + liveStage.primary.sourceId}
                  code={access.code} publicationId={liveStage.primary.sourceId}
                  anchor={liveStage.primary.sectionAnchor ?? null} connected={socketState === "online"}
                  reducedMotion={reducedMotion} />
              )}
            </div>

            {liveSection === "materials" && (sessionFinished
              ? <p role="status">A sessão foi encerrada. Os materiais desta sessão não estão mais disponíveis.</p>
              : !materialsOnline ? <p role="status">Conecte-se à sessão para consultar os materiais.</p>
              : <StudentLessonMaterials key={access.sessionId + ":" + access.token} code={access.code} token={access.token} catalog={materialCatalog} />)}

            <div className="student-live-section" hidden={liveSection !== "dynamic"}>
            {!sessionFinished && liveStage.primary.type === "QUESTION" && liveStage.primary.step?.question && (
              <section className={stepStyles.card}>
                <div className={stepStyles.heading}>
                  <span>QUESTÃO · ROTEIRO DA ARENA</span>
                  <h2>{liveStage.primary.step.question.statement}</h2>
                </div>
                {liveStage.primary.step.instructions && (
                  <p className={stepStyles.instructions}>{liveStage.primary.step.instructions}</p>
                )}
                {liveStage.primary.step.question.code && (
                  <pre className={stepStyles.code}><code>{liveStage.primary.step.question.code}</code></pre>
                )}
                {liveStage.primary.step.question.options.length > 0 && (
                  <div className={stepStyles.options}>
                    {liveStage.primary.step.question.options.map((option, index) => (
                      <div className={stepStyles.option} key={option.id}>
                        <b>{String.fromCharCode(65 + index)}</b>
                        <span>{option.text}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {!sessionFinished && liveStage.primary.type === "QUIZ" && activeQuizRound && activeQuizQuestion && (
              <section className={`${quizStyles.card} ${quizSubmitting ? quizStyles.submitting : ""}`}>
                <div className={quizStyles.heading}>
                  <div>
                    <span>QUIZ DA ARENA</span>
                    <h2>{activeQuizQuestion.statement}</h2>
                  </div>
                  <strong>
                    {activeQuizRound.status === "OPEN"
                      ? "RESPONDENDO"
                      : activeQuizRound.status === "LOCKED"
                        ? "BLOQUEADO"
                        : activeQuizRound.status === "REVEALED"
                          ? "REVELADO"
                          : activeQuizRound.status === "CLOSED"
                            ? "ENCERRADO"
                            : "PREPARADO"}
                  </strong>
                </div>

                {activeQuizQuestion.code && (
                  <pre className={quizStyles.code}><code>{activeQuizQuestion.code}</code></pre>
                )}

                <p className={quizStyles.hint}>
                  {activeQuizRound.status === "OPEN"
                    ? "Selecione sua resposta. Enquanto a rodada estiver aberta, você pode alterar sua escolha."
                    : quizParticipant.answered
                      ? "Sua resposta foi registrada. Aguarde a condução do professor."
                      : "As respostas desta rodada não estão mais abertas."}
                </p>

                {quizParticipant.answered && (
                  <div className={quizStyles.done}>
                    Resposta registrada
                    {activeQuizRound.status === "OPEN"
                      ? " · você ainda pode alterar sua escolha."
                      : " · sua escolha está bloqueada."}
                  </div>
                )}

                <div className={quizStyles.options} role="radiogroup" aria-label="Alternativas da questão">
                  {activeQuizQuestion.options.map((option, index) => {
                    const answer: string | boolean = activeQuizQuestion.type === "TRUE_FALSE"
                      ? option.id === "true"
                      : option.id;
                    const selected = quizOptionMatchesAnswer(option.id, quizDraftAnswer ?? quizParticipant.answer);
                    return (
                      <button
                        type="button"
                        key={option.id}
                        className={`${quizStyles.option} ${selected ? quizStyles.selected : ""}`}
                        disabled={!quizParticipant.canAnswer || quizSubmitting || !browserOnline}
                        role="radio"
                        aria-checked={selected}
                        onClick={() => void answerQuiz(answer)}
                      >
                        <span className={quizStyles.letter}>
                          {activeQuizQuestion.type === "TRUE_FALSE"
                            ? (option.id === "true" ? "V" : "F")
                            : String.fromCharCode(65 + index)}
                        </span>
                        <span>{option.text}</span>
                      </button>
                    );
                  })}
                </div>

                {!quizParticipant.resultsVisible && (
                  <div className={quizStyles.protected}>
                    A correção permanece protegida até o professor revelar o resultado.
                  </div>
                )}

                <div className={quizStyles.meta}>
                  <span>{activeQuizRound.totalAnswers} resposta(s) recebida(s)</span>
                  <span>{activeQuizQuestion.points} XP previsto(s) na questão</span>
                </div>
              </section>
            )}

            {!sessionFinished
              && liveStage.primary.type === "LEARNING_CHECK"
              && learningCheckParticipant.runId === liveStage.primary.sourceId
              && (
                <section className={`${learningCheckStyles.card} ${learningCheckSubmitting ? learningCheckStyles.submitting : ""}`}>
                  <div className={learningCheckStyles.heading}>
                    <div>
                      <span>VERIFICAR APRENDIZAGEM</span>
                      <h2>{learningCheckParticipant.prompt || "Verificação em andamento"}</h2>
                    </div>
                    <strong>
                      {learningCheckParticipant.resultsVisiblePublicly
                        ? "CORREÇÃO"
                        : learningCheckParticipant.acceptsResponses
                          ? "RESPONDENDO"
                          : learningCheckParticipant.status === "CLOSED"
                            ? "ENCERRADA"
                            : "BLOQUEADA"}
                    </strong>
                  </div>

                  {learningCheckParticipant.learningTargetTitle && (
                    <span className={learningCheckStyles.target}>
                      {learningCheckParticipant.learningTargetTitle}
                    </span>
                  )}

                  <p className={learningCheckStyles.hint}>
                    {learningCheckParticipant.acceptsResponses
                      ? "Escolha uma alternativa. Enquanto a verificação estiver aberta, você pode alterar sua resposta."
                      : learningCheckParticipant.answered
                        ? "Sua resposta está registrada. Aguarde a condução do professor."
                        : "As respostas não estão mais abertas."}
                  </p>

                  {learningCheckParticipant.answered && !learningCheckParticipant.resultsVisiblePublicly && (
                    <div className={learningCheckStyles.done}>
                      Resposta registrada
                      {learningCheckParticipant.acceptsResponses
                        ? " · você ainda pode alterar sua escolha."
                        : " · sua escolha está bloqueada."}
                    </div>
                  )}

                  <div className={learningCheckStyles.options} role="radiogroup" aria-label="Alternativas da verificação">
                    {learningCheckParticipant.options.map((option) => {
                      const selected = learningCheckParticipant.selectedOptionKey === option.key;
                      const correct = learningCheckParticipant.resultsVisiblePublicly
                        && learningCheckParticipant.correctOptionKey === option.key;
                      const incorrect = learningCheckParticipant.resultsVisiblePublicly
                        && selected
                        && !correct;
                      return (
                        <button
                          type="button"
                          key={option.key}
                          className={[
                            learningCheckStyles.option,
                            selected ? learningCheckStyles.selected : "",
                            correct ? learningCheckStyles.correct : "",
                            incorrect ? learningCheckStyles.incorrect : "",
                          ].filter(Boolean).join(" ")}
                          disabled={!learningCheckParticipant.acceptsResponses || learningCheckSubmitting || !browserOnline}
                          role="radio"
                          aria-checked={selected}
                          onClick={() => void answerLearningCheck(option.key)}
                        >
                          <span className={learningCheckStyles.letter}>{option.key.toUpperCase()}</span>
                          <span>{option.label}</span>
                          {correct && <span className={learningCheckStyles.marker}>correta</span>}
                          {incorrect && <span className={learningCheckStyles.marker}>sua resposta</span>}
                        </button>
                      );
                    })}
                  </div>

                  {learningCheckParticipant.answered && (
                    <fieldset className={learningCheckStyles.confidence}>
                      <legend>Como você se sentiu ao responder? (opcional)</legend>
                      <p>Esta percepção é privada, não vale pontos e não substitui a correção.</p>
                      <div className={learningCheckStyles.confidenceOptions}>
                        {([
                          ["LOW", "Pouca confiança"],
                          ["MEDIUM", "Confiança média"],
                          ["HIGH", "Muita confiança"],
                          ["SKIPPED", "Prefiro não informar"],
                        ] as const).map(([value, label]) => (
                          <button key={value} type="button" aria-pressed={learningCheckParticipant.selfConfidence === value}
                            disabled={!learningCheckParticipant.acceptsResponses || selfConfidenceSubmitting || !browserOnline}
                            onClick={() => { void submitSelfConfidence(value); }}>
                            {label}
                          </button>
                        ))}
                      </div>
                      {learningCheckParticipant.selfConfidence && <p role="status">Percepção registrada. Nenhuma pontuação foi alterada.</p>}
                    </fieldset>
                  )}

                  {learningCheckParticipant.resultsVisiblePublicly ? (
                    <div className={`${learningCheckStyles.feedback} ${learningCheckParticipant.answered
                      && learningCheckParticipant.selectedOptionKey !== learningCheckParticipant.correctOptionKey
                      ? learningCheckStyles.wrong
                      : ""}`}>
                      {!learningCheckParticipant.answered
                        ? "A correção foi revelada. Você não registrou resposta nesta verificação."
                        : learningCheckParticipant.selectedOptionKey === learningCheckParticipant.correctOptionKey
                          ? "Resposta correta. Esta checagem foi registrada como evidência de aprendizagem."
                          : "Sua resposta não corresponde à alternativa correta. Use o resultado para revisar o conceito."}
                    </div>
                  ) : (
                    <div className={learningCheckStyles.protected}>
                      A correção permanece protegida até o professor revelar o resultado.
                    </div>
                  )}
                </section>
              )}

            {!sessionFinished
              && liveStage.primary.type === "LEARNING_CHECK"
              && learningCheckParticipant.runId !== liveStage.primary.sourceId
              && (
                <div className={wordStyles.waiting} role="status">
                  <span>VERIFICAR APRENDIZAGEM</span>
                  <strong>Sincronizando a verificação</strong>
                  <p>Carregando seu estado individual de resposta.</p>
                </div>
              )}

            {!sessionFinished && liveStage.primary.type === "WORD_CLOUD" && wordCloud.round && (
              <section className={wordStyles.card}>
                <div className={wordStyles.heading}>
                  <div>
                    <span>NUVEM DE PALAVRAS</span>
                    <h2>{wordCloud.round.prompt}</h2>
                  </div>
                  <strong>{wordCloud.round.status === "COLLECTING" ? "COLETANDO" : wordCloud.round.status === "REVEALED" ? "REVELADA" : "ENCERRADA"}</strong>
                </div>

                {wordCloud.round.status === "COLLECTING" ? (
                  <>
                    <WordCloudResponseForm
                      key={wordCloud.round.id}
                      maxWords={wordCloud.round.maxWordsPerParticipant}
                      submittedWords={wordCloudParticipant.roundId === wordCloud.round.id ? wordCloudParticipant.submittedWords : []}
                      disabled={socketState !== "online" || (wordCloudParticipant.roundId === wordCloud.round.id && !wordCloudParticipant.canSubmit)}
                      onSubmit={submitWords}
                    />
                  </>
                ) : (
                  <>
                    <p className={wordStyles.hint}>
                      {wordCloud.round.status === "REVEALED" ? "As respostas da turma foram reveladas." : "Esta rodada foi encerrada."}
                    </p>
                    {wordCloud.round.terms.length > 0 && (
                      <div className={wordStyles.terms}>
                        {wordCloud.round.terms.slice(0, 12).map((term) => (
                          <span key={term.normalizedText}>{term.text}<b>×{term.count}</b></span>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </section>
            )}

            {!sessionFinished && liveStage.primary.type === "POLL" && poll.round && (
              <section className={pollStyles.card}>
                <div className={pollStyles.heading}>
                  <div><span>ENQUETE</span><h2>{poll.round.prompt}</h2></div>
                  <strong>{poll.round.status === "OPEN" ? "ABERTA" : poll.round.status === "REVEALED" ? "REVELADA" : "ENCERRADA"}</strong>
                </div>
                {pollParticipant.selectedOptionId && <div className={pollStyles.done}>Seu voto foi registrado. Você pode acompanhar o estado desta rodada aqui.</div>}
                <div className={pollStyles.options}>
                  {poll.round.options.map((option) => {
                    const selected = pollParticipant.selectedOptionId === option.id;
                    const showResult = poll.round?.publicResultsVisible && option.voteCount !== null;
                    return <div className={pollStyles.result} key={option.id}>
                      <button type="button" className={`${pollStyles.option} ${selected ? pollStyles.selected : ""}`} disabled={!pollParticipant.canVote || socketState !== "online"} onClick={() => votePoll(option.id)}>
                        <span className={pollStyles.letter}>{String.fromCharCode(65 + option.position)}</span><span>{option.label}</span>
                      </button>
                      {showResult && <><div className={pollStyles.resultHead}><span>{option.voteCount} voto(s)</span><strong>{(option.percentage ?? 0).toFixed(0)}%</strong></div><div className={pollStyles.bar}><span style={{ width: `${option.percentage ?? 0}%` }}/></div></>}
                    </div>;
                  })}
                </div>
                {!poll.round.publicResultsVisible && <div className={pollStyles.protected}>A distribuição permanece protegida até o professor revelar os resultados.</div>}
                <small className={pollStyles.total}>{poll.round.totalVotes} voto(s) registrado(s)</small>
              </section>
            )}

            {sessionFinished ? (
              <div className="student-buzzer-state finished"><strong>Sessão encerrada</strong><p>Esta sessão foi encerrada.</p></div>
            ) : liveStage.primary.type === "DRAW" ? (
              <div className="student-buzzer-state open">
                <span className="student-buzzer-label">SORTEIO</span>
                <h2>{liveStage.primary.displayName || "Aluno sorteado"}</h2>
                <p>Foi chamado(a) para participar agora. Acompanhe a orientação do professor.</p>
              </div>
            ) : liveStage.primary.type === "BUZZER" ? (
              <div className={`student-buzzer-state ${buzzer.status.toLowerCase()}`}>
                <span className="student-buzzer-label">BUZZER</span>
                {buzzer.status === "OPEN" ? (
                  <>
                    <h2>{myPress ? `Você é o ${myPress.position}º` : "Valendo!"}</h2>
                    <p>{myPress ? "Seu clique já foi registrado pelo servidor." : "Toque uma vez. A ordem é registrada no backend."}</p>
                    <button className={`student-buzzer-button ${myPress ? "pressed" : ""}`} onClick={pressBuzzer} disabled={Boolean(myPress) || socketState !== "online"}>{myPress ? `#${myPress.position}` : "APERTAR"}</button>
                    {winner && <small className="student-winner-note">1º clique: {winner.displayName}</small>}
                  </>
                ) : (
                  <><h2>Rodada encerrada</h2><p>Aguarde o professor liberar a próxima dinâmica.</p>{winner && <strong className="student-round-winner">Vencedor: {winner.displayName}</strong>}</>
                )}
              </div>
            ) : liveStage.primary.type === "BOSS_BATTLE" ? (
              <div className="student-buzzer-state open">
                <span className="student-buzzer-label">BOSS BATTLE</span>
                <h2>{boss?.name || "Desafio em andamento"}</h2>
                {boss ? (
                  <div className="public-live-boss">
                    <div className="public-live-boss__meta">
                      <strong>{boss.currentHp} HP</strong>
                      <span>de {boss.maxHp} HP</span>
                    </div>
                    <div className="public-live-boss__track" aria-label={`${boss.currentHp} de ${boss.maxHp} pontos de vida`}>
                      <span style={{ "--boss-progress": `${Math.max(0, Math.min(100, (boss.currentHp / boss.maxHp) * 100))}%` } as React.CSSProperties} />
                    </div>
                    {boss.currentHp === 0 && <div className="public-live-boss__defeated">BOSS DERROTADO · objetivo coletivo concluído</div>}
                  </div>
                ) : (
                  <p>O professor está conduzindo o progresso do Boss na Arena.</p>
                )}
              </div>
            ) : liveStage.primary.type !== "MATERIAL" && liveStage.primary.type !== "WORD_CLOUD" && liveStage.primary.type !== "POLL" && liveStage.primary.type !== "QUESTION" && liveStage.primary.type !== "QUIZ" && liveStage.primary.type !== "LEARNING_CHECK" ? (
              <div className={wordStyles.waiting}>
                <span>{liveStage.primary.type === "IDLE" ? "RAMUVI" : liveStage.primary.type.replaceAll("_", " ")}</span>
                <strong>Aguardando próxima dinâmica</strong>
                <p>Aguarde a orientação do professor. Você também pode consultar os materiais e atividades disponíveis.</p>
              </div>
            ) : null}

            </div>
            <div className="student-live-section" hidden={liveSection !== "activities"}>
              <StudentActivitiesPanel access={access} disabled={sessionFinished || !browserOnline} visible={liveSection === "activities"} />
            </div>

            <div className="student-session-footer"><span>{access.present ? "Presença marcada" : "Presença sob controle do professor"}</span></div>
          </div>
        )}

        {error && <div className="student-error" role="alert">{error}</div>}
      </section>
    </Shell>
  );
}
