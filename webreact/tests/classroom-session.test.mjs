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
  assert.equal(report(state).finished, true);
  assert.equal(progress(state, { type:"reflection", text:"迟到的更改" }), state);
  assert.equal(report(state).transfer[0].correct, true);
});

test("only a confirmed submission with consistent input counts can complete a device task", () => {
  const state = { ...startSession(exampleLesson("英语问路")), stage:2 };
  const title = state.plan.activities[1].title;
  const summary = { passed:true, actions:6, usbActions:2, wirelessActions:1, firmwareActions:2, submissions:1 };
  const accept = changes => progress(state, { type:"evidence", record:{title, revision:2, summary, ...changes} });
  assert.equal(accept({title:"另一课"}), state);
  assert.equal(accept({revision:0}), state);
  for (const bad of [{passed:false}, {submissions:0}, {actions:4}, {usbActions:-1}, {wirelessActions:0.5}]) {
    assert.equal(accept({summary:{...summary, ...bad}}), state);
  }
  const result = accept({summary:{...summary, privateData:"omit"}});
  assert.ok(completed(result));
  assert.deepEqual(report(result).island, {title, revision:2, summary:{...summary, virtualActions:1}});
  assert.equal(progress(result, { type:"advance" }).stage, 3);
});
