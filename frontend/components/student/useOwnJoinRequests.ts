"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchOwnJoinRequests, loadOwnJoinRequests, type OwnJoinRequest } from "@/lib/student-oidc-api";
import {
  createJoinRequestPoller,
  documentVisibility,
  hasPendingJoinRequest,
  joinRequestTransitions,
} from "@/lib/join-request-polling";

const EMPTY: OwnJoinRequest[] = [];
const names = (items: OwnJoinRequest[]) => [...new Set(items.map((item) => item.classroomName))].join(", ");

/**
 * The account's own join requests, loaded ONCE per verified account (R-25) and refreshed
 * by the R-06 poller only while one is PENDING. The poller stops on logout, unmount,
 * account switch or when nothing is pending; hidden tabs do not poll; a failed refresh
 * keeps the last known statuses (a network error is never a decision).
 */
export function useOwnJoinRequests(accountKey: string | null, onApproved: (message: string, owner: string) => void) {
  // State is keyed by its owner account: another account (or none) derives an empty view,
  // so nothing from a previous account is ever shown during a switch or after logout.
  const [state, setState] = useState<{ owner: string | null; requests: OwnJoinRequest[]; loaded: boolean; notice: string }>(
    { owner: null, requests: [], loaded: false, notice: "" });
  const current = state.owner === accountKey && accountKey !== null ? state : null;
  const requests = current?.requests ?? EMPTY;
  const loaded = current?.loaded ?? false;
  const notice = current?.notice ?? "";
  const requestsRef = useRef<OwnJoinRequest[]>([]);
  const accountRef = useRef<string | null>(accountKey);
  const approvedRef = useRef(onApproved);
  useEffect(() => { approvedRef.current = onApproved; }, [onApproved]);
  useEffect(() => { accountRef.current = accountKey; }, [accountKey]);

  const replaceRequests = useCallback((next: OwnJoinRequest[], loadedNow = true) => {
    const owner = accountRef.current;
    requestsRef.current = next;
    setState((previous) => ({ owner, requests: next, loaded: loadedNow || (previous.owner === owner && previous.loaded),
      notice: previous.owner === owner ? previous.notice : "" }));
  }, []);
  const setNotice = useCallback((message: string) => {
    const owner = accountRef.current;
    setState((previous) => previous.owner === owner ? { ...previous, notice: message }
      : { owner, requests: [], loaded: false, notice: message });
  }, []);

  useEffect(() => {
    requestsRef.current = [];
    if (!accountKey) return;
    let active = true;
    void fetchOwnJoinRequests().then((items) => {
      if (!active || accountRef.current !== accountKey) return;
      replaceRequests(items);
    });
    return () => { active = false; };
  }, [accountKey, replaceRequests]);

  const shouldRefresh = Boolean(accountKey) && hasPendingJoinRequest(requests);

  useEffect(() => {
    if (!shouldRefresh || !accountKey) return;
    const owner = accountKey;
    const poller = createJoinRequestPoller({
      load: loadOwnJoinRequests,
      visibility: documentVisibility(),
      onResult: (next) => {
        if (accountRef.current !== owner) return;
        const { approved, rejected } = joinRequestTransitions(requestsRef.current, next);
        replaceRequests(next);
        if (rejected.length) {
          setNotice(`O professor recusou seu pedido para a turma ${names(rejected)}. Nada foi vinculado; fale com o professor ou peça um novo link.`);
        }
        if (approved.length) {
          const message = `Seu pedido para a turma ${names(approved)} foi aprovado.`;
          setNotice(message);
          approvedRef.current(message, owner);
        }
      },
    });
    poller.start();
    return () => poller.stop();
  }, [shouldRefresh, accountKey, replaceRequests, setNotice]);

  return { requests, loaded, notice, autoRefreshing: shouldRefresh, replaceRequests, setNotice };
}
