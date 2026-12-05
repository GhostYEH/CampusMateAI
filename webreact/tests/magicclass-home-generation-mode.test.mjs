import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

import { topicGenerationMode } from "../src/features/magicclass/homeGenerationModel.js";

const generationSource = fs.readFileSync(new URL("../src/features/magicclass/useTopicClassroomGeneration.js", import.meta.url), "utf8");
const composerSource = fs.readFileSync(new URL("../src/components/magicclass/magicclassHome.jsx", import.meta.url), "utf8");

test("the topic form uses slides unless the gateway enables adaptive generation", () => {
  assert.equal(topicGenerationMode(null), "slide");
  assert.equal(topicGenerationMode({ state: "ready", capabilities: ["generation"] }), "slide");
  assert.equal(topicGenerationMode({ state: "degraded", capabilities: ["adaptive-generation"] }), "slide");
  assert.equal(topicGenerationMode({ state: "ready", capabilities: ["generation", "adaptive-generation"] }), "adaptive");
  assert.match(generationSource, /api\.generateMagicClassHome\(courseId, \{\s+mode, prompt: topic/);
  assert.match(composerSource, /useTopicClassroomGeneration\(selectedCourseId, topicGenerationMode\(fusion\)\)/);
  assert.match(composerSource, /void generate\(prompt\)/);
});
