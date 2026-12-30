import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY, outsideEntrance } from "../src/features/campus/academyMap.js";
import { COURT_SECONDS, DOOR_SECONDS, createMotion } from "../src/features/campus/academyMotion.js";
import { FACADES } from "../src/features/campus/architecture.js";
import { passagePose } from "../src/features/campus/gardenPassage.js";
import { createGardenFrameTimer } from "../src/features/campus/gardenQuality.js";
import { dressBuildings, movingDoors } from "../src/features/campus/portico.js";
import { teachingCourt } from "../src/features/campus/teachingCourt.js";

const destinations = ACADEMY.map(place => place.id === "teaching" ? { ...place, route: "/tasks" } : place);
const entranceId = place => place.id === "teaching" ? "court" : place.id;
const duration = place => DOOR_SECONDS + (place.id === "teaching" ? COURT_SECONDS : 0);

test("hinged leaves replace exactly the closed triangles in all seven real facades", async () => {
  const models = {};
  const buildings = await Promise.all(ACADEMY.map(async place => {
    const bytes = await readFile(new URL(`../public/assets/campus/${place.model}.glb`, import.meta.url));
    const model = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    models[place.model] = model;
    const { scene } = model;
    scene.position.set(place.x, 0, place.z);
    scene.rotation.y = place.angle;
    scene.scale.setScalar(place.scale);
    scene.userData.place = place;
    return scene;
  }));
  const { school } = teachingCourt(models);
  school.userData.place = ACADEMY[0];
  const originals = buildings.map(model => model.getObjectByName("Stone").geometry);
  dressBuildings(buildings, school);
  buildings.forEach((model, i) => {
    const stone = model.getObjectByName("Stone");
    const original = originals[i];
    assert.ok(stone.userData.masonryCount > original.index.count);
    assert.deepEqual(stone.geometry.index.array.subarray(0, original.index.count), original.index.array);
    for (const key of ["position", "normal", "color"]) {
      const data = original.attributes[key].array;
      assert.deepEqual(stone.geometry.attributes[key].array.subarray(0, data.length), data);
    }
  });
  for (const model of [...buildings.slice(1), school]) {
    const place = model.userData.place;
    const id = entranceId(place);
    const { depth, sill } = FACADES[id];
    const stone = model.getObjectByName("Stone");
    model.updateMatrixWorld();
    const doors = movingDoors(id, stone.material);
    doors.position.set(place.x + depth * place.sin, sill, place.z + depth * place.cos);
    doors.rotation.y = place.angle;
    doors.updateMatrixWorld();
    const { index, attributes } = stone.geometry;
    let offset = stone.userData.masonryCount;
    const a = new Vector3(), b = new Vector3();
    for (const panel of doors.children) {
      assert.equal(panel.material, stone.material);
      const mesh = panel.geometry;
      for (const v of mesh.index.array) {
        const u = index.getX(offset++);
        a.fromBufferAttribute(attributes.position, u).applyMatrix4(stone.matrixWorld);
        b.fromBufferAttribute(mesh.attributes.position, v).applyMatrix4(panel.matrixWorld);
        assert.ok(a.distanceTo(b) < 1e-5, id);
        assert.equal(attributes.color.getX(u), mesh.attributes.color.getX(v));
        assert.equal(attributes.color.getY(u), mesh.attributes.color.getY(v));
        assert.equal(attributes.color.getZ(u), mesh.attributes.color.getZ(v));
      }
    }
    assert.equal(offset, index.count, id);
  }
});

test("the camera crosses the threshold behind the student and settles on the room's initial position", () => {
  for (const place of destinations) {
    const count = Math.ceil(duration(place) * 144);
    let closest = Infinity;
    let prior = passagePose(place, 0);
    assert.equal(prior.entered, false);
    for (let i = 1; i <= count; i++) {
      const pose = passagePose(place, i / count);
      assert.ok(pose.distance - pose.stride > 2, place.id);
      assert.ok(pose.stride <= prior.stride);
      for (const key of ["depth", "eye", "distance", "tilt", "stride"]) {
        assert.ok(Math.abs(pose[key] - prior[key]) < .09, place.id + " " + key);
      }
      closest = Math.min(closest, pose.distance);
      prior = pose;
    }
    assert.ok(closest < 0);
    assert.ok(prior.entered);
    assert.equal(prior.depth, FACADES[entranceId(place)].depth);
    assert.ok(Math.abs(7.35 + prior.stride - 2.15) < 1e-6);
  }
});

test("manual and guided entries share a clock, can wait at a closed door and cancel cleanly", () => {
  for (const place of destinations) {
    const passage = { id: entranceId(place), loading: false };
    const manual = createMotion(place.id);
    const { yaw } = outsideEntrance(place.id);
    manual.step(.14, [0, -1], yaw, false);
    assert.equal(manual.entering?.id, place.id);
    manual.stop();
    assert.equal(manual.entering, undefined);
    for (const hz of [60, 144, 240]) {
      const walk = createMotion(place.id);
      walk.go(place.door, place);
      const tick = () => walk.step(1 / hz, [0, 0], yaw, false, false, passage);
      for (let i = 0; !walk.entering && i < hz; i++) tick();
      assert.equal(walk.entering, place);
      let frames = 0, arrived;
      while (!arrived && frames++ < 5 * hz) arrived = tick().arrived;
      assert.equal(arrived, place);
      assert.ok(Math.abs(frames / hz - duration(place)) <= 1.01 / hz);
    }
    const walk = createMotion(place.id);
    walk.go(place.door, place);
    walk.step(.3, [0, 0], 0, false);
    passage.loading = true;
    assert.equal(walk.step(8, [0, 0], 0, false, false, passage).arrived, undefined);
    assert.ok(passagePose(place, walk.entranceProgress).progress < .4);
    walk.stop();
    assert.equal(walk.entranceProgress, 0);
    assert.equal(walk.destination, undefined);
    assert.equal(walk.step(2, [0, 0], 0, false).arrived, undefined);
    const reduced = createMotion(place.id);
    reduced.go(place.door, place);
    reduced.step(.3, [0, 0], 0, false, true);
    assert.equal(reduced.step(.23, [0, 0], 0, false, true).arrived, place);
  }
});

test("automatic travel limits duplicate high-refresh draws while retaining manual and ultra refresh", () => {
  for (const hz of [60, 90, 120, 144, 240]) {
    for (const automatic of [false, true]) {
      for (const quality of ["light", "high", "ultra"]) {
        const timer = createGardenFrameTimer();
        const view = { pitch: .5, zoom: 1, yaw: 0 };
        let draws = 0;
        for (let i = 0; i < hz; i++) {
          if (timer(i * 1000 / hz, view, true, { quality }, automatic) !== null) draws++;
        }
        if (quality === "ultra" || !automatic || hz <= 90) assert.equal(draws, hz);
        else assert.ok(draws >= 60 && draws <= 100);
      }
    }
  }
});
