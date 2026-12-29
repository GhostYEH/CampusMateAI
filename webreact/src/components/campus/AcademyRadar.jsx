import { memo, useId, useLayoutEffect, useRef, useState } from "react";
import { MapTrifold, NavigationArrow, X } from "@phosphor-icons/react";
import { ACADEMY, canStand, distance, doorAt, LAKES, ROADS, SPAWN, walkingRoute } from "../../features/campus/academyMap.js";
import { Icon } from "../Icon.jsx";

// Match the orthographic ground plane in scripts/render-campus-map.py. North is -Z.
const LEFT = -28, TOP = -17, WIDTH = 56, HEIGHT = 50;
const bounds = { x: LEFT, y: TOP, width: WIDTH, height: HEIGHT };
const viewBox = [LEFT, TOP, WIDTH, HEIGHT].join(" ");

// The raised roofs project north of the ground-level collision boxes. Trace their
// silhouettes in map metres so a click on a tower also selects its entrance.
const roofs = {
  teaching: "-10,-8.8 -5,-8.8 -5,-11.4 5,-11.4 5,-8.8 10,-8.8 10,-6.6 -10,-6.6",
  library: "-23,-10 -12.5,-14.5 -9,-4.5 -20.5,-1",
  lab: "9,-8 10,-12 14,-10.5 17,-11.5 20,-10 21,-7.5 23,-6.5 23,-2.2 14,-4 13.5,-6",
  community: "-26,4 -21,3 -17.3,6 -20,16.5 -26,15",
  innovation: "18,5.3 24,3.8 26.5,13.8 20.5,15.3",
  study: "-16.5,27 -12.5,18.7 -8,19.6 -4,23 -7.5,31.4",
  profile: "4,25 7,21.5 13.5,18.5 16.6,26.7 7,30",
};

const GardenPlan = memo(function GardenPlan({ id, art }) {
  return <g id={id}>
    {/* Keep the paths and entrances readable even if the artwork cannot load. */}
    <rect {...bounds} fill="#88b675" />
    {ROADS.map((road, i) => <polyline key={i} points={road.join(" ")} fill="none"
      stroke="#fff1ce" strokeLinejoin="round" strokeWidth={i ? 2.6 : 4} />)}
    {LAKES.map(([x, z, rx, rz]) => <ellipse key={x} cx={x} cy={z} rx={rx} ry={rz}
      fill="#3698a7" stroke="#f7e5ae" strokeWidth=".45" />)}
    {ACADEMY.map(p => <polygon key={p.id} points={roofs[p.id]} fill="#22636a" stroke="#ffebbc" strokeWidth=".3" />)}
    <image {...bounds} href={`${art}-mini.webp`} />
  </g>;
});

function MapDialog({ id, art, toggle, go, trip, available, getPosition }) {
  const dialog = useRef(null);
  const [preview, setPreview] = useState(null);
  useLayoutEffect(() => {
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, []);

  function select(event) {
    if (!available) return;
    const matrix = event.currentTarget.getScreenCTM();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const point = [x, y];
    const place = doorAt(point, 2.7);
    if (place || canStand(point)) go(point, place);
  }

  // Opening the dialog pauses movement. Preview the same obstacle-aware route
  // as the walk without replacing a journey the user may want to resume.
  function inspect(place) {
    if (!available || preview?.place === place) return;
    const path = walkingRoute(getPosition(), place.door);
    const metres = path.slice(1).reduce((sum, point, i) => sum + distance(path[i], point), 0);
    setPreview(path.length ? { place, points: path.join(" "), metres: Math.round(metres) } : null);
  }

  function target(place) {
    return {
      onPointerEnter: event => { if (event.pointerType === "mouse") inspect(place); },
      onPointerLeave: () => setPreview(null),
      onClick: event => { event.stopPropagation(); go(place.door, place); },
    };
  }

  return <dialog ref={dialog} className="academy-map-dialog" aria-label="校园地图"
    onCancel={toggle} onClick={event => { if (event.target === event.currentTarget) toggle(); }}>
    <div className="academy-map-panel">
      <header>
        <MapTrifold size={22} weight="duotone" />
        <strong>校园地图</strong>
        {available && <span><NavigationArrow size={16} weight="fill" />当前位置</span>}
        <button type="button" aria-label="关闭校园地图" onClick={toggle}><X size={20} /></button>
      </header>
      <div className="academy-map-sheet">
        <svg viewBox={viewBox} aria-hidden="true" onClick={select} cursor={available ? "crosshair" : "default"}>
          <use href={`#${id}`} />
          <image {...bounds} href={`${art}.webp`} />
          {ACADEMY.map(p => <polygon key={p.id} points={roofs[p.id]} fill="transparent"
            cursor="pointer" {...target(p)} />)}
          {available && <g pointerEvents="none">
            {preview ? <g className="academy-preview" fill="none" strokeLinecap="round" strokeLinejoin="round">
              <polyline points={preview.points} stroke="#103f59" strokeWidth=".76" />
              <polyline points={preview.points} stroke="#ffe69a" strokeWidth=".4" strokeDasharray=".5 .55" />
            </g> : <use href={`#${id}-walk`} />}
            <use href={`#${id}-player`} />
          </g>}
        </svg>
        <span className="academy-north" aria-hidden="true">N</span>
        <span className="academy-scale" aria-hidden="true" style={{ width: `${5 / WIDTH * 100}%` }}>5 m</span>
        <div className="academy-index">
          {ACADEMY.map(p => <button type="button" key={p.id} data-place={p.id}
            data-below={p.door[1] < 0} data-target={(preview?.place || trip)?.id === p.id}
            style={{ left: `${(p.door[0] - LEFT) / WIDTH * 100}%`, top: `${(p.door[1] - TOP) / HEIGHT * 100}%` }}
            title={p.action} onFocus={() => inspect(p)} onBlur={() => setPreview(null)} {...target(p)}>
            <span><Icon name={p.icon} size={18} weight="duotone" />{p.name}</span>
          </button>)}
        </div>
      </div>
      <p aria-live="polite">{preview ? `${preview.place.name} · 步行约 ${preview.metres} 米`
        : !available ? "选择地点直接进入" : trip ? "已暂停移动，关闭地图后继续" : "点击地标前往，点击空地自由移动"}</p>
    </div>
  </dialog>;
}

export default function AcademyRadar({ player, sight, route, open, toggle, go, trip, available, phaseId, getPosition }) {
  const id = useId();
  const art = `/assets/campus/map/${phaseId}`;
  return <div className="academy-radar">
    <button type="button" className="academy-mini" aria-label="展开校园地图" aria-haspopup="dialog"
      aria-keyshortcuts="m" aria-expanded={open} onClick={toggle}>
      <svg viewBox={viewBox} aria-hidden="true">
        <GardenPlan id={id} art={art} />
        {ACADEMY.map(p => <path key={p.id} transform={`translate(${p.door})`} d="M0 -1.9 1.9 0 0 1.9 -1.9 0Z"
          fill={trip?.id === p.id ? "#fff" : "#ffda75"} stroke="#163f42" strokeWidth=".56" strokeLinejoin="round" />)}
        <g id={`${id}-walk`} fill="none" stroke="#164a68" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
          <polyline id={`${id}-route`} className="academy-route" ref={route} />
          <use href={`#${id}-route`} stroke="#fff193" strokeWidth=".65" />
        </g>
        <g id={`${id}-player`} className="academy-player" ref={player} transform={`translate(${SPAWN.join(" ")})`}>
          <g className="academy-pointer">
            <path ref={sight} d="M0 0 -5 -7A8.6 8.6 0 0 1 5 -7Z" fill="#1078ea" opacity=".36" />
            <circle r="3.3" fill="#124372" opacity=".35" />
            <path d="M0 -3.2 2.55 2.55 0 1.46 -2.55 2.55Z" fill="#1474e4" stroke="white"
              strokeWidth=".82" strokeLinejoin="round" />
          </g>
        </g>
      </svg>
      <span className="academy-north" aria-hidden="true">N</span>
      <span className="academy-map-caption"><MapTrifold size={16} />校园地图<kbd>M</kbd></span>
    </button>
    {open && <MapDialog id={id} art={art} toggle={toggle} go={go} trip={trip} available={available} getPosition={getPosition} />}
  </div>;
}
