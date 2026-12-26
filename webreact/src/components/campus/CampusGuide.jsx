import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { CaretRight, Compass, Minus, X } from "@phosphor-icons/react";
import { Icon } from "../Icon.jsx";
import { ACADEMY } from "../../features/campus/academyMap.js";
import "../../styles/campus-guide.css";

const preference = "campus.heyu.minimized";
const requests = {
  teaching: "查课程", library: "找课件", lab: "看学习模型", community: "逛校园社区",
  innovation: "问 AI", study: "去自习", profile: "个人空间",
};
const greetings = { dawn: "早上好", day: "你好", dusk: "傍晚好", night: "晚上好" };

function Portrait({ state, reducedMotion }) {
  const canvas = useRef(null);
  useEffect(() => {
    if (reducedMotion) return;
    const abort = new AbortController();
    const node = canvas.current;
    import("../../features/campus/heyuView.js").then(({ mountHeyu }) => {
      if (!abort.signal.aborted) return mountHeyu(node, state, abort.signal);
    }).catch(error => {
      if (!abort.signal.aborted) console.warn("河羽使用静态立绘", error);
    });
    return () => abort.abort();
  }, [reducedMotion, state]);
  return <span className="heyu-portrait" aria-hidden="true">
    {!reducedMotion && <canvas ref={canvas} className="heyu-live" />}
    <img src="/assets/campus/heyu/Heyu.svg" alt="" draggable="false" />
  </span>;
}

export default function CampusGuide({ go, trip, walking, focus, phase, reducedMotion, light, mapOpen }) {
  const root = useRef(null);
  const trigger = useRef(null);
  const animation = useRef({});
  const [expanded, setExpanded] = useState(false);
  const [listening, setListening] = useState(false);
  const [preview, setPreview] = useState(null);
  const [minimized, setMinimized] = useState(() => {
    try { return localStorage.getItem(preference) === "1"; } catch { return false; }
  });
  const place = expanded ? preview : focus;
  const flying = Boolean((trip || walking) && !expanded);
  const activity = flying ? "fly" : place ? "point" : expanded ? "greet" : listening ? "listen" : "idle";

  useLayoutEffect(() => {
    animation.current = {
      activity, light, focus: place?.id, left: place?.x < 0,
      speaking: expanded || Boolean(place || trip?.name),
    };
  }, [activity, expanded, light, place, trip]);

  function close() {
    setExpanded(false);
    setPreview(null);
  }
  function minimize(value) {
    close();
    setListening(false);
    setMinimized(value);
    try { localStorage.setItem(preference, value ? "1" : "0"); } catch { /* Session only. */ }
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  useEffect(() => {
    if (!expanded) return;
    const abort = new AbortController();
    document.addEventListener("pointerdown", event => {
      if (!root.current?.contains(event.target)) close();
    }, { signal: abort.signal });
    window.addEventListener("keydown", event => {
      if (event.code === "Escape") {
        close();
        trigger.current?.focus({ preventScroll: true });
      } else if (event.code === "KeyM" || /^(Key[WASD]|Arrow)/.test(event.code)) close();
    }, { signal: abort.signal });
    return () => abort.abort();
  }, [expanded]);

  return <aside ref={root} hidden={mapOpen} className="heyu-guide" data-state={activity}
    data-mini={minimized} data-open={expanded} aria-label="校园向导"
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) close(); }}>
    {minimized ? <button ref={trigger} className="heyu-restore" type="button" aria-label="唤回校园向导河羽"
      title="唤回河羽" onClick={() => minimize(false)}><Compass weight="duotone" size={23} /></button> : <>
      <button ref={trigger} className="heyu-trigger" type="button" aria-label="校园向导河羽" aria-expanded={expanded}
        aria-controls={expanded ? "heyu-directions" : undefined}
        onPointerEnter={() => setListening(true)} onPointerLeave={() => setListening(false)}
        onFocus={() => setListening(true)} onBlur={() => setListening(false)}
        onClick={() => { if (expanded) close(); else setExpanded(true); }}>
        <Portrait state={animation} reducedMotion={reducedMotion} />
        <span className="heyu-name">河羽带路<CaretRight size={11} weight="bold" /></span>
      </button>
      {!expanded && (trip?.name || place) && <span className="heyu-hint">
        {trip?.name ? `跟我去${trip.name}` : `${place.name} · ${place.action}`}
      </span>}
      {expanded && <div className="heyu-dialog" id="heyu-directions" role="group" aria-label="选择带路目的地">
        <header><strong>河羽</strong><span>校园向导</span>
          <button type="button" aria-label="收起向导" title="收起向导" onClick={() => minimize(true)}><Minus size={17} /></button>
          <button type="button" aria-label="关闭带路面板" onClick={() => { close(); trigger.current?.focus(); }}><X size={17} /></button>
        </header>
        <p>{preview ? `跟我来，我们去${preview.name}。` : `${greetings[phase] || "你好"}，想去哪儿？我带你去。`}</p>
        <div className="heyu-choices">
          {ACADEMY.map(p => <button key={p.id} type="button" data-guide={p.id}
            aria-label={`${requests[p.id]}，前往${p.name}`} onFocus={() => setPreview(p)} onBlur={() => setPreview(null)}
            onPointerEnter={() => setPreview(p)} onPointerLeave={() => setPreview(null)}
            onClick={() => { close(); go(p.door, p); trigger.current?.focus({ preventScroll: true }); }}>
            <Icon name={p.icon} size={18} weight="duotone" />{requests[p.id]}
          </button>)}
        </div>
      </div>}
    </>}
  </aside>;
}
