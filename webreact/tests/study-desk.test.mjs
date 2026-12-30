import { test } from "node:test";
import assert from "node:assert/strict";
import { dimLight, focusDraft, lampPattern, readDeskEvent, timerMenu } from "../src/features/desk/desk.mjs";
import { focusWeek } from "../src/features/desk/week.js";
import { lessonMenu } from "../src/features/desk/lessonMenu.mjs";
import { examples, exampleLesson } from "../src/features/classroom/examples.mjs";
import { challenges, progress, quiz, startLeverExample, startSession } from "../src/features/classroom/session.mjs";

test("device events must match the pending menu, source, sequence and sensor ranges", () => {
  const frame = { id: "one", rev: 4, enabled: true };
  const sample = { type: "hewan:desk-event", id: "one", rev: 4, seq: 8, device: "firmware", key: "P",
    echo: "1234000012340000", level: 100, height: 70 };
  const read = changes => readDeskEvent({ ...sample, ...changes }, frame, 7);
  assert.deepEqual(read({}), sample);
  for (const changes of [{ id:"two" }, { rev:3 }, { rev:5 }, { seq:7 }, { seq:6 }, { seq:8.5 }, { height:-1 },
    { echo:"1234" }, { echo:"5".repeat(16) }, { device:"MQTT" }, { device:"offline", echo:"" }, { device:"constructor" },
    { level:101 }, { level:"25" }, { key:"finish" }, { type:"hewan:lesson" }]) assert.equal(read(changes), null);
  assert.equal(readDeskEvent(sample, { ...frame, enabled:false }, 0), null);
  assert.ok(read({ device:"USB", key:"L", echo:"", level:null }));
  assert.ok(read({ device:"offline", key:undefined, echo:"", level:null }));
});

test("light has a dead band and is unknown when disconnected", () => {
  assert.equal(dimLight(false, 29), true);
  assert.equal(dimLight(true, 36), true);
  assert.equal(dimLight(true, 45), false);
  assert.equal(dimLight(false, 36), false);
  assert.equal(dimLight(true, null), false);
  assert.equal(dimLight(false, 0), true);
});

test("the ring has exactly 16 channels and distinguishes time, rest, cue and selection", () => {
  const frame = (phase, ratio, cursor=0, alert=false) => lampPattern({ phase, ratio, cursor, count:4, alert });
  assert.equal(frame("ready", null, 1), "0000100000000000");
  assert.equal(frame("focus", 0), "2000000000000000");
  assert.equal(frame("focus", .5), "1111111120000000");
  assert.equal(frame("paused", .5), "2222222200000000");
  assert.equal(frame("rest", 1), "3333333333333333");
  assert.equal(frame("history", 0), "0000000000000000");
  assert.equal(frame("focus", .25, 0, true), "2222000022220000");
  assert.equal(lampPattern({phase:"ready", count:4, cursor:1, dim:true}), "0000100000000022");
  for (const n of [0, -1, NaN, 1, 2, Infinity]) assert.match(frame("focus", n), /^[01234]{16}$/);
});

test("only the student's editable personal task is associated with a focus record", () => {
  const task = { kind:"personal", sourceId:"id" };
  assert.deepEqual(focusDraft(" 复习 ", task), { goal:"复习", relatedTaskId:"id" });
  assert.equal(focusDraft("一", { ...task, kind:"personal_task", source:"personal", completable:true }).relatedTaskId, "id");
  for (const patch of [{done:true}, {readOnly:true}, {kind:"assignment"}, {kind:"local"}, {kind:"personal_task",source:"chaoxing"},
    {sourceId:"x".repeat(129)}, {status:"completed"}]) assert.equal(focusDraft("阅读", { ...task, ...patch }).relatedTaskId, null);
  assert.equal(Array.from(focusDraft("📖".repeat(501)).goal).length, 500);
});

test("timer menus call the existing actions, review never saves automatically", () => {
  let result;
  const commands = { minutes:25, seconds:750, start:() => { result = "start"; }, select:n => { result = n; },
    toggle:() => { result = "toggle"; }, finish:() => { result = "review"; }, skip:() => { result = "skip"; } };
  timerMenu(commands).actions[1].run();
  assert.equal(result, 45);
  const focus = timerMenu({ ...commands, active:true, running:true });
  assert.equal(focus.ratio, .5);
  focus.actions[1].run();
  assert.equal(result, "review");
  const rest = timerMenu({ ...commands, rest:true });
  assert.equal(rest.phase, "rest");
  rest.actions[1].run();
  assert.equal(result, "skip");
});

test("local calendar boundaries and empty days are consistent for the past seven days", () => {
  const when = new Date(2026, 0, 2, 0, 10);
  const sessions = [
    { started_at:when.toISOString(), duration_seconds:120 },
    { started_at:new Date(2026, 0, 1, 23, 55).toISOString(), duration_seconds:180 },
    { started_at:new Date(2025, 11, 26, 22).toISOString(), duration_seconds:900 },
    { started_at:null, duration_seconds:500 },
  ];
  const week = focusWeek(sessions, when);
  assert.equal(week.length, 7);
  assert.equal(week[6].key, "2026-01-02");
  assert.deepEqual(week.map(day => day.minutes), [0,0,0,0,0,3,2]);
  assert.equal(week[6].sessions[0], sessions[0]);
});

for (const {topic} of [...examples, { topic:"杠杆平衡" }]) {
  test("knob can finish all stages through the classroom reducer · " + topic, () => {
    let state = topic === "杠杆平衡" ? startLeverExample() : startSession(exampleLesson(topic));
    let focus;
    function press(index = 0) {
      const menu = lessonMenu(state, event => { state = progress(state, event); }, value => { focus = value; });
      menu.actions[index].run();
    }
    press(quiz(state.plan.activities[0]).answer);
    press(); press(); press();
    assert.equal(state.stage, 2);
    if (state.readings) {
      press();
      for (const _ of state.readings) press();
      assert.equal(state.observed.length, state.readings.length);
    }
    for (const task of challenges(state.plan.activities[1], state.readings)) press(task.answer);
    press();
    assert.equal(state.stage, 3);
    press(1);
    const answer = quiz(state.plan.activities[2]).answer;
    press(answer === 0 ? 1 : 0);
    assert.equal(state.stage, 3);
    press(answer);
    press(); press(); press();
    assert.equal(state.finished, true);
    press();
    assert.equal(focus, state.plan.topic);
    press(1);
    assert.equal(focus, state.plan.topic + " · " + state.transfer[0].question);
  });
}
