import { useMemo, useState } from "react";
import { evaluateQuiz } from "../../features/magicclass/sceneRuntimeModel.js";
import { spatialExperimentResult, spatialExperimentValue } from "../../features/magicclass/spatialLessonModel.js";

const INITIAL = { tab: 0, node: 0, problem: 0, quiz: {}, review: null, verification: "", values: {},
  compareOpen: false, prediction: "", compared: false };

export function useSpatialLesson(sceneId, lesson, { challengePassed, onChallengePassed, onQuizGraded }) {
  const [stored, setStored] = useState(INITIAL);
  const state = stored.sceneId === sceneId ? stored : INITIAL;
  return useMemo(() => {
    const update = (changes) => setStored((previous) => ({
      ...(previous.sceneId === sceneId ? previous : INITIAL), ...changes, sceneId,
    }));
    return lessonBoard(lesson, state, update, { challengePassed, onChallengePassed, onQuizGraded });
  }, [sceneId, lesson, state, challengePassed, onChallengePassed, onQuizGraded]);
}

function lessonBoard(lesson, state, update, { challengePassed, onChallengePassed, onQuizGraded }) {
  const board = { title: lesson.title, blocks: [], choices: [], actions: [] };
  if (lesson.kind === "slide") return { ...board, blocks: lesson.blocks, label: "讲解" };

  if (lesson.challenge) {
    board.actions.push({ label: state.tab ? "返回实验" : "验证观察结论", run: () => update({ tab: state.tab ? 0 : 1 }) });
    if (state.tab) {
      const { question, options, correctIndex, explanation, hint } = lesson.challenge;
      return {
        ...board, label: "验证观察结论", title: question,
        blocks: [{ text: challengePassed ? explanation : state.verification }],
        choices: options.map((label, index) => ({ label, selected: challengePassed && index === correctIndex,
          disabled: challengePassed, run: () => {
            if (index === correctIndex) onChallengePassed();
            else update({ verification: hint });
          } })),
      };
    }
  }

  if (lesson.kind === "diagram") {
    const node = lesson.nodes[state.node];
    return {
      ...board, label: "互动图示", blocks: [{ text: node.title, heading: true }, { text: node.detail || lesson.description }],
      choices: lesson.nodes.map(({ title }, index) => ({ label: title, selected: index === state.node, run: () => update({ node: index }) })),
    };
  }

  if (lesson.kind === "simulation") {
    const { config } = lesson;
    if (lesson.comparison) {
      board.actions.push({ label: state.compareOpen ? "自由调节" : "先预测，再验证",
        run: () => update({ compareOpen: !state.compareOpen }) });
      if (state.compareOpen) return comparisonBoard(board, lesson, state, update);
    }
    const initial = Object.fromEntries(config.controls.map((item) => [item.id, item.value]));
    const values = { ...initial, ...state.values };
    const result = spatialExperimentResult(config.expression, values);
    const format = (n) => Number(n.toPrecision(7)).toString();
    const control = config.controls[state.node];
    const change = (delta) => update({ values: { ...values, [control.id]: Math.max(control.min, Math.min(control.max, values[control.id] + delta * control.step)) } });
    board.actions.push({ label: `减少 ${control.label}`, disabled: values[control.id] <= control.min, run: () => change(-1) },
      { label: `增加 ${control.label}`, disabled: values[control.id] >= control.max, run: () => change(1) }, { label: "重置", run: () => update({ values: {} }) });
    const presets = Array.isArray(config.presets) ? config.presets.filter((item) => item?.label && item.values) : [];
    const applyPreset = (preset) => {
      const changes = config.controls.filter((item) => Number.isFinite(preset[item.id]))
        .map((item) => [item.id, Math.max(item.min, Math.min(item.max, preset[item.id]))]);
      update({ values: { ...values, ...Object.fromEntries(changes) } });
    };
    return {
      ...board, label: "参数实验", blocks: [{ text: `${config.resultLabel}  ${result === null ? "当前参数无法计算" : `${format(result)} ${config.resultUnit || ""}`}`, heading: true }, { text: config.description }],
      choices: [...config.controls.map((item, index) => ({ label: `${item.label}  ${format(values[item.id])} ${item.unit || ""}`,
        selected: index === state.node, run: () => update({ node: index }) })),
        ...presets.map(({ label, values: preset }) => ({ label, run: () => applyPreset(preset) }))],
    };
  }

  const question = lesson.questions[state.problem];
  const selection = state.quiz[question.id];
  const result = state.review?.results[state.problem];
  const allAnswered = lesson.questions.every(({ id }) => Array.isArray(state.quiz[id]) ? state.quiz[id].length > 0 : Boolean(state.quiz[id]));
  const submit = () => {
    const review = evaluateQuiz(lesson.questions, state.quiz);
    update({ review, problem: 0 });
    onQuizGraded({ correct: review.results.filter((item) => item.correct).length, total: review.results.length });
  };
  board.actions.push(
    { label: "上一题", disabled: state.problem === 0, run: () => update({ problem: state.problem - 1 }) },
    { label: "下一题", disabled: state.problem + 1 === lesson.questions.length, run: () => update({ problem: state.problem + 1 }) },
  );
  if (!state.review) board.actions.push({ label: "交卷", disabled: !allAnswered, run: submit });
  return {
    ...board, label: `测验 · ${state.problem + 1} / ${lesson.questions.length}${state.review ? ` · ${state.review.score} / ${state.review.total} 分` : ""}`,
    title: question.question,
    blocks: result ? [{ text: result.correct ? "回答正确" : "本题答错", heading: true }, { text: result.analysis }]
      : question.type === "multiple" ? [{ text: "可选择多项" }] : [],
    choices: question.options.map(({ label, value }) => {
      const selected = Array.isArray(selection) ? selection.includes(value) : selection === value;
      return { label, selected, disabled: Boolean(state.review), run: () => update({ quiz: {
        ...state.quiz,
        [question.id]: question.type === "multiple" ? (selected ? (selection || []).filter((item) => item !== value) : [...(selection || []), value]) : value,
      } }) };
    }),
  };
}

function comparisonBoard(board, { config, comparison }, state, update) {
  const { control, initial, target, start, end, outcome, explanation } = comparison;
  const from = spatialExperimentValue(control.value, control.unit);
  const to = spatialExperimentValue(target[control.id], control.unit);
  board.actions.push({ label: `调到 ${to} 并比较`, disabled: !state.prediction,
    run: () => update({ values: target, compared: true }) });
  return {
    ...board,
    label: "先预测，再验证",
    title: `${control.label}从 ${from} 调到 ${to}，${config.resultLabel}会怎样变化？`,
    blocks: state.compared
      ? [{ text: `${config.resultLabel}  ${start} → ${end}`, heading: true },
        { text: `${state.prediction === outcome ? "预测正确。" : `实测：${config.resultLabel}${outcome}。`}${explanation}` }]
      : [{ text: "其他参数保持默认值。" }],
    choices: ["降低", "不变", "升高"].map((choice) => ({
      label: choice, selected: state.prediction === choice,
      run: () => update({ prediction: choice, compared: false, values: initial }),
    })),
  };
}
