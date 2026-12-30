import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowsIn, ArrowsOut, Compass, MoonStars, Sun, SunDim, SunHorizon } from "@phosphor-icons/react";
import { Icon } from "../Icon.jsx";
import { useApp } from "../../app/AppContext.jsx";
import { preloadRoute } from "../../app/routePreload.js";
import { ACADEMY } from "../../features/campus/academyMap.js";
import { useGuideEnabled } from "./useGuideEnabled.js";
import { isCurrentStation } from "../../features/campus/rooms/rooms.js";
import { preloadCampusRoom } from "../../features/campus/rooms/roomPreload.js";
import { CAMPUS_CLOCK_PHASES, selectCampusPhase, useRunningCampusClock } from "../../features/campus/campusClock.js";

const phaseIcons = { dawn: SunHorizon, day: Sun, dusk: SunDim, night: MoonStars };

function RoomTime({ phase }) {
  const current = CAMPUS_CLOCK_PHASES.findIndex(item => item.id === phase);
  const next = CAMPUS_CLOCK_PHASES[(current + 1) % CAMPUS_CLOCK_PHASES.length];
  const PhaseIcon = phaseIcons[phase];
  return <button className="room-daylight" type="button" title={`切换校园时间至${next.label}`}
    aria-label={`当前${CAMPUS_CLOCK_PHASES[current].label}，切换校园时间至${next.label}`}
    onClick={() => selectCampusPhase(next.id)}>
    <PhaseIcon size={19} weight="duotone" />{CAMPUS_CLOCK_PHASES[current].label}
  </button>;
}

function RoomGuide({ room, pending, unread, portrait }) {
  const show = useGuideEnabled();
  const details = useRef(null);
  useEffect(() => {
    if (!show) return;
    const close = event => {
      if (details.current && !details.current.contains(event.target)) details.current.open = false;
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [show]);
  if (!show) return null;
  return <details className="room-guide" ref={details} onKeyDown={event => {
    if (event.key === "Escape" && details.current.open) {
      event.stopPropagation();
      details.current.open = false;
      details.current.querySelector("summary").focus();
    }
  }}>
    <summary aria-label="河羽带路" title="河羽带路">
      <span className="room-guide-portrait" ref={portrait} aria-hidden="true">
        <Compass size={22} weight="duotone" />
        <img src="/assets/campus/heyu/Heyu.svg" alt="" draggable="false" />
      </span>
      <span className="room-guide-label">河羽带路</span>
    </summary>
    <div className="room-guide-card">
      <strong>{room.name}</strong>
      <p>点路标可以前往对应地点。想自己走，就点一下地面，用方向键靠近后按 E。</p>
      <div>
        <Link to="/tasks">待办{pending > 0 ? ` · ${pending}` : ""}</Link>
        <Link to="/notifications">通知{unread > 0 ? ` · ${unread}` : ""}</Link>
        <Link to="/home">校园地图</Link>
      </div>
    </div>
  </details>;
}

function RoomStage({ room, mode, changeMode, canvas, phase, reduced, openDesk }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { pendingCount, unreadCount } = useApp();
  const [status, setStatus] = useState("loading");
  const [near, setNear] = useState(-1);
  const labels = useRef(null);
  const surface = useRef(null);
  const latest = useRef(null);
  const view = useRef(null);
  const anchor = useRef(null);
  const setPortrait = useCallback(node => {
    anchor.current = node;
    view.current?.guide.attach(node);
  }, []);
  const exploring = mode === "explore";
  const building = ACADEMY.find(item => item.id === room.building);
  const selected = near === -1 ? null : room.stations[near];

  useLayoutEffect(() => {
    latest.current = {
      pathname, state: { id: room.id, phase, reduced, enabled: mode !== "desk" },
      activate(index) {
        const { to } = room.stations[index];
        if (isCurrentStation(pathname, to)) openDesk();
        else navigate(to);
      },
    };
  });

  useEffect(() => {
    const node = surface.current;
    const controller = new AbortController();
    const { signal } = controller;
    const fail = () => {
      if (signal.aborted) return;
      setStatus("fallback");
      controller.abort();
      canvas.current = null;
      view.current = null;
    };
    preloadCampusRoom().then(async ({ createRoomView }) => {
      if (signal.aborted) return;
      const engine = await createRoomView(node, labels.current, signal, {
        activate: index => latest.current.activate(index), approach: setNear, fail,
        ready(element) {
          canvas.current = element;
          setStatus("ready");
        },
      }, latest.current.pathname, latest.current.state.id);
      if (signal.aborted) return;
      view.current = engine;
      engine.guide.attach(anchor.current);
      engine.setState(latest.current.state);
    }).catch(fail);
    return () => {
      controller.abort();
      canvas.current = null;
      view.current = null;
    };
  }, [canvas]);

  useLayoutEffect(() => {
    view.current?.reset();
  }, [pathname]);

  useLayoutEffect(() => {
    setNear(-1);
    canvas.current?.setAttribute("aria-label", `在${room.name}走动，方向键或 WASD 移动，靠近后按 E 互动`);
  }, [canvas, room.id, room.name, status]);

  useLayoutEffect(() => {
    view.current?.setState(latest.current.state);
  }, [room.id, phase, reduced, mode]);

  return <section className="room-stage" aria-label={`${building.name} · ${room.name}`} hidden={mode === "desk"}
    data-status={status} style={{ "--campus-map": `url("/assets/campus/map/${phase}.webp")` }}>
    <div className="room-surface" ref={surface} />
    <div className="room-vignette" />
    <div className="room-topline">
      <Link to="/home" className="room-exit" onFocus={() => preloadRoute("/home")} onPointerEnter={() => preloadRoute("/home")}>
        <Icon name="PhArrowLeft" size={17} />返回校园
      </Link>
      <RoomTime phase={phase} />
    </div>
    <div className="room-building" key={room.id}>
      <span><i />{building.name}<i /></span>
      <strong>{room.name}</strong>
    </div>
    <nav className="room-stations" aria-label="场景互动" ref={labels}>
      {room.stations.map(({ to, label, icon }, i) => {
        const active = isCurrentStation(pathname, to);
        const count = to === "/tasks" ? pendingCount : to === "/notifications" ? unreadCount : 0;
        return <Link key={i} to={to} className="room-pin" data-near={near === i || undefined}
          aria-current={active ? "page" : undefined} title={active ? "展开工作区" : label}
          onPointerEnter={() => { preloadRoute(to); view.current?.guide.preview(i); }}
          onFocus={() => { preloadRoute(to); view.current?.guide.preview(i); }}
          onPointerLeave={() => view.current?.guide.preview(-1)}
          onBlur={() => view.current?.guide.preview(-1)}
          onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            // Pointer travel mirrors clicking the exhibit. Native keyboard
            // activation, the fallback map and reduced motion stay instant.
            if (event.detail && !reduced && view.current) {
              canvas.current?.focus({ preventScroll: true });
              view.current.choose(i);
            } else {
              view.current?.reset();
              latest.current.activate(i);
            }
          }}>
          <Icon name={icon} weight="duotone" size={18} />{label}
          {count > 0 && <sup>{count > 99 ? "99+" : count}</sup>}
        </Link>;
      })}
    </nav>
    <RoomGuide key={pathname} portrait={setPortrait} room={room} pending={pendingCount} unread={unreadCount} />
    <footer className="room-instructions">
      <span role="status">
        {status === "loading" ? "正在进入房间…" : status === "fallback" ? "地图模式 · 点击路标前往"
          : selected ? <button type="button" onClick={() => latest.current.activate(near)}><kbd>E</kbd> {selected.label}</button>
            : <><Compass size={18} /><span className="room-key-guide">WASD 或</span>点地面移动，点路标前往</>}
      </span>
      <button type="button" className="room-expand" onClick={() => changeMode(exploring ? "split" : "explore")}>
        {exploring ? <ArrowsIn size={17} /> : <ArrowsOut size={17} />}{exploring ? "打开工作区" : "全景探索"}
      </button>
    </footer>
  </section>;
}

export default function CampusRoom({ room, reduced, children }) {
  const { phaseId } = useRunningCampusClock();
  const { pathname } = useLocation();
  const [mode, setMode] = useState("split");
  const canvas = useRef(null);
  const desk = useRef(null);
  const position = useRef(0);
  const restore = useRef(0);

  useLayoutEffect(() => {
    cancelAnimationFrame(restore.current);
    position.current = 0;
    setMode("split");
    window.scrollTo(0, 0);
    return () => cancelAnimationFrame(restore.current);
  }, [pathname]);

  const changeMode = useCallback(next => {
    cancelAnimationFrame(restore.current);
    if (next === "explore" || (next === "desk" && mode === "split")) position.current = window.scrollY;
    setMode(next);
    restore.current = requestAnimationFrame(() => {
      if (next === "explore") {
        window.scrollTo(0, 0);
        canvas.current?.focus({ preventScroll: true });
      } else {
        desk.current?.focus({ preventScroll: true });
        window.scrollTo(0, next === "desk" ? 0 : position.current);
      }
    });
  }, [mode]);

  useEffect(() => {
    if (mode === "split") return undefined;
    function escape(event) {
      if (event.key !== "Escape" || event.defaultPrevented || event.target.closest?.('input,textarea,select,[contenteditable="true"],[role="dialog"]')) return;
      if (!document.querySelector('[aria-modal="true"]')) changeMode("split");
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [mode, changeMode]);

  const expanded = mode === "desk";
  return <div className="campus-room" data-room={room.id} data-phase={phaseId} data-mode={mode}
    data-reduced={reduced || undefined} style={{ "--room-accent": room.accent, "--room-cloth": room.cloth,
      "--room-atlas": `url("/assets/campus/map/${phaseId}-mini.webp")` }}>
    <RoomStage room={room} canvas={canvas} mode={mode} changeMode={changeMode} phase={phaseId}
      reduced={reduced} openDesk={() => changeMode("desk")} />
    <div className="room-workspace" ref={desk} tabIndex={-1} hidden={mode === "explore"}>
      <div className="room-ribbon">
        <span><Icon name={room.icon} size={19} weight="duotone" />{room.name}</span>
        <button type="button" className="room-focus" onClick={() => changeMode(expanded ? "split" : "desk")}>
          {expanded ? <ArrowsIn size={17} /> : <ArrowsOut size={17} />}{expanded ? "回到场景" : "展开工作区"}
        </button>
      </div>
      {children}
      <div className="room-blotter" aria-hidden="true" />
    </div>
  </div>;
}
