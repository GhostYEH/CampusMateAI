import { useEffect, useRef, useState } from "react";
import { LIMITS } from "./reminder.js";

const signals = {
  front: "可以观察", away: "面部朝向偏侧", missing: "暂未看到人", closed: "双眼闭合",
  phone: "低头，手边疑似有手机", raised: "举手中，暂不提醒", down: "低头中，暂不提醒",
  uncertain: "头部角度变化，暂不判断", unknown: "画面不确定，暂不判断",
  multiple: "画面中有多人，暂不判断", obscured: "人脸被遮挡或离镜头太远",
  unclear: "面部角度或清晰度不足", light: "请改善光线或检查镜头遮挡",
  frozen: "画面没有更新，已停止计时", slow: "设备处理较慢，已停止计时",
};
const eyes = { open: "睁眼", closed: "闭眼" };
const motions = { smile: "嘴角上扬", jaw: "张口", brow: "眉部下压", still: "平稳" };
const setup = {
  missing: "请坐到镜头前，让整张脸入镜",
  obscured: "请移开遮挡，或把镜头移近一些",
  unclear: "把摄像头放在屏幕上沿，正对脸部",
  down: "请先抬头看向镜头，保持 2 秒",
  multiple: "请等画面中只剩你一人再校准",
};

export function FocusIntro({ linked, phoneEnabled }) {
  return <>
    <p>正对镜头，睁眼保持 2 秒。没有作答或操作时，持续出现以下情况会收到{linked ? "屏幕提示，已接入的灯环也会亮黄灯" : "屏幕提示"}。</p>
    <dl className="inquiry-signs">
      <div><dt>双眼闭合</dt><dd>{LIMITS.closed / 1000} 秒</dd></div>
      {phoneEnabled && <div><dt>低头且手边有手机</dt><dd>{LIMITS.phone / 1000} 秒</dd></div>}
      <div><dt>侧脸或离开画面</dt><dd>{LIMITS.away / 1000} 秒</dd></div>
    </dl>
    <p>让脸和桌面上的手同时入镜。表情动作只在这里显示。单独低头、举手或多人入镜时，暂不提醒。</p>
  </>;
}

// A closed settings panel must never reveal the feed on its next open.
export function CameraPreview({ stream }) {
  const [open, setOpen] = useState(false);
  const preview = useRef(null);
  useEffect(() => {
    const video = preview.current;
    if (!open || !video) return;
    video.disableRemotePlayback = true;
    video.srcObject = stream;
    return () => { video.srcObject = null; };
  }, [open, stream]);
  return <details className="inquiry-position-check" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>本机取景预览</summary>
    {open && <>
      <video ref={preview} className="inquiry-viewfinder" aria-label="本机镜像预览"
        autoPlay muted playsInline disablePictureInPicture />
      <p>只让自己入镜，调整到能看清脸和桌面上的手。移动镜头后请重新校准。</p>
    </>}
  </details>;
}

const checks = {
  down: ["低头", "低头看书或写字", "请让脸保持在画面内，稍微抬高书本"],
  away: ["侧脸", "向左或向右转头", "请保持坐直，向一侧转头"],
  raised: ["举手", "把手举到眼睛上方", "请让手腕和脸同时入镜"],
  closed: ["闭眼", "轻轻闭上双眼", "请正对镜头，避开镜片反光"],
  phone: ["看手机", "低头看手里的手机", "请让脸、手和手机同时入镜，稍微抬高手机"],
};

function PositionCheck({ view: { check, eyesReady }, phoneEnabled, onCheck }) {
  const running = check?.status === "running";
  const action = check && checks[check.target];
  return <details className="inquiry-position-check" onToggle={event => {
    if (!event.currentTarget.open && check) onCheck(null);
  }}>
    <summary>机位自检</summary>
    <p>选一个动作，连续保持 2 秒。自检时暂停提醒。</p>
    <div className="inquiry-line">
      {running ? <button type="button" onClick={() => onCheck(null)}>停止自检</button> :
        Object.entries(checks).map(([key, [label]]) =>
          (key !== "phone" || phoneEnabled) && (key !== "closed" || eyesReady) &&
          <button type="button" key={key} onClick={() => onCheck(key)}>{label}</button>)}
    </div>
    {check && <p role="status">{running ? "请" + action[1] + "，还剩 " + check.remaining + " 秒" :
      check.status === "seen" ? "已连续识别「" + action[0] + "」2 秒，自检结束。" :
        "未连续识别「" + action[0] + "」。" + action[2] + "后再试。"}</p>}
  </details>;
}

export function FocusReading({ view, basic, phoneEnabled, onCheck }) {
  if (!view) return <div className="inquiry-info" role="status">等待画面…</div>;
  const { state, ready, progress, quiet, limit, elapsed } = view;
  const calibrate = basic ? "正对镜头保持 2 秒" : "正对镜头，睁眼保持 2 秒";
  const label = basic && state === "missing" ? "暂未看到人脸" :
    state === "down" && view.turned ? "侧脸低头，暂不提醒" : signals[state] || signals.unknown;
  const hint = !ready ? setup[state] || calibrate : view.check?.status === "running" ? "机位自检中，暂不提醒" :
    quiet ? "提醒间隔还剩 " + quiet + " 秒" :
    limit ? "持续 " + elapsed + " / " + limit + " 秒，操作后重新计时" :
      !basic && !view.eyesReady ? "请睁眼靠近镜头，暂不提醒闭眼" :
        !basic && phoneEnabled && view.handVisible === false ? "请让脸和手同时入镜，暂时无法确认手机" : "当前无需提醒";
  const hand = state === "raised" ? "举手" : view.phone ? "疑似有手机" :
    view.handVisible == null ? "待确认" : view.handVisible ? "可见" : "未看清";
  return <>
    <div className="inquiry-reading-card" data-timing={!!limit}>
      <div className="inquiry-line">
        <b role="status">{label}</b>
        <span>{!ready ? "校准 " + progress + "%" : basic ? "基础模式" : "已校准"}</span>
      </div>
      {(!ready || !!limit) && <progress aria-label={ready ? "持续时间" : "校准进度"}
        max={ready ? limit : 100} value={ready ? elapsed : progress} />}
      <small>{hint}</small>
    </div>
    {basic ? <p>此浏览器未能启用完整模型。基础模式仅观察侧脸和人脸离开，连续 20 秒后提醒。</p> :
      <dl className="inquiry-signs">
        <div><dt>双眼</dt><dd>{eyes[view.eyes] || "待确认"}</dd></div>
        <div><dt>表情动作</dt><dd>{motions[view.expression] || "待确认"}</dd></div>
        <div><dt>手部</dt><dd>{hand}</dd></div>
      </dl>}
    {!basic && ready && <PositionCheck view={view} phoneEnabled={phoneEnabled} onCheck={onCheck} />}
  </>;
}
