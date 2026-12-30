import { useEffect, useRef, useState } from "react";
import { ChevronDown, CircleDot, Download, RotateCcw, RotateCw, SunMedium, Unplug } from "lucide-react";
import { classroomService } from "../hewan/entry.js";
import { devices, dimLight, lampPattern } from "./desk.mjs";
import DeskLink from "./DeskLink.jsx";
import "./desk.css";

const simulate = import.meta.env.VITE_STUDY_DESK === "simulate";
const lampNames = ["灭", "青", "黄", "绿", "红"];

function exportTrace(trace) {
  const data = { version: 1, legend: lampNames, events: trace };
  const link = document.createElement("a");
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  link.href = url;
  link.download = "学习旋钮-本次联调.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Console({ actions, phase, ratio, detail, disabled, cue, onActivity, onDial, context, physical }) {
  const service = physical && classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, window.location);
  const [linked, setLinked] = useState(Boolean(simulate && service));
  const [connection, setConnection] = useState(null);
  const [virtualLight, setVirtualLight] = useState(75);
  const [dim, setDim] = useState(false);
  const [hidden, setHidden] = useState(document.hidden);
  const [busy, setBusy] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [selection, setSelection] = useState(null);
  const [inputCount, setInputCount] = useState(0);
  const [retry, setRetry] = useState(0);
  const [failure, setFailure] = useState("");
  const pending = useRef(false);
  const pin = useRef(null);
  const trace = useRef([]);
  const identity = JSON.stringify([phase, context, actions.map(action => action.id)]);
  const cursor = selection?.identity === identity ? selection.index : 0;
  const action = actions[cursor];
  const device = linked ? connection?.device || "offline" : "web";
  const level = linked ? connection?.level ?? null : virtualLight;
  const enabled = !!action && !disabled && !hidden && !busy;
  const readback = connection?.echo || "";
  const leds = lampPattern({
    phase, ratio: action?.ratio ?? ratio, cursor, count: actions.length, alert: cue, dim,
  });
  const verified = device === "firmware" && readback === leds;

  useEffect(() => {
    const change = () => setHidden(document.hidden);
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);
  useEffect(() => { setDim(previous => dimLight(previous, level)); }, [level]);

  // Deliberately exclude labels, topics, account data, camera signals and task IDs.
  function log(event) {
    trace.current.push({ at: Date.now(), ...event });
    if (trace.current.length > 256) trace.current.shift();
  }
  useEffect(() => {
    log({ device, leds, readback, level });
  }, [device, leds, level, readback]);

  function updateStatus(next) {
    setConnection(old => old?.device === next?.device && old?.echo === next?.echo && old?.level === next?.level ? old : next);
  }
  async function input(key, via) {
    if (!enabled || pending.current || document.hidden) return;
    setInputCount(count => count + 1);
    log({ device: via, key, cursor });
    setFailure("");
    onActivity?.();
    if (cue) {
      setEpoch(value => value + 1);
      return;
    }
    onDial?.(via, key);
    if (key !== "P") {
      const delta = key === "R" ? 1 : -1;
      setSelection(old => {
        const prior = old?.identity === identity ? old.index : 0;
        return { identity, index: (prior + delta + actions.length) % actions.length };
      });
      return;
    }
    pending.current = true;
    setBusy(true);
    try {
      await action.run();
    } catch {
      setFailure("操作未完成，请检查页面状态后重试。");
    } finally {
      pending.current = false;
      setBusy(false);
      setEpoch(value => value + 1);
    }
  }
  function turn(key) {
    if (linked) pin.current?.(key);
    else void input(key, "web");
  }
  const buttonsEnabled = enabled && (!linked || device === "firmware");
  const state = !linked ? "网页模拟" : verified ? "固件仿真 · 回读一致" :
    device === "firmware" ? "固件仿真 · 等待回读" : devices[device];
  return <div className="desk-console" data-device={device} data-verified={verified}>
    <div className="desk-main">
      <div className="desk-ring" data-leds={leds} role="img" aria-label={"灯环预览，亮起 " + leds.replaceAll("0", "").length + " 颗"}>
        {Array.from(leds, (n, index) => <i key={index} data-color={n} style={{ transform: "rotate(" + index * 22.5 + "deg)" }} />)}
        <span>{actions.length ? (cursor + 1) + " / " + actions.length : "—"}</span>
      </div>
      <div className="desk-command">
        <small>{state} · 输入 {inputCount} 次</small>
        <strong aria-live="polite">{cue ? "转动或按下，回到当前任务" : disabled ? "请先完成当前操作" : busy ? "正在处理…" : action?.label || "暂无可选操作"}</strong>
        <small>{action?.detail || detail}</small>
      </div>
      <div className="desk-keys" role="group" aria-label="学习旋钮操作">
        {[["L", "逆时针", RotateCcw], ["P", "按下旋钮", CircleDot], ["R", "顺时针", RotateCw]].map(([key, name, Icon]) =>
          <button key={key} type="button" data-desk-key={key} aria-label={name} title={name}
            disabled={!buttonsEnabled || (key !== "P" && actions.length < 2 && !cue)} onClick={() => turn(key)}>
            <Icon size={17} />{key === "P" && "按下"}
          </button>)}
      </div>
    </div>
    <div className="desk-source">
      {!linked && <label><SunMedium size={16} />模拟光照<input aria-label="模拟光照" type="range" min="0" max="100"
        value={virtualLight} onChange={event => setVirtualLight(Number(event.target.value))} /><output>{virtualLight}%</output></label>}
      {linked && <DeskLink key={retry} src={service + "/desk.html"} revision={JSON.stringify([identity, epoch, !!cue])}
        enabled={enabled} cursor={cursor} leds={leds} onStatus={updateStatus} onInput={input} pin={pin} />}
      <div className="desk-options">
        {service && <button type="button" onClick={() => { setLinked(!linked); setConnection(null); setDim(false); }}>
          <Unplug size={14} />{linked ? "切回网页模拟" : "连接固件或实物"}</button>}
        {linked && device === "offline" && <button type="button" onClick={() => { setConnection(null); setRetry(n => n + 1); }}>重新连接</button>}
        <button type="button" onClick={() => exportTrace(trace.current)} title="仅含当前面板最近 256 条设备记录"><Download size={14} />导出联调记录</button>
      </div>
    </div>
    {linked && <small>{device === "offline" ? "等待设备握手。离线期间可切回网页模拟。" :
      (level === null ? "暂无光照读数" : "相对光照 " + level + "%") + (device === "firmware" ?
        " · 旋钮经仿真引脚输入，色条来自固件。" : " · 请操作实体旋钮，灯色为下发预览。")}</small>}
    {dim && <div className="desk-warning" role="status">桌面光照偏低，试试调整台灯或窗帘。读数仅供相对比较。</div>}
    {failure && <div className="desk-warning" role="alert">{failure}</div>}
  </div>;
}

export default function StudyDesk({ title, summary, children, initialOpen = simulate, physical = true, ...props }) {
  const [open, setOpen] = useState(initialOpen);
  return <section className="study-desk" aria-label="学习旋钮" data-phase={props.phase}>
    <div className="desk-header">
      <button className="desk-toggle" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        <CircleDot size={18} /><b>学习旋钮</b><span>{title}{summary && " · " + summary}</span><ChevronDown size={16} />
      </button>
      {children}
    </div>
    {open && <Console {...props} physical={physical} />}
  </section>;
}
