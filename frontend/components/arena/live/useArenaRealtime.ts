"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  connectSessionSocket,
  fetchBuzzerState,
  fetchJoinCode,
  type BuzzerState,
  type JoinCode,
  type SessionRealtimeEvent,
} from "@/lib/realtime-api";
import { fetchSessionStatus, type SessionView } from "@/lib/session-api";
import { fetchTimerState, type TimerState } from "@/lib/timer-api";
import { fetchWordCloudState, type WordCloudState } from "@/lib/word-cloud-api";
import { fetchPollState, type PollState } from "@/lib/poll-api";
import { fetchQuizState, type QuizState } from "@/lib/quiz-api";
import { emptyLearningCheckState, fetchLearningCheckState, type LearningCheckState } from "@/lib/learning-check-api";
import { fetchSessionRanking, reconcileRankingState, type SessionRankingState } from "@/lib/ranking-api";
import { reconnectDelayMs } from "@/lib/runtime-snapshot";
import type { Notify } from "@/components/ui";

type ArenaRealtimeStatus = "offline" | "connecting" | "online";
type Channel = "code" | "buzzer" | "timer" | "wordCloud" | "poll" | "quiz" | "learningCheck" | "ranking" | "session";
type SyncState = "loading" | "ready" | "error";
const channelLabels: Record<Channel,string> = {code:"código de acesso",buzzer:"Buzzer",timer:"Timer",wordCloud:"nuvem de palavras",poll:"enquete",quiz:"quiz",learningCheck:"verificação de aprendizagem",ranking:"placar",session:"sessão"};

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}
const readOnline = () => navigator.onLine;
const serverOnline = () => true;

type UseArenaRealtimeInput = {
  sessionId?: string;
  notify: Notify;
  onSelectedStudent: (studentId: string) => void;
  onParticipantsChanged: (sessionId: string) => void;
  onSessionFinished: (session: SessionView) => void;
};

export function useArenaRealtime({
  sessionId,
  onSelectedStudent,
  onParticipantsChanged,
  onSessionFinished,
}: UseArenaRealtimeInput) {
  const [joinCode, writeJoinCode] = useState<JoinCode | null>(null);
  const [buzzerState, writeBuzzerState] = useState<BuzzerState>({ status: "IDLE", presses: [] });
  const [timerState, writeTimerState] = useState<TimerState>({ timer: null });
  const [wordCloudState, writeWordCloudState] = useState<WordCloudState>({ round: null });
  const [pollState, writePollState] = useState<PollState>({ round: null });
  const [quizState, writeQuizState] = useState<QuizState>({ round: null });
  const [learningCheckState, writeLearningCheckState] = useState<LearningCheckState>(emptyLearningCheckState());
  const [rankingState, writeRankingState] = useState<SessionRankingState | null>(null);
  const [reconnectVersion, setReconnectVersion] = useState(0);
  const [stateSession, setStateSession] = useState(sessionId);
  const connectionKey = JSON.stringify([sessionId, reconnectVersion]);
  const [syncState, setSyncState] = useState<{key:string; channels:Partial<Record<Channel,SyncState>>} | null>(null);
  const versions = useRef<Partial<Record<Channel,number>>>({});
  const scopeRef = useRef<{sessionId?:string;key:string} | null>(null);
  const timerRefreshRef = useRef<(() => Promise<void>) | null>(null);
  const [connection, setConnection] = useState<{key: string; status: ArenaRealtimeStatus} | null>(null);
  const online = useSyncExternalStore(subscribeOnline, readOnline, serverOnline);
  const status = !sessionId || !online ? "offline"
    : connection?.key === connectionKey ? connection.status : "connecting";
  // Reset scoped state before committing the first render for another session.
  // Reconnect within the same session deliberately retains the last snapshot.
  if (stateSession !== sessionId) {
    setStateSession(sessionId);
    writeJoinCode(null);
    writeBuzzerState({ status: "IDLE", presses: [] });
    writeTimerState({ timer: null });
    writeWordCloudState({ round: null });
    writePollState({ round: null });
    writeQuizState({ round: null });
    writeLearningCheckState(emptyLearningCheckState());
    writeRankingState(null);
    setConnection(null);
    setSyncState(null);
  }
  const reconnectAttemptRef = useRef(0);
  const previousSessionRef = useRef<string | undefined>(undefined);
  const selectedStudentRef = useRef(onSelectedStudent);
  const participantsChangedRef = useRef(onParticipantsChanged);
  const sessionFinishedRef = useRef(onSessionFinished);

  useEffect(() => {
    selectedStudentRef.current = onSelectedStudent;
    participantsChangedRef.current = onParticipantsChanged;
    sessionFinishedRef.current = onSessionFinished;
  }, [onSelectedStudent, onParticipantsChanged, onSessionFinished]);

  // Local command responses also supersede reads that began before them.
  function publish<T>(channel: Channel, write: (value:T) => void, value:T) {
    const scope = scopeRef.current;
    if (!scope || scope.sessionId !== sessionId) return;
    versions.current[channel] = (versions.current[channel] ?? 0) + 1;
    write(value);
    setSyncState(previous => ({key:scope.key,channels:{...(previous?.key === scope.key ? previous.channels : {}),[channel]:"ready"}}));
  }

  useEffect(() => {
    if (previousSessionRef.current !== sessionId) {
      previousSessionRef.current = sessionId;
      reconnectAttemptRef.current = 0;
      versions.current = {};
    }
    if (!sessionId) return;
    const scope = {sessionId,key:connectionKey};
    scopeRef.current = scope;
    let active = true;
    let reconnectTimer: number | undefined;
    const socketHolder: { current?: WebSocket } = {};
    const reconnect = () => setReconnectVersion(version => version + 1);
    const setStatus = (status: ArenaRealtimeStatus) => setConnection({key:connectionKey,status});
    const isCurrent = () => active && scopeRef.current === scope && navigator.onLine;
    function mark(channel:Channel,status:SyncState) {
      setSyncState(previous => ({key:connectionKey,channels:{...(previous?.key === connectionKey ? previous.channels : {}),[channel]:status}}));
    }
    function accept<T>(channel:Channel, apply:(value:T)=>void, value:T) {
      versions.current[channel] = (versions.current[channel] ?? 0) + 1;
      apply(value);
      mark(channel,"ready");
    }
    async function read<T>(channel:Channel, request:()=>Promise<T>, apply:(value:T)=>void) {
      if (!isCurrent()) return;
      const revision = (versions.current[channel] ?? 0) + 1;
      versions.current[channel] = revision;
      mark(channel,"loading");
      try {
        const value = await request();
        if (isCurrent() && versions.current[channel] === revision) { apply(value); mark(channel,"ready"); }
      } catch {
        if (isCurrent() && versions.current[channel] === revision) mark(channel,"error");
      }
    }
    const readTimer = () => read("timer", () => fetchTimerState(sessionId), next => {
      if (!next.timer || next.timer.sessionId === sessionId) writeTimerState(next);
      else throw new Error("Timer de outra sessão");
    });
    timerRefreshRef.current = readTimer;
    const onOffline = () => {
      if (!active) return;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      setStatus("offline");
      socketHolder.current?.close();
    };
    const onOnline = () => {
      if (!active) return;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      reconnectTimer = undefined;
      reconnectAttemptRef.current = 0;
      reconnect();
    };
    window.addEventListener("offline",onOffline);
    window.addEventListener("online",onOnline);
    if (navigator.onLine) {
      // Each channel owns its own snapshot. A failing read cannot discard successful peers.
      void read("session", () => fetchSessionStatus(sessionId), session => {
        if (session.id !== sessionId) throw new Error("Sessão incompatível");
        if (session.status === "FINISHED") sessionFinishedRef.current(session);
      });
      void read("code", () => fetchJoinCode(sessionId), writeJoinCode);
      void read("buzzer", () => fetchBuzzerState(sessionId), state => {
        writeBuzzerState(state);
        if (state.presses[0]) selectedStudentRef.current(state.presses[0].studentId);
      });
      void readTimer();
      void read("wordCloud", () => fetchWordCloudState(sessionId), writeWordCloudState);
      void read("poll", () => fetchPollState(sessionId), writePollState);
      void read("quiz", () => fetchQuizState(sessionId), writeQuizState);
      void read("learningCheck", () => fetchLearningCheckState(sessionId), writeLearningCheckState);
      void read("ranking", () => fetchSessionRanking(sessionId), ranking => {
        if (ranking.sessionId !== sessionId) throw new Error("Placar de outra sessão");
        writeRankingState(previous => previous ? reconcileRankingState(previous,ranking) : ranking);
      });
      participantsChangedRef.current(sessionId);

      const socket = connectSessionSocket(sessionId, (event:SessionRealtimeEvent) => {
        if (!isCurrent() || event.sessionId !== sessionId) return;
        if (event.type === "BUZZER_STATE") {
          const state = event.payload as BuzzerState;
          accept("buzzer",writeBuzzerState,state);
          if (state.presses[0]) selectedStudentRef.current(state.presses[0].studentId);
        }
        if (event.type === "TIMER_STATE") {
          const incoming = event.payload as TimerState;
          if (!incoming.timer || incoming.timer.sessionId === sessionId) accept("timer",writeTimerState,{
            ...incoming,serverOccurredAt:event.occurredAt,receivedAtMs:Date.now(),
          });
        }
        if (event.type === "WORD_CLOUD_STATE") accept("wordCloud",writeWordCloudState,event.payload as WordCloudState);
        if (event.type === "POLL_STATE") accept("poll",writePollState,event.payload as PollState);
        if (event.type === "QUIZ_STATE") accept("quiz",writeQuizState,event.payload as QuizState);
        if (event.type === "LEARNING_CHECK_STATE") accept("learningCheck",writeLearningCheckState,event.payload as LearningCheckState);
        if (event.type === "SESSION_RANKING_STATE") {
          const incoming = event.payload as SessionRankingState;
          if (incoming.sessionId === sessionId) accept("ranking",writeRankingState,(previous:SessionRankingState|null) => previous ? reconcileRankingState(previous,incoming) : incoming);
        }
        if (event.type === "PARTICIPANT_CONNECTED" || event.type === "PARTICIPANT_DISCONNECTED") participantsChangedRef.current(sessionId);
        if (event.type === "SESSION_FINISHED") {
          versions.current.session = (versions.current.session ?? 0) + 1;
          setStatus("offline");
          sessionFinishedRef.current(event.payload as SessionView);
        }
      });
      socketHolder.current = socket;
      socket.onopen = () => {
        if (!isCurrent()) return;
        reconnectAttemptRef.current = 0;
        setStatus("online");
      };
      socket.onerror = () => { if (active) setStatus("offline"); };
      socket.onclose = () => {
        if (!active) return;
        setStatus("offline");
        if (!navigator.onLine) return;
        const delay = reconnectDelayMs(reconnectAttemptRef.current++);
        reconnectTimer = window.setTimeout(reconnect,delay);
      };
    }

    return () => {
      active = false;
      if (scopeRef.current === scope) { scopeRef.current = null; timerRefreshRef.current = null; }
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      window.removeEventListener("offline",onOffline);
      window.removeEventListener("online",onOnline);
      socketHolder.current?.close();
    };
  }, [sessionId,connectionKey]);

  const channels = syncState?.key === connectionKey ? syncState.channels : {};
  const syncFailures = (Object.keys(channelLabels) as Channel[]).filter(channel => channels[channel] === "error").map(channel => channelLabels[channel]);
  const timerSyncStatus: SyncState = !online ? "error" : channels.timer ?? "loading";

  return {
    joinCode,
    setJoinCode: (value:JoinCode | null) => publish("code",writeJoinCode,value),
    buzzerState,
    setBuzzerState: (value:BuzzerState) => publish("buzzer",writeBuzzerState,value),
    timerState,
    setTimerState: (value:TimerState) => publish("timer",writeTimerState,value),
    wordCloudState,
    setWordCloudState: (value:WordCloudState) => publish("wordCloud",writeWordCloudState,value),
    pollState,
    setPollState: (value:PollState) => publish("poll",writePollState,value),
    quizState,
    setQuizState: (value:QuizState) => publish("quiz",writeQuizState,value),
    learningCheckState,
    setLearningCheckState: (value:LearningCheckState) => publish("learningCheck",writeLearningCheckState,value),
    rankingState,
    setRankingState: (value:SessionRankingState | null | ((previous:SessionRankingState|null)=>SessionRankingState|null)) => publish("ranking",writeRankingState,value),
    realtimeStatus: status,
    syncFailures,
    channels,
    canRetrySync: online,
    retrySync: () => { if (online) setReconnectVersion(version => version + 1); },
    timerSyncStatus,
    refreshTimer: () => timerRefreshRef.current?.() ?? Promise.resolve(),
  };
}
