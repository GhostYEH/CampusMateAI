import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, BookOpenText, CaretRight, Compass, Confetti, Feather, MagnifyingGlass, Minus, MoonStars, ShootingStar, SunHorizon, X } from "@phosphor-icons/react";
import { Icon } from "../Icon.jsx";
import { navItems } from "../FloatingNav/navItems.js";
import { preloadRoute } from "../../app/routePreload.js";
import { ACADEMY } from "../../features/campus/academyMap.js";
import { CAMPUS_BUILDINGS, findCampusBuilding } from "../../features/campus/campusModel.js";
import { hoverCampusBuilding, useCampusSelection, selectCampusBuilding } from "../../features/campus/campusSelection.js";
import HeyuPortrait from "./HeyuPortrait.jsx";
import { useGuideReactions } from "./GuideReactions.jsx";
import "../../styles/campus-guide.css";

const requests = {
  teaching: "课堂世界", library: "找课件", lab: "看学习模型", community: "逛校园社区",
  innovation: "问 AI", study: "去自习", profile: "个人空间",
};
const greetings = { dawn: "早上好", day: "你好", dusk: "傍晚好", night: "晚上好" };
const gestures = [
  ["Read", "翻书", BookOpenText], ["Inspect", "找线索", MagnifyingGlass],
  ["Ring", "摇铃", Bell], ["Cheer", "欢呼", Confetti],
  ["Stretch", "伸懒腰", SunHorizon], ["Stargaze", "看星星", ShootingStar],
  ["Dash", "疾飞", Feather], ["Drowse", "打瞌睡", MoonStars],
];
// The map is already home. Notifications and the account stay in the corner.
const directLinks = [
  ...navItems.filter(({ key }) => !["home", "notifications", "profile"].includes(key))
    .map(({ key, label, icon }) => ({ path: "/" + key, label, icon })),
  { path: "/agent/final-review", label: "期末复习", icon: "PhBookOpenText" },
  { path: "/agent/course-research", label: "课程研究", icon: "PhMagnifyingGlass" },
  { path: "/agent/notice-workflow", label: "通知事务", icon: "PhBell" },
];
const linkCues = {
  "/classroom": { motion: "Greet" },
  "/counselor": { motion: "Stargaze" },
  "/agent/final-review": { motion: "Read" },
  "/agent/course-research": { motion: "Inspect" },
  "/agent/notice-workflow": { motion: "Ring" },
};
const mapCue = { motion: "Inspect", text: "点地图上的金色菱形，就能出发。" };
const footerCue = { motion: "Greet" };

export function SandboxGuide({ phase, reducedMotion }) {
  const { hoveredId, selectedId } = useCampusSelection();
  return <div className="academy-viewport heyu-sandbox">
    <CampusGuide tour selectedId={selectedId} go={(_, place) => selectCampusBuilding(place.id)}
      focus={findCampusBuilding(hoveredId || selectedId)} reducedMotion={reducedMotion} phase={phase} />
  </div>;
}

export default function CampusGuide({ go, trip, walking, sprinting, focus, phase, reducedMotion, light, mapOpen, tour, selectedId }) {
  const { cue, react, footer, day, preferences, showGuide, onNavigate } = useGuideReactions();
  const root = useRef(null);
  const trigger = useRef(null);
  const animation = useRef({});
  const [panel, setPanel] = useState(null);
  const [listening, setListening] = useState(false);
  const [preview, setPreview] = useState(null);
  const [replay, setReplay] = useState(null);
  const [unavailable, setUnavailable] = useState(false);
  const minimized = !preferences.showGuide;
  const expanded = Boolean(panel);
  const still = reducedMotion || unavailable;
  const showMoves = panel === "moves" && !still;
  const today = panel === "today";
  const direct = panel === "direct";
  const places = tour ? CAMPUS_BUILDINGS : ACADEMY;
  const place = panel === "places" ? places.find(p => p.id === preview) : expanded ? null : focus;
  const flying = !expanded && (trip || walking);
  const pending = day.tasks.count;

  useEffect(() => {
    if (trip?.route) preloadRoute(trip.route);
  }, [trip]);

  function currentReaction() {
    if (footer) return footerCue;
    if (mapOpen) return mapCue;
    if (today) return day.stops.find(s => s.id === preview) ?? day.stops[0];
    if (direct) return linkCues[preview];
    if (expanded) return showMoves ? replay : null;
    return flying ? null : cue;
  }
  const reaction = currentReaction();
  const activity = reaction ? "react" : flying ? (sprinting ? "dash" : "fly")
    : place ? "point" : expanded ? "greet" : listening ? "listen" : "idle";
  const hint = reaction?.text || (trip?.name ? `跟我去${trip.name}${trip.guideLabel ? " · " + trip.guideLabel : ""}`
    : place && `${place.name} · ${place.action}`);
  const welcome = day.name ? `${greetings[phase]}，${day.name}` : greetings[phase];
  const intro = place ? `跟我来，我们去${place.name}。`
    : tour ? "选个地点，我带你看沙盘。" : `${welcome}！想去哪儿？`;

  useLayoutEffect(() => {
    animation.current = {
      activity, phase, light, cue: reaction, focus: !reaction && place?.id, left: (place?.x ?? place?.position?.[0]) < 0,
      speaking: !reaction && (expanded || Boolean(place || trip?.name)),
    };
  }, [activity, phase, expanded, light, place, trip, reaction]);

  const selectPanel = useCallback((next) => {
    if (tour) hoverCampusBuilding(null);
    setPanel(next);
    setPreview(null);
    setReplay(null);
  }, [tour]);
  const close = useCallback(() => selectPanel(null), [selectPanel]);
  function minimize(value) {
    close();
    setListening(false);
    showGuide(!value);
    requestAnimationFrame(() => trigger.current?.focus({ preventScroll: true }));
  }
  function visit(destination) {
    close();
    trigger.current?.focus({ preventScroll: true });
    if (tour && today) onNavigate(destination.route);
    else go(destination.door, destination);
  }
  function previewEvents(id) {
    function highlight(value) {
      setPreview(value);
      if (tour && panel === "places") hoverCampusBuilding(value);
      if (value && direct) preloadRoute(value);
    }
    return {
      onFocus: () => highlight(id), onBlur: () => highlight(null),
      onPointerEnter: () => highlight(id), onPointerLeave: () => highlight(null),
    };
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
  }, [expanded, close]);

  const portrait = <HeyuPortrait state={animation} reducedMotion={still} onError={setUnavailable} />;
  if (footer) return minimized ? null : createPortal(portrait, footer);
  return <aside ref={root} className="heyu-guide" data-state={activity} data-motion={reaction?.motion}
    data-skin={preferences.theme} data-panel={panel} data-map={Boolean(mapOpen)} data-moves={showMoves} inert={mapOpen ? "" : undefined}
    data-mini={minimized} data-open={expanded} aria-label="校园向导"
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(); }}>
    {minimized ? <button ref={trigger} className="heyu-restore" type="button" aria-label="唤回校园向导河羽"
      title="唤回河羽" onClick={() => minimize(false)}><Compass weight="duotone" size={23} /></button> : <>
      <button ref={trigger} className="heyu-trigger" type="button" aria-label="校园向导河羽" aria-expanded={expanded}
        aria-controls={expanded ? "heyu-directions" : undefined}
        onPointerEnter={() => setListening(true)} onPointerLeave={() => setListening(false)}
        onFocus={() => setListening(true)} onBlur={() => setListening(false)}
        onClick={() => { react(null); selectPanel(expanded ? null : "places"); }}>
        {portrait}
        <span className="heyu-name">{tour ? "河羽导览" : "河羽带路"}<CaretRight size={11} weight="bold" /></span>
      </button>
      {!expanded && hint && <span className="heyu-hint">{hint}</span>}
      {expanded && <div className="heyu-dialog" id="heyu-directions" role="group" aria-label="河羽校园向导">
        <header><strong>河羽</strong>
          <div className="heyu-tabs">
            <button type="button" aria-pressed={!showMoves && !today && !direct} onClick={() => selectPanel("places")}>{tour ? "导览" : "带路"}</button>
            <button type="button" aria-pressed={direct} onClick={() => selectPanel("direct")}>直达</button>
            <button type="button" aria-pressed={today} data-remind={day.tasks.urgent} onClick={() => selectPanel("today")}>今日</button>
            {!still && <button type="button" aria-pressed={showMoves} onClick={() => selectPanel("moves")}>动作</button>}
          </div>
          <button type="button" aria-label="收起向导" title="收起向导" onClick={() => minimize(true)}><Minus size={17} /></button>
          <button type="button" aria-label="关闭带路面板" onClick={() => { close(); trigger.current?.focus(); }}><X size={17} /></button>
        </header>
        {direct ? <nav className="heyu-choices heyu-direct" aria-label="校园直达">
          {directLinks.map(entry => <button key={entry.path} type="button" {...previewEvents(entry.path)}
            onClick={() => { close(); onNavigate(entry.path); }}>
            <Icon name={entry.icon} size={18} weight="duotone" />{entry.label}
          </button>)}
        </nav> : today ? <>
          <p>{tour ? "选择一项，直接打开详情。" : pending > 0 ? `还有 ${pending} 项待办，先去哪儿？` : "选一项，我带你过去。"}</p>
          <div className="heyu-today">
            {day.stops.map(stop => <button type="button" key={stop.id} data-today={stop.id}
              data-urgent={stop.urgent} {...previewEvents(stop.id)}
              title={`${stop.title} · ${stop.detail}`} onClick={() => visit(stop.place)}>
              <Icon name={stop.icon} size={19} weight="duotone" />
              <span><strong>{stop.title}</strong><small>{stop.detail}</small></span>
              <em>{tour ? stop.label : stop.place.name}</em>
              <CaretRight size={12} weight="bold" />
            </button>)}
          </div>
        </> : showMoves ? <>
          <p>选个动作，我来做给你看！</p>
          <div className="heyu-choices heyu-moves">
            {gestures.map(([motion, label, Glyph]) => <button key={motion} type="button"
              data-perform={motion} data-active={replay?.motion === motion} onClick={() => setReplay({ motion })}>
              <Glyph size={18} weight="duotone" />{label}
            </button>)}
          </div>
        </> : <>
          <p title={intro}>{intro}</p>
          <div className={tour ? "heyu-choices heyu-buildings" : "heyu-choices"}>
            {places.map(p => <button key={p.id} type="button" data-guide={p.id}
              aria-pressed={tour ? selectedId === p.id : undefined} data-hovered={tour ? preview === p.id : undefined}
              aria-label={tour ? `查看${p.name}` : `${requests[p.id]}，前往${p.name}`} {...previewEvents(p.id)}
              onClick={() => visit(p)}>
              <Icon name={p.icon} size={18} weight="duotone" />{tour ? p.name : requests[p.id]}
            </button>)}
          </div>
        </>}
      </div>}
    </>}
  </aside>;
}
