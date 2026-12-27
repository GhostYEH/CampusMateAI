import { useCallback, useEffect, useRef, useState } from "react";
import { BookOpenCheck, Camera, ChevronDown, CirclePause, CirclePlay, EyeOff, History, Lightbulb, NotebookPen, X } from "lucide-react";
import { createReminder, SNOOZE, validLesson } from "./reminder.js";
import "./inquiry.css";

const labels = {
  off: "专注提醒", starting: "正在开启", on: "提醒已开启", paused: "提醒已暂停",
};
const observations = {
  front: "可以观察", away: "面部朝向偏侧", missing: "暂未看到人脸", unknown: "画面不确定，暂不判断",
};

export function ClassroomBar({ frameRef, src, children }) {
  const origin = new URL(src, location.href).origin;
  const [lesson, setLesson] = useState(null);
  const [offline, setOffline] = useState(false);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("off");
  const [status, setStatus] = useState("");
  const [signal, setSignal] = useState("");
  const [cue, setCue] = useState(null);
  const panel = useRef(null);
  const policy = useRef(createReminder());
  const live = useRef(null);
  const lastHeartbeat = useRef(0);
  const alerting = useRef(false);
  const resumeAt = useRef(0);

  const send = useCallback((type) => {
    const message = { type: "hewan:" + type, rev: live.current?.rev };
    if (type === "cue") message.activity = live.current.activity;
    frameRef.current?.contentWindow?.postMessage(message, origin);
  }, [frameRef, origin]);

  const dismiss = useCallback(() => {
    if (alerting.current) send("clear");
    alerting.current = false;
    setCue(null);
    policy.current.interrupt();
  }, [send]);

  const stop = useCallback((message = "") => {
    dismiss();
    setStatus(message);
    setMode("off");
    setSignal("");
    resumeAt.current = 0;
    policy.current.resetView();
  }, [dismiss]);

  useEffect(() => {
    const frame = frameRef.current;
    const started = performance.now();
    function connect() {
      if (live.current) stop();
      live.current = null;
      setLesson(null);
      policy.current.resetView();
      dismiss();
      send("connect");
    }
    function receive(event) {
      const next = event.data;
      if (event.source !== frame.contentWindow || event.origin !== origin || !validLesson(next)) return;
      const old = live.current;
      lastHeartbeat.current = performance.now();
      if (next.passed || next.device === "节点离线" || (old && old.rev !== next.rev)) {
        stop();
      } else if (!next.ready || old?.activity !== next.activity || old?.device !== next.device) {
        dismiss();
      }
      live.current = next;
      setOffline(false);
      if (!old || Object.keys(next).some(k => next[k] !== old[k])) setLesson(next);
    }
    window.addEventListener("message", receive);
    frame.addEventListener("load", connect);
    const tick = setInterval(() => {
      const now = performance.now();
      if (live.current && now - lastHeartbeat.current > 4000) return connect();
      if (!live.current) {
        if (now - started > 6500) setOffline(true);
        send("connect");
      }
    }, 1000);
    return () => {
      clearInterval(tick);
      frame.removeEventListener("load", connect);
      window.removeEventListener("message", receive);
      if (alerting.current) send("clear");
    };
  }, [dismiss, frameRef, origin, send, stop]);

  const remind = useCallback((reason) => {
    const current = live.current;
    if (!current?.ready || document.hidden || alerting.current || performance.now() - lastHeartbeat.current > 3000) return;
    alerting.current = true;
    setOpen(false);
    setCue(reason);
    send("cue");
  }, [send]);

  const running = mode === "starting" || mode === "on";
  useEffect(() => {
    if (!running) return;
    const control = new AbortController();
    function fail(error) {
      if (control.signal.aborted) return;
      control.abort();
      stop(error.message || "摄像头暂不可用，可以继续答题。");
      setOpen(true);
    }
    function canObserve() {
      return live.current?.ready && !alerting.current && !document.hidden &&
        performance.now() - lastHeartbeat.current <= 3000;
    }
    function observe(sample) {
      if (control.signal.aborted) return;
      setSignal(sample);
      if (!canObserve()) {
        policy.current.interrupt();
        return;
      }
      if (policy.current.sample(sample, performance.now())) remind(sample);
    }
    import("./camera.js").catch(() => {
      throw new Error("本地摄像头组件加载失败，请刷新后重试。");
    }).then(({ startCamera }) => startCamera({
      signal: control.signal, onSample: observe, onError: fail, canObserve,
    })).then(() => {
      if (!control.signal.aborted) setMode("on");
    }).catch(fail);
    function leave() {
      control.abort();
      stop("页面已离开，摄像头已关闭。");
    }
    function visibility() { if (document.hidden) leave(); }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", leave);
    return () => {
      control.abort();
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", leave);
    };
  }, [running, remind, stop]);

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (event.type === "blur" || !panel.current?.contains(event.target)) setOpen(false); };
    const escape = event => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("blur", outside);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("blur", outside);
    };
  }, [open]);

  useEffect(() => {
    if (mode !== "paused" || !resumeAt.current) return;
    // Resume the reminder policy only while the classroom stays visible.
    const timer = setTimeout(() => {
      if (document.hidden || !live.current?.ready || performance.now() - lastHeartbeat.current > 3000) return stop();
      setMode("starting");
      setStatus("");
      resumeAt.current = 0;
    }, Math.max(0, resumeAt.current - performance.now()));
    const cancel = () => { if (document.hidden) stop(); };
    document.addEventListener("visibilitychange", cancel);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", cancel); };
  }, [mode, stop]);

  function snooze(reason) {
    dismiss();
    setSignal("");
    policy.current.resetView();
    const duration = SNOOZE[reason] || 0;
    resumeAt.current = duration ? performance.now() + duration : 0;
    setStatus(duration ? "摄像头已关闭，" + duration / 60000 + " 分钟后自动恢复。" : "摄像头已关闭，可随时恢复。");
    setMode("paused");
  }

  function enable() {
    dismiss();
    resumeAt.current = 0;
    setStatus("");
    setMode("starting");
  }

  const phase = lesson?.passed ? "完成复盘" : lesson?.actions ? "动手探究" : "选择任务";
  return <div className="inquiry-bar">
    <div className="inquiry-title">
      <BookOpenCheck aria-hidden="true" size={23} />
      <div>
        <h1>学生自主探究</h1>
        <p>{lesson ? lesson.device + " · " + (lesson.title || "正在准备课程") : offline ? "未连接，请启动河湾探究课堂后刷新页面" : "正在连接交互台…"}</p>
      </div>
    </div>
    <div className="inquiry-flow" aria-label="探究进度">
      {["选择任务", "动手探究", "完成复盘"].map((item, i) =>
        <span key={item} aria-current={phase === item ? "step" : undefined}><b>{i + 1}</b>{item}</span>
      )}
    </div>
    <div className="inquiry-tools">
      <button type="button" disabled={!lesson?.reviewable} onClick={() => send("review")}>
        <History size={16} />回看{lesson?.actions ? " · " + lesson.actions + " 步" : "过程"}
      </button>
      <div className="inquiry-focus" ref={panel}>
        <button type="button" className="inquiry-toggle" aria-expanded={open} aria-controls="inquiry-settings" onClick={() => setOpen(!open)}>
          {running ? <Camera size={16} /> : <EyeOff size={16} />}{labels[mode]}<ChevronDown size={14} />
        </button>
        {open && <section id="inquiry-settings" aria-label="专注提醒设置">
          <div className="inquiry-line"><strong>学习专注提醒</strong><button type="button" aria-label="关闭设置" onClick={() => setOpen(false)}><X size={16} /></button></div>
          <p>先正对摄像头 2 秒。连续 20 秒侧脸或离开画面，期间没有操作交互台，灯环会短暂亮黄，屏幕提示当前任务。</p>
          <p>画面仅在本机处理，不录制、不识别身份。低头记笔记也可能被误判，提醒不计入成绩。</p>
          <div className="inquiry-info" role="status">
            {status || (mode === "on" ? (!lesson?.ready ? "当前任务暂不提醒" : observations[signal] || "等待画面") :
              mode === "starting" ? "正在准备本地摄像头…" : "摄像头默认关闭")}
          </div>
          <div className="inquiry-line">
            {running ? <>
              {mode === "on" && <>
                <button type="button" onClick={() => snooze()}><CirclePause size={15} />暂停</button>
                <button type="button" onClick={() => snooze("notes")}>记笔记 5 分钟</button>
              </>}
              <button type="button" onClick={() => stop()}>关闭摄像头</button>
            </> : <>
              <button type="button" className="inquiry-toggle" disabled={!lesson?.ready} onClick={enable}>
                <Camera size={15} />{mode === "paused" ? "恢复提醒" : "开启摄像头"}
              </button>
              {mode === "paused" ? <button type="button" onClick={() => stop()}>结束提醒</button> :
                <button type="button" onClick={() => remind("preview")} disabled={!lesson?.ready || !!cue}><CirclePlay size={15} />预演提醒</button>}
            </>}
          </div>
          {mode === "off" && <small>预演仅测试屏幕和灯环，不调用摄像头。</small>}
          {!lesson?.ready && <small>请等当前任务可操作后再开启或预演。</small>}
        </section>}
      </div>
      {children}
    </div>
    {cue && <aside className="inquiry-cue" aria-label="课堂提醒">
      <Lightbulb size={22} aria-hidden="true" />
      <div role="status">
        <strong>{cue === "preview" ? "提醒预演 · 未开启摄像头" : cue === "missing" ? "暂时没看到你，回来时从这里继续" : "要不要回到当前任务？"}</strong>
        <p>{lesson?.task || lesson?.title}</p>
      </div>
      <div className="inquiry-line">
        <button type="button" onClick={dismiss}>继续探究</button>
        {cue !== "preview" && <>
          <button type="button" onClick={() => snooze("notes")}><NotebookPen size={14} />记笔记 · 暂停 5 分钟</button>
          <button type="button" onClick={() => snooze("mistake")}>误报 · 暂停 10 分钟</button>
        </>}
      </div>
    </aside>}
  </div>;
}
