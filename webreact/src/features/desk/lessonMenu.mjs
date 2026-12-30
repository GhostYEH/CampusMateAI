import { challenges, completed, confidence, currentRound, quiz, steps } from "../classroom/session.mjs";

function reviewTargets(session, onStudy) {
  if (!onStudy) return [];
  const { plan, guesses, practice, transfer } = session;
  const missed = [...new Set([...guesses, ...practice, ...transfer].filter(item => !item.correct).map(item => item.question))];
  return [
    { id: "review", label: "到自习室复习本课", run: () => onStudy(plan.topic) },
    ...missed.map((text, index) => ({
      id: "retry-" + index, label: "重想第 " + (index + 1) + " 个疑点",
      detail: text,
      run: () => onStudy(plan.topic + " · " + text),
    })),
    { id: "next", label: "带着下一题去自习", detail: plan.next, run: () => onStudy(plan.next) },
  ];
}

// Only expose the next operations already allowed by the same classroom state
// machine. No model output is interpreted as an instruction or a callback.
export function lessonMenu(session, dispatch, onStudy) {
  const { stage, plan, finished, readings, observed } = session;
  const action = (label, type = "advance", index) => ({
    label, id: [type, index], run: () => dispatch({ type, index }),
  });
  const choices = (task, type = "choose") => task.options.map((text, index) =>
    action(String.fromCharCode(65 + index) + " · " + text, type, index));
  const next = ["对照讲解", "进入动手验证", "进入迁移题", "进入学习手账", "完成这堂课"];
  const current = { title: steps[stage], phase: "ready", detail: "转动切换选项，按下确认" };
  if (finished) {
    const actions = reviewTargets(session, onStudy);
    return {
      ...current, title: "本课已完成", phase: "done", ratio: 1, actions,
      summary: actions.length > 2 ? "可转动回顾 " + (actions.length - 2) + " 个疑点" : "",
      detail: onStudy ? "转动选择复习内容，离开前可先导出学习报告" : "可在下方导出学习报告",
    };
  }
  if (completed(session)) {
    const phase = stage === 0 && !session.guesses[0].correct ? "paused" : "done";
    return { ...current, phase, ratio: 1, actions: [action(next[stage])], detail: "按下进入下一步" };
  }
  if (stage === 0) return { ...current, actions: choices(quiz(plan.activities[0])) };
  if (stage === 1) return { ...current, actions: [action("看下一张讲解")], detail: "按下翻页" };
  if (stage === 2) {
    const tasks = challenges(plan.activities[1], readings);
    if (readings?.length) {
      if (session.prediction === null) return { ...current, actions: choices(tasks[0], "predict"), detail: "先选择你的预测" };
      if (observed.length < readings.length) {
        const { variable, inputUnit } = plan.activities[1].interaction.params;
        return { ...current, detail: "按下读取这一组条件的模型结果", actions: readings.flatMap((reading, index) =>
          observed.includes(index) ? [] : [action((variable || "条件") + " " + reading.value + (inputUnit || ""), "observe", index)]) };
      }
    }
    return { ...current, actions: choices(tasks[currentRound(session)]) };
  }
  if (stage === 3) {
    if (session.confidence === null) return { ...current, detail: "先判断自己的把握",
      actions: confidence.map((text, index) => action(text, "confidence", index)) };
    return { ...current, actions: choices(quiz(plan.activities[2])) };
  }
  return { ...current, detail: "可以先写一句自己的解释", actions: [action("查看参考解释", "reveal")] };
}
