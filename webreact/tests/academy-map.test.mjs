import test from "node:test";
import assert from "node:assert/strict";
import { ACADEMY, SPAWN, canStand, distance, LAKES, walkingRoute } from "../src/features/campus/academyMap.js";
import { createMotion } from "../src/features/campus/academyMotion.js";
import { resolveHomeLearningCommand } from "../src/data/homeLearningModel.js";

test("all seven doorways connect to each other around the garden obstacles", () => {
  assert.equal(new Set(ACADEMY.map(place => place.route)).size, 7);
  const points = [SPAWN, ...ACADEMY.map(place => place.door)];
  for (const start of points) {
    assert.ok(canStand(start));
    for (const end of points) {
      const route = walkingRoute(start, end);
      assert.deepEqual(route[0], start);
      assert.deepEqual(route.at(-1), end);
      for (let i = 1; i < route.length; i++) {
        const [x, z] = route[i - 1];
        const [a, b] = route[i];
        for (let t = 0; t <= 1; t += .01) {
          assert.ok(canStand([x + (a - x) * t, z + (b - z) * t]));
        }
      }
    }
  }
});

test("blocked clicks stop on shore and never trigger a building", () => {
  for (const [x, z] of LAKES) {
    const player = createMotion();
    player.go([x, z]);
    for (let i = 0; i < 120; i++) {
      assert.ok(!player.step(1 / 30, [0, 0], 0).arrived);
      assert.ok(canStand(player.position));
    }
    assert.ok(distance(player.position, [x, z]) > 3.9);
    assert.equal(player.route.length, 0);
  }
});

test("the mouse route opens exactly the requested room after reaching its entrance", () => {
  for (const place of ACADEMY) {
    const player = createMotion();
    player.go(place.door, place);
    let arrived;
    for (let i = 0; i < 150 && !arrived; i++) {
      assert.ok(canStand(player.position));
      arrived = player.step(.05, [0, 0], 0).arrived;
    }
    assert.equal(arrived, place);
    assert.deepEqual(player.position, place.door);
  }
});

test("joystick input takes over a route, moves relative to the view and stops on release", () => {
  const player = createMotion();
  player.go(ACADEMY[1].door);
  player.step(.1, [0, 0], 0);
  const turn = player.position;
  player.step(.1, [0, -1], Math.PI / 2);
  assert.equal(player.destination, undefined);
  assert.ok(player.position[0] < turn[0]);
  assert.ok(Math.abs(turn[1] - player.position[1]) < .0001);
  const rest = player.position;
  player.step(.1, [0, 0], 0);
  assert.deepEqual(player.position, rest);
  player.go(SPAWN);
  player.stop();
  assert.equal(player.step(.1, [0, 0], 0).moving, false);
});

test("manual entry needs no click or confirmation, even while sprinting", () => {
  const player = createMotion();
  let arrived;
  for (let i = 0; i < 40 && !arrived; i++) arrived = player.step(.13, [0, -1], 0, true).arrived;
  assert.equal(arrived?.route, "/classroom/world");
  player.stop();
  assert.equal(player.step(.1, [0, 0], 0).arrived, undefined);
});

test("only a full-motion classroom visit takes the long path through the arch", () => {
  const gate = ACADEMY.find(place => place.id === "teaching");
  for (const [route, reduced] of [[gate.route, false], [gate.route, true], ["/courses/42", false]]) {
    const player = createMotion("teaching");
    player.go(gate.door, { ...gate, route });
    for (let i = 0; i < 10 && !player.entering; i++) player.step(.05, [0, 0], 0);
    assert.equal(player.enteringWorld, route === gate.route);
    const { arrived } = player.step(.23, [0, 0], 0, false, reduced);
    if (!reduced && route === gate.route) {
      assert.equal(arrived, undefined);
      assert.ok(player.entranceProgress > 0 && player.entranceProgress < .2);
      player.stop();
      assert.equal(player.enteringWorld, false);
      assert.equal(player.step(2, [0, 0], 0).arrived, undefined);
    } else assert.equal(arrived.route, route);
  }
});

test("the journal and its action prioritize the same deadline over undated items", () => {
  const now = new Date("2026-10-21T10:00:00");
  const dueItems = [
    { agendaId: "untimed", due: null, route: "/tasks/personal/1" },
    { agendaId: "later", due: "2026-10-21T16:00:00", route: "/tasks/assignment/2" },
    { agendaId: "first", due: "2026-10-21T11:00:00", route: "/tasks/assignment/3" },
  ];
  const command = resolveHomeLearningCommand({ dueItems }, now);
  assert.equal(command.priorityAgendaId, "first");
  assert.equal(command.primaryAction.path, dueItems[2].route);
  assert.equal(resolveHomeLearningCommand({ dueItems: [dueItems[0]] }, now).priority, "focus");
});
