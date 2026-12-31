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

const front = { quality: "visible", yaw: 0, pitch: 0, roll: 0, offset: 0, eyes: "open", expression: "still" };
const closed = { ...front, eyes: "closed" };
const phone = { ...front, pitch: 25, phone: true };
const side = { ...front, eyes: "unknown", yaw: -45, offset: 0.35 };

test("voluntary camera checks need calibration and consecutive samples, and never prime a real cue", () => {
  const policy = createReminder();
  policy.checkPosition("closed", 0);
  assert.equal(policy.view(), null);
  replay(policy, front, 0, 2000);
  replay(policy, closed, 2250, 4500);
  policy.checkPosition("closed", 6800);
  assert.equal(policy.view().check.status, "running");
  assert.equal(policy.view().limit, 0);
  assert.deepEqual(replay(policy, closed, 7000, 1750), []);
  policy.sample(front, 9000);
  assert.deepEqual(replay(policy, closed, 9250, 1750), []);
  assert.equal(policy.view().check.status, "running");
  assert.equal(policy.sample(closed, 11250), false);
  assert.equal(policy.view().check.status, "seen");
  assert.deepEqual(replay(policy, closed, 11500, 5000), [16500]);
  policy.checkPosition("away", 16600);
  assert.deepEqual(replay(policy, side, 16750, 2000), []);
  assert.equal(policy.view().check.status, "seen");
  assert.ok(policy.view().quiet > 0);
});

test("camera check times out, cancels on interaction, and leaves all normal thresholds intact", () => {
  const policy = createReminder();
  replay(policy, front, 0, 2000);
  policy.checkPosition("phone", 2250);
  assert.deepEqual(replay(policy, closed, 2500, 7750), []);
  assert.equal(policy.view().check.status, "retry");
  assert.deepEqual(replay(policy, closed, 10500, 4750), []);
  policy.checkPosition("down", 15300);
  policy.interrupt();
  policy.sample(phone, 15500);
  assert.equal(policy.view().check, null);
  policy.checkPosition("raised", 15600);
  policy.checkPosition(null, 15700);
  assert.equal(policy.view().check, null);
  assert.deepEqual(replay(policy, phone, 15750, 12000), [27750]);
});

test("an unseen hand suggests framing only after two seconds and never starts a cue", () => {
  const policy = createReminder();
  const hidden = { ...front, handVisible: false };
  assert.deepEqual(replay(policy, hidden, 0, 1750), []);
  assert.equal(policy.view().handVisible, null);
  assert.deepEqual(replay(policy, hidden, 2000, 15000), []);
  assert.equal(policy.view().handVisible, false);
  assert.equal(policy.view().ready, true);
  policy.sample({ ...front, handVisible: true }, 17250);
  assert.equal(policy.view().handVisible, true);
  policy.sample(hidden, 17500);
  assert.equal(policy.view().handVisible, null);
  policy.interrupt();
  policy.sample(hidden, 18500);
  policy.sample(hidden, 19500);
  assert.equal(policy.view().handVisible, null);
  policy.sample({ quality: "multiple" }, 20500);
  assert.equal(policy.view().handVisible, null);
});

test("brief phone occlusion keeps confirmed time but the occluded interval earns no time", () => {
  const policy = createReminder();
  replay(policy, front, 0, 2000);
  assert.deepEqual(replay(policy, phone, 2250, 11000), []);
  assert.equal(policy.sample({ ...phone, phone: false }, 13500), false);
  assert.equal(policy.view().limit, 0);
  assert.deepEqual(replay(policy, phone, 13750, 1000), [14750]);
});

test("long and frequent missing phone evidence cannot join short glances into one alert", () => {
  const down = { ...phone, phone: false };
  for (const gaps of [[8000, 8250, 8500], [4000, 6000, 8000, 10000, 12000]]) {
    const policy = createReminder();
    replay(policy, front, 0, 2000);
    for (let t = 2250; t <= 16500; t += 250) {
      assert.equal(policy.sample(gaps.includes(t) ? down : phone, t), false);
    }
    assert.ok(policy.view().elapsed < 9);
  }
});

test("no raw geometry reaches the classroom panel and expression changes need three samples", () => {
  const policy = createReminder();
  const smile = { ...front, expression: "smile" };
  policy.sample(smile, 0);
  policy.sample(smile, 250);
  assert.equal(policy.view().expression, "unknown");
  policy.sample(smile, 500);
  assert.equal(policy.view().expression, "smile");
  assert.equal(policy.view().progress, 25);
  for (const field of ["yaw", "pitch", "roll", "offset", "frame", "landmarks"]) {
    assert.equal(field in policy.view(), false);
  }
  assert.deepEqual(replay(policy, smile, 750, 60000), []);
  assert.equal(policy.view().ready, true);
  policy.resetView();
  assert.equal(policy.view(), null);
});

test("calibration rejects head motion, brief glimpses and an unconfirmed open-eye baseline", () => {
  const policy = createReminder();
  for (let i = 0; i < 40; i++) policy.sample({ ...front, yaw: i % 2 ? 12 : -12 }, i * 250);
  assert.equal(policy.view().ready, false);
  assert.deepEqual(replay(policy, closed, 10000, 15000), []);
  assert.deepEqual(replay(policy, { ...front, eyes: "unknown" }, 26000, 3000), []);
  assert.equal(policy.view().ready, true);
  assert.equal(policy.view().eyesReady, false);
  assert.deepEqual(replay(policy, closed, 30000, 10000), []);
  assert.equal(policy.view().limit, 0);
  assert.deepEqual(replay(policy, front, 40500, 1000), []);
  assert.equal(policy.view().eyesReady, true);
  assert.deepEqual(replay(policy, closed, 41750, 5000), [46750]);
});

test("different signs need their own uninterrupted time, then share cooldown", () => {
  const policy = createReminder();
  replay(policy, front, 0, 2000);
  replay(policy, closed, 2250, 250);
  replay(policy, front, 2750, 1000);
  assert.deepEqual(replay(policy, closed, 4000, 4750), []);
  assert.deepEqual(replay(policy, phone, 9000, 11750), []);
  policy.interrupt();
  assert.deepEqual(replay(policy, phone, 21000, 12000), [33000]);
  assert.deepEqual(replay(policy, closed, 33250, 10000), []);
  assert.ok(policy.view().quiet > 0);
  assert.equal(policy.view().limit, 0);
  policy.resetView();
  replay(policy, front, 43500, 2500);
  assert.deepEqual(replay(policy, side, 47000, 40000), []);
});

test("low quality, low head position, inconsistent turn, hand up or a phone by itself never prompt", () => {
  const policy = createReminder();
  replay(policy, front, 0, 2000);
  let t = 2250;
  for (const signal of [
    { ...front, phone: true }, { ...closed, pitch: 21 }, { ...side, pitch: 28 },
    { ...side, offset: -0.3 }, { ...side, roll: -40 }, { ...phone, raised: true },
    { ...side, raised: true }, { ...side, yaw: NaN }, { quality: "profile", raised: true },
    ...["multiple", "obscured", "unclear", "light", "frozen", "slow", "unknown"].map(quality => ({ quality })),
  ]) {
    assert.deepEqual(replay(policy, signal, t, 25000), []);
    assert.equal(policy.view().limit, 0);
    t += 25250;
  }
});

test("an existing turn tolerates small angle jitter but a weak turn alone cannot start timing", () => {
  const policy = createReminder();
  replay(policy, front, 0, 2000);
  const near = { ...side, yaw: -34 };
  assert.deepEqual(replay(policy, near, 2250, 21000), []);
  assert.deepEqual(replay(policy, side, 23500, 4000), []);
  assert.equal(policy.sample(near, 27750), false);
  assert.equal(policy.view().elapsed, 4);
  assert.deepEqual(replay(policy, { quality: "profile" }, 28000, 15500), [43500]);
});

test("calibrated head position is personal, and quality interruptions reset rather than linking two events", () => {
  const policy = createReminder();
  replay(policy, { ...front, pitch: -10, yaw: 3 }, 0, 2500);
  replay(policy, { ...closed, pitch: 11 }, 2750, 5500);
  assert.equal(policy.view().state, "down");
  assert.deepEqual(replay(policy, side, 8500, 19500), []);
  assert.equal(policy.sample({ quality: "frozen" }, 28250), false);
  assert.deepEqual(replay(policy, side, 28500, 19000), []);
  assert.equal(policy.sample(side, 45500), false);
  assert.equal(policy.view().elapsed, 0);
  assert.equal(policy.sample(side, Infinity), false);
  assert.equal(policy.view(), null);
});
