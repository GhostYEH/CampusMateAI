import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  CAMPUS_CYCLE_SECONDS,
  campusClockTime,
  campusPhaseFor,
  getCampusClock,
  setCampusClockPlaying,
  setCampusClockProgress,
} from "../src/features/campus/campusClock.js";

test("campus clock maps one cycle to a 06:00 sunrise day", () => {
  assert.equal(CAMPUS_CYCLE_SECONDS, 120);
  assert.equal(campusClockTime(0), "06:00");
  assert.equal(campusClockTime(0.25), "12:00");
  assert.equal(campusClockTime(0.5), "18:00");
  assert.equal(campusClockTime(0.75), "00:00");
});

test("campus phases cover dawn, day, dusk and night", () => {
  assert.equal(campusPhaseFor(0.02).label, "清晨");
  assert.equal(campusPhaseFor(0.2).label, "白天");
  assert.equal(campusPhaseFor(0.5).label, "黄昏");
  assert.equal(campusPhaseFor(0.78).label, "夜晚");
  assert.equal(campusPhaseFor(0.95).label, "清晨");
});

test("dragging the clock pauses the automatic cycle", () => {
  setCampusClockProgress(0.5, { pause: true });
  assert.equal(getCampusClock().progress, 0.5);
  assert.equal(getCampusClock().playing, false);
  setCampusClockPlaying(true);
  assert.equal(getCampusClock().playing, true);
  setCampusClockProgress(0.28);
});

test("the workbench exposes a time control with an accessible range", () => {
  const source = readFileSync(new URL("../src/pages/home/CampusTimeControl.jsx", import.meta.url), "utf8");
  assert.match(source, /type="range"/);
  assert.match(source, /aria-label="调整校园时间"/);
  assert.match(source, /toggleCampusClock/);
  assert.match(source, /campusClockTime/);
});
