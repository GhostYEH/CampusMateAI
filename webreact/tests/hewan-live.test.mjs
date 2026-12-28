import test from "node:test";
import assert from "node:assert/strict";
import "./helpers/setup-globals.mjs";
import { connectHewan, hewanSocketUrl } from "../src/data/hewanLive.js";
import { readLesson } from "../src/features/hewan/lesson.js";
import { classmates, explain, formatNotes, recordStep } from "../src/features/hewan/classmates.js";

test("the live classroom socket uses the same origin and never puts a token in the URL", () => {
  assert.equal(hewanSocketUrl("/api/v1", "https://campus.example"), "wss://campus.example/api/v1/hewan/live");
  assert.equal(hewanSocketUrl("http://127.0.0.1:8000/api/v1?token=bad", "https://campus.example"), "ws://127.0.0.1:8000/api/v1/hewan/live");
  assert.throws(() => hewanSocketUrl("javascript:alert(1)", "https://campus.example"), /地址无效/);
});

function startSession() {
  const sockets = [], statuses = [], states = [];
  const storage = new Map([
    ["campus_session", JSON.stringify({ id: "student_a", role: "student" })],
    ["campus_access_token", "test-access"],
  ]);
  const events = new Map();
  const browser = {
    location: { origin: "https://campus.example" },
    localStorage: { getItem: (key) => storage.get(key) },
    addEventListener: (name, callback) => events.set(name, callback),
    removeEventListener: (name) => events.delete(name),
    setInterval(callback) { this.tick = callback; },
    clearInterval() { this.tick = null; },
    setTimeout(callback) { this.retry = callback; },
    clearTimeout() { this.retry = null; },
    WebSocket: class {
      constructor(url) {
        this.url = url;
        this.readyState = 1;
        this.sent = [];
        sockets.push(this);
      }
      send(payload) { this.sent.push(JSON.parse(payload)); }
      close() { this.readyState = 3; }
      snapshot(uid = "student_a") {
        this.onmessage({ data: JSON.stringify({ type: "state", me: { uid } }) });
      }
    },
  };
  const channel = connectHewan({
    uid: "student_a", onStatus: (status) => statuses.push(status), onState: (state) => states.push(state),
  }, browser);
  return { channel, browser, sockets, statuses, states, storage, events };
}

test("only a verified seat can send, and switching accounts closes the old seat", () => {
  const { channel, browser, sockets: [socket], statuses, storage, events } = startSession();
  socket.onopen();
  assert.equal(socket.url, "wss://campus.example/api/v1/hewan/live");
  assert.deepEqual(socket.sent, [{ type: "auth", access_token: "test-access" }]);
  assert.equal(channel.send({ type: "apply", uid: "student_b" }), false);
  socket.snapshot();
  browser.tick();
  assert.equal(socket.sent.at(-1).type, "ping");
  storage.set("campus_session", JSON.stringify({ id: "student_b", role: "student" }));
  events.get("storage")();
  assert.equal(socket.sent.at(-1).type, "exit");
  assert.equal(channel.send({ type: "ping" }), false);
  assert.equal(events.size, 0);
  assert.deepEqual(statuses, ["online", "signed-out"]);
});

test("a restored page ignores stale frames and never retries after a second tab takes over", async () => {
  const { browser, sockets, statuses, states, events } = startSession();
  sockets[0].onopen();
  sockets[0].snapshot();
  events.get("pagehide")();
  assert.ok(!sockets[0].sent.some((frame) => frame.type === "exit"));
  events.get("pageshow")({ persisted: true });
  sockets[0].snapshot();
  assert.equal(states.length, 1);
  sockets[1].onopen();
  sockets[1].snapshot();
  sockets[1].close();
  await sockets[1].onclose({ code: 4009 });
  assert.equal(statuses.at(-1), "elsewhere");
  assert.equal(browser.retry, null);
  assert.equal(browser.tick, null);
});

test("lesson bridge accepts only the current iframe and strips private fields", () => {
  const frame = {};
  const lesson = {
    rev: 4, title: "算法", task: "当前区间", actions: 2, passed: false,
    mode: "二分查找", context: "升序编号", progress: "第 2 步", detail: "", feedback: "",
    choices: ["左半边", "右半边"], answer: 1, future: ["不要发给同学"],
  };
  const event = { source: frame, origin: "https://lab.example", data: { type: "hewan:lesson", lesson } };
  const result = readLesson(event, frame, "https://lab.example");
  assert.deepEqual(result, {
    rev: 4, title: "算法", task: "当前区间", actions: 2, passed: false,
    mode: "二分查找", context: "升序编号", progress: "第 2 步", detail: "", feedback: "",
    choices: ["左半边", "右半边"],
  });
  assert.equal(readLesson({ ...event, source: {} }, frame, event.origin), undefined);
  assert.equal(readLesson({ ...event, origin: "https://lab.example.evil" }, frame, event.origin), undefined);
  assert.equal(readLesson({ ...event, data: { type: "hewan:lesson", lesson: null } }, frame, event.origin), null);
});

test("virtual classmates keep their traits and produce bounded local notes", () => {
  assert.deepEqual(classmates.map((peer) => peer.trait), ["爱抢答", "爱记笔记", "爱追问"]);
  const lesson = { title: "算法｜查找 13 号机器人", mode: "二分查找", task: "当前区间 [1, 15]，中点编号 8。下一步怎么走？", context: "在升序编号 1 至 15 中找到 13 号机器人。", choices: ["左半边", "右半边"], actions: 0, passed: false };
  const words = explain(lesson);
  assert.match(words.answer, /右半边/);
  const once = recordStep([], lesson, "usr_test");
  assert.equal(recordStep(once, lesson, "usr_test").length, 1);
  assert.equal(recordStep(once, { ...lesson, actions: 1, task: "当前区间 [9, 15]，中点编号 12。" }, "usr_test").length, 2);
});

test("the notebook folds delayed feedback into the same step and exports at most 80 visible entries", () => {
  const task = { title: "探究", actions: 1, task: "观察", passed: false, rev: 2 };
  let notes = recordStep([], task, "local");
  notes = recordStep(notes, { ...task, feedback: "观察完成" }, "local");
  assert.equal(notes.length, 1);
  assert.match(formatNotes(notes), /个人练习.*第 1 步\n观察\n观察完成/);
  for (let actions = 2; actions <= 83; actions++) notes = recordStep(notes, { ...task, actions }, "group");
  assert.equal(notes.length, 80);
  assert.equal(notes[0].actions, 4);
  assert.match(formatNotes(notes), /同步课堂.*第 83 步/);
  assert.doesNotMatch(formatNotes(notes), /观察完成|group/);
});
