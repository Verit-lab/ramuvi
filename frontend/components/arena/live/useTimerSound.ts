"use client";

import { useEffect, useRef, useState } from "react";
import { estimatedServerNowMs, timerRemainingSeconds } from "@/lib/timer-clock";
import { timerSoundCue, type TimerSoundSample } from "@/lib/timer-sound";
import type { TimerState } from "@/lib/timer-api";

const KEY = "ramuvi:arena:timer-sound";

export function useTimerSound(state: TimerState, sessionId?: string) {
  const [enabled, setEnabled] = useState(true);
  const enabledRef = useRef(true);
  const context = useRef<AudioContext | null>(null);
  const output = useRef<GainNode | null>(null);
  const previous = useRef<TimerSoundSample | null>(null);
  const armedUntil = useRef(0);
  const latest = useRef(state);
  useEffect(() => { latest.current = state; }, [state]);
  useEffect(() => {
    try { enabledRef.current = localStorage.getItem(KEY) !== "off"; setEnabled(enabledRef.current); } catch { /* local storage may be blocked */ }
    return () => { void context.current?.close().catch(() => undefined); context.current = null; output.current = null; };
  }, []);

  function unlock(arm = false) {
    if (arm) armedUntil.current = Date.now() + 5000;
    if (!enabledRef.current) return;
    try {
      const Audio = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Audio) return;
      if (!context.current || context.current.state === "closed") {
        context.current = new Audio();
        output.current = context.current.createGain();
        output.current.gain.value = 0.18;
        output.current.connect(context.current.destination);
      }
      if (output.current) output.current.gain.value = 0.18;
      if (context.current.state !== "running") void context.current.resume().catch(() => undefined);
    } catch { /* visual timer remains functional */ }
  }

  function toggle() {
    const next = !enabledRef.current;
    enabledRef.current = next; setEnabled(next);
    try { localStorage.setItem(KEY, next ? "on" : "off"); } catch { /* optional preference */ }
    if (next) unlock();
    else if (output.current) output.current.gain.value = 0;
  }

  useEffect(() => {
    previous.current = null;
    armedUntil.current = 0;
    if (!sessionId) return;
    function sample() {
      const snapshot = latest.current;
      const timer = snapshot.timer;
      if (!timer || timer.sessionId !== sessionId) { previous.current = null; return; }
      const now = Date.now();
      const current = { id: timer.id, status: timer.status, remaining: timerRemainingSeconds(snapshot, now), deadline: Date.parse(timer.endsAt ?? "") };
      const prior = previous.current;
      let cue = timerSoundCue(prior, current, estimatedServerNowMs(snapshot, now));
      if (current.status === "RUNNING" && current.remaining > 0 && current.remaining <= 5 &&
          prior?.id !== current.id && now <= armedUntil.current) cue = "tick";
      if (current.status === "RUNNING") armedUntil.current = 0;
      previous.current = current;
      if (!cue || !enabledRef.current || context.current?.state !== "running" || !output.current) return;
      const audio = context.current;
      try {
        const tones = cue === "tick" ? [880] : [660, 880, 1046];
        tones.forEach((frequency,index) => {
          const start = audio.currentTime + index * 0.16;
          const duration = cue === "tick" ? 0.10 : 0.14;
          const oscillator = audio.createOscillator();
          const envelope = audio.createGain();
          oscillator.type = "sine"; oscillator.frequency.value = frequency;
          envelope.gain.setValueAtTime(0.001,start);
          envelope.gain.exponentialRampToValueAtTime(0.8,start+0.012);
          envelope.gain.exponentialRampToValueAtTime(0.001,start+duration);
          oscillator.connect(envelope); envelope.connect(output.current!);
          oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
          oscillator.start(start); oscillator.stop(start+duration);
        });
      } catch { /* audio failure must never affect timer state */ }
    }
    sample();
    const interval = window.setInterval(sample, 100);
    return () => window.clearInterval(interval);
  }, [sessionId]);

  return { enabled, toggle, unlock };
}
