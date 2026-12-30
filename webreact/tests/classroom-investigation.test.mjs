import assert from "node:assert/strict";
import { test } from "node:test";
import { classroomReadings, simulationStudy } from "../../iot-lab/study-generator.mjs";
import { firstCorrection, investigationFor, lessonModel, leverExample } from "../src/features/classroom/experiment.mjs";
import { challenges, completed, generateLesson, progress, report, startLeverExample, startSession } from "../src/features/classroom/session.mjs";

const stage = state => ["choose", "advance", "advance", "advance"].reduce(
  (s, type) => progress(s, { type, index: 0 }), state);
const act = (state, type, index) => progress(state, { type, index });
const change = (state, value = 25, reference = 24, step = 0) =>
  progress(state, { type: "investigate", value, reference, step, summary: "unverified" });

test("only confirmed observations unlock parameter changes and the optional explanation never grades a lesson", () => {
  let state = stage(startLeverExample());
  assert.equal(state.stage, 2);
  assert.equal(change(state), state);
  state = act(state, "predict", 0);
  assert.equal(change(state), state);
  state = act(state, "observe", 1);
  assert.equal(act(state, "observe", 1), state);
  assert.equal(change(state, 23.5), state);
  assert.equal(change(state, 25, 24, 1), state);
  assert.equal(change(state, NaN), state);
  assert.equal(change(state, 25, 41), state);
  assert.equal(act(state, "explain", 1), state);
  state = change(state);
  assert.equal(state.investigation.reached, true);
  assert.match(state.investigation.summary, /24 cm.*0\.833 N.*25 cm.*0\.8 N/);
  assert.equal(act(state, "explain", -1), state);
  state = act(state, "explain", 0);
  assert.equal(state.explanation.correct, false);
  state = act(state, "explain", 1);
  assert.equal(state.explanation.correct, true);
  assert.equal(completed(state), false);
  assert.equal(act(state, "choose", 1), state);
  assert.equal(act(state, "advance"), state);
  for (const n of [2, 0]) state = act(state, "observe", n);
  state = act(change(state, 10), "choose", 1);
  assert.equal(completed(state), true);
  const record = report(state);
  assert.equal(record.practice.length, 1);
  assert.equal(record.explanation.trial.value, 25);
  assert.equal(record.investigation.value, 10);
  assert.deepEqual(record.modelReadings.map(row => row.value), [10, 20, 5]);
  const transfer = act(state, "advance");
  assert.equal(change(transfer), transfer);
});

test("a course with different measurements retains its own questions without mounting an incompatible rig", () => {
  const { plan, readings } = leverExample();
  const modified = structuredClone(readings);
  modified[0].result += 1;
  assert.equal(lessonModel(plan, modified), null);
  assert.equal(investigationFor(null, {value: 6, reference: 3, step: 0}), null);
  assert.equal(challenges(plan.activities[1], modified).length, 1);
});

test("binary correction restores the actual first missed interval without disclosing later turns", () => {
  const plan = simulationStudy({topic: "二分查找", level: "start", notes: ""});
  const tasks = challenges(plan.activities[1]);
  let state = stage(startSession(plan));
  state = act(state, "choose", tasks[0].answer);
  const miss = (tasks[1].answer + 1) % tasks[1].options.length;
  state = act(state, "choose", miss);
  state = act(state, "choose", miss);
  assert.equal(firstCorrection(state).step, 1);
  assert.equal(change(state, 6, 6), state);
  for (const task of tasks.slice(1)) state = act(state, "choose", task.answer);
  assert.equal(completed(state), true);
  assert.equal(change(state, 8, 8, 1), state);
  const next = change(state, 6, 6, 0);
  assert.doesNotMatch(next.investigation.summary, /→|命中/);
  assert.equal(change(next, 6, 6, 2).investigation.reached, true);
  assert.equal(firstCorrection(next).selected, tasks[1].options[miss]);
});

test("a bound device unlocks local reproduction without inventing predictions, observations or attempts", () => {
  const state = stage(startLeverExample());
  const record = { title: state.plan.activities[1].title, revision: 1,
    summary: { passed: true, actions: 5, usbActions: 0, firmwareActions: 5, wirelessActions: 0, submissions: 1 } };
  const confirmed = progress(state, { type: "evidence", record });
  const result = report(change(confirmed));
  assert.equal(result.island.summary.firmwareActions, 5);
  assert.equal(result.prediction, null);
  assert.deepEqual(result.modelReadings, []);
  assert.deepEqual(result.practice, []);
  assert.equal(result.investigation.value, 25);
});

test("only exact introductory lessons can open offline and cancelled data is discarded", async () => {
  const controller = new AbortController();
  const plan = simulationStudy({topic: "欧姆定律", level: "start", notes: ""});
  const library = [{plan, readings: classroomReadings(plan)}];
  const steps = [];
  const options = { provider: "local", library, signal: controller.signal,
    onStep: step => steps.push(step), fetcher: async () => {
      controller.abort();
      return { status: 200, json() { assert.fail("A cancelled response should not be read"); } };
    } };
  const local = await generateLesson({ topic: plan.topic }, options);
  assert.equal(local.readings.length, 3);
  assert.deepEqual(steps, []);
  await assert.rejects(generateLesson({topic: plan.topic, notes: "额外材料"}, options), {name: "AbortError"});
  assert.deepEqual(steps, ["等待本机课堂响应"]);
});
