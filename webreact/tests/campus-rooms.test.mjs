import { test } from "node:test";
import assert from "node:assert/strict";
import { ACADEMY, SPAWN, canStand, distance, doorAt, outsideEntrance } from "../src/features/campus/academyMap.js";
import { createMotion, GATE_SECONDS } from "../src/features/campus/academyMotion.js";
import { campusBuildingFor, isCurrentStation, roomFor, ROOMS } from "../src/features/campus/rooms/rooms.js";
import { floorPlans } from "../src/features/campus/rooms/floorPlans.js";
import { roomMotion, approachPoints } from "../src/features/campus/rooms/roomMotion.js";

test("every door opens into the corresponding part of campus, and returning never triggers a loop", () => {
  for (const place of ACADEMY) {
    assert.equal(campusBuildingFor(place.route), place.id);
    const entrance = outsideEntrance(place.id);
    assert.ok(canStand(entrance.position));
    assert.equal(doorAt(entrance.position), undefined);
    assert.ok(distance(entrance.position, place.door) < 2);
    const walk = createMotion(place.id);
    assert.deepEqual(walk.position, entrance.position);
    assert.equal(walk.direction, entrance.yaw);
    walk.step(1 / 60, [0, 0], entrance.yaw, false);
    assert.equal(walk.entering, undefined);
    walk.go(place.door);
    for (let i = 0; i < 180 && !walk.entering; i++) walk.step(1 / 60, [0, 0], entrance.yaw, false);
    assert.equal(walk.entering?.id, place.id);
    assert.equal(walk.entranceProgress, 0);
    const entranceDuration = place.id === "teaching" ? GATE_SECONDS : .22;
    walk.step(entranceDuration / 2, [0, 0], entrance.yaw, false);
    assert.equal(walk.entranceProgress, .5);
    assert.equal(walk.step(entranceDuration / 2 + .01, [0, 0], entrance.yaw, false).arrived?.id, place.id);
    assert.equal(walk.entranceProgress, 1);
    walk.stop();
    assert.equal(walk.entranceProgress, 0);
  }
  assert.deepEqual(createMotion().position, SPAWN);
  assert.deepEqual(createMotion("removed-place").position, SPAWN);
});

test("all rooms have three distinct, routable stations with known buildings", () => {
  assert.deepEqual(Object.keys(floorPlans).sort(), Object.keys(ROOMS).sort());
  for (const room of Object.values(ROOMS)) {
    assert.equal(room.stations.length, 3);
    assert.ok(ACADEMY.some(p => p.id === room.building));
    assert.equal(room.stations.length, floorPlans[room.id].stations.length);
    assert.equal(new Set(room.stations.map(s => s.to)).size, floorPlans[room.id].stations.length);
    for (const { to, label } of room.stations) {
      assert.ok(roomFor(to), to);
      assert.ok(label);
      assert.ok(isCurrentStation(to.toUpperCase() + "/", to));
    }
  }
});

test("deep links retain interiors and aliases select the correct desk", () => {
  const routes = {
    lecture: ["courses", "courses/42"], board: ["tasks", "tasks/homework/6"],
    clock: ["exams", "exams/3", "exams/3/edit"], commons: ["community", "community/create", "community/4", "university"],
    post: ["notifications", "announcements/16"], lab: ["learning-state", "prediction"], atelier: ["counselor"],
    studio: ["agent/course-research", "agent/final-review", "agent/notice-workflow", "course-research", "final-review"],
    greenhouse: ["study", "plans"], archive: ["docs", "statistics"],
    quarters: ["profile", "profile/settings", "profile/favorites"], registrar: ["profile/chaoxing", "profile/academic"],
  };
  assert.deepEqual(Object.keys(routes).sort(), Object.keys(ROOMS).sort());
  for (const [id, links] of Object.entries(routes)) {
    for (const route of links) assert.equal(roomFor("/" + route.toUpperCase() + "/")?.id, id, route);
  }
  for (const alias of ["course-research", "final-review"]) {
    const stations = roomFor("/" + alias).stations;
    assert.ok(isCurrentStation("/" + alias, stations[1].to));
    assert.equal(stations[1].to, "/agent/" + alias);
  }
  assert.equal(roomFor("/statistics").stations[1].to, "/statistics");
  assert.equal(roomFor("/prediction").stations[1].to, "/prediction");
  assert.equal(isCurrentStation("/courses/4", "/courses"), false);
});

test("the homepage, login, island and all live classrooms keep their own stage", () => {
  for (const route of ["/", "/login", "/home", "/island", "/admin", "/not-a-page"]) assert.equal(roomFor(route), null);
  for (const route of ["/classroom", "/classroom/live", "/courses/4/classroom", "/courses/4/classroom/live/"]) {
    assert.equal(roomFor(route), null);
    assert.equal(campusBuildingFor(route), "library");
  }
  assert.equal(campusBuildingFor("/island"), "study");
});

function checkClearance([x, z], id) {
  for (const item of floorPlans[id].stations) {
    const dx = x - item.x, dz = z - item.z;
    const c = Math.cos(item.yaw), s = Math.sin(item.yaw);
    const across = Math.abs(dx * c - dz * s) - item.width / 2;
    const along = Math.abs(dx * s + dz * c - item.offset) - item.depth / 2;
    assert.ok(Math.hypot(Math.max(0, across), Math.max(0, along)) > .47, `${id} intersects a desk`);
  }
}

for (const id of Object.keys(ROOMS)) {
  test(`${id}: walking between furnishings keeps the aisle clear and activates each link once`, () => {
    const stops = approachPoints(id);
    const walker = roomMotion(id);
    for (let i = 0; i < 90; i++) {
      walker.step(1 / 60, 0, -1);
      checkClearance(walker.position, id);
    }
    assert.equal(walker.nearest, 1, "the main station is reachable straight from the entrance");
    for (const instant of [true, false]) {
      const avatar = roomMotion(id);
      assert.equal(avatar.nearest, -1);
      checkClearance(avatar.position, id);
      for (const index of [0, 1, 2, 0, 2, 1, 0]) {
        avatar.approach(index);
        const events = [];
        for (let i = 0; i < (instant ? 1 : 90); i++) {
          const { arrived } = avatar.step(1 / 60, 0, 0, instant);
          checkClearance(avatar.position, id);
          if (arrived !== null) events.push(arrived);
        }
        assert.deepEqual(events, [index]);
        assert.equal(avatar.nearest, index);
        assert.deepEqual(avatar.position, stops[index]);
        assert.equal(avatar.target, null);
        assert.equal(avatar.step(1 / 60, 0, 0).arrived, null);
      }
    }
  });
}

test("manual movement cancels auto-travel and cannot slip behind a desk", () => {
  const a = roomMotion("lecture"), b = roomMotion("lecture");
  const start = a.position;
  a.approach(1);
  a.step(.1, 1, 1);
  b.step(.1, 1, 0);
  assert.equal(a.target, null);
  assert.equal(a.station, null);
  assert.ok(Math.abs(distance(start, a.position) - distance(start, b.position)) < 1e-6);
  for (let i = 0; i < 60; i++) a.step(.1, -1, -1);
  assert.ok(a.position[0] > -2.5 && a.position[1] > -1.1);
  a.go([1e4, 1e4]);
  assert.equal(a.step(.02, 0, 0, true).arrived, null);
  assert.ok(a.position[0] < 2.5 && a.position[1] < 3.2);
  a.approach(0);
  a.stop();
  assert.deepEqual(a.step(1, 0, 0), { moving: false, arrived: null });
});
