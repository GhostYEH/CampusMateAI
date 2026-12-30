import { useEffect, useRef, useState } from "react";
import {
  Check, ChevronDown, Clipboard, DoorOpen, Hand, MessageCircle, NotebookPen, Radio,
  RefreshCw, Send, Users, X,
} from "lucide-react";
import { useApp } from "../../app/AppContext.jsx";
import { useLiveClass } from "./useLiveClass.js";
import { VirtualClassmates, Notebook } from "./VirtualClassmates.jsx";
import { recordStep } from "./classmates.js";
import { SharedLesson, Votes } from "./SharedLesson.jsx";
import { ClassroomBar } from "../inquiry/ClassroomBar.jsx";
import "./live.css";

const stateText = {
  connecting: "连接中", online: "已连接", retrying: "正在重连",
  unavailable: "暂不可用", "signed-out": "登录已过期", elsewhere: "已在别处打开",
};

function Join({ live, uid }) {
  const [target, setTarget] = useState("");
  const request = live.state?.outgoing;
  const apply = (event) => {
    event.preventDefault();
    if (!target.trim()) return live.notify("请先输入同学的 UID");
    if (target.trim() === uid) return live.notify("请填写另一位同学的 UID");
    live.act("apply", { uid: target.trim() });
  };
  if (request) return <div className="hw-pending">
    <span>正在等对方同意<small>{request.uid} · 60 秒内有效</small></span>
    <button type="button" className="hw-link" disabled={!live.online}
      onClick={() => live.act("withdraw", { request_id: request.id })}>撤回申请</button>
  </div>;
  return <form className="hw-apply" onSubmit={apply}>
    <input aria-label="同学 UID" autoComplete="off" spellCheck={false} value={target}
      onChange={(event) => setTarget(event.target.value)} placeholder="输入同学的 UID" maxLength={128} />
    <button className="hw-primary" type="submit" disabled={!live.online}>申请加入</button>
  </form>;
}

function Requests({ live }) {
  const { state, online, act } = live;
  const decide = (request, accept) => act("decide", { request_id: request.id, accept });
  return <>
    <label className="hw-availability">
      <input type="checkbox" checked={state.accepting} disabled={!online}
        onChange={(event) => act("availability", { enabled: event.target.checked })} />
      接收加入申请
    </label>
    {state.requests.length > 0 && <div className="hw-requests" aria-live="polite">
      <strong>待处理申请 · {state.requests.length}</strong>
      <p>同意后将共享本节题面、成员名单和当前讨论记录。</p>
      {state.requests.map((request) => <div className="hw-request" key={request.id}>
        <span><b>{request.name}</b><small>{request.uid}</small></span>
        <button className="hw-primary" type="button" disabled={!online}
          onClick={() => decide(request, true)}><Check size={14} />同意</button>
        <button className="hw-button" type="button" disabled={!online} onClick={() => decide(request, false)}>拒绝</button>
      </div>)}
    </div>}
  </>;
}

function Members({ live }) {
  const { members, host_uid: hostUid } = live.room;
  const me = live.state.me.uid;
  const raised = members.find((peer) => peer.uid === me).raised;
  const hands = members.filter((peer) => peer.raised);
  return <>
    <div className="hw-room-tools">
      <details className="hw-roster">
        <summary><Users size={16} />成员 {members.length}/8<ChevronDown size={14} /></summary>
        <div className="hw-members">{members.map((peer) => <div className="hw-member" key={peer.uid}>
          <span className={peer.online ? "hw-dot online" : "hw-dot"} />
          <span><b>{peer.name}{peer.uid === me && "（我）"}{peer.uid === hostUid && " · 发起人"}</b>
            <small>{peer.uid}{!peer.online && " · 重连中"}</small></span>
          {live.host && peer.uid !== me && <button type="button" disabled={!live.online}
            aria-label={`移出 ${peer.name}`} onClick={() => live.act("remove", { uid: peer.uid })}><X size={15} /></button>}
        </div>)}</div>
      </details>
      <button className="hw-button" type="button" aria-pressed={raised} disabled={!live.online}
        onClick={() => live.act("hand", { raised: !raised })}><Hand size={14} />{raised ? "放下" : "举手"}</button>
      <button className="hw-link hw-leave" type="button" disabled={!live.online}
        onClick={() => live.act("leave")}><DoorOpen size={14} />{live.host ? "结束联机" : "离开"}</button>
    </div>
    {hands.length > 0 && <div className="hw-hands" role="status">
      <Hand size={15} />{hands.map((peer) => peer.name).join("、")} 正在举手
    </div>}
  </>;
}

function Chat({ live, hidden, message, setMessage }) {
  const list = useRef(null);
  const { messages } = live.room;
  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    if (!hidden) list.current.scrollTop = list.current.scrollHeight;
  }, [hidden, lastId]);
  function submit(event) {
    event.preventDefault();
    const text = message.trim();
    if (text && live.act("message", { text })) setMessage("");
  }
  return <section className="hw-chat" aria-label="课堂讨论" hidden={hidden}>
    <div ref={list} className="hw-messages" role="log">
      {messages.length ? messages.map((item) => <div className="hw-message" key={item.id}>
        <b>{item.name}{item.uid === live.state.me.uid && "（我）"}</b>
        <p>{item.text}</p>
      </div>) : <p>还没有发言，来聊聊这道题吧。</p>}
    </div>
    <form className="hw-message-form" onSubmit={submit}>
      <input aria-label="课堂消息" maxLength={500} autoComplete="off" value={message}
        onChange={(event) => setMessage(event.target.value)} placeholder="说说你的想法…" />
      <button className="hw-primary" type="submit" aria-label="发送消息" disabled={!live.online || !message.trim()}><Send size={16} /></button>
    </form>
    <small>保留最近 50 条，联机结束时清空。</small>
  </section>;
}

// A different group must never inherit a previous classroom's unsent text.
function Activity({ live, topic, practice, notes, muted, toggle, copy }) {
  const { shared, room, notify } = live;
  const [tab, setTab] = useState(shared ? "chat" : "peers");
  const [message, setMessage] = useState("");
  const [seen, setSeen] = useState(null);
  const lastMessage = room?.messages.at(-1)?.id;
  function open(next) {
    if (tab === "chat") setSeen(lastMessage);
    setTab(next);
  }
  function discuss(question) {
    open("chat");
    if (message.trim()) {
      notify("已保留你原来的草稿，发送或清空后可再带入问题");
      return;
    }
    setMessage(question);
    notify("问题已放入输入框，编辑后可自行发送");
  }
  return <div className="hw-card hw-activity">
    <div className="hw-tabs" role="group" aria-label="课堂互动">
      {shared && <button type="button" aria-pressed={tab === "chat"} onClick={() => open("chat")}>
        <MessageCircle size={15} />讨论
        {tab !== "chat" && lastMessage && lastMessage !== seen && <i aria-label="有新消息" />}
      </button>}
      <button type="button" aria-pressed={tab === "peers"} onClick={() => open("peers")}><Users size={15} />虚拟同学</button>
      <button type="button" aria-pressed={tab === "notes"} onClick={() => open("notes")}><NotebookPen size={15} />笔记 {notes.length}</button>
    </div>
    {shared && <Chat live={live} hidden={tab !== "chat"} message={message} setMessage={setMessage} />}
    {tab === "peers" && <VirtualClassmates lesson={topic} muted={muted} toggle={toggle}
      count={notes.length} seeNotes={() => open("notes")} discuss={shared && !practice ? discuss : undefined} />}
    {tab === "notes" && <Notebook notes={notes} paused={!!muted.notes} toggle={() => toggle("notes")} copy={copy} />}
  </div>;
}

function Classroom({ uid, frameRef, src, toolbar }) {
  const live = useLiveClass(uid, frameRef, src);
  const { room, shared, guest, host, notify } = live;
  const [practiceId, setPractice] = useState(null);
  const [muted, setMuted] = useState({});
  const [notes, setNotes] = useState([]);
  const panel = useRef(null);
  const practice = guest && practiceId === room.id;
  const follow = guest && !practice;
  const topic = follow ? room.lesson : live.localLesson;
  const followingTask = follow && live.online && topic?.task && !topic.passed &&
    room.members.some(member => member.uid === room.host_uid && member.online);
  const scope = follow ? room.id : "local";
  const toggle = (id) => setMuted((current) => ({ ...current, [id]: !current[id] }));

  // Keep notes in this account's mounted classroom only. The user chooses whether to export.
  useEffect(() => {
    if (!muted.notes) setNotes((current) => recordStep(current, topic, scope));
  }, [topic, muted.notes, scope]);

  useEffect(() => {
    if (live.state?.requests.length) panel.current.scrollTop = 0;
  }, [live.state?.requests.length]);

  async function copy(value, success) {
    try {
      await navigator.clipboard.writeText(value);
      notify(success);
    } catch {
      notify("浏览器未允许复制，请手动选择文字或导出笔记");
    }
  }

  return <>
    {follow ? <header className="hw-follow">
      <h1><Radio size={21} />河湾学苑 · 同步课堂</h1>
      {src && <button className="hw-button" type="button" onClick={() => setPractice(room.id)}>切到个人练习</button>}
      {/* Guests use only their own screen. Never relay an observation to the host or the hidden lab. */}
      {followingTask && <ClassroomBar key={room.id + "-" + topic.rev} readingTask={topic.task} />}
    </header> : toolbar}
    <div className="hewan-classroom-content">
      {src && <section className="hw-lab" hidden={follow} aria-label="河湾学苑物联网课堂">
        <iframe ref={frameRef} className="hewan-classroom-frame" title="河湾学苑物联网在线课堂"
          src={src} allow="autoplay; fullscreen; serial" referrerPolicy="no-referrer" />
        {live.labStatus === "connecting" && <div className="hewan-classroom-status" role="status">
          <span className="loading-orb" /><strong>正在连接本机实验台</strong>
          <p>等待期间也可以通过 UID 加入同学的课堂。</p>
        </div>}
        {live.labStatus === "offline" && <div className="hewan-classroom-status" role="status">
          <strong>本机实验台暂未连接</strong>
          <p>{practice ? "你可以返回同步课堂，继续跟随同学的题目。" : shared
            ? "讨论和举手仍然可用。启动河湾实验台后重新连接，就能共享题面。"
            : "仍可通过 UID 加入同学的课堂。要自己做实验，请先启动河湾实验台。"}</p>
          <button type="button" className="hw-button" onClick={() => { frameRef.current.src = src; }}>
            <RefreshCw size={15} />重新连接实验台
          </button>
        </div>}
      </section>}
      {!src && !follow && <section className="hw-card hw-remote">
        <h2>跟随同学一起实验</h2>
        <p>输入开启实验台的同学的 UID。对方同意后，这里会显示当前题目，你可以投票、举手和讨论。</p>
        <p>需要独立操作硬件或生成课程时，请在运行河湾实验台的电脑上打开课堂。</p>
      </section>}
      {follow && <SharedLesson live={live} />}
      <aside className="hewan-side" ref={panel} aria-label="河湾联机课堂">
        <section className="hw-card hw-identity">
          <div className="hw-card-title">
            <span><Radio size={17} />{shared ? host ? "我发起的课堂" : "同学的课堂" : "联机课堂"}</span>
            <em className={`hw-status hw-${live.status}`}>{stateText[live.status]}</em>
          </div>
          {["elsewhere", "unavailable", "signed-out"].includes(live.status) &&
            <button type="button" className="hw-link" onClick={live.reconnect}><RefreshCw size={14} />在此页重新连接</button>}
          <div className="hw-uid-row">
            <span>我的 UID</span><code>{uid}</code>
            <button type="button" aria-label="复制我的 UID" title="复制我的 UID"
              disabled={!uid} onClick={() => copy(uid, "UID 已复制")}><Clipboard size={15} /></button>
          </div>
          {!shared && <>
            <Join live={live} uid={uid} />
            <p>双方都打开在线课堂，发起人同意后即可一起上课。</p>
          </>}
          {shared && <Members live={live} />}
          {host && <Requests live={live} />}
          {practice && <button className="hw-primary hw-back" type="button" onClick={() => setPractice(null)}>
            <Radio size={15} />返回同步课堂
          </button>}
        </section>
        {shared && !follow && room.question_id && <div className="hw-card">
          {practice && <p>同步课堂 · {room.lesson.task}</p>}
          <Votes live={live} />
        </div>}
        <Activity key={shared ? room.id : "solo"} live={live} topic={topic} practice={practice}
          notes={notes} muted={muted} toggle={toggle} copy={copy} />
      </aside>
    </div>
    {live.notice && <div className="hw-toast" role="status">{live.notice}</div>}
  </>;
}

export default function HewanLivePanel(props) {
  const { session } = useApp();
  const uid = session?.uid || session?.id;
  return <Classroom key={uid} uid={uid} {...props} />;
}
