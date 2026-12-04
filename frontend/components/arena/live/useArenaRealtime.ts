"use client";

import { useEffect, useRef, useState } from "react";
import {
  connectSessionSocket,
  fetchBuzzerState,
  fetchJoinCode,
  type BuzzerState,
  type JoinCode,
  type SessionRealtimeEvent,
} from "@/lib/realtime-api";
import { fetchSessionStatus, type SessionView } from "@/lib/session-api";
import type { TimerState } from "@/lib/timer-api";
import { fetchWordCloudState, type WordCloudState } from "@/lib/word-cloud-api";
import { fetchPollState, type PollState } from "@/lib/poll-api";
import { fetchQuizState, type QuizState } from "@/lib/quiz-api";
import { emptyLearningCheckState, fetchLearningCheckState, type LearningCheckState } from "@/lib/learning-check-api";
import { fetchSessionRanking, reconcileRankingState, type SessionRankingState } from "@/lib/ranking-api";
import { reconnectDelayMs } from "@/lib/runtime-snapshot";
import type { Notify } from "@/components/ui";

type ArenaRealtimeStatus = "offline" | "connecting" | "online";

type UseArenaRealtimeInput = {
  sessionId?: string;
  notify: Notify;
  onSelectedStudent: (studentId: string) => void;
  onParticipantsChanged: (sessionId: string) => void;
  onSessionFinished: (session: SessionView) => void;
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Não foi possível sincronizar a Arena.";
}

export function useArenaRealtime({
  sessionId,
  notify,
  onSelectedStudent,
  onParticipantsChanged,
  onSessionFinished,
}: UseArenaRealtimeInput) {
  const [joinCode, setJoinCode] = useState<JoinCode | null>(null);
  const [buzzerState, setBuzzerState] = useState<BuzzerState>({ status: "IDLE", presses: [] });
  const [timerState, setTimerState] = useState<TimerState>({ timer: null });
  const [wordCloudState, setWordCloudState] = useState<WordCloudState>({ round: null });
  const [pollState, setPollState] = useState<PollState>({ round: null });
  const [quizState, setQuizState] = useState<QuizState>({ round: null });
  const [learningCheckState, setLearningCheckState] = useState<LearningCheckState>(emptyLearningCheckState());
  const [rankingState, setRankingState] = useState<SessionRankingState | null>(null);
  const [status, setStatus] = useState<ArenaRealtimeStatus>("offline");
  const [reconnectVersion, setReconnectVersion] = useState(0);
  const reconnectAttemptRef = useRef(0);
  const previousSessionRef = useRef<string | undefined>(undefined);
  const notifyRef = useRef(notify);
  const selectedStudentRef = useRef(onSelectedStudent);
  const participantsChangedRef = useRef(onParticipantsChanged);
  const sessionFinishedRef = useRef(onSessionFinished);

  useEffect(() => {
    notifyRef.current = notify;
    selectedStudentRef.current = onSelectedStudent;
    participantsChangedRef.current = onParticipantsChanged;
    sessionFinishedRef.current = onSessionFinished;
  }, [notify, onSelectedStudent, onParticipantsChanged, onSessionFinished]);

  useEffect(() => {
    if (previousSessionRef.current !== sessionId) {
      previousSessionRef.current = sessionId;
      reconnectAttemptRef.current = 0;
    }
    if (!sessionId) {
      setJoinCode(null);
      setBuzzerState({ status: "IDLE", presses: [] });
      setTimerState({ timer: null });
      setWordCloudState({ round: null });
      setPollState({ round: null });
      setQuizState({ round: null });
      setLearningCheckState(emptyLearningCheckState());
      setRankingState(null);
      setStatus("offline");
      return;
    }

    let active = true;
    let reconnectTimer: number | undefined;
    const socketHolder: { current?: WebSocket } = {};
    const reconnect = () => setReconnectVersion((version) => version + 1);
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
      // New GET snapshot + WebSocket. Never replay a POST on reconnect.
      reconnect();
    };
    window.addEventListener("offline", onOffline);
    window.addEventListener("online", onOnline);
    if (!navigator.onLine) {
      setStatus("offline");
      return () => {
        active = false;
        window.removeEventListener("offline", onOffline);
        window.removeEventListener("online", onOnline);
      };
    }
    setStatus("connecting");
    // Catch up when a disconnected teacher missed the authoritative finish event.
    void fetchSessionStatus(sessionId).then((session) => {
      if (active && session.status === "FINISHED") sessionFinishedRef.current(session);
    }).catch(() => { /* The realtime reconnect path will retry. */ });

    void Promise.all([
      fetchJoinCode(sessionId),
      fetchBuzzerState(sessionId),
      fetchWordCloudState(sessionId),
      fetchPollState(sessionId),
      fetchQuizState(sessionId),
      fetchLearningCheckState(sessionId),
    ])
      .then(([code, buzzer, wordCloud, poll, quiz, learningCheck]) => {
        if (!active) return;
        setJoinCode(code);
        setBuzzerState(buzzer);
        setWordCloudState(wordCloud);
        setPollState(poll);
        setQuizState(quiz);
        setLearningCheckState(learningCheck);
        if (buzzer.presses[0]) selectedStudentRef.current(buzzer.presses[0].studentId);
      })
      .catch((error) => {
        if (active) notifyRef.current(messageOf(error));
      });

    void fetchSessionRanking(sessionId)
      .then((ranking) => {
        if (active && ranking.sessionId === sessionId) setRankingState(previous => previous ? reconcileRankingState(previous, ranking) : ranking);
      })
      .catch((error) => {
        if (active) notifyRef.current(messageOf(error));
      });

    const socket = connectSessionSocket(sessionId, (event: SessionRealtimeEvent) => {
      if (!active) return;

      if (event.type === "BUZZER_STATE") {
        const state = event.payload as BuzzerState;
        setBuzzerState(state);
        if (state.presses[0]) selectedStudentRef.current(state.presses[0].studentId);
      }
      if (event.type === "TIMER_STATE") {
        setTimerState({
          ...(event.payload as TimerState),
          serverOccurredAt: event.occurredAt,
          receivedAtMs: Date.now(),
        });
      }
      if (event.type === "WORD_CLOUD_STATE") setWordCloudState(event.payload as WordCloudState);
      if (event.type === "POLL_STATE") setPollState(event.payload as PollState);
      if (event.type === "QUIZ_STATE") setQuizState(event.payload as QuizState);
      if (event.type === "LEARNING_CHECK_STATE") setLearningCheckState(event.payload as LearningCheckState);
      if (event.type === "SESSION_RANKING_STATE") {
        const incoming = event.payload as SessionRankingState;
        if (incoming.sessionId === sessionId) setRankingState(previous => previous ? reconcileRankingState(previous, incoming) : incoming);
      }
      if (event.type === "PARTICIPANT_CONNECTED" || event.type === "PARTICIPANT_DISCONNECTED") {
        participantsChangedRef.current(sessionId);
      }
      if (event.type === "SESSION_FINISHED") {
        setStatus("offline");
        sessionFinishedRef.current(event.payload as SessionView);
      }
    });

    socketHolder.current = socket;
    socket.onopen = () => {
      if (!active) return;
      reconnectAttemptRef.current = 0;
      setStatus("online");
    };
    socket.onerror = () => { if (active) setStatus("offline"); };
    socket.onclose = () => {
      if (!active) return;
      setStatus("offline");
      // Browser offline events resume immediately upon 'online'; do not poll
      // and flood API/WS requests while the device has no network.
      if (!navigator.onLine) return;
      const delay = reconnectDelayMs(reconnectAttemptRef.current++);
      reconnectTimer = window.setTimeout(reconnect, delay);
    };

    return () => {
      active = false;
      if (reconnectTimer !== undefined) window.clearTimeout(reconnectTimer);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("online", onOnline);
      socketHolder.current?.close();
    };
  }, [sessionId, reconnectVersion]);

  return {
    joinCode,
    setJoinCode,
    buzzerState,
    setBuzzerState,
    timerState,
    setTimerState,
    wordCloudState,
    setWordCloudState,
    pollState,
    setPollState,
    quizState,
    setQuizState,
    learningCheckState,
    setLearningCheckState,
    rankingState,
    setRankingState,
    realtimeStatus: status,
  };
}
