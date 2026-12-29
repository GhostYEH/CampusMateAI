import test from "node:test";
import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { STUDY_SCENES, STUDY_SCENE_ASSETS, readStudyScene, saveStudyScene } from "../src/features/study/scenes.js";

test("the five selectable study scenes have distinct local images and descriptive names", () => {
  assert.deepEqual(Object.keys(STUDY_SCENE_ASSETS), ["rain", "snow", "cloud", "bamboo", "coast"]);
  assert.equal(new Set(STUDY_SCENES.map(scene => scene.asset)).size, 5);
  for (const { key, asset, label, alt } of STUDY_SCENES) {
    assert.ok(alt && label);
    assert.equal(asset, STUDY_SCENE_ASSETS[key]);
    assert.ok(statSync(new URL(`../public${asset}`, import.meta.url)).size > 0);
  }
});

test("the study scene survives navigation, stale settings fall back to rain", () => {
  const settings = new Map();
  const storage = { getItem: key => settings.get(key), setItem: (k, v) => settings.set(k, v) };
  assert.equal(readStudyScene(storage), "rain");
  for (const scene of STUDY_SCENES) {
    assert.equal(saveStudyScene(scene.key, storage), scene.key);
    assert.equal(readStudyScene(storage), scene.key);
  }
  storage.setItem("campus_study_scene", "removed");
  assert.equal(readStudyScene(storage), "rain");
  assert.equal(saveStudyScene("constructor", storage), "rain");
});
