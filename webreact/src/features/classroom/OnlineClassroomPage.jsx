import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, Check, ChevronRight, Cpu, Download, Lightbulb, RotateCcw, Users } from "lucide-react";
import { chatStream } from "../../data/api.js";
import { classroomService } from "../hewan/entry.js";
import { ClassroomBar } from "../inquiry/ClassroomBar.jsx";
import {
  challenges, completed, confidence, currentRound, feedback, generateLesson, progress, quiz, report, sources, taskName, steps,
} from "./session.mjs";
import { examples } from "./examples.mjs";
import "./online.css";

const levels = [
  ["start", "第一次学"],
  ["practice", "已经学过，想巩固"],
  ["challenge", "想练习边界和反例"],
];

function downloadReport(session) {
  const blob = new Blob([JSON.stringify(report(session), null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = "河湾学苑自学报告-" + session.plan.topic.replace(/[\\/:*?"<>|]/g, "_").slice(0, 40) + ".json";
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
    {steps.map((step, index) => <li key={step} className={index < current || (done && index === current) ? "done" : index === current ? "current" : ""}>
      <span>{index < current || (done && index === current) ? <Check size={14} /> : index + 1}</span>{step}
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

function Explanation({ session, onAdvance }) {
  const card = session.plan.cards[session.card];
  return <section className="online-explain">
    <div className="online-card-label">讲解 {session.card + 1} / {session.plan.cards.length}</div>
    <h3>{card.title}</h3><p>{card.body}</p>
    <div className="online-example"><b>例子</b><span>{card.example}</span></div>
    <div className="online-actions">
      {session.card === 0 ? <button type="button" className="online-primary" onClick={onAdvance}><ChevronRight size={16} />看下一张</button> :
        <button type="button" className="online-primary" onClick={onAdvance}><Cpu size={16} />进入动手验证</button>}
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

function Practice({ session, onAction }) {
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
      <p>{prompt}</p>
      <p>保持不变的条件为{activity.interaction.params.controls}。</p>
      <h3>{session.prediction === null ? "先预测：" : "根据模型读数再判断："}{task.question}</h3>
      {session.prediction === null ? <ChoiceList task={task} onChoose={index => onAction({ type: "predict", index })} /> :
        <div className="online-readings" aria-label="模型读数">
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
  const selected = item ? task.options.indexOf(item.selected) : null;
  return <section className="online-task">
    <div className="online-task-meta"><span>换个情境</span><b>迁移判断</b></div>
    <h3>{task.question}</h3>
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

export default function OnlineClassroomPage({ courseId = "", standalone = false, webOnly = false }) {
  const lab = useMemo(() => webOnly ? "" : classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, location), [webOnly]);
  const frameRef = useRef(null);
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
  const [showDevice, setShowDevice] = useState(false);
  const current = session?.stage ?? 0;
  const deviceActivity = session?.stage === 2 ? session.plan.activities[1] : null;
  useEffect(() => () => pending.current?.abort(), []);

  async function create(event) {
    event.preventDefault();
    if (pending.current) return;
    setBusy(true); setError("");
    const controller = pending.current = new AbortController();
    try {
      const next = await generateLesson({ topic, level, notes }, {
        provider, signal: controller.signal, chat: (prompt, options) => chatStream(prompt, options),
      });
      setSession(next);
      setShowDevice(false);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause.message || "课程生成失败，请换个课题再试。");
    } finally { pending.current = null; setBusy(false); }
  }

  const onAction = action => setSession(previous => progress(previous, action));
  const onEvidence = useCallback((record) => {
    setSession(previous => previous?.stage === 2 ? progress(previous, { type: "evidence", record }) : previous);
  }, []);
  function quick(topicValue) { setTopic(topicValue); setError(""); }
  function reset() { setSession(null); setTopic(""); setNotes(""); setError(""); }
  const sourceLabel = session ? sources[session.plan.source] || "生成课程" : provider === "local" ? "本机生成" : "在线生成";

  return <div className="online-classroom">
    <header className="online-header">
      <div><span className="online-eyebrow"><BookOpen size={16} />河湾学苑 · 在线自学课堂</span>
        <h1>{session ? session.plan.topic : "输入任何想学的内容，生成一堂课"}</h1>
        {!session && <p>先理解，再练习，最后换个情境检验自己。全程可以只用网页完成。</p>}
      </div>
      <div className="online-header-actions">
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
        <div><h2>你现在想弄明白什么？</h2><p>河羽提示 · 试着说清楚你想比较的两个事物，或者想解释的一个现象。</p></div></div>
      <form onSubmit={create} aria-busy={busy}>
        <fieldset disabled={busy}>
        <label htmlFor="online-topic">学习课题</label>
        <input id="online-topic" value={topic} onChange={event => setTopic(event.target.value)} maxLength={80}
          placeholder="例如：机会成本、为什么有云却不一定下雨、英语问路" required />
        <div className="online-form-row"><label><span>生成方式</span><select value={provider} onChange={event => setProvider(event.target.value)}>
          <option value="local" disabled={!localAvailable}>本机模型（离线）</option><option value="online">在线 AI（需登录）</option>
        </select></label><label><span>学习程度</span><select value={level} onChange={event => setLevel(event.target.value)}>{levels.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button type="submit" className="online-generate" disabled={busy}>{busy ? "正在生成课堂…" : "开始生成"}</button></div>
        <label htmlFor="online-notes">可选材料 <small>没有材料也可以直接生成</small></label>
        <textarea id="online-notes" value={notes} onChange={event => setNotes(event.target.value)} maxLength={1500}
          placeholder="把课本要点或自己的笔记贴在这里，生成会优先围绕它们。" />
        </fieldset>
        {busy && <button type="button" className="online-quiet" onClick={() => pending.current?.abort()}>取消生成</button>}
        {error && <p className="online-error" role="alert">{error}</p>}
      </form>
      <div className="online-examples"><b>选择示例填入课题</b>{examples.map(item => <button type="button" disabled={busy} key={item.topic} onClick={() => quick(item.topic)}><span>{item.subject} · {item.task}</span>{item.title}</button>)}</div>
      <p className="online-privacy">{provider === "local" ? "本机生成使用本地计算模型或已安装的 Ollama 模型。" : "在线生成会把课题和材料发送给已登录的 AI 对话服务。"}初学且未附材料时，匹配的精选示例可直接使用。</p>
    </section> : <div className="online-main">
      {!session.finished && <ClassroomBar selfStudy readingTask={
        current === 0 ? quiz(session.plan.activities[0]).question :
          current === 1 ? session.plan.cards[session.card]?.title + " · " + session.plan.cards[session.card]?.body :
            current === 2 ? session.plan.activities[1].interaction.params.prompt :
              current === 3 ? quiz(session.plan.activities[2]).question : session.plan.recall
      } />}
      <Stepper current={current} done={session.finished} />
      <section className="online-lesson-head"><div><span>学习目标</span><h2>{session.plan.goal}</h2></div><p>易错点 · {session.plan.pitfall}</p></section>
      {current === 0 && <Warmup session={session} onAction={onAction} />}
      {current === 1 && <Explanation session={session} onAdvance={action => onAction({ type: "advance" })} />}
      {current === 2 && <Practice session={session} onAction={onAction} />}
      {current === 3 && <Transfer session={session} onAction={onAction} />}
      {current === 4 && <Reflection session={session} onAction={onAction} />}
      {deviceActivity && (lab ? <>
        <button type="button" aria-expanded={showDevice} className="online-device-toggle" onClick={() => setShowDevice(value => !value)}><Cpu size={17} />{showDevice ? "收起物联网验证台" : "打开物联网验证台（可选）"}</button>
        {showDevice && <section className="online-device">
          <ClassroomBar frameRef={frameRef} src={lab} selfStudy activity={deviceActivity} onEvidence={onEvidence} />
          <iframe ref={frameRef} title="可选外接交互设备" src={lab} allow="autoplay; fullscreen; serial" referrerPolicy="no-referrer" />
        </section>}
      </> : !webOnly && <p className="online-muted">此站点未接入验证台，可直接完成上方练习。</p>)}
      <footer className="online-footer"><span>本课来源 · {sourceLabel}</span><button type="button" className="online-export" onClick={() => downloadReport(session)}><Download size={15} />导出学习报告</button></footer>
    </div>}
  </div>;
}
