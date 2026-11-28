import React from "react";
import { ArrowLeft, ArrowRight, Compass, Flag, MapPin } from "lucide-react";
import {
  classroomWorldLocations,
  classroomWorldName,
  moveWorldAvatar,
  nearbyWorldLocation,
  worldPoint,
} from "../../features/magicclass/classroomWorldModel.js";
import ClassroomWorldScene from "./ClassroomWorldScene.jsx";
import "../../styles/magicclass-world.css";

const MOVEMENT = {
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

export default function ClassroomWorld({ theme, title, brief, scenes, progress, xp, active, onEnter, onExit }) {
  const locations = React.useMemo(() => classroomWorldLocations(scenes, theme), [scenes, theme]);
  const position = React.useRef({ x: 0, z: 0 });
  const direction = React.useRef(0);
  const destination = React.useRef(null);
  const lastNearby = React.useRef("");
  const [nearbyId, setNearbyId] = React.useState("");
  const [destinationId, setDestinationId] = React.useState("");
  const [graphicsUnavailable, setGraphicsUnavailable] = React.useState(false);
  const disableGraphics = React.useCallback(() => setGraphicsUnavailable(true), []);
  const enterButton = React.useRef(null);
  const destinationMenu = React.useRef(null);
  const previouslyActive = React.useRef(active);
  const nearby = locations.find(({ id }) => id === nearbyId && (!destinationId || id === destinationId));
  const completed = new Set(progress.filter((item) => item.visited).map((item) => item.id));
  const suggested = locations.find(({ id }) => !completed.has(id));

  const enter = React.useCallback(() => {
    const station = nearbyWorldLocation(position.current, locations, destination.current?.stationId);
    if (station) onEnter(station.id);
  }, [locations, onEnter]);

  function travel(station) {
    destination.current = { x: station.x, z: station.z, stationId: station.id };
    setDestinationId(station.id);
    if (graphicsUnavailable) {
      position.current = destination.current;
      setNearbyId(station.id);
    }
    if (destinationMenu.current) destinationMenu.current.open = false;
  }

  function walkTo(point) {
    destination.current = worldPoint(point.x, point.z);
    setDestinationId("");
  }

  React.useEffect(() => {
    if (active && !previouslyActive.current) enterButton.current?.focus({ preventScroll: true });
    previouslyActive.current = active;
    if (!active || graphicsUnavailable) return undefined;

    const pressed = new Set();
    let frame = 0;
    let last = 0;
    function tick(now) {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      const current = position.current;
      let target = destination.current;
      if (pressed.size) {
        let dx = 0;
        let dz = 0;
        for (const key of pressed) {
          dx += MOVEMENT[key][0];
          dz += MOVEMENT[key][1];
        }
        const length = Math.hypot(dx, dz) || 1;
        target = worldPoint(current.x + (dx * 0.94 + dz * 0.34) * dt * 8 / length,
          current.z + (dz * 0.94 - dx * 0.34) * dt * 8 / length);
      }
      if (target) {
        const next = moveWorldAvatar(current, target, dt * 8);
        if (Math.hypot(next.x - current.x, next.z - current.z) > 0.001) {
          direction.current = Math.atan2(next.x - current.x, next.z - current.z);
          position.current = next;
        }
        if (next === destination.current) destination.current = null;
      }
      const nextNearby = nearbyWorldLocation(position.current, locations)?.id || "";
      if (nextNearby !== lastNearby.current) {
        lastNearby.current = nextNearby;
        setNearbyId(nextNearby);
      }
      frame = window.requestAnimationFrame(tick);
    }
    function onKeyDown(event) {
      if (event.ctrlKey || event.altKey || event.metaKey || event.defaultPrevented ||
          event.target?.closest?.("input, textarea, select, [contenteditable=true]")) return;
      const key = event.key.toLowerCase();
      if (Object.hasOwn(MOVEMENT, key)) {
        event.preventDefault();
        pressed.add(key);
        destination.current = null;
        setDestinationId("");
      } else if (key === "e" && !event.repeat) {
        enter();
      }
    }
    const onKeyUp = (event) => pressed.delete(event.key.toLowerCase());
    const clearKeys = () => pressed.clear();
    frame = window.requestAnimationFrame(tick);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", clearKeys);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", clearKeys);
    };
  }, [active, enter, graphicsUnavailable, locations]);

  return <section className="classroom-world" aria-label="学习世界" aria-hidden={!active || undefined} inert={active ? undefined : ""} data-theme={theme}>
    {!graphicsUnavailable ? <WorldGraphicsBoundary onError={disableGraphics}>
      <ClassroomWorldScene
        theme={theme}
        locations={locations}
        active={active}
        position={position}
        direction={direction}
        completed={completed}
        nearbyId={nearbyId}
        onTravel={travel}
        onWalk={walkTo}
        onUnavailable={disableGraphics}
      />
    </WorldGraphicsBoundary> : null}
    <div className="classroom-world__top">
      <div className="classroom-world__brief">
        <span><Compass size={16} />{classroomWorldName(theme)}</span>
        <h1>{title}</h1>
        {brief ? <p>{brief}</p> : null}
      </div>
      <div className="classroom-world__tools">
        <span className="classroom-world__progress"><Flag size={15} />{completed.size}/{locations.length} 已完成 · {xp} XP</span>
        {onExit ? <button type="button" onClick={onExit}><ArrowLeft size={15} />返回编辑</button> : null}
      </div>
    </div>
    <div className="classroom-world__bottom">
      <details className="classroom-world__directory" ref={destinationMenu} open={graphicsUnavailable || undefined}>
        <summary><MapPin size={16} />地点</summary>
        <ul>{locations.map((station) => <li key={station.id}>
          <button type="button" onClick={() => travel(station)}>
            <small>{completed.has(station.id) ? "已完成" : station.label}</small>
            {station.title}
          </button>
        </li>)}</ul>
      </details>
      <div className="classroom-world__interaction" aria-live="polite">
        {nearby ? <button type="button" ref={enterButton} onClick={enter}>
          <MapPin size={16} />进入 {nearby.title}<ArrowRight size={16} />
        </button> : destinationId ? <span>正在前往 {locations.find(({ id }) => id === destinationId)?.title}</span>
          : suggested ? <button type="button" onClick={() => travel(suggested)}>
            <Compass size={16} />前往 {suggested.title}<ArrowRight size={16} />
          </button> : <span>全部地点已完成</span>}
      </div>
      <p className="classroom-world__controls">{graphicsUnavailable
        ? "从地点列表选择学习站。"
        : <>点击地面移动 <span>· WASD 或方向键 · 到达后按 E 进入</span></>}</p>
    </div>
  </section>;
}

class WorldGraphicsBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() { this.props.onError(); }

  render() { return this.state.failed ? null : this.props.children; }
}
