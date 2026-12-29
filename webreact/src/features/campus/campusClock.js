import { useEffect, useSyncExternalStore } from "react";

/**
 * Shared campus clock.
 *
 * The homepage drives both views from one clock. Keep it independent of
 * Three.js so the illustration can switch lighting without loading WebGL.
 */

export const CAMPUS_CYCLE_SECONDS = 120;

export const CAMPUS_CLOCK_PHASES = Object.freeze([
  { id: "dawn", label: "清晨", icon: "PhSunHorizon", from: 0, to: 0.12, at: 0.03 },
  { id: "day", label: "白天", icon: "PhSun", from: 0.12, to: 0.42, at: 0.28 },
  { id: "dusk", label: "黄昏", icon: "PhSunDim", from: 0.42, to: 0.58, at: 0.5 },
  { id: "night", label: "夜晚", icon: "PhMoonStars", from: 0.58, to: 0.92, at: 0.74 },
]);

export const CAMPUS_CLOCK_PHASE_BY_ID = Object.freeze(
  Object.fromEntries(CAMPUS_CLOCK_PHASES.map((phase) => [phase.id, phase])),
);

export function campusPhaseFor(progress) {
  const value = ((Number(progress) || 0) % 1 + 1) % 1;
  if (value < 0.12 || value >= 0.92) return CAMPUS_CLOCK_PHASE_BY_ID.dawn;
  if (value < 0.42) return CAMPUS_CLOCK_PHASE_BY_ID.day;
  if (value < 0.58) return CAMPUS_CLOCK_PHASE_BY_ID.dusk;
  return CAMPUS_CLOCK_PHASE_BY_ID.night;
}

/** 06:00 at dawn, noon at .28, 18:00 at dusk, midnight around .74. */
export function campusClockTime(progress) {
  const hours = (6 + ((Number(progress) || 0) % 1) * 24) % 24;
  const totalMinutes = Math.round(hours * 60) % (24 * 60);
  const hh = String(Math.floor(totalMinutes / 60)).padStart(2, "0");
  const mm = String(totalMinutes % 60).padStart(2, "0");
  return `${hh}:${mm}`;
}

const phaseListeners = new Set();
const tickListeners = new Set();

const clock = { progress: 0.28, playing: false };
let phaseSnapshot = Object.freeze({ phaseId: "day", playing: false });
let tickSnapshot = Object.freeze({ progress: 0.28, tick: 134 });

function emit(listeners) {
  for (const listener of listeners) listener();
}

function sync(force = false) {
  const phase = campusPhaseFor(clock.progress);
  if (force || phase.id !== phaseSnapshot.phaseId || clock.playing !== phaseSnapshot.playing) {
    phaseSnapshot = Object.freeze({ phaseId: phase.id, playing: clock.playing });
    emit(phaseListeners);
  }
  const tick = Math.round(clock.progress * 480);
  if (force || tick !== tickSnapshot.tick) {
    tickSnapshot = Object.freeze({ progress: clock.progress, tick });
    emit(tickListeners);
  }
}

function subscribePhase(listener) {
  phaseListeners.add(listener);
  return () => phaseListeners.delete(listener);
}

function subscribeTick(listener) {
  tickListeners.add(listener);
  return () => tickListeners.delete(listener);
}

/** Only notify subscribers when the phase or displayed tick changes. */
export function advanceCampusClock(deltaSeconds) {
  if (!clock.playing || !Number.isFinite(deltaSeconds)) return;
  clock.progress = (clock.progress + deltaSeconds / CAMPUS_CYCLE_SECONDS) % 1;
  sync(false);
}

export function setCampusClockProgress(progress, { pause = false } = {}) {
  clock.progress = ((Number(progress) || 0) % 1 + 1) % 1;
  if (pause) clock.playing = false;
  sync(true);
}

export function setCampusClockPlaying(playing) {
  const next = Boolean(playing);
  if (clock.playing === next) return;
  clock.playing = next;
  sync(true);
}

export function toggleCampusClock() {
  clock.playing = !clock.playing;
  sync(true);
}

export function selectCampusPhase(phaseId) {
  const phase = CAMPUS_CLOCK_PHASE_BY_ID[phaseId];
  if (!phase) return;
  setCampusClockProgress(phase.at, { pause: true });
}

/** Mutable state read by the render loop; do not keep references across frames. */
export function getCampusClock() {
  return clock;
}

export function useCampusClock() {
  return useSyncExternalStore(subscribePhase, () => phaseSnapshot, () => phaseSnapshot);
}

export function useCampusClockProgress() {
  return useSyncExternalStore(subscribeTick, () => tickSnapshot, () => tickSnapshot);
}

/** Mount once in the active world, whether walking outdoors or inside. */
export function useRunningCampusClock() {
  const clockState = useCampusClock();
  useEffect(() => {
    if (!clockState.playing) return undefined;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      if (!document.hidden) advanceCampusClock(Math.min(now - last, 500) / 1000);
      last = now;
    }, 100);
    return () => window.clearInterval(timer);
  }, [clockState.playing]);
  return clockState;
}
