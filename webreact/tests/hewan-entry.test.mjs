import { test } from "node:test";
import assert from "node:assert/strict";
import { classroomDestination, classroomService } from "../src/features/hewan/entry.js";

test("only resume classroom paths after sign-in", () => {
  assert.equal(classroomDestination("/classroom"), "/classroom");
  assert.equal(classroomDestination("/classroom/live"), "/classroom/live");
  assert.equal(classroomDestination("/classroom/world"), "/classroom/world");
  assert.equal(classroomDestination("/classroom/world?topic=private"), "/home");
  const target = "/courses/" + encodeURIComponent("历史/2") + "/classroom";
  assert.equal(classroomDestination(target), target);
  const liveTarget = "/courses/" + encodeURIComponent("历史/2") + "/classroom/live";
  assert.equal(classroomDestination(liveTarget), liveTarget);
  for (const path of ["//evil.test", "/courses/../classroom", "/courses/%2e%2e/classroom",
    "/courses/%/classroom", "/classroom?token=no", "/classroom#x", null]) {
    assert.equal(classroomDestination(path), "/home");
  }
});

test("a remote student never connects to their own loopback MQTT or studio", () => {
  const remote = new URL("https://campus.example");
  const local = new URL("http://localhost:5174");
  assert.equal(classroomService("", 18947, local), "http://127.0.0.1:18947");
  assert.equal(classroomService("https://lab.example/", 18947, remote), "https://lab.example");
  for (const value of ["", "http://127.0.0.1:18947", "https://localhost", "http://lab.example",
    "javascript:alert(1)", "https://user@lab.example", "https://lab.example/?secret=abc"]) {
    assert.equal(classroomService(value, 18947, remote), "");
  }
});
