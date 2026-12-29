import test from "node:test";
import assert from "node:assert/strict";
import { normalizeTodayAgenda, buildAgendaDueItems, resolveAgendaFreshnessNotice } from "../src/data/agendaModel.js";
import { resolveHomeLearningCommand } from "../src/data/homeLearningModel.js";
import { todayScheduleItems } from "../src/data/dashboardModel.js";
import { ACADEMY } from "../src/features/campus/academyMap.js";
import { createMotion } from "../src/features/campus/academyMotion.js";
import { buildGuideDay } from "../src/features/campus/guideDay.js";
import { persistPreference, readPreferences } from "../src/features/settings/settingsPreferences.js";

const now = new Date(2026, 2, 2, 8);
const lesson = { course_id: "math-1", course_name: "高等数学", weekday: 1, start_section: 1, end_section: 2, location: "南楼 201" };
const exam = { id: "e1", exam_date: "2026-03-05", start_time: "14:00", course_name: "大学英语" };

function day({ agenda = {}, exams = [], scheduleItems = [], preferences, ...props } = {}) {
  const todayAgenda = normalizeTodayAgenda(agenda);
  const dueItems = buildAgendaDueItems(todayAgenda);
  return buildGuideDay({
    now: now.getTime(), todayAgenda, agendaNotice: resolveAgendaFreshnessNotice(todayAgenda),
    todayCourses: todayScheduleItems(scheduleItems, now), scheduleAvailable: true,
    learningCommand: resolveHomeLearningCommand({ dueItems, scheduleItems, exams }, now),
    ...props,
  }, preferences);
}

function arrive(place) {
  const motion = createMotion();
  motion.go(place.door, place);
  for (let i = 0; i < 600; i++) {
    const { arrived } = motion.step(1 / 60, [0, 0], 0, false);
    if (arrived) return arrived.route;
  }
  assert.fail("The guide did not reach the building");
}

test("the guide follows the homepage's most urgent agenda ID and keeps normal doors unchanged", () => {
  const { tasks, stops, name } = day({
    user: { name: "林晓" }, scheduleItems: [lesson], exams: [exam],
    agenda: { summary: { total: 3, completed: 1 }, items: [
      { id: "old", status: "graded" },
      { id: "p1", title: "预习", deadline: "2026-03-02T13:00:00", route: "/tasks/personal/1" },
      { id: "a1", kind: "assignment", title: "练习题", deadline: "2026-03-02T10:00:00", route: "/tasks/chaoxing/a-1" },
    ] },
  });
  assert.equal(name, "林晓");
  assert.equal(stops[0], tasks);
  assert.equal(tasks.title, "练习题");
  assert.equal(tasks.urgent, true);
  assert.equal(tasks.count, 2);
  assert.equal(tasks.motion, "Ring");
  assert.equal(arrive(tasks.place), "/tasks/chaoxing/a-1");
  assert.equal(arrive(ACADEMY.find(p => p.id === "teaching")), "/classroom/world");
});

test("the same teaching building opens course, exam or timetable according to the selected stop", () => {
  const { course, stops } = day({ scheduleItems: [lesson], exams: [exam] });
  assert.equal(stops[0], course);
  assert.equal(course.detail, "第 1-2 节 · 南楼 201");
  assert.equal(arrive(course.place), "/courses/math-1");
  assert.equal(arrive(day({ exams: [exam] }).stops[0].place), "/exams/e1");
  assert.equal(arrive(day().course.place), "/profile/academic");
  assert.equal(arrive(day().stops[0].place), "/study");
  const agenda = { items: [{ kind: "class", route: "/academic" }], summary: { total: 1 } };
  assert.equal(arrive(day({ agenda }).tasks.place), "/profile/academic");
});

test("personal tasks remain usable without binding and unknown routes fall back to the task list", () => {
  const task = route => day({ agenda: {
    sources: { chaoxing: { state: "not_bound" } }, summary: { total: 1 },
    items: [{ kind: "personal_task", route }],
  } }).tasks;
  assert.equal(task("/tasks/personal/p1").place.id, "profile");
  assert.equal(arrive(task("/tasks/personal/p1").place), "/tasks/personal/p1");
  for (const route of [null, "https://example.org", "//example.org", "/counselor?prompt=test", "/tasks/other/1"]) {
    assert.equal(task(route).place.route, "/tasks");
  }
});

test("empty, disconnected, refreshing and stale agendas cannot trigger a completion celebration", () => {
  const done = { summary: { total: 1, completed: 1 }, items: [{ status: "submitted" }] };
  assert.equal(day({ agenda: done }).tasks.motion, "Cheer");
  for (const args of [
    {}, { agenda: null }, { agenda: null, agendaError: "offline" },
    { agenda: done, agendaLoading: true }, { agenda: done, agendaError: "offline" },
    { agenda: { ...done, stale: true } }, { agenda: done, agendaNotice: "expired" },
  ]) assert.equal(day(args).tasks.complete, false);
  for (const state of ["not_bound", "never_synced", "expired", "partial", "unavailable"]) {
    const { tasks } = day({ agenda: { ...done, sources: { chaoxing: { state } } } });
    assert.equal(tasks.complete, false);
    assert.equal(tasks.place.route, "/profile/chaoxing");
  }
});

test("the new setting honors the original minimized flag until explicitly changed", () => {
  const storage = new Map([["campus.heyu.minimized", "1"]]);
  const original = globalThis.window;
  try {
    globalThis.window = { localStorage: { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) } };
    assert.equal(readPreferences().showGuide, false);
    persistPreference("showGuide", true);
    assert.equal(readPreferences().showGuide, true);
  } finally {
    if (original === undefined) delete globalThis.window;
    else globalThis.window = original;
  }
});

test("exam and assignment reminders respect separate settings without hiding the item", () => {
  for (const [kind, key] of [["exam", "examReminder"], ["assignment", "taskDue"]]) {
    const agenda = { items: [{ kind, id: "a", title: "数学", deadline: "2026-03-02T09:00:00" }], summary: { total: 1 } };
    assert.equal(day({ agenda }).tasks.motion, "Ring");
    const { tasks } = day({ agenda, preferences: { [key]: false } });
    assert.equal(tasks.urgent, false);
    assert.equal(tasks.title, "数学");
    assert.equal(tasks.motion, "Read");
  }
});
