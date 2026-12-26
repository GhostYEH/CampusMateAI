import test from "node:test";
import assert from "node:assert/strict";
import { ACADEMY, SPAWN, canStand, distance, walkingRoute } from "../src/features/campus/academyMap.js";
import { guideTarget } from "../src/features/campus/heyuFlight.js";

test("the flying guide stays on the walkable lawn and leads every building", () => {
  for (const place of ACADEMY) {
    const route = walkingRoute(SPAWN, place.door).slice(1);
    const target = guideTarget({ position: SPAWN, route, destination: place }, 1, 0);
    assert.ok(canStand([target.x, target.z]), place.id);
    assert.ok(distance(SPAWN, [target.x, target.z]) > 2, place.id);
  }
});

test("the guide settles outside a door without entering its collision box", () => {
  for (const place of ACADEMY) {
    const route = walkingRoute(SPAWN, place.door).slice(1);
    const nearDoor = route.at(-1);
    const target = guideTarget({ position: nearDoor, route: [place.door], destination: place }, -1, 0);
    assert.ok(canStand([target.x, target.z]), place.id);
    assert.ok(target.near >= 0 && target.near <= 1, place.id);
    assert.ok(distance([target.x, target.z], place.door) >= 1.1, place.id);
  }
});
