"use client";

import { secureId } from "@/lib/secure-id";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  getDrawState,
  selectDrawParticipant,
  resolveDrawParticipant,
  updateDrawPolicy,
  startNextDrawRound,
  type DrawPolicy,
  type DrawState,
} from "@/lib/draw-api";
import { HttpApiError } from "@/lib/http/errors";

/** A failed transport cannot tell whether an idempotent server command committed. */
function uncertainTransport(error: unknown) {
  return !(error instanceof HttpApiError);
}

export function useDrawSession(sessionId?: string) {
  const [state, setState] = useState<DrawState | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(Boolean(sessionId));
  const [error, setError] = useState<unknown>(null);
  const [needsReconciliation, setNeedsReconciliation] = useState(false);
  const commandInFlightRef = useRef(false);
  const needsReconciliationRef = useRef(false);
  const scopeRef = useRef<{sessionId: string | undefined} | null>(null);
  const [previousSessionId, setPreviousSessionId] = useState(sessionId);
  if (previousSessionId !== sessionId) {
    setPreviousSessionId(sessionId);
    setState(null);
    setError(null);
    setNeedsReconciliation(false);
    setBusy(false);
    setLoading(Boolean(sessionId));
  }

  const refresh = useCallback(async () => {
    const scope = scopeRef.current;
    if (!sessionId || scope?.sessionId !== sessionId) return;
    const authoritative = await getDrawState(sessionId);
    if (scopeRef.current !== scope || authoritative.sessionId !== sessionId) return;
    setState(authoritative);
    setError(null);
    needsReconciliationRef.current = false;
    setNeedsReconciliation(false);
  }, [sessionId]);

  useEffect(() => {
    const scope = { sessionId };
    scopeRef.current = scope;
    commandInFlightRef.current = false;
    needsReconciliationRef.current = false;
    const active = () => scopeRef.current === scope;
    if (sessionId) void getDrawState(sessionId)
      .then(value => {
        if (active() && value.sessionId === sessionId) setState(value);
      })
      .catch(reason => {
        if (active()) setError(reason);
      })
      .finally(() => {
        if (active()) setLoading(false);
      });
    return () => { if (active()) scopeRef.current = null; };
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    // Connectivity recovery performs a GET only. Never silently replay a POST:
    // a timed-out selection or score award may already exist on the server.
    const onOnline = () => {
      if (needsReconciliationRef.current) {
        void refresh().catch(() => undefined);
      }
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [sessionId, refresh]);

  async function mutate<T>(action: (id: string) => Promise<T>): Promise<T | undefined> {
    // The ref closes the rapid double-click window before React re-renders.
    const scope = scopeRef.current;
    if (!sessionId || scope?.sessionId !== sessionId || commandInFlightRef.current || needsReconciliationRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      needsReconciliationRef.current = true;
      setNeedsReconciliation(true);
      throw new Error("Sem internet. Nenhum novo comando será enviado; sincronize o sorteio após reconectar.");
    }
    commandInFlightRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const result = await action(sessionId);
      if (scopeRef.current !== scope) return;
      await refresh();
      if (scopeRef.current !== scope) return;
      return result;
    } catch (reason) {
      if (scopeRef.current !== scope) return;
      setError(reason);
      if (uncertainTransport(reason)) {
        // Do not assume failure, and never generate another request UUID
        // until the snapshot is refreshed from the authoritative server.
        needsReconciliationRef.current = true;
        setNeedsReconciliation(true);
      }
      throw reason;
    } finally {
      if (scopeRef.current === scope) {
        commandInFlightRef.current = false;
        setBusy(false);
      }
    }
  }

  return {
    state,
    busy,
    loading,
    error,
    needsReconciliation,
    refresh,
    draw: () => mutate((id) => selectDrawParticipant(id, secureId())),
    resolve: (attemptId: string, outcome: "CONFIRMED" | "PASSED" | "VOIDED", points?: number) =>
      mutate((id) => resolveDrawParticipant(
        id, attemptId, secureId(), outcome,
        points == null ? undefined : { points, category: "COLLABORATION", reason: "Participação" },
      )),
    changePolicy: (policy: DrawPolicy) => mutate((id) => updateDrawPolicy(id, policy)),
    nextRound: () => mutate((id) => startNextDrawRound(id, secureId())),
  };
}
