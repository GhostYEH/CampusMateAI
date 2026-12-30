const patterns = /^[0-4]{16}$/;
export const devices = { firmware: "固件仿真", MQTT: "Wi-Fi 实物", USB: "USB 实物", offline: "等待连接" };

export function readDeskEvent(data, frame, after) {
  if (!data || data.type !== "hewan:desk-event" || data.id !== frame.id || data.rev !== frame.rev ||
    !Number.isSafeInteger(data.seq) || data.seq <= after || typeof data.device !== "string" ||
    !Object.hasOwn(devices, data.device) || typeof data.echo !== "string" ||
    (data.echo !== "" && (data.device !== "firmware" || !patterns.test(data.echo))) ||
    (data.level !== null && (!Number.isInteger(data.level) || data.level < 0 || data.level > 100)) ||
    !Number.isInteger(data.height) || data.height < 0 || data.height > 1000) return null;
  if (data.key !== undefined && (!frame.enabled || data.device === "offline" || !["P", "L", "R"].includes(data.key))) return null;
  return data;
}

// Relative ADC reading. The dead band keeps a slowly varying desk lamp from retriggering a warning.
export function dimLight(previous, level) {
  return level !== null && (previous ? level < 45 : level < 30);
}

export function lampPattern({ phase, ratio, cursor, count, alert, dim }) {
  if (alert) return "2222000022220000";
  const color = ({ paused: "2", rest: "3", done: "3", error: "4" })[phase] || "1";
  const ticks = Math.min(16, Math.max(0, Math.round((Number(ratio) || 0) * 16)));
  const lights = Array.from({ length: 16 }, (_, n) => n < ticks ? color : "0");
  if (ratio == null && count) {
    lights[Math.floor(cursor * 16 / count)] = color;
  } else if (phase === "focus" && ticks < 16) {
    lights[ticks] = "2";
  } else if ((phase === "paused" || phase === "rest") && !ticks) {
    lights[0] = color;
  }
  if (ratio != null && cursor > 0 && phase !== "history") lights[Math.floor(cursor * 16 / count)] = "2";
  if (dim) {
    lights[14] = "2";
    lights[15] = "2";
  }
  return lights.join("");
}

export function timerMenu({ active, running, rest, minutes, seconds, start, toggle, finish, skip, select }) {
  const phase = rest ? "rest" : active ? (running ? "focus" : "paused") : "ready";
  const ratio = phase === "ready" ? null : 1 - seconds / (minutes * 60);
  const title = rest ? (running ? "休息中" : "准备休息") : active ? (running ? "正在专注" : "已暂停") : "专注自习";
  const actions = phase === "ready" ? [
    { id: "start", label: "开始 " + minutes + " 分钟专注", run: start },
    ...[25, 45, 60].filter(n => n !== minutes).map(n => ({ id: "preset-" + n, label: "改为 " + n + " 分钟", run: () => select(n) })),
  ] : [
    { id: running ? "pause" : "resume", label: running ? "暂停计时" : rest ? "开始休息" : "继续专注", run: toggle },
    rest ? { id: "skip", label: "跳过休息", run: skip } : { id: "review", label: "打开复盘", run: finish },
  ];
  return { title, phase, ratio, actions };
}

export function personalTaskId(task) {
  const id = task?.sourceId;
  const personal = task?.kind === "personal" || (task?.kind === "personal_task" && task.source === "personal" && task.completable);
  return personal && !task.readOnly && !task.done && task.status !== "completed" && typeof id === "string" && id.length <= 128 && id ? id : null;
}

export function focusDraft(text, task) {
  return { goal: Array.from(String(text || "").trim()).slice(0, 500).join(""), relatedTaskId: personalTaskId(task) };
}
