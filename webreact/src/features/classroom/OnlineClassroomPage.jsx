import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookDown, BookOpen, Check, ChevronRight, Cpu, Download, FolderOpen, Lightbulb, RotateCcw, Users, Scale, Zap, Timer, Car, Search, ArrowRight, Flag, Bookmark } from "lucide-react";
import { chatStream } from "../../data/api.js";
import { classroomService } from "../hewan/entry.js";
import { ClassroomBar } from "../inquiry/ClassroomBar.jsx";
import StudyDesk from "../desk/StudyDesk.jsx";
import { lessonMenu } from "../desk/lessonMenu.mjs";
import {
  challenges, completed, confidence, currentRound, feedback, generateLesson, lessonBook, openLessonBook, progress, quiz, report, sources, startLeverExample, startSession, taskName, steps,
} from "./session.mjs";
import experiments from "virtual:hewan-experiments";
import { duration } from "../../../../iot-lab/public/journey.mjs";
import { examples } from "./examples.mjs";
import { lessonModel } from "./experiment.mjs";
import { ExperimentWorkspace } from "./ExperimentWorkspace.jsx";
import "./online.css";
import "./online-controls.css";

const CourseVisual = lazy(() => import("./CourseVisual.jsx")
  .then(module => ({ default: module.CourseVisual }))
  .catch(() => ({ default: () => null })));

const levels = [
  ["start", "第一次学"],
  ["practice", "已经学过，想巩固"],
  ["challenge", "想练习边界和反例"],
];
const experimentIcons = [Zap, Timer, Car, Search];

function Preparation({ trace, source }) {
  const [elapsed, setElapsed] = useState(0);
  const started = trace?.started;
  const waiting = trace && !trace.ended;
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setElapsed(performance.now() - started), 1000);
    return () => clearInterval(timer);
  }, [started, waiting]);
  if (!trace && !source) return null;
  return <details className="online-preparation" open={waiting || undefined}>
    <summary>
      {source ? "本课来源 · " + source : trace.status || trace.steps.at(-1).label}
      {trace && <span role="timer">{waiting ? Math.floor(elapsed / 1000) + " 秒" : duration(trace.ended - started)}</span>}
    </summary>
    {trace ? <ol>{trace.steps.map(({ label, at }, i) => {
      const end = trace.steps[i + 1]?.at ?? trace.ended;
      return <li key={label}>{label}<span>{end ? duration(end - at) : "进行中"}</span></li>;
    })}</ol> : <p>从本机直接打开，未发送课题或材料。</p>}
  </details>;
}

function downloadReport(session, deskInputs) {
  const record = report(session);
  if (Object.keys(deskInputs).length) record.deskInputs = deskInputs;
  download("河湾学苑自学报告-", session.plan.topic, record);
}

function download(prefix, topic, record) {
  const blob = new Blob([JSON.stringify(record, null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = prefix + topic.replace(/[\\/:*?"<>|]/g, "_").slice(0, 40) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

function ChoiceList({ task, selected, onChoose, disabled = false }) {
  return <div className="online-options" role="group" aria-label="选择答案">
    {task.options.map((option, index) => {
      const active = selected === index;
      return <button type="button" key={option} className={active ? "online-option active" : "online-option"}
        disabled={disabled} onClick={() => onChoose(index)}>
        <span>{String.fromCharCode(65 + index)}</span>{option}
      </button>;
    })}
  </div>;
}

function Feedback({ item }) {
  if (!item) return null;
  return <div className={item.correct ? "online-feedback good" : "online-feedback warn"} role="status">
    <strong>{item.correct ? "这次判断成立" : "先保留这个判断，再核对依据"}</strong>
    <p>{item.why}</p>
  </div>;
}

function Stepper({ current, done }) {
  return <ol className="online-stepper" aria-label="自学进度">
    {steps.map((step, index) => <li key={step} aria-current={index === current ? "step" : undefined}
      className={index < current || (done && index === current) ? "done" : index === current ? "current" : ""}>
      <span>{index < current || (done && index === current) ? <Check size={14} /> : String(index + 1).padStart(2, "0")}</span>{step}
    </li>)}
  </ol>;
}

function Confidence({ value, onChoose }) {
  return <div className="online-confidence" role="group" aria-label="迁移题前的自我判断">
    <small>在回答新情境前，先标记你现在的把握</small>
    <div>{confidence.map((label, index) => <button type="button" key={label} className={value === index ? "selected" : ""}
      onClick={() => onChoose(index)}><span>{index + 1}</span>{label}</button>)}</div>
  </div>;
}

function MarkedText({ text, focus }) {
  const at = focus ? text.indexOf(focus) : -1;
  return at === -1 ? text : <>{text.slice(0, at)}<mark>{focus}</mark>{text.slice(at + focus.length)}</>;
}

function Explanation({ session, onAction }) {
  const card = session.plan.cards[session.card];
  const [focus, setFocus] = useState("");
  const onAdvance = () => onAction({ type: "advance" });
  return <section className="online-explain">
    {card.visual && <Suspense fallback={null}><CourseVisual card={card} onSelect={setFocus} /></Suspense>}
    <div className="online-notes">
      <div className="online-card-label"><span><Bookmark size={16} />讲解 {session.card + 1} / {session.plan.cards.length}</span>
        {session.card > 0 && <button type="button" className="online-quiet" onClick={() => onAction({ type: "review" })}>
          <RotateCcw size={14} />回看上一页</button>}
      </div>
      <h3><MarkedText text={card.title} focus={focus} /></h3>
      <p><MarkedText text={card.body} focus={focus} /></p>
      <div className="online-example"><img src="/assets/campus/heyu/Heyu.svg" alt="河羽" width="58" height="62" />
        <span><MarkedText text={card.example} focus={focus} /></span></div>
      <div className="online-asides">
        <details><summary><Flag size={15} />学习目标</summary><p>{session.plan.goal}</p></details>
        <details><summary><Lightbulb size={15} />易错点</summary><p>{session.plan.pitfall}</p></details>
      </div>
      <div className="online-actions">
        <button type="button" className="online-primary" onClick={onAdvance}>
          {session.card === 0 ? "看下一张" : "进入动手验证"}<ArrowRight size={22} />
        </button>
      </div>
    </div>
  </section>;
}

function Warmup({ session, onAction }) {
  const task = quiz(session.plan.activities[0]);
  const item = session.guesses[0];
  const selected = item ? task.options.indexOf(item.selected) : null;
  return <section className="online-task">
    <div className="online-task-meta"><span>先猜一猜</span><b>{taskName(session.plan.activities[0])}</b></div>
    <h3>{task.question}</h3>
    <ChoiceList task={task} selected={selected} disabled={!!item} onChoose={index => onAction({ type: "choose", index })} />
    <Feedback item={item} />
    {item && <button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><Lightbulb size={16} />对照讲解</button>}
  </section>;
}

function Practice({ session, onAction, model }) {
  const activity = session.plan.activities[1];
  const tasks = challenges(activity, session.readings);
  const prompt = activity.interaction.params.prompt;
  const counts = session.evidence?.summary;
  const latest = session.practice.at(-1);
  const finished = completed(session);
  if (finished) return <section className="online-task">
    <div className="online-task-meta"><span>动手验证</span><b>已完成</b></div>
    <h3>{counts ? "验证台已确认本课任务通过" : "动手任务已完成"}</h3>
    {counts ? <p className="online-muted">已确认 {counts.actions} 次操作。网页 {counts.virtualActions} 次，固件仿真 {counts.firmwareActions} 次，USB {counts.usbActions} 次，无线节点 {counts.wirelessActions} 次。</p> : <Feedback item={latest} />}
    <div className="online-actions"><button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><ChevronRight size={16} />进入迁移题</button></div>
  </section>;

  if (session.readings?.length) {
    const task = tasks[0];
    const allObserved = session.observed.length === session.readings.length;
    return <section className="online-task">
      <div className="online-task-meta"><span>动手验证</span><b>变量对照</b></div>
      {!model && <><p>{prompt}</p><p>保持不变的条件为{activity.interaction.params.controls}。</p></>}
      <h3>{session.prediction === null ? "先预测：" : "根据模型读数再判断："}{task.question}</h3>
      {session.prediction === null ? <ChoiceList task={task} onChoose={index => onAction({ type: "predict", index })} /> :
        model ? <div className="experiment-progress" role="status">
          <b>我的预测 · {task.options[session.prediction]}</b>
          <span>已测 {session.observed.length} / {session.readings.length} 组</span>
          <p>{allObserved ? "用三组读数核对预测，再做一次判断。" :
            "点刻度尺上方的各组条件测量。自由试调不计分。"}</p>
        </div> : <div className="online-readings" aria-label="模型读数">
          <p>只改变一个条件。点开三组读数，再回到你的预测。</p>
          <div>{session.readings.map((reading, index) => <button type="button" key={reading.value}
            className={session.observed.includes(index) ? "read active" : "read"} onClick={() => onAction({ type: "observe", index })}>
            <b>{activity.interaction.params.variable} {reading.value} {activity.interaction.params.inputUnit}</b>
            <small>{session.observed.includes(index) ? reading.label : "查看读数"}</small></button>)}</div>
        </div>}
      {session.prediction !== null && allObserved && <ChoiceList task={task} onChoose={index => onAction({ type: "choose", index })} />}
      {latest && <Feedback item={latest} />}
    </section>;
  }

  const index = currentRound(session);
  const task = tasks[index];
  const latestForTask = latest && !latest.correct ? latest : null;
  const selected = latestForTask ? task?.options.indexOf(latestForTask.selected) : null;
  return <section className="online-task">
    <div className="online-task-meta"><span>动手验证 · 第 {index + 1} / {tasks.length} 轮</span><b>{taskName(session.plan.activities[1])}</b></div>
    <p>{prompt}</p>
    {latest?.correct && <p className="online-muted" role="status">上一轮答对了。{latest.why}</p>}
    <h3>{task.question}</h3>
    <ChoiceList task={task} selected={selected} onChoose={answer => onAction({ type: "choose", index: answer })} />
    <Feedback item={latestForTask} />
  </section>;
}

function Transfer({ session, onAction }) {
  const task = quiz(session.plan.activities[2]);
  const item = session.transfer.at(-1);
  const trial = session.explanation?.trial ?? session.investigation;
  const selected = item ? task.options.indexOf(item.selected) : null;
  return <section className="online-task">
    <div className="online-task-meta"><span>换个情境</span><b>迁移判断</b></div>
    <h3>{task.question}</h3>
    {trial && <details className="online-evidence"><summary>回看上一步的实验记录</summary><p>{trial.summary}</p></details>}
    <Confidence value={session.confidence} onChoose={index => onAction({ type: "confidence", index })} />
    <ChoiceList task={task} selected={selected} disabled={session.confidence === null || !!item?.correct} onChoose={index => onAction({ type: "choose", index })} />
    <Feedback item={item} />
    {item?.correct && <div className="online-actions"><button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><ChevronRight size={16} />进入学习手账</button></div>}
  </section>;
}

function Reflection({ session, onAction }) {
  if (session.finished) return <section className="online-task" role="status">
    <div className="online-task-meta">本课已完成</div>
    <h3>{feedback(session)}</h3>
    {session.reflection && <p>我的总结 · {session.reflection}</p>}
    <p>接下来可以学「{session.plan.next}」。离开前可导出本课报告。</p>
  </section>;
  return <section className="online-task online-reflection">
    <div className="online-task-meta"><span>学习手账</span><b>把发现留下来</b></div>
    <h3>{session.plan.recall}</h3>
    <textarea value={session.reflection} maxLength={800} onChange={event => onAction({ type: "reflection", text: event.target.value })}
      placeholder="用自己的话写一句。可以写结论、证据和一个还想追问的条件。" />
    <div className="online-actions">
      {!session.revealed ? <button type="button" className="online-primary" onClick={() => onAction({ type: "reveal" })}>查看参考解释</button> :
        <div className="online-reference"><b>参考解释</b><p>{session.plan.reference}</p><small>接着可以学：{session.plan.next}</small></div>}
    </div>
    {session.revealed && <div className="online-actions"><button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><Check size={16} />完成这堂课</button></div>}
  </section>;
}

function LessonStep({ session, onAction }) {
  const { stage, plan, readings } = session;
  const model = useMemo(() => lessonModel(plan, readings), [plan, readings]);
  const anchor = useRef(null);
  useLayoutEffect(() => {
    // Each new question starts in view, even after a long explanation or replay.
    const top = anchor.current.getBoundingClientRect().top;
    if (top < 0 || top > window.innerHeight * 0.56) anchor.current.scrollIntoView({ block: "start" });
  }, [stage, session.card]);
  const content = <>
    {stage === 0 && <Warmup session={session} onAction={onAction} />}
    {stage === 1 && <Explanation key={session.card} session={session} onAction={onAction} />}
    {stage === 2 && <Practice session={session} onAction={onAction} model={model} />}
    {stage === 3 && <Transfer session={session} onAction={onAction} />}
    {stage === 4 && <Reflection session={session} onAction={onAction} />}
  </>;
  // The transfer question is independent. Never put a live solver beside it.
  const canReplay = session.observed.length || session.practice.length || session.evidence;
  return <div ref={anchor} className="online-step-body">
    {model && (stage < 3 || (stage === 4 && canReplay)) ?
      <ExperimentWorkspace session={session} spec={model} onAction={onAction}>{content}</ExperimentWorkspace> : content}
  </div>;
}

export default function OnlineClassroomPage({ courseId = "", standalone = false, webOnly = false, onStudy }) {
  const [cue, setCue] = useState(false);
  const [dialActivity, setDialActivity] = useState(0);
  const deskInputs = useRef({});
  function recordDial(source, key) {
    const counts = deskInputs.current[source] ??= { turns: 0, presses: 0 };
    counts[key === "P" ? "presses" : "turns"]++;
  }
  const lab = useMemo(() => webOnly ? "" : classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, location), [webOnly]);
  const frameRef = useRef(null);
  const bookInput = useRef(null);
  const pending = useRef(null);
  const coursePath = courseId ? "/courses/" + encodeURIComponent(courseId) : "";
  const localAvailable = import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("start");
  const [notes, setNotes] = useState("");
  const [provider, setProvider] = useState(localAvailable ? "local" : "online");
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showDevice, setShowDevice] = useState(null);
  const [trace, setTrace] = useState(null);
  const current = session?.stage ?? 0;
  const deviceActivity = session?.stage === 2 && session.plan.capabilities?.includes("iot-device")
    ? session.plan.activities[1] : null;
  useEffect(() => () => pending.current?.abort(), []);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    const ended = performance.now();
    setTrace(previous => previous && { ...previous, ended, status: "已取消" });
    setBusy(false);
  }

  async function create(event) {
    event.preventDefault();
    if (pending.current) return;
    setBusy(true); setError(""); setTrace(null);
    const controller = pending.current = new AbortController();
    const started = performance.now();
    const stages = [];
    function onStep(label) {
      if (controller.signal.aborted) return;
      stages.push({ label, at: performance.now() });
      setTrace({ started, steps: stages.slice() });
    }
    try {
      const next = await generateLesson({ topic, level, notes }, {
        library: experiments, onStep,
        provider, signal: controller.signal, chat: (prompt, options) => chatStream(prompt, options),
      });
      if (controller.signal.aborted) return;
      if (stages.length) setTrace({ started, steps: stages, ended: performance.now() });
      setSession(next);
      setShowDevice(null);
    } catch (cause) {
      if (controller.signal.aborted) return;
      if (stages.length) setTrace({ started, steps: stages, ended: performance.now(), status: "本次出课未完成" });
      setError(cause.message || "课程生成失败，请换个课题再试。");
    } finally {
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  const onAction = action => setSession(previous => progress(previous, action));
  const onEvidence = useCallback((record) => {
    setSession(previous => previous?.stage === 2 ? progress(previous, { type: "evidence", record }) : previous);
  }, []);
  function quick(topicValue) { setTopic(topicValue); setError(""); }
  async function openBook(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || busy) return;
    setBusy(true);
    setTrace(null);
    setError("");
    try {
      const imported = await openLessonBook(file);
      setShowDevice(null);
      setSession(imported);
    } catch (cause) {
      setError(cause.message);
    } finally {
      setBusy(false);
    }
  }
  function saveBook() {
    try {
      const book = lessonBook(session);
      download("河湾课堂-", book.topic, book);
      setError("");
    } catch {
      setError("这堂课暂时不支持导出到学习终端，仍可继续学习或保存报告。");
    }
  }
  function tryLesson(lesson) {
    setSession(lesson ? startSession(lesson.plan, lesson.readings) : startLeverExample());
    setShowDevice(null);
    setTrace(null);
    setError("");
  }
  function reset() { deskInputs.current = {}; setSession(null); setTopic(""); setNotes(""); setError(""); setTrace(null); }
  const sourceLabel = session?.imported ? "已导入课包" : session && (sources[session.plan.source] || "生成课程");

  return <div className="online-classroom">
    <header className="online-header">
      <div><span className="online-eyebrow"><BookOpen size={16} />河湾学苑 · 在线自学课堂</span>
        <h1>{session ? session.plan.topic : "输入任何想学的内容，生成一堂课"}</h1>
      </div>
      <div className="online-header-actions">
        {!session && <>
          <input hidden ref={bookInput} type="file" accept=".json,application/json" onChange={openBook} aria-label="选择河湾课程包" />
          <button type="button" className="online-quiet" disabled={busy} onClick={() => bookInput.current.click()}><FolderOpen size={16} />打开课包</button>
        </>}
        {courseId && <Link className="online-quiet" to={coursePath}>返回课程</Link>}
        {standalone ? lab && <a className="online-quiet" href="./inquiry.html?mode=islands" target={session ? "_blank" : undefined}
          rel="noreferrer"><Cpu size={16} />进入群岛实验室</a> :
          <Link className="online-quiet" to={coursePath + "/classroom/live"} target={session ? "_blank" : undefined}
            rel="noreferrer"><Users size={16} />打开同步课堂</Link>}
        {session && <button type="button" className="online-quiet" onClick={reset}><RotateCcw size={15} />新课题</button>}
      </div>
    </header>
    {!session ? <section className="online-create">
      <div className="online-create-copy"><img src="/assets/campus/heyu/Heyu.svg" width="76" height="76" alt="河羽" />
        <div><h2>你现在想弄明白什么？</h2><p>告诉河羽你想解释的现象，或是想比较的两件事。</p></div>
      </div>
      <section className="online-experiments" aria-label="直接试学三维实验">
        <b>三维实验 · 直接试学</b>
        <button type="button" disabled={busy} onClick={() => tryLesson()}><Scale size={16} />杠杆平衡</button>
        {experiments.map((lesson, i) => {
          const Icon = experimentIcons[i];
          return <button type="button" key={lesson.plan.topic} disabled={busy} onClick={() => tryLesson(lesson)}>
            <Icon size={16} />{lesson.plan.topic}
          </button>;
        })}
      </section>
      <form onSubmit={create} aria-busy={busy}>
        <fieldset disabled={busy}>
        <label htmlFor="online-topic">学习课题</label>
        <input id="online-topic" value={topic} onChange={event => setTopic(event.target.value)} maxLength={80}
          placeholder="例如：机会成本、为什么有云却不一定下雨、英语问路" required />
        <div className="online-form-row"><label><span>生成方式</span><select value={provider} onChange={event => setProvider(event.target.value)}>
          <option value="local" disabled={!localAvailable}>内置实验与课程网关</option><option value="online">在线 AI（需登录）</option>
        </select></label><label><span>学习程度</span><select value={level} onChange={event => setLevel(event.target.value)}>{levels.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button type="submit" className="online-generate" disabled={busy}>{busy ? "正在生成课堂…" : "开始生成"}</button></div>
        <label htmlFor="online-notes">可选材料 <small>没有材料也可以直接生成</small></label>
        <textarea id="online-notes" value={notes} onChange={event => setNotes(event.target.value)} maxLength={1500}
          placeholder="把课本要点或自己的笔记贴在这里，生成会优先围绕它们。" />
        </fieldset>
        <Preparation trace={trace} />
        {busy && trace && <button type="button" className="online-quiet" onClick={cancel}>取消生成</button>}
        {error && <p className="online-error" role="alert">{error}</p>}
      </form>
      <div className="online-examples"><b>选择示例填入课题</b>{examples.map(item => <button type="button" disabled={busy} key={item.topic} onClick={() => quick(item.topic)}><span>{item.subject} · {item.task}</span>{item.title}</button>)}</div>
      <p className="online-privacy">{provider === "local" ? "内置实验在本机计算，其他课题或附加材料会发给已配置的课程网关（默认 DeepSeek）。" : "在线生成会把课题和材料发送给已登录的 AI 对话服务。"}初学且未附材料时，匹配的精选示例可直接使用。直接试学无需发送课题或材料。</p>
    </section> : <div className="online-main">
      <div className="online-track">
        <Stepper current={current} done={session.finished} />
        {!session.finished && <ClassroomBar selfStudy dialActivity={dialActivity}
          onCueChange={deviceActivity && showDevice !== null ? undefined : setCue} readingTask={
        current === 0 ? quiz(session.plan.activities[0]).question :
          current === 1 ? session.plan.cards[session.card]?.title + " · " + session.plan.cards[session.card]?.body :
            current === 2 ? session.plan.activities[1].interaction.params.prompt :
              current === 3 ? quiz(session.plan.activities[2]).question : session.plan.recall
        } />}
      </div>
      {current !== 1 && <section className="online-lesson-head"><div><span>学习目标</span><h2>{session.plan.goal}</h2></div>
        <details key={current}><summary>易错点</summary><p>{session.plan.pitfall}</p></details>
      </section>}
      <LessonStep session={session} onAction={onAction} />
      {(!deviceActivity || showDevice === null) && <StudyDesk {...lessonMenu(session, onAction, onStudy)}
        context={[session.stage, session.card, session.practice.length, session.transfer.length]}
        physical={!webOnly} cue={cue} onDial={recordDial} onActivity={() => setDialActivity(n => n + 1)} />}
      {deviceActivity && (lab ? <>
        {showDevice !== null && <button type="button" className="online-quiet" onClick={() => setShowDevice(null)}>断开验证台，返回学习旋钮</button>}
        <button type="button" aria-expanded={!!showDevice} className="online-device-toggle" onClick={() => setShowDevice(value => !value)}><Cpu size={17} />{showDevice ? "收起物联网验证台" : "打开物联网验证台（可选）"}</button>
        {showDevice !== null && <section className="online-device" hidden={!showDevice}>
          <ClassroomBar frameRef={frameRef} src={lab} selfStudy activity={deviceActivity} onEvidence={onEvidence} collapsed={!showDevice} />
          <iframe ref={frameRef} title="可选外接交互设备" src={lab} allow="autoplay; fullscreen; serial" referrerPolicy="no-referrer" />
        </section>}
      </> : !webOnly && <p className="online-muted">此站点未接入验证台，可直接完成上方练习。</p>)}
      <footer className="online-footer">
        <Preparation trace={trace} source={sourceLabel} />
        <div className="online-downloads">
          <button type="button" className="online-export" title="含讲解、插图、题目与答案，可在终端离线打开" onClick={saveBook}><BookDown size={15} />导出课包</button>
          <button type="button" className="online-export" onClick={() => downloadReport(session, deskInputs.current)}><Download size={15} />导出学习报告</button>
        </div>
        {error && <p className="online-error" role="alert">{error}</p>}
      </footer>
    </div>}
  </div>;
}
