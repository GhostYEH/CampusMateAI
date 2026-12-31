import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BookOpenCheck, Camera, ChevronDown, CirclePause, CirclePlay, EyeOff, History, Lightbulb, NotebookPen, X } from "lucide-react";
import { createReminder, SNOOZE, validLesson } from "./reminder.js";
import { CameraPreview, FocusIntro, FocusReading } from "./FocusReading.jsx";
import "./inquiry.css";

const labels = {
  off: "专注提醒", starting: "正在开启", calibrating: "等待校准", on: "提醒已开启", paused: "提醒已暂停",
};
const prompts = {
  preview: "提醒预演 · 未开启摄像头",
  missing: "暂时没看到你，回来时从这里继续",
  closed: "眼睛闭了一会儿，需要休息一下吗？",
  phone: "如果暂时用不到手机，先放下它继续学习吧。",
  away: "要不要回到当前任务？",
};

const steps = ["自主选课", "动手练习", "回看思路"];

// Use only the visible task. No answer key, student ID or remote tutor is needed.
function studyHint({ task, passed }) {
  if (passed) return "打开回看，挑出让你改变想法的一步。换一个条件，你还会用同样的方法吗？";
  if (task.includes("中点编号")) return "黄灯标出这轮的中点。先比较目标编号和中点，再想想哪一段肯定不含目标。如果两者相等呢？";
  if (task.includes("中位数")) return "把每组数据从小到大排列，重复的数也要保留。看排在中间的数，若正中间有两个数，就取它们的平均值。";
  if (task.includes("六次计时")) return "回想每次按下和松开的时刻。只凭这六次记录，哪些结论还有待复测？";
  if (task.includes("先预测")) return "先选你认为最可能的结果。再逐次改变一个条件，用观察到的变化检验预测。";
  if (task.includes("可以提交")) return "提交前先回想最没有把握的一步。可以点「回看」核对当时的选择，再决定是否修改。";
  return "试着用自己的话说一遍题目。找出一个已知条件，看看它能帮你排除哪个选项。";
}

export function ClassroomBar({ frameRef, src, children, selfStudy = false, activity = null, onEvidence, readingTask = "", collapsed = false, onCueChange, dialActivity = 0 }) {
  const origin = src ? new URL(src, location.href).origin : "";
  const [lesson, setLesson] = useState(null);
  const [offline, setOffline] = useState(false);
  const [bindingStatus, setBindingStatus] = useState("");
  const [open, setOpen] = useState(null);
  const [mode, setMode] = useState("off");
  const [status, setStatus] = useState("");
  const [view, setView] = useState(null);
  const [camera, setCamera] = useState(null);
  const [deviceId, setDeviceId] = useState("");
  const [phoneEnabled, setPhoneEnabled] = useState(true);
  // The running camera reads this per frame. Changing only the phone
  // preference must not restart the stream or discard calibration.
  const checkPhone = useRef(true);
  const id = useId();
  const settingsId = activity ? id + "-settings" : "inquiry-settings";
  const guideId = activity ? id + "-guide" : "inquiry-guide";
  const interruptedAt = useRef(0);
  const [cue, setCue] = useState(null);
  const panel = useRef(null);
  const guide = useRef(null);
  const policy = useRef(null);
  if (!policy.current) policy.current = createReminder();
  const live = useRef(null);
  const lastHeartbeat = useRef(0);
  const alerting = useRef(false);
  const resumeAt = useRef(0);

  const send = useCallback((type) => {
    const message = { type: "hewan:" + type, rev: live.current?.rev };
    if (type === "cue") message.activity = live.current.activity;
    frameRef?.current?.contentWindow?.postMessage(message, origin);
  }, [frameRef, origin]);

  const dismiss = useCallback(() => {
    if (alerting.current) send("clear");
    alerting.current = false;
    setCue(null);
    interruptedAt.current = performance.now();
    policy.current.interrupt();
    setView(null);
  }, [send]);

  const checkPosition = useCallback(target => {
    // Discard an in-flight frame captured before the requested action.
    interruptedAt.current = performance.now();
    policy.current.checkPosition(target, interruptedAt.current);
    setView(policy.current.view());
  }, []);

  useEffect(() => {
    if (open !== "focus" && policy.current.view()?.check) checkPosition(null);
  }, [open, checkPosition]);

  useEffect(() => {
    if (dialActivity) dismiss();
  }, [dialActivity, dismiss]);
  useEffect(() => {
    onCueChange?.(!!cue);
    return () => onCueChange?.(false);
  }, [cue, onCueChange]);

  const stop = useCallback((message = "") => {
    dismiss();
    setStatus(message);
    setMode("off");
    setCamera(null);
    setDeviceId("");
    resumeAt.current = 0;
    policy.current.resetView();
  }, [dismiss]);

  useEffect(() => {
    // Inputs outside the frame include live votes, discussion and local study.
    const active = event => {
      if (!panel.current?.contains(event.target) && !event.target?.closest?.("[data-desk-key], .inquiry-cue")) dismiss();
    };
    document.addEventListener("pointerdown", active);
    document.addEventListener("keydown", active);
    document.addEventListener("input", active);
    return () => {
      document.removeEventListener("pointerdown", active);
      document.removeEventListener("keydown", active);
      document.removeEventListener("input", active);
    };
  }, [dismiss]);

  useEffect(() => {
    if (readingTask) {
      // A self-paced step runs in this page. It has no device or frame heartbeat.
      const step = { ready: true, task: readingTask };
      live.current = step;
      setLesson(step);
      lastHeartbeat.current = Infinity;
      dismiss();
      return;
    }
    const frame = frameRef.current;
    const started = performance.now();
    const bindingId = activity ? crypto.randomUUID() : null;
    let sent = false, credited = false;
    function connect() {
      sent = credited = false;
      setBindingStatus("");
      setOpen(null);
      if (live.current) stop();
      live.current = null;
      setLesson(null);
      policy.current.resetView();
      dismiss();
      send("connect");
    }
    function receive(event) {
      const next = event.data;
      if (event.source !== frame.contentWindow || event.origin !== origin) return;
      if (bindingId && next?.type === "hewan:activity-error" && next.bindingId === bindingId) {
        setBindingStatus("设备暂不支持这项任务，可用网页选项继续。");
        return;
      }
      if (!validLesson(next)) return;
      if (bindingId && !sent) {
        sent = true;
        frame.contentWindow.postMessage({ type: "hewan:load-activity", bindingId, activity }, origin);
      } else if (bindingId && !credited) {
        if (next.bindingId === bindingId) {
          setBindingStatus("");
          if (next.passed && next.summary?.passed === true) {
            credited = true;
            onEvidence?.({ title: next.title, revision: next.rev, summary: next.summary });
          }
        } else {
          setBindingStatus(previous => previous || "正在等待本课的练习，其他题目的结果不会计入本课。");
        }
      }
      const old = live.current;
      if (old?.rev !== next.rev || old?.activity !== next.activity || (!next.ready && !next.passed)) {
        setOpen(current => current === "guide" ? null : current);
      }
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
      if (live.current && now - lastHeartbeat.current > 4000) {
        setOffline(true);
        return connect();
      }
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
  }, [activity, dismiss, frameRef, onEvidence, origin, readingTask, send, stop]);

  const remind = useCallback((reason) => {
    const current = live.current;
    if (!current?.ready || document.hidden || alerting.current || performance.now() - lastHeartbeat.current > 3000) return;
    alerting.current = true;
    setOpen(null);
    setCue(reason);
    send("cue");
  }, [send]);

  // A collapsed lab keeps its course binding but releases the camera.
  useEffect(() => {
    if (collapsed) { stop(); setOpen(null); }
  }, [collapsed, stop]);
  const observing = mode === "calibrating" || mode === "on";
  const running = !collapsed && (mode === "starting" || observing);
  useEffect(() => {
    if (!running) return;
    const control = new AbortController();
    function fail(error) {
      if (control.signal.aborted) return;
      control.abort();
      stop(error.message || "摄像头暂不可用，可以继续答题。");
      setOpen("focus");
    }
    function canObserve() {
      return live.current?.ready && !guide.current && !alerting.current && !document.hidden &&
        performance.now() - lastHeartbeat.current <= 3000;
    }
    async function ready({ basic, current, stream }) {
      if (control.signal.aborted) return;
      setCamera({ basic, current, stream });
      setMode("calibrating");
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const inputs = devices.filter(d => d.kind === "videoinput" && d.deviceId);
        if (inputs.length > 1 && !control.signal.aborted) setCamera({ basic, current, stream, inputs });
      } catch {
        // Browsers may allow the active stream without listing other cameras.
      }
    }
    function observe(sample, capturedAt) {
      if (control.signal.aborted || capturedAt <= interruptedAt.current) return;
      if (!canObserve()) {
        policy.current.interrupt();
        setView(null);
        return;
      }
      const wasReady = policy.current.view()?.ready;
      const triggered = policy.current.sample(sample, capturedAt);
      const next = policy.current.view();
      if (!wasReady && next.ready) setMode("on");
      setView(next);
      if (triggered) remind(next.state);
    }
    import("./camera.js").catch(() => {
      throw new Error("本地摄像头组件加载失败，请刷新后重试。");
    }).then(({ startCamera }) => startCamera({
      signal: control.signal, deviceId, onReady: ready, onSample: observe, onError: fail, canObserve,
      checkPhone: () => checkPhone.current,
    })).catch(fail);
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
  }, [running, deviceId, remind, stop]);

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (event.type === "blur" || !panel.current?.contains(event.target)) setOpen(null); };
    const escape = event => { if (event.key === "Escape") setOpen(null); };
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
    setCamera(null);
    policy.current.resetView();
    const duration = SNOOZE[reason] || 0;
    resumeAt.current = duration ? performance.now() + duration : 0;
    setStatus(duration ? "摄像头已关闭，" + duration / 60000 + " 分钟后自动恢复。" : "摄像头已关闭，可随时恢复。");
    setMode("paused");
  }

  function enable(nextDevice = deviceId) {
    dismiss();
    policy.current.resetView();
    setDeviceId(nextDevice);
    setCamera(null);
    resumeAt.current = 0;
    setStatus("");
    setMode("starting");
  }

  const phase = lesson?.passed ? 2 : lesson?.actions ? 1 : 0;
  const disconnected = offline || lesson?.device === "节点离线";
  const statusText = offline ? "设备服务未连接，可继续网页练习" :
    disconnected ? "设备离线，仍可点击网页选项练习" :
    lesson ? (lesson.device ? lesson.device + " · " : "") + (lesson.title || "正在准备课程") : "正在连接交互台…";
  function review() {
    setOpen(null);
    send("review");
  }
  return <div className={readingTask ? "inquiry-bar inquiry-reading" : "inquiry-bar"}>
    {!readingTask && <div className="inquiry-title">
      <BookOpenCheck aria-hidden="true" size={23} />
      <div>
        <h1>{activity ? "本课互动练习" : selfStudy ? "在线自学课堂" : "河湾学苑 · 同步课堂"}</h1>
        <div className="hewan-classroom-status" role="status"
          data-state={disconnected || bindingStatus ? "offline" : lesson ? "online" : "connecting"}>
          <span>{(!disconnected && bindingStatus) || statusText}</span>
        </div>
      </div>
    </div>}
    {!readingTask && !activity && <div className="inquiry-flow" aria-label="探究进度">
      {steps.map((item, i) =>
        <span key={item} aria-current={phase === i ? "step" : undefined}><b>{i + 1}</b>{item}</span>
      )}
    </div>}
    <div className="inquiry-tools" ref={panel}>
      {selfStudy && <button type="button" disabled={!!cue || !(lesson?.ready || lesson?.passed)}
        aria-expanded={open === "guide"} aria-controls={guideId} onClick={() => {
          dismiss();
          setOpen(open === "guide" ? null : "guide");
        }}><Lightbulb size={16} />自学提示</button>}
      {!readingTask && <button type="button" disabled={!lesson?.reviewable} onClick={review}>
        <History size={16} />回看{lesson?.actions ? " · " + lesson.actions + " 步" : "过程"}
      </button>}
      {open === "guide" && lesson && <section id={guideId} className="inquiry-popover" ref={guide} aria-label="自学提示">
        <div className="inquiry-line">
          <strong>{lesson.passed ? "练习已通过，回想一下" : "先想一想"}</strong>
          <button type="button" aria-label="关闭提示" onClick={() => setOpen(null)}><X size={16} /></button>
        </div>
        <div className="inquiry-info">{lesson.passed ? lesson.title : lesson.task}</div>
        <p>{studyHint(lesson)}</p>
        {readingTask ? <small>完成这一步后，可以继续下一项练习。随时可在下方导出学习报告。</small> :
          lesson.reviewable && (lesson.passed || lesson.actions > 0)
          ? <button type="button" onClick={review}>回看我的步骤</button>
          : <small>在「课程」里选想学的内容，转动旋钮选择，按下确认。想用自己的数据练习，可以点「按键测时出题」。</small>}
      </section>}
      <div className="inquiry-focus">
        <button type="button" className="inquiry-toggle" aria-expanded={open === "focus"} aria-controls={settingsId} onClick={() => setOpen(open === "focus" ? null : "focus")}>
          {running ? <Camera size={16} /> : <EyeOff size={16} />}{labels[mode]}<ChevronDown size={14} />
        </button>
        {open === "focus" && <section id={settingsId} className="inquiry-popover inquiry-settings" aria-label="专注提醒设置">
          <div className="inquiry-line"><strong>学习专注提醒</strong><button type="button" aria-label="关闭设置" onClick={() => setOpen(null)}><X size={16} /></button></div>
          {mode === "off" && <FocusIntro linked={!readingTask || !!onCueChange} phoneEnabled={phoneEnabled} />}
          {observing && lesson?.ready && !cue ? <>
            <FocusReading view={view} basic={camera?.basic} phoneEnabled={phoneEnabled} onCheck={checkPosition} />
            {camera?.stream && <CameraPreview stream={camera.stream} />}
            <div className="inquiry-line inquiry-camera">
              {camera?.inputs && <select aria-label="选择摄像头" value={camera.current || deviceId}
                onChange={event => enable(event.target.value)}>
                {camera.inputs.map((device, index) => <option key={device.deviceId} value={device.deviceId}>
                  {device.label || "摄像头 " + (index + 1)}
                </option>)}
              </select>}
              <button type="button" onClick={() => {
                dismiss();
                policy.current.resetView();
                setMode("calibrating");
              }}>重新校准</button>
            </div>
          </> : <div className="inquiry-info" role="status">
            {status || (mode === "starting" ? "正在准备摄像头和本地模型…" :
              observing ? "当前任务暂不提醒" : "摄像头默认关闭")}
          </div>}
          {!camera?.basic && (mode === "off" || observing) && <label className="inquiry-phone-option">
            <input type="checkbox" checked={phoneEnabled} aria-label="手机提醒" onChange={event => {
              checkPhone.current = event.target.checked;
              setPhoneEnabled(event.target.checked);
              dismiss();
            }} />
            <span>手机提醒<small>使用计算器或手机查资料时，可单独关闭这项提醒。</small></span>
          </label>}
          <div className="inquiry-line">
            {running ? <>
              {observing && <>
                <button type="button" onClick={() => snooze()}><CirclePause size={15} />暂停</button>
                <button type="button" onClick={() => snooze("notes")}>记笔记 5 分钟</button>
              </>}
              <button type="button" onClick={() => stop()}>关闭摄像头</button>
            </> : <>
              <button type="button" className="inquiry-toggle" disabled={!lesson?.ready || !!cue} onClick={() => enable()}>
                <Camera size={15} />{mode === "paused" ? "恢复提醒" : "开启摄像头"}
              </button>
              {mode === "paused" ? <button type="button" onClick={() => stop()}>结束提醒</button> :
                <button type="button" onClick={() => remind("preview")} disabled={!lesson?.ready || !!cue}><CirclePlay size={15} />预演提醒</button>}
            </>}
          </div>
          <small>画面仅在本机处理，不录制、不上传、不识别身份。提醒可能误判，不计入成绩。</small>
          {mode === "off" && <small>预演仅测试{readingTask && !onCueChange ? "屏幕提示" : "屏幕和灯环"}，不调用摄像头。</small>}
          {!lesson?.ready && <small>请等当前任务可操作后再开启或预演。</small>}
        </section>}
      </div>
      {children}
    </div>
    {cue && <aside className="inquiry-cue" aria-label="课堂提醒">
      <Lightbulb size={22} aria-hidden="true" />
      <div role="status">
        <strong>{prompts[cue]}</strong>
        <p>{lesson?.task || lesson?.title}</p>
      </div>
      <div className="inquiry-line">
        <button type="button" onClick={dismiss}>{readingTask ? "继续学习" : "继续探究"}</button>
        {cue !== "preview" && <>
          <button type="button" onClick={() => snooze("notes")}><NotebookPen size={14} />记笔记 · 暂停 5 分钟</button>
          <button type="button" onClick={() => snooze("mistake")}>误报 · 暂停 10 分钟</button>
        </>}
      </div>
    </aside>}
  </div>;
}
