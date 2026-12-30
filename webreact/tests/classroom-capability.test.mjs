import assert from "node:assert/strict";
import { test } from "node:test";
import { exampleLesson } from "../src/features/classroom/examples.mjs";
import { startLeverExample, startSession } from "../src/features/classroom/session.mjs";
import { capabilitiesFor } from "../../iot-lab/public/study-plan.mjs";

test("planner exposes optional capabilities and leaves ordinary subjects empty", () => {
  const ordinary = startSession(exampleLesson("机会成本")).plan;
  assert.deepEqual(ordinary.capabilities, []);
  const physical = startLeverExample().plan;
  assert.deepEqual(physical.capabilities, ["model-scene", "iot-device"]);
});

test("unsupported or imported activities cannot request an instrument", () => {
  assert.deepEqual(capabilitiesFor({ interaction: {
    validator: "experiment.comparison",
    params: { model: "organic-chemistry", values: [1, 2] }
  }}), []);
  assert.deepEqual(capabilitiesFor({ interaction: {
    validator: "sort", params: { order: true, prompt: "步骤" }
  }}), []);
});
