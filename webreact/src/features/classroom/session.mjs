import { compileOnline, onlinePrompt, readJSON, requestFor } from "./design.mjs";
import { exampleLesson } from "./examples.mjs";
import { investigationFor, lessonModel, leverExample } from "./experiment.mjs";
import { guideFor } from "../../../../iot-lab/public/investigation.mjs";
import { capabilitiesFor, classroomReadings, studyPlan } from "../../../../iot-lab/public/study-plan.mjs";
import { illustrateLesson, illustrationShape } from "../../../../architecture/ai-learning-loop/course/lesson-illustration.mjs";
import { readVisual } from "../../../../world-design-app/public/course-visual.js";

export const steps = ["先猜一猜", "理解原理", "动手验证", "换个情境", "学习手账"];
export const confidence = ["还在猜", "有点把握", "能讲清楚"];
export const sources = { sample: "精选示例", local: "计算模型", model: "课程网关", online: "在线生成" };

export function optionalCapabilities(plan) {
  return Array.isArray(plan?.capabilities) ? plan.capabilities.slice() : [];
}

export function lessonBook({ plan }) {
  return studyPlan(plan.source === "online" ? { ...plan, source: "model" } : plan);
}

export async function openLessonBook(file) {
  if (file.size > 12e6) throw Error("请选择 12 MB 以内的河湾课程包。");
  try {
    const plan = studyPlan(JSON.parse((await file.text()).replace(/^\uFEFF/, "")));
    return { ...startSession(plan, classroomReadings(plan)), imported: true };
  } catch {
    throw Error("无法打开这份文件。请选择从河湾课堂导出的课程包，学习报告不能用来开课。");
  }
}

export function startLeverExample() {
  const { plan, readings } = leverExample();
  return startSession(plan, readings);
}

export async function generateLesson(raw, { provider, signal, chat, fetcher = fetch, library = [], onStep = () => {} }) {
  const input = requestFor(raw);
  signal.throwIfAborted();
  if (!input.notes && input.level === "start") {
    const builtIn = library.find(item => item.plan.topic === input.topic);
    if (builtIn) return startSession(builtIn.plan, builtIn.readings);
    if (["杠杆平衡", "撬石块为什么能省力"].includes(input.topic)) return startLeverExample();
    const matched = exampleLesson(input.topic);
    if (matched) return startSession(matched);
  }
  if (provider === "local") {
    onStep("等待本机课堂响应");
    const response = await fetcher("/__classroom/lesson", {
      method: "POST", headers: { "Content-Type": "application/json", "X-Classroom-Action": "generate" },
      body: JSON.stringify(input), signal, redirect: "error",
    });
    signal.throwIfAborted();
    onStep("读取课程数据 · HTTP " + response.status);
    const {plan, readings, error} = await response.json().catch(() => ({}));
    signal.throwIfAborted();
    if (!response.ok || !plan) throw Error(error || "课程网关暂不可用，可以换用在线生成或直接试学。");
    onStep("校验讲解卡与课堂任务");
    return startSession(plan, readings);
  }
  onStep("等待在线课堂响应");
  async function request(prompt, requestSignal, notice) {
    let output = "", failure, done = false;
    await chat(prompt, {
      signal: requestSignal,
      onChunk(chunk) {
        if (requestSignal.aborted) return;
        if (!output && chunk && notice) onStep(notice);
        if (output.length < 32000) output += chunk;
      },
      onError(e) { failure = e; },
      onDone() { done = true; },
    });
    requestSignal.throwIfAborted();
    if (failure || !done) throw Error("这次在线生成没有完成。请检查网络后重试，或选择下方示例。");
    return readJSON(output);
  }
  const draft = await request(onlinePrompt(input), signal, "接收课程内容");
  onStep("校验讲解卡与课堂任务");
  const plan = compileOnline(input, draft, "online");
  const illustrated = await illustrateLesson(plan, draft, options => {
    onStep("绘制本课的观察图");
    return request([options.system, illustrationShape, options.user].join("\n"), options.signal);
  }, signal);
  return startSession(illustrated);
}

export function taskName(activity) {
  const { validator, params } = activity.interaction;
  if (validator === "experiment.comparison") return "变量对照";
  if (activity.hardware?.mode === "binary") return "区间查找";
  if (validator === "sort") return params.order ? "过程排序" : "线索配对";
  return "情境判断";
}

function task(question, options, answer, why, extra = {}) {
  if (!question || !why || !Array.isArray(options) || !Number.isInteger(answer) || !options[answer]) {
    throw Error("这道题的依据不完整，请重新生成课程。");
  }
  return { question, options, answer, why, ...extra };
}

export function quiz(activity) {
  const p = activity.interaction.params;
  return task(p.prompt, p.options.map(x => x.text), p.options.findIndex(x => x.correct), p.success);
}

export function challenges(activity, readings) {
  const { validator, params: p } = activity.interaction;
  if (validator === "field.rounds") {
    return p.turns.map((t, i) => task(t.text, t.options, t.answer, t.why, { span: activity.hardware?.intervals[i] }));
  }
  if (validator === "sort" && p.order) {
    const remaining = p.cards.slice();
    return p.categories.map((position, i) => {
      const answer = remaining.findIndex(c => p.answer[c.id] === position.id);
      const options = remaining.map(c => c.label);
      const item = task("第 " + (i + 1) + " 步应该发生什么？", options, answer, p.reasons[i]);
      remaining.splice(answer, 1);
      return item;
    });
  }
  if (validator === "sort" && p.matching) {
    return p.cards.map(c => task(c.label, p.categories.map(o => o.label),
      p.categories.findIndex(o => o.id === p.answer[c.id]), p.clues[c.id]));
  }
  if (validator === "experiment.comparison" && readings?.length === p.values.length &&
    readings.every((r, i) => r.value === p.values[i] && Number.isFinite(r.result))) {
    const values = readings.map(r => r.result);
    const rise = values.every((v,i) => !i || v > values[i-1]);
    const fall = values.every((v,i) => !i || v < values[i-1]);
    const same = values.every(v => v === values[0]);
    const options = ["逐渐变大", "逐渐变小", "保持不变", "其他变化规律"];
    const answer = rise ? 0 : fall ? 1 : same ? 2 : 3;
    return [task(p.variable + "增大时，" + p.observable + "怎样变化？", options, answer,
      "按" + p.variable + "从小到大比较，三次模型读数依次为 " + readings.map(r=>r.label).join("、") + "。")];
  }
  throw Error("这次动手任务缺少必要数据，请重新生成。");
}

export function startSession(plan, readings = null) {
  if (plan?.format !== "hewan-study/1" || plan.activities?.length !== 3 || plan.cards?.length !== 2) {
    throw Error("没有收到完整课程，请重试。");
  }
  quiz(plan.activities[0]);
  challenges(plan.activities[1], readings);
  quiz(plan.activities[2]);
  const capabilities = plan.capabilities ?? [...new Set(plan.activities.flatMap(capabilitiesFor))];
  const cards = plan.cards.map(card => {
    if (!card.visual) return card;
    const visual = readVisual(card.visual);
    return { ...card, visual: visual ?? undefined };
  });
  plan = { ...plan, cards, capabilities };
  return { plan, readings, started: Date.now(), stage: 0, card: 0, guesses: [], practice: [],
    transfer: [], confidence: null, prediction: null, observed: [], evidence: null,
    reflection: "", revealed: false, finished: false, notes: "" };
}

function submission(question, answer) {
  if (!Number.isInteger(answer) || !question.options[answer]) throw Error("请选择一个选项。");
  return { question:question.question, selected:question.options[answer], correct:answer === question.answer, why:question.why };
}

export function currentRound(state) {
  return state.practice.filter(item => item.correct).length;
}

export function completed(state) {
  const {stage, card, guesses, practice, transfer, evidence, revealed} = state;
  if (stage === 0) return guesses.length > 0;
  if (stage === 1) return card === 1;
  if (stage === 2) return !!evidence || practice.filter(item => item.correct).length === challenges(state.plan.activities[1],state.readings).length;
  if (stage === 3) return transfer.at(-1)?.correct === true;
  return revealed;
}

export function progress(state, action) {
  const { stage, plan, practice, readings, observed } = state;
  if (state.finished) return state;
  if (action.type === "note") return { ...state, notes: action.text.slice(0, 1200) };
  if (action.type === "review" && stage <= 4) return { ...state, stage: Math.min(stage, 1), card: 0 };
  if (action.type === "advance") {
    if (stage === 1 && state.card === 0) return { ...state, card: 1 };
    if (!completed(state)) return state;
    if (stage === 4) return { ...state, finished: true };
    return { ...state, stage:stage+1 };
  }
  if (stage === 0 && action.type === "choose" && !state.guesses.length) {
    return { ...state, guesses:[submission(quiz(plan.activities[0]), action.index)] };
  }
  if (stage === 2 && (action.type === "investigate" || action.type === "explain")) {
    const spec = lessonModel(plan, readings);
    // Experimenting cannot reveal an unmeasured group or answer a graded task.
    if (!spec || (!state.evidence && (spec.id === "binary" ? !completed(state) : state.prediction === null || !observed.length))) return state;
    if (action.type === "investigate") {
      const investigation = investigationFor(spec, action);
      return investigation ? { ...state, investigation } : state;
    }
    if (!state.investigation?.reached) return state;
    const { explain } = guideFor(spec, state.investigation);
    if (!Number.isInteger(action.index) || !explain?.options[action.index]) return state;
    const answer = submission(task(explain.prompt, explain.options, explain.answer, explain.why), action.index);
    return { ...state, explanation: { ...answer, trial: state.investigation } };
  }
  if (stage === 2 && !completed(state)) {
    const tasks = challenges(plan.activities[1], readings);
    const current = tasks[currentRound(state)];
    if (action.type === "evidence") {
      const {title, revision, summary} = action.record || {};
      if (title !== plan.activities[1].title.slice(0,60) || !Number.isSafeInteger(revision) || revision < 1 ||
          summary?.passed !== true) return state;
      const {actions, usbActions, wirelessActions, firmwareActions, submissions} = summary;
      if (![actions, usbActions, wirelessActions, firmwareActions, submissions].every(n => Number.isSafeInteger(n) && n >= 0) ||
          submissions < 1 || submissions > actions || usbActions + wirelessActions + firmwareActions > actions) return state;
      const virtualActions = actions - usbActions - wirelessActions - firmwareActions;
      return { ...state, evidence:{title, revision, summary:{
        passed:true, actions, usbActions, wirelessActions, firmwareActions, virtualActions, submissions,
      }} };
    }
    if (readings) {
      if (action.type === "predict" && state.prediction === null && Number.isInteger(action.index) && current.options[action.index]) {
        return { ...state, prediction:action.index };
      }
      if (state.prediction === null) return state;
      if (action.type === "observe" && Number.isInteger(action.index) && readings[action.index] && !observed.includes(action.index)) {
        return { ...state, observed:[...observed,action.index] };
      }
      if (observed.length !== readings.length) return state;
    }
    if (action.type === "choose") return { ...state, practice:[...practice,submission(current,action.index)] };
  }
  if (stage === 3) {
    if (action.type === "confidence" && !state.transfer.length && confidence[action.index]) {
      return { ...state, confidence:action.index };
    }
    if (action.type === "choose" && state.confidence !== null && !completed(state)) {
      return { ...state, transfer:[...state.transfer,submission(quiz(plan.activities[2]),action.index)] };
    }
  }
  if (stage === 4) {
    if (action.type === "reflection") return { ...state, reflection:action.text.slice(0,800) };
    if (action.type === "reveal") return { ...state, revealed:true };
  }
  return state;
}

export function feedback(state) {
  const first = state.transfer[0];
  if (!first) return "完成新情境的练习，再对照自己的把握。";
  if (first.correct) return state.confidence === 0 ? "虽然没把握，你第一次就选对了。试着解释排除其他答案的理由。" :
    "第一次就能迁移应用。再改一个条件，想想原结论在哪些情况下不成立。";
  return state.confidence === 2 ? "你原本很有把握，第一次却选错了。回看易错点，找出当时忽略的条件。" :
    "一开始还有点犹豫。把做过的例子和这道题放在一起，再比较一次条件。";
}

export function report(state) {
  const {plan,started,guesses,practice,transfer,confidence:level,observed,readings,prediction,evidence,reflection,notes}=state;
  return {format:"hewan-classroom-record/1", topic:plan.topic, level:plan.level, source:plan.source,
    startedAt:new Date(started).toISOString(), finished:state.finished, goal:plan.goal, opening:guesses, practice,
    ...(readings && {prediction,modelReadings:observed.map(i => readings[i])}),
    ...(state.investigation && { investigation: state.investigation }),
    ...(state.explanation && { explanation: state.explanation }),
    ...(evidence && {island:evidence}), confidence:confidence[level] || null,
    transfer, reflection, notes, feedback:feedback(state), next:plan.next};
}
