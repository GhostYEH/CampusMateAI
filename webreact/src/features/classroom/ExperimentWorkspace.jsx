import { useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleDot, FlaskConical, Gauge, Lightbulb, Minus, Pin, Plus, ScanEye, Undo2 } from "lucide-react";
import { scaleTicks } from "../../../../iot-lab/public/measure-scale.mjs";
import "../../../../iot-lab/public/measure-scale.css";
import { guideFor, readingFor, summaryFor } from "../../../../iot-lab/public/investigation.mjs";
import { simulate } from "../../../../iot-lab/public/model-spec.mjs";
import { ExperimentScene } from "./ExperimentScene.jsx";
import { firstCorrection, tick } from "./experiment.mjs";
import { challenges, completed, currentRound } from "./session.mjs";

function Measurements({ session, trial, spec, onMeasure, replay }) {
  const { readings, observed } = session;
  return <div className="experiment-samples" role="group" aria-label="模型读数">
    {readings.map(({ value, label }, index) => {
      const seen = observed.includes(index);
      const confirmed = !!session.evidence;
      if (replay && !seen && !confirmed) return null;
      return <button type="button" key={value} onClick={() => onMeasure(value, index)}
        aria-pressed={(seen || confirmed) && value === trial.value} className={seen ? "read active" : "read"}>
        {seen || confirmed ? <Check size={17} /> : <Gauge size={17} />}
        <span>{value} {spec.unit}<b>{seen || confirmed ? label : "测量"}</b></span>
      </button>;
    })}
  </div>;
}

function Comparison({ spec, trial }) {
  const { reference, value } = trial;
  return <div className="experiment-comparison" aria-label={spec.observable + "对照"}>
    {[reference, value].map((x, i) => <div key={i ? "current" : "reference"}>
      <span>{i ? "B" : "A"}</span>{x} {spec.unit}<ArrowRight size={14} aria-hidden="true" />
      <b>{readingFor(spec, x)}</b>
    </div>)}
  </div>;
}

function SearchRoute({ spec, trial, onChange, onNumber }) {
  const { value, step } = trial;
  const steps = simulate(spec, value);
  const [lo, hi, mid] = steps[step];
  return <div className="experiment-route">
    <div className="experiment-row">
      <b>目标 {value} 号</b><span>第 {step + 1} 轮 · 区间 [{lo}, {hi}] · 中点 {mid}</span>
    </div>
    <div className="experiment-numbers" role="group" aria-label="机器人编号">
      {Array.from({ length: 15 }, (_, i) => {
        const n = i + 1, excluded = n < lo || n > hi;
        return <button type="button" key={n} disabled={excluded || !onNumber}
          className={excluded ? "excluded" : n === mid ? "midpoint" : ""}
          aria-label={n + " 号" + (n === mid ? "，中点" : excluded ? "，已排除" : "")}
          onClick={() => onNumber(n)}>{n}</button>;
      })}
    </div>
    {onChange ? <div className="experiment-row">
      <button type="button" disabled={step === 0} onClick={() => onChange({ ...trial, step: step - 1 })}><ArrowLeft size={14} />上一步</button>
      <span>{steps.slice(0, step + 1).map(row => row[2]).join(" → ")}{mid === value && " · 命中"}</span>
      <button type="button" disabled={step === steps.length - 1} onClick={() => onChange({ ...trial, step: step + 1 })}>下一步<ArrowRight size={14} /></button>
    </div> : <small>点击机器人或编号，直接选择它所在的半区。点黄色中点表示命中。</small>}
  </div>;
}

function Variable({ spec, trial, onChange }) {
  const [min, max, step] = spec.range;
  const { value, reference } = trial;
  const binary = spec.id === "binary";
  const ticks = scaleTicks(spec.range);
  const major = ticks.filter(t => t.major);
  const adjust = next => onChange({ value: tick(spec, next), reference, step: 0 });
  return <div className="experiment-variable">
    <div className="experiment-row">
      <label htmlFor="experiment-input">{spec.variable} <b>{value} {spec.unit}</b></label>
      {!binary && <button type="button" disabled={reference === value} onClick={() => onChange({ ...trial, reference: value })}>
        <Pin size={15} />{reference === value ? "A 已固定" : "设为 A"}
      </button>}
    </div>
    <div className="experiment-range">
      <button type="button" disabled={value <= min} aria-label={"减小" + spec.variable + "一格"} onClick={() => adjust(value - step)}><Minus size={17} /></button>
      <div className="instrument-ruler">
        <div className="ruler-marks" aria-hidden="true">
          {ticks.map(mark => <span key={mark.position} style={{ left: mark.position + "%" }}
            className={mark.major ? ["major", major.indexOf(mark) % 2 === 0 && mark.position <= 80 ? "alternate" : "",
              mark === major[Math.floor(major.length / 2)] ? "center" : ""].join(" ") : mark.medium ? "medium" : ""}>
            {mark.major && mark.value}
          </span>)}
          {!binary && <span className="ruler-reference" style={{ left: 100 * (reference - min) / (max - min) + "%" }} />}
        </div>
        <input id="experiment-input" type="range" min={min} max={max} step={step} value={value}
          aria-label={spec.variable} aria-valuetext={value + " " + spec.unit}
          onChange={event => adjust(event.target.valueAsNumber)} />
      </div>
      <button type="button" disabled={value >= max} aria-label={"增大" + spec.variable + "一格"} onClick={() => adjust(value + step)}><Plus size={17} /></button>
    </div>
    {!binary && (reference === value ? <p>{spec.observable} <b>{readingFor(spec, value)}</b> · 拖动铜标，和 A 组比一比</p> :
      <Comparison spec={spec} trial={trial} />)}
  </div>;
}

function sameTrial(a, b) {
  return a?.value === b.value && a.reference === b.reference && a.step === b.step;
}

function Mentor({ spec, session, trial, view, onChange, onView, onAction }) {
  const [hint, setHint] = useState(false);
  const [watching, setWatching] = useState(false);
  const [checked, setChecked] = useState(null);
  const [undo, setUndo] = useState(null);
  const guide = guideFor(spec, trial);
  const detail = view.angle === guide.angle;
  const { reached, explain, neighbor } = guide;
  const feedback = sameTrial(session.explanation?.trial, trial) ? session.explanation : null;
  function tryChange(next) {
    setUndo(trial);
    onChange(next);
  }
  return <aside className="experiment-guide" aria-label="边界检查">
    <div className="experiment-guide-head">
      <img src="/assets/campus/heyu/Heyu.svg" width="64" height="64" alt="河羽" />
      <div><span>河羽问你</span><p>{guide.question}</p></div>
    </div>
    <div className="experiment-buttons">
      <button type="button" aria-label="给我提示" aria-expanded={hint} onClick={() => { setWatching(false); setHint(!hint); }}><Lightbulb size={14} />提示</button>
      <button type="button" aria-expanded={detail} onClick={() => {
        setHint(false);
        setWatching(!detail);
        onView(detail ? {} : { angle: guide.angle });
      }} aria-label={guide.focus}><ScanEye size={14} />观察</button>
      <button type="button" onClick={() => tryChange({ value: guide.tryValue, reference: trial.value, step: 0 })}><FlaskConical size={15} />{guide.tryLabel}</button>
      {undo && <button type="button" aria-label="撤销试调" onClick={() => { onChange(undo); setUndo(null); }}><Undo2 size={14} />撤销</button>}
      {!reached && <button type="button" aria-label="验证这一格" onClick={() => setChecked(trial)}><Check size={14} />检查</button>}
    </div>
    {hint && <p>{guide.hint}</p>}
    {detail && watching && <p>{guide.detail}</p>}
    {!feedback && !reached && sameTrial(checked, trial) && <p role="status">{guide.feedback}</p>}
    {reached && <div className="experiment-explain">
      {neighbor != null && trial.reference !== neighbor &&
        <button type="button" onClick={() => tryChange({ ...trial, reference: neighbor })}>与小一格的读数对照</button>}
      <p>{explain.prompt}</p>
      {explain.options.map((option, index) => <button type="button" key={option}
        aria-pressed={feedback?.selected === option} onClick={() => {
          setHint(false);
          setWatching(false);
          onAction({ type: "explain", index });
        }}>
        {feedback?.selected === option ? <CircleDot aria-hidden="true" size={16} /> : <span aria-hidden="true">{String.fromCharCode(65 + index)}</span>}{option}</button>)}
      {feedback && <p className={feedback.correct ? "reached" : ""} role="status">{feedback.correct ? "判断成立。" : "再想想。" }{feedback.why}</p>}
    </div>}
  </aside>;
}

function Evidence({ session, spec, trial, onAction, onRestore }) {
  const { prediction, investigation, explanation, reflection, finished, practice } = session;
  const binary = spec.id === "binary";
  const missed = binary && firstCorrection(session);
  const summary = summaryFor(spec, trial);
  const excerpt = "实验记录 · " + summary;
  const hasExcerpt = reflection.includes(excerpt);
  const note = [reflection, excerpt].filter(Boolean).join("\n");
  const task = !binary && challenges(session.plan.activities[1], session.readings)[0];
  return <div className="experiment-evidence">
    <strong>{session.evidence ? "按本课条件重现" : "实验回放"}</strong>
    {prediction !== null && <p>我的预测 · {task.options[prediction]}{practice.length > 0 && "　最后判断 · " + practice.at(-1).selected}</p>}
    {missed && <p>第 {missed.step + 1} 轮，我曾选「{missed.selected}」。{missed.why}</p>}
    <p className="experiment-summary" aria-live="polite">{summary}</p>
    <div className="experiment-buttons">
      {missed && <button type="button" onClick={() => onRestore({ value: spec.target, reference: spec.target, step: missed.step })}>回到第一次错选</button>}
      {investigation && <button type="button" onClick={() => onRestore(investigation)}>恢复最后一次探索</button>}
      {explanation && <button type="button" onClick={() => onRestore(explanation.trial)}>回看河羽追问</button>}
      {!finished && <button type="button" disabled={hasExcerpt || note.length > 800}
        onClick={() => onAction({ type: "reflection", text: note })}>
        {hasExcerpt ? "已写入手账" : note.length > 800 ? "手账空间不足" : "将这组证据写入手账"}
      </button>}
    </div>
    {explanation && sameTrial(explanation.trial, trial) && <p>{explanation.question} 我选了「{explanation.selected}」。{explanation.why}</p>}
  </div>;
}

export function ExperimentWorkspace({ session, spec, onAction, children }) {
  const { stage, investigation, observed, readings } = session;
  const [playback, setPlayback] = useState(null);
  const [run, setRun] = useState(0);
  const [view, setView] = useState({});
  const bench = useRef(null);
  const lesson = useRef(null);
  const binary = spec.id === "binary";
  const practice = stage === 2;
  const replay = stage === 4;
  const predicted = session.prediction !== null;
  const finished = practice && completed(session);
  const free = practice && (binary ? finished : observed.length > 0 || !!session.evidence);
  const deciding = binary && practice && !finished;
  const initial = binary ? spec.target : spec.values[1] ?? spec.values[0];
  const original = {
    value: readings?.[observed.at(-1)]?.value ?? initial,
    reference: readings?.[observed[0]]?.value ?? initial,
    step: binary ? Math.min(session.evidence ? Infinity : currentRound(session), simulate(spec, spec.target).length - 1) : 0,
  };
  const trial = playback ?? (replay ? session.explanation?.trial : null) ?? investigation ?? original;
  const showResult = free || replay;
  const showSamples = !binary && (predicted || !!session.evidence) && (practice || replay);
  const measured = showSamples && observed.length === readings.length;
  useLayoutEffect(() => {
    if (!practice || !window.matchMedia("(max-width: 870px)").matches) return;
    // The mobile layout puts the prediction first, then the apparatus. Move
    // only at those transitions, never while adjusting or repeating a trial.
    const target = finished || measured ? lesson.current.querySelector(".online-task") :
      showSamples ? bench.current : null;
    if (!target) return;
    const bounds = target.getBoundingClientRect();
    if (bounds.top < 0 || bounds.bottom > window.innerHeight) target.scrollIntoView({ block: "start" });
  }, [finished, measured, showSamples, practice]);
  const change = next => {
    setRun(n => n + 1);
    if (replay) setPlayback(next);
    else onAction({ type: "investigate", value: next.value, reference: next.reference, step: next.step });
  };
  const measure = (value, index) => {
    if (!replay && !finished) onAction({ type: "observe", index });
    change({ value, reference: !observed.length && !session.evidence ? value : trial.reference, step: 0 });
  };
  function selectNumber(n) {
    const [lo, hi, mid] = simulate(spec, trial.value)[trial.step];
    if (n >= lo && n <= hi) onAction({ type: "choose", index: n === mid ? 1 : n < mid ? 0 : 2 });
  }
  return <div className="experiment-workspace">
    <section ref={bench} className="experiment-bench" aria-label={spec.title + "实验台"}>
      <ExperimentScene spec={spec} trial={trial} showResult={showResult} run={run} view={view} onView={setView}
        onAdjust={free ? value => { if (value !== trial.value) change({ ...trial, value }); } : null}
        onNumber={deciding ? selectNumber : null} />
      <div className="experiment-instrument">
        {stage < 2 ? <p>先观察器材。计算时请用题目给出的条件。</p> :
          <p>{spec.condition}{showResult && <span>{spec.formula}</span>}</p>}
        {session.evidence && <p>验证台已通过。这里按本课条件重现模型，个人操作记录留在验证台。</p>}
        {showSamples && <Measurements session={session} trial={trial} spec={spec} onMeasure={measure} replay={replay || finished} />}
        {binary && (practice || replay) && <SearchRoute spec={spec} trial={trial}
          onChange={showResult ? change : null} onNumber={deciding ? selectNumber : null} />}
        {free && <Variable spec={spec} trial={trial} onChange={change} />}
        {replay && <Evidence session={session} spec={spec} trial={trial} onRestore={change} onAction={onAction} />}
      </div>
    </section>
    <div ref={lesson} className="experiment-lesson">
      {children}
      {free && <Mentor spec={spec} session={session} trial={trial} view={view} onChange={change} onView={setView} onAction={onAction} />}
    </div>
  </div>;
}
