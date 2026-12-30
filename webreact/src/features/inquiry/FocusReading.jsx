import { LIMITS } from "./reminder.js";

const signals = {
  front: "可以观察", away: "面部朝向偏侧", missing: "暂未看到人", closed: "双眼闭合",
  phone: "低头且手边有手机", raised: "举手中，暂不提醒", down: "低头中，暂不提醒",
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

export function FocusIntro({ linked }) {
  return <>
    <p>正对镜头，睁眼保持 2 秒。没有作答或操作时，持续出现以下情况会收到{linked ? "屏幕提示，已接入的灯环也会亮黄灯" : "屏幕提示"}。</p>
    <dl className="inquiry-signs">
      <div><dt>双眼闭合</dt><dd>{LIMITS.closed / 1000} 秒</dd></div>
      <div><dt>低头且手边有手机</dt><dd>{LIMITS.phone / 1000} 秒</dd></div>
      <div><dt>侧脸或离开画面</dt><dd>{LIMITS.away / 1000} 秒</dd></div>
    </dl>
    <p>让脸和桌面上的手同时入镜。表情动作只在这里显示。单独低头、举手或多人入镜时，暂不提醒。</p>
  </>;
}

export function FocusReading({ view, basic }) {
  if (!view) return <div className="inquiry-info" role="status">等待画面…</div>;
  const { state, ready, progress, quiet, limit, elapsed } = view;
  const calibrate = basic ? "正对镜头保持 2 秒" : "正对镜头，睁眼保持 2 秒";
  const label = basic && state === "missing" ? "暂未看到人脸" :
    state === "down" && view.turned ? "侧脸低头，暂不提醒" : signals[state] || signals.unknown;
  const hint = !ready ? setup[state] || calibrate : quiet ? "提醒间隔还剩 " + quiet + " 秒" :
    limit ? "持续 " + elapsed + " / " + limit + " 秒，操作后重新计时" :
      !basic && !view.eyesReady ? "请睁眼靠近镜头，暂不提醒闭眼" :
        !basic && view.handVisible === false ? "请让脸和手同时入镜，暂时无法确认手机" : "当前无需提醒";
  const hand = state === "raised" ? "举手" : view.phone ? "手边有手机" :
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
  </>;
}
