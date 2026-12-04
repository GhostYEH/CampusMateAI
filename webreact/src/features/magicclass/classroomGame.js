import { resolveAnswerKeyToValue } from "../../magicclass/scene/lib/quiz-grading.js";
import { normalizeQuizQuestions } from "./sceneRuntimeModel.js";

export function classroomGameForSlide(scenes, index) {
  if (scenes[index]?.type !== "slide") return [];

  const rounds = [];
  for (const scene of scenes.slice(index + 1)) {
    if (scene.type === "slide") break;
    const content = scene.content;
    if (scene.type !== "quiz" || content?.type !== "quiz" || content.learningProfile === "assignment_review") continue;

    const candidates = (Array.isArray(content.questions) ? content.questions : [])
      .filter((question) => question?.type === "single" && typeof question.question === "string" &&
        question.question.trim() && Array.isArray(question.options) &&
        question.options.every((option) => typeof option === "string" ? option.trim()
          : typeof option?.label === "string" && option.label.trim()));
    for (const question of normalizeQuizQuestions({ questions: candidates })) {
      const { options, answers } = question;
      if (answers.length !== 1 || options.length < 2 ||
        new Set(options.map(({ value }) => value)).size !== options.length ||
        new Set(options.map(({ label }) => label)).size !== options.length) continue;

      const answer = resolveAnswerKeyToValue(question, answers[0]);
      if (!options.some(({ value }) => value === answer)) continue;
      rounds.push({ prompt: question.question, options, answer, explanation: question.analysis });
      if (rounds.length === 5) return rounds;
    }
  }
  return rounds;
}
