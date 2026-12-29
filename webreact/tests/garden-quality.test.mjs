import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PerspectiveCamera, Raycaster, Vector2, Vector3 } from "three";
import { teachingCourt } from "../src/features/campus/teachingCourt.js";
import { TEACHING_VIEW } from "../src/features/campus/teachingHall.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY } from "../src/features/campus/academyMap.js";
import { createFrameMonitor, createGardenFrameTimer, gardenDensity } from "../src/features/campus/gardenQuality.js";

test("a fixed view keeps its ambient cadence during daylight playback on a 240 Hz display", () => {
  const view = { yaw: 0, pitch: .552, zoom: 1 };
  for (const quality of ["high", "ultra", "light"]) {
    const timer = createGardenFrameTimer();
    const settings = { quality, playing: true };
    let frames = 0;
    for (let i = 0; i < 240; i++) {
      if (timer(i * 1000 / 240, view, false, settings) !== null) frames++;
    }
    assert.equal(frames, quality === "light" ? 16 : 30);
  }
});

test("walking, camera changes and zoom draw immediately, then resume the idle interval", () => {
  const view = { yaw: 0, pitch: .552, zoom: 1 };
  const timer = createGardenFrameTimer();
  const settings = { quality: "high", reducedMotion: true };
  assert.equal(timer(0, view, false, settings), 0);
  assert.equal(timer(4, view, false, settings), null);
  assert.equal(timer(8, view, true, settings), .008);
  assert.equal(timer(12, view, true, settings), .004);
  view.yaw = .2;
  assert.equal(timer(16, view, false, settings), .004);
  view.pitch = 1;
  assert.equal(timer(20, view, false, settings), .004);
  view.zoom = .8;
  assert.equal(timer(24, view, false, settings), .004);
  assert.equal(timer(83, view, false, settings), null);
  assert.equal(timer(84, view, false, settings), .06);
  assert.equal(timer(3000, view, false, settings), .15);
});

test("the garden supersamples desktop screens, respects phone DPR and bounds the drawing buffer", () => {
  assert.equal(gardenDensity("high", 1440, 900, 1), 1.5);
  assert.equal(gardenDensity("ultra", 1440, 900, 1, true), 2);
  assert.equal(gardenDensity("high", 390, 844, 3), 2);
  assert.equal(gardenDensity("light", 390, 844, 3), 1);
  assert.equal(gardenDensity("ultra", 3840, 2160, 2), 1);
  assert.equal(gardenDensity("high", 3840, 2160, 1), 1);
  assert.ok(gardenDensity("light", 2560, 1440, 1) < 1);
});

test("isolated slow frames never accumulate and sustained pressure is reversible", () => {
  const sample = createFrameMonitor();
  for (let i = 0; i < 100; i++) assert.equal(sample(i % 2 ? .12 : .016), false);
  for (let i = 0; i < 7; i++) sample(.12);
  assert.equal(sample(.12), true);
  assert.equal(gardenDensity("high", 1920, 1080, 1, true), 1);
  for (let i = 0; i < 89; i++) assert.equal(sample(.016), true);
  assert.equal(sample(.016), false);
});

test("all seven campus models carry baked shading and preserve animated and glass parts", async () => {
  const loader = new GLTFLoader();
  for (const { model } of ACADEMY) {
    const url = new URL(`../public/assets/campus/${model}.glb`, import.meta.url);
    const bytes = await readFile(url);
    const { scene } = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    const colors = scene.getObjectByName("Stone").geometry.getAttribute("color");
    assert.equal(colors.itemSize, 4, model);
    assert.ok(colors.array.some((value, index) => index % 4 === 3 && value < 255), model);
    if (model === "observatory") assert.ok(scene.getObjectByName("Orrery"));
    if (model === "conservatory") assert.ok(scene.getObjectByName("Panes"));
    if (model === "scriptorium") {
      assert.ok(scene.getObjectByName("Hour"));
      assert.ok(scene.getObjectByName("Minute"));
    }
  }
});

test("the classroom clock stays in view and the courtyard routes to teaching, not the library", async () => {
  const gate = ACADEMY.find(place => place.id === "teaching");
  const models = {};
  for (const model of ["library", "scriptorium"]) {
    const url = new URL(`../public/assets/campus/${model}.glb`, import.meta.url);
    const bytes = await readFile(url);
    models[model] = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
    models[model].scene.userData.place = ACADEMY.find(place => place.model === model);
  }
  const { school } = teachingCourt(models);
  school.userData.place = gate;
  school.updateMatrixWorld();
  assert.equal(models.library.scene.userData.place.id, "library");
  const { fov, eye, depth, tilt } = TEACHING_VIEW;
  for (const aspect of [16 / 9, 320 / 720]) {
    const camera = new PerspectiveCamera(fov, aspect, .15, 130);
    camera.position.set(gate.x, eye, gate.z - depth);
    camera.rotation.x = tilt;
    camera.updateMatrixWorld();
    const clock = school.getObjectByName("Hour").getWorldPosition(new Vector3()).project(camera);
    assert.ok(Math.abs(clock.x) < .05 && clock.y > .25 && clock.y < .85);
    const ray = new Raycaster();
    ray.setFromCamera(new Vector2(), camera);
    let node = ray.intersectObject(school)[0].object;
    while (!node.userData.place) node = node.parent;
    assert.equal(node.userData.place.route, "/classroom/world");
  }
});
