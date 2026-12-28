import { useCallback, useMemo, useRef, useState } from "react";
import { BookOpen, Check, ChevronRight, Cpu, Download, Lightbulb, RotateCcw, Sparkles } from "lucide-react";
import { chatStream } from "../../data/api.js";
import { classroomService } from "../hewan/entry.js";
import { ClassroomBar } from "../inquiry/ClassroomBar.jsx";
import {
  challenges, completed, confidence, currentRound, generateLesson, progress, quiz, report, sources, taskName, steps,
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
  const tasks = challenges(session.plan.activities[1], session.readings);
  const latest = session.practice.at(-1);
  const finished = completed(session);
  if (finished) return <section className="online-task">
    <div className="online-task-meta"><span>动手验证</span><b>已完成</b></div>
    <h3>把这次观察写成一句结论</h3>
    <p className="online-muted">{session.readings?.length ? "你已经看过模型读数。回到题目，说明变量变化和结果变化之间的关系。" : "你已经完成了三轮操作。回到题目，说明每一步为什么这样判断。"}</p>
    <div className="online-actions"><button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><ChevronRight size={16} />进入迁移题</button></div>
  </section>;

  if (session.readings?.length) {
    const task = tasks[0];
    const allObserved = session.observed.length === session.readings.length;
    return <section className="online-task">
      <div className="online-task-meta"><span>动手验证</span><b>变量对照</b></div>
      <h3>{session.prediction === null ? "先预测：" : "根据模型读数再判断："}{task.question}</h3>
      {session.prediction === null ? <ChoiceList task={task} onChoose={index => onAction({ type: "predict", index })} /> :
        <div className="online-readings" aria-label="模型读数">
          <p>只改变一个条件。点开三组读数，再回到你的预测。</p>
          <div>{session.readings.map((reading, index) => <button type="button" key={reading.value}
            className={session.observed.includes(index) ? "read active" : "read"} onClick={() => onAction({ type: "observe", index })}>
            <b>{reading.value}</b><small>{reading.label}</small></button>)}</div>
        </div>}
      {session.prediction !== null && allObserved && <ChoiceList task={task} onChoose={index => onAction({ type: "choose", index })} />}
      {latest && <Feedback item={latest} />}
      <p className="online-muted">也可以打开下方设备验证台，让旋钮和灯环同步这组任务。</p>
    </section>;
  }

  const index = currentRound(session);
  const task = tasks[index];
  const latestForTask = latest?.question === task?.question ? latest : null;
  const selected = latestForTask ? task?.options.indexOf(latestForTask.selected) : null;
  return <section className="online-task">
    <div className="online-task-meta"><span>动手验证 · 第 {index + 1} / {tasks.length} 轮</span><b>{taskName(session.plan.activities[1])}</b></div>
    <h3>{task.question}</h3>
    <ChoiceList task={task} selected={selected} disabled={!!latestForTask?.correct} onChoose={answer => onAction({ type: "choose", index: answer })} />
    <Feedback item={latestForTask} />
    {latestForTask?.correct && <p className="online-muted">这一轮依据已记录。下一轮会继续要求你换一个条件来判断。</p>}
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
    {item && <div className="online-actions"><button type="button" className="online-primary" onClick={() => onAction({ type: "advance" })}><ChevronRight size={16} />进入学习手账</button></div>}
  </section>;
}

function Reflection({ session, onAction }) {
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

export default function OnlineClassroomPage({ courseId = "" }) {
  const lab = useMemo(() => classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, location), []);
  const frameRef = useRef(null);
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("start");
  const [notes, setNotes] = useState("");
  const [provider, setProvider] = useState(import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(location.hostname) ? "local" : "online");
  const [session, setSession] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showDevice, setShowDevice] = useState(false);
  const current = session?.stage ?? 0;
  const deviceActivity = session?.stage === 2 ? session.plan.activities[1] : null;
  const localAvailable = import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(location.hostname);

  async function create(event) {
    event.preventDefault();
    setBusy(true); setError("");
    const controller = new AbortController();
    try {
      const next = await generateLesson({ topic, level, notes }, {
        provider, signal: controller.signal, chat: (prompt, options) => chatStream(prompt, options),
      });
      setSession(next);
      setShowDevice(false);
    } catch (cause) { setError(cause.message || "课程生成失败，请换个课题再试。"); }
    finally { setBusy(false); }
  }

  const onAction = action => setSession(previous => progress(previous, action));
  const onLabLesson = useCallback((next) => {
    if (next?.passed) {
      setSession(previous => previous?.stage === 2
        ? progress(previous, { type: "evidence", record: { summary: { passed: true }, lesson: next } })
        : previous);
    }
  }, []);
  function quick(topicValue) { setTopic(topicValue); setError(""); }
  function reset() { setSession(null); setTopic(""); setNotes(""); setError(""); }
  const sourceLabel = session ? sources[session.plan.source] || "生成课程" : provider === "local" ? "本机生成" : "在线生成";

  return <main className="online-classroom">
    <header className="online-header">
      <div><span className="online-eyebrow"><BookOpen size={16} />河湾学苑 · 在线自学课堂</span>
        <h1>{session ? session.plan.topic : "输入任何想学的内容，生成一堂课"}</h1>
        <p>{session ? session.plan.goal : "先理解，再练习，最后换一个情境检验自己。硬件只是可选的验证方式。"}</p>
      </div>
      {session && <div className="online-header-actions"><span className="online-source">{sourceLabel}</span>
        <button type="button" className="online-quiet" onClick={reset}><RotateCcw size={15} />新课题</button></div>}
    </header>
    {!session ? <section className="online-create">
      <div className="online-create-copy"><span className="online-orb"><Sparkles size={22} /></span><div><h2>你现在想弄明白什么？</h2><p>可以输入学科概念、生活问题、语言表达、算法或任何一个想研究的现象。</p></div></div>
      <form onSubmit={create}>
        <label htmlFor="online-topic">学习课题</label>
        <input id="online-topic" value={topic} onChange={event => setTopic(event.target.value)} maxLength={80}
          placeholder="例如：机会成本、为什么有云却不一定下雨、英语问路" required />
        <div className="online-form-row"><label><span>生成方式</span><select value={provider} onChange={event => setProvider(event.target.value)}>
          <option value="local" disabled={!localAvailable}>本机模型（离线）</option><option value="online">在线 AI（需登录）</option>
        </select></label><label><span>学习程度</span><select value={level} onChange={event => setLevel(event.target.value)}>{levels.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          <button type="submit" className="online-generate" disabled={busy}>{busy ? "正在生成课堂…" : "开始生成"}</button></div>
        <label htmlFor="online-notes">可选材料 <small>没有材料也可以直接生成</small></label>
        <textarea id="online-notes" value={notes} onChange={event => setNotes(event.target.value)} maxLength={1500}
          placeholder="把课本要点、自己的笔记或老师强调的前提贴在这里，生成会优先围绕它们。" />
        {error && <p className="online-error" role="alert">{error}</p>}
      </form>
      <div className="online-examples"><b>先从一个完整示例开始</b>{examples.map(item => <button type="button" key={item.topic} onClick={() => quick(item.topic)}><span>{item.subject}</span>{item.title}</button>)}</div>
      <p className="online-privacy">生成优先使用本机模型。在线生成会调用已登录的 AI 对话服务。课题和笔记不会进入课堂联机成员的消息记录。</p>
    </section> : <div className="online-main">
      <Stepper current={current} done={session.finished} />
      <section className="online-lesson-head"><div><span>学习目标</span><h2>{session.plan.goal}</h2></div><p>易错点 · {session.plan.pitfall}</p></section>
      {current === 0 && <Warmup session={session} onAction={onAction} />}
      {current === 1 && <Explanation session={session} onAdvance={action => onAction({ type: "advance" })} />}
      {current === 2 && <Practice session={session} onAction={onAction} />}
      {current === 3 && <Transfer session={session} onAction={onAction} />}
      {current === 4 && <Reflection session={session} onAction={onAction} />}
      {showDevice && lab && <section className="online-device"><ClassroomBar frameRef={frameRef} src={lab} selfStudy activity={deviceActivity} onLesson={onLabLesson}><button type="button" className="online-quiet" onClick={() => setShowDevice(false)}>收起验证台</button></ClassroomBar><iframe ref={frameRef} title="可选物联网验证台" src={lab} allow="autoplay; fullscreen; serial" /></section>}
      {current === 2 && <button type="button" className="online-device-toggle" onClick={() => setShowDevice(value => !value)}><Cpu size={17} />{showDevice ? "收起物联网验证台" : "打开物联网验证台（可选）"}</button>}
      {current === 3 && <p className="online-device-note"><Lightbulb size={16} />专注提醒也是可选的。打开验证台后，可以在同一课题中启用本地摄像头提醒，画面不会上传。</p>}
      <footer className="online-footer"><span>本课来源 · {sourceLabel}</span><button type="button" className="online-export" onClick={() => downloadReport(session)}><Download size={15} />导出学习报告</button></footer>
    </div>}
    {courseId && <small className="online-course-context">来自课程 {courseId}，本页面仍由学生自己决定课题和节奏。</small>}
  </main>;
}
