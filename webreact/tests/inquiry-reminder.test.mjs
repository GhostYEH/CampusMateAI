import test from "node:test";
import assert from "node:assert/strict";
import { createReminder, validLesson, COOLDOWN, DELAY, SNOOZE } from "../src/features/inquiry/reminder.js";

function replay(policy, signal, start, duration) {
  const alerts = [];
  for (let t = start; t <= start + duration; t += 250) {
    if (policy.sample(signal, t)) alerts.push(t);
  }
  return alerts;
}

test("an empty camera or a brief glimpse never arms a classroom reminder", () => {
  const policy = createReminder();
  assert.deepEqual(replay(policy, "missing", 0, 30000), []);
  replay(policy, "front", 31000, 1750);
  assert.deepEqual(replay(policy, "away", 33000, 30000), []);
});

test("both prolonged side facing and prolonged absence require a stable view and 20 seconds without input", () => {
  for (const signal of ["away", "missing"]) {
    const policy = createReminder();
    replay(policy, "front", 0, 2000);
    assert.deepEqual(replay(policy, signal, 2250, 19750), []);
    policy.interrupt(); // A turn of the knob, a button press or a measurement.
    assert.deepEqual(replay(policy, signal, 22250, 20000), [42250]);
    assert.deepEqual(replay(policy, signal, 42500, COOLDOWN + DELAY), [182250]);
  }
  assert.equal(COOLDOWN, 120000);
  assert.deepEqual(SNOOZE, { notes: 300000, mistake: 600000 });
});

test("uncertainty, signal changes and sample gaps break continuity, and a new lesson must see the student again", () => {
  const policy = createReminder();
  replay(policy, "front", 0, 2000);
  assert.deepEqual(replay(policy, "away", 2250, 19000), []);
  assert.deepEqual(replay(policy, "missing", 21500, 19000), []);
  assert.equal(policy.sample("unknown", 40750), false);
  assert.deepEqual(replay(policy, "missing", 41000, 19000), []);
  assert.deepEqual(replay(policy, "missing", 63000, 19000), []);
  policy.resetView();
  assert.deepEqual(replay(policy, "away", 82250, 30000), []);
});

test("only bounded, typed lesson summaries reach the reminder controls", () => {
  const valid = {type:"hewan:state", rev:1, activity:0, actions:2, title:"单摆", task:"先预测", device:"固件仿真", ready:true, reviewable:true, passed:false};
  assert.ok(validLesson(valid));
  for (const invalid of [{type:"hewan:cue"}, {rev:-1}, {activity:NaN}, {task:"a".repeat(121)}, {ready:1}, {passed:null}]) {
    assert.equal(validLesson({...valid, ...invalid}), false);
  }
});
