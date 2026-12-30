import { modelFor, simulate } from "../../../../iot-lab/public/model-spec.mjs";
import { guideFor, summaryFor } from "../../../../iot-lab/public/investigation.mjs";
import { leverLesson } from "../../../../iot-lab/public/terminal-library.mjs";
import { round } from "../../../../world-design-app/public/classroom-models.js";

// The offline lesson and its exact units come from the terminal's reviewed copy.
export function leverExample() {
  const plan = { ...leverLesson(), source: "sample" };
  const spec = modelFor(plan.activities[1]);
  const readings = spec.values.map(value => {
    const result = round(simulate(spec, value).result);
    return { value, result, label: result + " " + spec.resultUnit };
  });
  return { plan, readings };
}

// If a lesson uses different data, leave its own questions and readings intact.
export function lessonModel(plan, readings) {
  const activity = plan.activities[1];
  const spec = modelFor(activity);
  if (!spec) return null;
  if (spec.id === "binary") {
    const spans = simulate(spec, spec.target);
    const { turns } = activity.interaction.params;
    return spans.length === turns.length && spans.every(([lo, hi, mid], i) => {
      const actual = activity.hardware.intervals[i];
      return actual?.[0] === lo && actual[1] === hi && actual[2] === mid &&
        turns[i].answer === (spec.target < mid ? 0 : spec.target > mid ? 2 : 1);
    }) ? spec : null;
  }
  return readings?.length === spec.values.length && readings.every(({ value, result }, i) =>
    value === spec.values[i] && round(simulate(spec, value).result) === result) ? spec : null;
}

export function outputFor(spec, value) {
  const state = simulate(spec, value);
  return spec.id === "binary" ? state.length : round(state.result);
}

export function tick(spec, value) {
  const [min, max, step] = spec.range;
  return round(Math.max(min, Math.min(max, min + Math.round((value - min) / step) * step)));
}

// Only parameter choices are accepted. Rebuild both the evidence and any
// follow-up from the same equations, without trusting strings from the view.
export function investigationFor(spec, { value, reference, step }) {
  if (!spec || ![value, reference].every(x => Number.isFinite(x) && x === tick(spec, x))) return null;
  const count = spec.id === "binary" ? outputFor(spec, value) : 1;
  if (!Number.isInteger(step) || step < 0 || step >= count) return null;
  const trial = { value, reference, step };
  const { reached, question } = guideFor(spec, trial);
  return { ...trial, question, reached, summary: summaryFor(spec, trial) };
}

export function firstCorrection(session) {
  const index = session.practice.findIndex(item => !item.correct);
  // All earlier submissions advanced the round. Retried decisions do not.
  return index < 0 ? null : { step: index, ...session.practice[index] };
}
