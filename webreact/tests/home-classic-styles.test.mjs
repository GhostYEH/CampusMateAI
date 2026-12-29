import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../src/styles/home-classic.css", import.meta.url), "utf8");

test("the homepage keeps its loading state and the old sidebar and pulse are gone", () => {
  assert.match(source, /\.simple-home-skeleton/);
  assert.match(source, /@media\(prefers-reduced-motion:reduce\)/);
  assert.doesNotMatch(source, /\.student-layout|\.home-learning-pulse|\.pulse-grid/);
  assert.doesNotMatch(source, /\.home-learning-command|\.home-command-mesh|\.home-agent-loop/);
  assert.doesNotMatch(source, /\.simple-priority-panel/);
  assert.doesNotMatch(source, /\.simple-home-command-stack|\.simple-home-grid|\.simple-quick-section/);
});
