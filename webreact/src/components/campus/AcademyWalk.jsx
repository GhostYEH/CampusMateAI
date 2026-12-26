import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowsOut, Crosshair, MapTrifold, PersonSimpleRun, X } from "@phosphor-icons/react";
import { Icon } from "../Icon.jsx";
import CampusGuide from "./CampusGuide.jsx";
import { ACADEMY, clamp, doorAt, LAKES, ROADS, SPAWN } from "../../features/campus/academyMap.js";
import { createMotion } from "../../features/campus/academyMotion.js";
import { useCampusClock } from "../../features/campus/campusClock.js";
import { GARDEN_QUALITY, preferredQuality, saveQuality } from "../../features/campus/gardenQuality.js";

const initialView = () => ({ yaw: 0, pitch: .552, zoom: 1, manual: false });
const directions = ["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
const pointList = points => points.map(point => point.join(",")).join(" ");

function Radar({ player, open, toggle, go, available, route }) {
  const map = useRef(null);
  function select(event) {
    if (!open) return toggle();
    const coords = new DOMPoint(event.clientX, event.clientY).matrixTransform(map.current.getScreenCTM().inverse());
    const target = [coords.x, coords.y];
    go(target, doorAt(target, 2.7));
  }

  return <div className={open ? "academy-radar expanded" : "academy-radar"}>
    <button type="button" className="academy-mini" aria-label={open ? "点击地图移动" : "展开校园地图"}
      aria-expanded={open} onClick={select}>
      <svg ref={map} viewBox="-28 -19 56 56" aria-hidden="true">
        <circle cx="0" cy="9" r="27" fill="#508571" />
        {LAKES.map(([x, z, rx, rz]) => <ellipse key={x} cx={x} cy={z} rx={rx} ry={rz} fill="#78cfd0" />)}
        {ROADS.map((road, i) => <polyline key={i} points={pointList(road)} stroke="#e2d5ae" fill="none" strokeWidth="1.2" />)}
        {ACADEMY.map(p => <circle key={p.id} cx={p.door[0]} cy={p.door[1]} r="1.46" stroke="#163e3f" strokeWidth=".4" fill="#ffdf91" />)}
        <polyline ref={route} stroke="#fff49d" strokeWidth=".55" fill="none" />
        <g ref={player} transform={`translate(${SPAWN.join(" ")})`}>
          <circle r="3.2" fill="#14353b" />
          <path fill="white" d="M0 -2.55L2 1.95 0 1 -2 1.95Z" />
        </g>
      </svg>
      <span>N</span>
    </button>
    <button type="button" className="academy-map-toggle" aria-label={open ? "关闭校园地图" : "校园地图"} onClick={toggle}>
      {open ? <X size={17} /> : <MapTrifold size={17} />} 校园地图 <kbd>M</kbd>
    </button>
    {open && <div className="academy-index">
      {ACADEMY.map(p => <button type="button" key={p.id} data-place={p.id} onClick={() => go(p.door, p)}>
        <Icon name={p.icon} size={20} />{p.name}<small>{available ? "前往" : "进入"}</small>
      </button>)}
    </div>}
  </div>;
}

function Joystick({ controls }) {
  const pointer = useRef(null);
  function move(event) {
    if (pointer.current !== event.pointerId) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.x) / rect.width - .5;
    const y = (event.clientY - rect.y) / rect.height - .5;
    const radius = Math.max(.32, Math.hypot(x, y));
    controls.current.stick = [x / radius, y / radius];
    event.currentTarget.firstElementChild.style.transform =
      `translate(${x / radius * rect.width * .32}px,${y / radius * rect.height * .32}px)`;
  }
  function reset(event) {
    if (pointer.current !== event.pointerId) return;
    pointer.current = null;
    controls.current.stick = [0, 0];
    event.currentTarget.firstElementChild.style.transform = "";
  }
  return <div className="academy-stick" aria-label="移动摇杆" role="group"
    onPointerDown={event => {
      if (pointer.current != null) return;
      pointer.current = event.pointerId;
      event.currentTarget.setPointerCapture(event.pointerId);
      controls.current.motion.stop();
      move(event);
    }}
    onPointerMove={move} onPointerUp={reset} onPointerCancel={reset} onLostPointerCapture={reset}>
    <span />
  </div>;
}

export default function AcademyWalk({ showLabels, onNavigate, reducedMotion, playerName }) {
  const { playing, phaseId } = useCampusClock();
  const canvas = useRef(null);
  const signs = useRef(null);
  const player = useRef(null);
  const route = useRef(null);
  const controls = useRef(null);
  if (!controls.current) controls.current = {
    motion: createMotion(), keys: new Set(), stick: [0, 0], view: initialView(), engine: null,
  };
  const [status, setStatus] = useState("loading");
  const [trip, setTrip] = useState(null);
  const [walking, setWalking] = useState(false);
  const [sprinting, setSprinting] = useState(false);
  const [guideFocus, setGuideFocus] = useState(null);
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [quality, setQuality] = useState(preferredQuality);
  const levels = Object.keys(GARDEN_QUALITY);
  const nextQuality = levels[(levels.indexOf(quality) + 1) % levels.length];
  const settings = useRef(null);
  useLayoutEffect(() => {
    settings.current = { onNavigate, reducedMotion, playing, open, running, quality };
  }, [onNavigate, reducedMotion, playing, open, running, quality]);

  function toggle() {
    setGuideFocus(null);
    controls.current.motion.stop();
    controls.current.keys.clear();
    controls.current.stick = [0, 0];
    setOpen(value => !value);
  }

  function go(point, place) {
    setGuideFocus(null);
    if (status === "failed" && place) return onNavigate(place.route);
    controls.current.view.manual = false;
    controls.current.motion.go(point, place);
    setOpen(false);
  }

  useEffect(() => {
    const c = controls.current;
    const { keys, motion } = c;
    const abort = new AbortController();
    const node = canvas.current;
    let frame = 0;
    let last;
    let command;
    let drag;
    let lastTrip;
    let previousUpdate = 0;
    let paused = false;
    let nodeHeight = node.clientHeight || window.innerHeight;
    let lastTransform = "";
    let lastPoints = "";
    let lastWalking = "";
    let lastSprint = false;
    let lastEntering = null;

    const sizeObserver = new ResizeObserver(() => {
      nodeHeight = node.clientHeight || window.innerHeight;
    });
    sizeObserver.observe(node);

    function reset() {
      keys.clear();
      c.stick = [0, 0];
      drag = null;
      motion.stop();
    }
    function schedule() {
      if (!abort.signal.aborted && !frame && c.engine && !document.hidden) {
        frame = requestAnimationFrame(tick);
      }
    }
    function onVisibilityChange() {
      if (document.hidden) {
        reset();
        if (frame) {
          cancelAnimationFrame(frame);
          frame = 0;
        }
        last = undefined;
      } else {
        last = undefined;
        schedule();
      }
    }
    function keyDown(event) {
      if (event.target.closest("input, textarea, select, [contenteditable]") || event.ctrlKey || event.altKey || event.metaKey) return;
      if (window.scrollY > nodeHeight / 2) return;
      if (event.code === "Escape") {
        reset();
        setOpen(false);
      } else if (event.code === "KeyM" && !event.repeat) toggle();
      else if (settings.current.open) return;
      else if (directions.includes(event.code) || event.key === "Shift") {
        event.preventDefault();
        keys.add(event.code);
      } else if (event.code === "Space" && !event.target.closest("button")) {
        event.preventDefault();
        c.view = initialView();
      }
    }
    function issue(x, y) {
      const result = c.engine?.pick(x, y);
      if (result) {
        c.view.manual = false;
        motion.go(result.point, result.place);
      }
    }
    function start(event) {
      if (drag || ![0, 2].includes(event.button)) return;
      if (settings.current.open) { setOpen(false); return; }
      node.setPointerCapture(event.pointerId);
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, ...c.view, right: event.button === 2 };
      if (drag.right) {
        issue(drag.x, drag.y);
        command = performance.now();
      }
    }
    function move(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 6) return;
      drag.moved = true;
      if (drag.right) {
        drag.x = event.clientX;
        drag.y = event.clientY;
      } else {
        c.view.manual = true;
        c.view.yaw = drag.yaw - dx * .006;
        c.view.pitch = clamp(drag.pitch - dy * .004, .48, 1.28);
      }
    }
    function end(event) {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.right && !drag.moved && Math.hypot(...c.stick) <= .08) issue(event.clientX, event.clientY);
      drag = null;
    }
    function cancel(event) {
      if (drag && event.pointerId === drag.id) drag = null;
    }
    function zoom(event) {
      if (event.ctrlKey || event.altKey || event.shiftKey || window.scrollY > 5) return;
      if (event.deltaY > 0 && c.view.zoom >= 1.65) return;
      event.preventDefault();
      c.view.zoom = clamp(c.view.zoom * Math.exp(event.deltaY * .001), .55, 1.65);
    }
    const listen = (target, name, fn, options) => target.addEventListener(name, fn, { signal: abort.signal, ...options });
    listen(window, "keydown", keyDown);
    listen(window, "keyup", event => keys.delete(event.code));
    listen(window, "blur", reset);
    listen(document, "visibilitychange", onVisibilityChange);
    listen(node, "pointerdown", start);
    listen(node, "pointermove", move);
    listen(node, "pointerup", end);
    listen(node, "pointercancel", cancel);
    listen(node, "lostpointercapture", cancel);
    listen(node, "contextmenu", event => event.preventDefault());
    listen(node, "wheel", zoom, { passive: false });

    const held = (a, b) => Number(keys.has(a) || keys.has(b));
    function tick(now) {
      frame = 0;
      if (abort.signal.aborted || document.hidden) return;
      const dt = Math.min(.13, (now - (last ?? now)) / 1000);
      last = now;
      if (window.scrollY >= nodeHeight * .95) {
        if (!paused) {
          paused = true;
          reset();
        }
        frame = requestAnimationFrame(tick);
        return;
      }
      paused = false;
      if (drag?.right && drag.moved && now - command > 140 && !motion.entering) {
        command = now;
        issue(drag.x, drag.y);
      }
      const keyX = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
      const keyZ = held("KeyS", "ArrowDown") - held("KeyW", "ArrowUp");
      const input = keyX || keyZ ? [keyX, keyZ] : c.stick;
      const sprint = settings.current.running || held("ShiftLeft", "ShiftRight");
      const movement = motion.step(dt, input, c.view.yaw, sprint);
      // Bring the facade into view on the way to the southern and side
      // buildings. Dragging the camera immediately takes back control.
      if (motion.destination && !c.view.manual && c.view.pitch < 1) {
        const diff = motion.destination.angle - c.view.yaw;
        const turn = Math.atan2(Math.sin(diff), Math.cos(diff));
        c.view.yaw += settings.current.reducedMotion ? turn : clamp(turn, -dt * 1.65, dt * 1.65);
      }
      if (movement.arrived) {
        settings.current.onNavigate(movement.arrived.route);
        return;
      }
      const idleInterval = settings.current.reducedMotion || settings.current.quality === "light" ? 60 : 32;
      if (!previousUpdate || movement.moving || drag || settings.current.playing || now - previousUpdate >= idleInterval || motion.entering) {
        const [x, z] = motion.position;
        const facing = Math.round((180 - motion.direction * 180 / Math.PI) * 10) / 10;
        const nextTransform = `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${facing})`;
        if (nextTransform !== lastTransform) {
          player.current.setAttribute("transform", nextTransform);
          lastTransform = nextTransform;
        }
        const nextPoints = motion.route.length ? pointList([motion.position, ...motion.route]) : "";
        if (nextPoints !== lastPoints) {
          route.current.setAttribute("points", nextPoints);
          lastPoints = nextPoints;
        }
        const walkingStr = String(movement.moving);
        if (walkingStr !== lastWalking) {
          node.dataset.walking = walkingStr;
          setWalking(movement.moving);
          lastWalking = walkingStr;
        }
        const sprintingNow = Boolean(sprint && movement.moving);
        if (sprintingNow !== lastSprint) {
          setSprinting(sprintingNow);
          lastSprint = sprintingNow;
        }
        const enteringId = motion.entering?.id || "";
        if (enteringId !== lastEntering) {
          node.dataset.entering = enteringId;
          lastEntering = enteringId;
        }
        const current = motion.entering || motion.destination || (motion.route.length ? true : null);
        if (current !== lastTrip) {
          setTrip(current);
          lastTrip = current;
        }
        c.engine.draw(Math.min((now - previousUpdate) / 1000, .15), motion, movement, c.view, settings.current, dt);
        previousUpdate = now;
      }
      frame = requestAnimationFrame(tick);
    }
    function failed(error) {
      if (abort.signal.aborted) return;
      console.error("校园场景加载失败", error);
      setStatus("failed");
      setOpen(true);
      abort.abort();
    }
    listen(node, "webglcontextlost", failed);
    import("../../features/campus/gardenView.js").then(async ({ createGardenView }) => {
      if (abort.signal.aborted) return;
      c.engine = await createGardenView(node, signs.current, abort.signal, settings.current.quality);
      if (abort.signal.aborted) return;
      tick(performance.now());
      setStatus("ready");
    }).catch(failed);
    return () => {
      abort.abort();
      sizeObserver.disconnect();
      cancelAnimationFrame(frame);
      c.engine = null;
    };
  }, []);

  return <div className="academy-viewport" data-status={status}>
    <canvas className="academy-world" ref={canvas} aria-label="可行走的三维校园" />
    {status !== "ready" && <p className="academy-loading" role="status">
      {status === "loading" ? "正在进入校园…" : "三维场景不可用，请通过校园地图进入板块"}
    </p>}
    {status !== "loading" && <CampusGuide go={go} trip={trip} walking={walking} sprinting={sprinting} focus={showLabels && !trip ? guideFocus : null}
      mapOpen={open} reducedMotion={reducedMotion} light={quality === "light"} phase={phaseId} />}
    <div className="academy-signs" ref={signs} hidden={!showLabels || status !== "ready" || open}>
      {ACADEMY.map(p => <button type="button" key={p.id} className="academy-label" data-place={p.id}
        onPointerEnter={() => setGuideFocus(p)} onPointerLeave={() => setGuideFocus(null)}
        onFocus={() => setGuideFocus(p)} onBlur={() => setGuideFocus(null)}
        title={p.action} onClick={() => go(p.door, p)}
        onContextMenu={event => { event.preventDefault(); go(p.door, p); }}>
        <Icon name={p.icon} size={18} weight="duotone" />{p.name}
      </button>)}
    </div>
    <Radar player={player} open={open} toggle={toggle} go={go} route={route} available={status !== "failed"} />
    {status === "ready" && !open && <>
      <Joystick controls={controls} />
      <button type="button" className="academy-sprint" aria-pressed={running} aria-label="疾跑"
        onClick={() => setRunning(!running)}><PersonSimpleRun size={29} /></button>
      <div className="academy-zoom">
        <button type="button" className="academy-quality" title={`切换至${GARDEN_QUALITY[nextQuality]}画质`}
          aria-label={`当前画质${GARDEN_QUALITY[quality]}，切换至${GARDEN_QUALITY[nextQuality]}`}
          onClick={() => { setQuality(nextQuality); saveQuality(nextQuality); }}>
          {GARDEN_QUALITY[quality]}
        </button>
        <button type="button" aria-label="定位角色" title="定位角色" onClick={() => { controls.current.view = initialView(); }}>
          <Crosshair size={21} />
        </button>
        <button type="button" aria-label="切换俯视" title="切换俯视" onClick={() => {
          const c = controls.current;
          c.view = c.view.pitch > 1 ? initialView() : { yaw: 0, pitch: 1.25, zoom: 1.65 };
        }}><ArrowsOut size={20} /></button>
      </div>
      {trip && <button className="academy-trip" type="button" onClick={() => controls.current.motion.stop()} aria-label="取消移动">
        {trip.name ? "前往" + trip.name : "移动中"}<X size={15} />
      </button>}
      <div className="academy-instructions">
        <span>{playerName || "同学"}</span> 右键移动 · 点楼进入 · 拖动视角 · 滚轮缩放
      </div>
    </>}
  </div>;
}
