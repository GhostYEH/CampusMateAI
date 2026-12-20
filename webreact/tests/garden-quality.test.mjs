import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY } from "../src/features/campus/academyMap.js";
import { createFrameMonitor, gardenDensity } from "../src/features/campus/gardenQuality.js";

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
