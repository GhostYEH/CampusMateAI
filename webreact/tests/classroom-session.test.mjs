import assert from "node:assert/strict";
import { test } from "node:test";
import { exampleLesson } from "../src/features/classroom/examples.mjs";
import { challenges, completed, progress, quiz, report, startSession } from "../src/features/classroom/session.mjs";

test("a student can finish a complete lesson without a device", () => {
  let state = startSession(exampleLesson("机会成本"));
  let opening = quiz(state.plan.activities[0]);
  state = progress(state, { type: "choose", index: opening.answer });
  state = progress(state, { type: "advance" });
  state = progress(state, { type: "advance" });
  state = progress(state, { type: "advance" });
  assert.equal(state.stage, 2);

  for (const task of challenges(state.plan.activities[1])) {
    state = progress(state, { type: "choose", index: task.answer });
  }
  assert.equal(completed(state), true);
  state = progress(state, { type: "advance" });
  const transfer = quiz(state.plan.activities[2]);
  state = progress(state, { type: "confidence", index: 1 });
  state = progress(state, { type: "choose", index: transfer.answer });
  state = progress(state, { type: "advance" });
  state = progress(state, { type: "reflection", text: "记住最佳替代方案。" });
  state = progress(state, { type: "reveal" });
  state = progress(state, { type: "advance" });

  assert.equal(state.finished, true);
  assert.equal(report(state).transfer[0].correct, true);
});
