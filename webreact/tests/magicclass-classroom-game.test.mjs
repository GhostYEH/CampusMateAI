import assert from "node:assert/strict";
import { test } from "node:test";
import { classroomGameForSlide } from "../src/features/magicclass/classroomGame.js";

const slide = { type: "slide" };
const question = {
  type: "single",
  question: "Which planet is nearest to the Sun?",
  options: [{ value: "a", label: "Mercury" }, { value: "b", label: "Venus" }],
  answer: ["Mercury"],
  analysis: "Mercury has the smallest orbit.",
};
const quiz = (questions, learningProfile) => ({
  type: "quiz",
  content: { type: "quiz", questions, learningProfile },
});

test("a slide builds rounds from its section and resolves answers stored as labels", () => {
  const scenes = [slide, { type: "interactive" }, quiz([question]), slide, quiz([{ ...question, answer: ["b"] }])];
  const [round, ...rest] = classroomGameForSlide(scenes, 0);
  assert.deepEqual(round, {
    prompt: question.question, options: question.options, answer: "a", explanation: question.analysis,
  });
  assert.equal(rest.length, 0);
  assert.deepEqual(classroomGameForSlide(scenes, 2), []);
  assert.equal(classroomGameForSlide(scenes, 3)[0].answer, "b");
});

test("rounds omit assignment review, unsupported or ungradable questions and stop at five", () => {
  const invalidQuestions = [
    { ...question, type: "multiple" },
    { ...question, answer: ["unknown"] },
    { ...question, options: [question.options[0], question.options[0]] },
  ];
  const scenes = [slide, quiz([question], "assignment_review"), quiz(invalidQuestions)];
  assert.deepEqual(classroomGameForSlide(scenes, 0), []);
  assert.equal(classroomGameForSlide([...scenes, quiz(Array(6).fill(question))], 0).length, 5);
});
