import { memo, useId, useLayoutEffect, useRef } from "react";
import { MapTrifold, NavigationArrow, X } from "@phosphor-icons/react";
import { ACADEMY, canStand, doorAt, GROVE, LAKES, ROADS, SPAWN } from "../../features/campus/academyMap.js";
import { Icon } from "../Icon.jsx";

// Keep the entrances, pointer coordinates and artwork in the garden's XZ plane.
const LEFT = -26, TOP = -14, WIDTH = 52, HEIGHT = 46;
const viewBox = [LEFT, TOP, WIDTH, HEIGHT].join(" ");
const roadPoints = ROADS.map(road => road.map(point => point.join(",")).join(" "));

const GardenPlan = memo(function GardenPlan({ id }) {
  return <g id={id}>
    <defs>
      <radialGradient id={`${id}-lawn`}>
        <stop stopColor="#c7db94" />
        <stop offset=".72" stopColor="#a2c889" />
        <stop offset="1" stopColor="#6b9e77" />
      </radialGradient>
      <linearGradient id={`${id}-water`} x2="0" y2="1">
        <stop stopColor="#3698a7" />
        <stop offset="1" stopColor="#84dad0" />
      </linearGradient>
      <g id={`${id}-tree`}>
        <circle cx=".35" cy=".55" r="1.55" fill="#255f4c" opacity=".42" />
        <circle r="1.5" fill="currentColor" />
        <circle cx="-.35" cy="-.48" r=".94" fill="#fff9bd" opacity=".32" />
      </g>
      <g id={`${id}-plaza`}>
        <circle r="2.35" fill="#ffefc8" stroke="#38726a" strokeWidth=".28" />
        <path d="M-1.3 -1.3 0 -.58 1.3 -1.3 .58 0 1.3 1.3 0 .58 -1.3 1.3 -.58 0Z" fill="#d89b47" />
        <path d="M0 -2.1 .52 -.52 2.1 0 .52 .52 0 2.1 -.52 .52 -2.1 0 -.52 -.52Z" fill="#277369" />
        <circle r=".52" fill="#e8a542" />
      </g>
      <g id={`${id}-dome`} stroke="#ffe3a0" strokeWidth=".16">
        <circle r="2.35" fill="#106879" />
        <ellipse rx="1.18" ry="2.35" fill="#389497" />
        <path d="M-2.35 0H2.35 M0 -2.35V2.35" />
        <circle r=".38" fill="#edbb57" />
      </g>
    </defs>
    <rect x={LEFT} y={TOP} width={WIDTH} height={HEIGHT} fill={`url(#${id}-lawn)`} />
    {[.48, 0].map(edge => <g key={edge} fill="none" stroke={edge ? "#9a995f" : "#fff1ce"} strokeLinejoin="round">
      {roadPoints.map((points, i) => <polyline key={i} points={points} strokeWidth={(i ? 2.6 : 4) + edge} />)}
    </g>)}
    <use href={`#${id}-plaza`} y="3" />
    <use href={`#${id}-plaza`} y="19" />
    {LAKES.map(([x, z, rx, rz]) => <g key={x} transform={`translate(${x} ${z})`}>
      <ellipse rx={rx} ry={rz} fill={`url(#${id}-water)`} stroke="#f7e5ae" strokeWidth=".45" />
      <path d="M-3.5 -1.5Q-2.2 -3 0 -3 M-2 .3h1.8 M.4 1.5h2.2" fill="none"
        stroke="#cefff3" strokeWidth=".32" strokeLinecap="round" />
    </g>)}
    {[-1, 1].map(side => <g key={side} transform={`scale(${side} 1)`}>
      {[[-23, -8], [-8, -12], [-5, 30], [-23, 0], [-22, 21], [-19, 28]].map(([x, z]) =>
        <g key={z} transform={`translate(${x} ${z}) scale(1.65)`}>
          <use href={`#${id}-tree`} color="#397c60" x="-1.8" y="1.4" />
          <use href={`#${id}-tree`} color="#548e56" x="1.6" />
          <use href={`#${id}-tree`} color="#478565" />
        </g>)}
    </g>)}
    {GROVE.map(([x, z, kind, scale]) => <use key={x} href={`#${id}-tree`}
      transform={`translate(${x} ${z}) scale(${scale * 1.35})`} color={kind === "blossom" ? "#efaaa0" : "#539256"} />)}
  </g>;
});

// Make the whole roof a pointer target. Keyboard users reach the same doors via the labels.
function Roofs({ id, go }) {
  return ACADEMY.map(p =>
    <g key={p.id} transform={`translate(${p.x} ${p.z}) rotate(${-p.angle * 180 / Math.PI})`}
      cursor="pointer" onClick={go && (event => { event.stopPropagation(); go(p.door, p); })}>
      <g transform={`scale(${p.halfWidth * .85} ${Math.max(2.45, p.depth * .86)})`}>
        <rect x="-1" y="-.8" width="2" height="2" rx=".1" fill="#365b49" opacity=".55" />
        <rect x="-1" y="-1" width="2" height="2" rx=".1" fill={p.id === "teaching" ? "#be6244" : "#22636a"}
          stroke="#ffebbc" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        <path d="M-1 -1H1L.55 0H-.55Z" fill="#fff5be" opacity=".37" />
        <path d="M-1 -1 -.55 0 -1 1 M1 -1 .55 0 1 1" fill="#102a33" opacity=".25" />
        <path d="M-1 -1 -.55 0 -1 1 M1 -1 .55 0 1 1 M-.55 0H.55" fill="none"
          stroke="#ffd081" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />
      </g>
      {p.id === "teaching" && [-7, 7].map(x => <use key={x} href={`#${id}-dome`} x={x} />)}
      {p.id === "lab" && <use href={`#${id}-dome`} transform="scale(1.55)" />}
    </g>);
}

export default function AcademyRadar({ player, sight, route, open, toggle, go, trip, available }) {
  const id = useId();
  const dialog = useRef(null);
  useLayoutEffect(() => {
    if (!open) return undefined;
    const panel = dialog.current;
    panel.showModal();
    return () => panel.close();
  }, [open]);

  function select(event) {
    if (!available) return;
    const matrix = event.currentTarget.getScreenCTM();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const point = [x, y];
    const place = doorAt(point, 2.7);
    if (place || canStand(point)) go(point, place);
  }

  return <div className="academy-radar">
    <button type="button" className="academy-mini" aria-label="展开校园地图" aria-haspopup="dialog"
      aria-keyshortcuts="m" aria-expanded={open} onClick={toggle}>
      <svg viewBox={viewBox} aria-hidden="true">
        <GardenPlan id={id} />
        <Roofs id={id} />
        {ACADEMY.map(p => <circle key={p.id} cx={p.door[0]} cy={p.door[1]} r="1.38"
          fill={trip?.id === p.id ? "#fff" : "#ffda75"} stroke="#163f42" strokeWidth=".54" />)}
        <g id={`${id}-walk`}>
          <g fill="none" stroke="#164a68" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
            <polyline id={`${id}-route`} className="academy-route" ref={route} />
            <use href={`#${id}-route`} stroke="#fff193" strokeWidth=".65" />
          </g>
          <g className="academy-player" ref={player} transform={`translate(${SPAWN.join(" ")})`}>
            <g className="academy-pointer">
              <path ref={sight} d="M0 0 -5 -7A8.6 8.6 0 0 1 5 -7Z" fill="#1078ea" opacity=".36" />
              <circle r="3.3" fill="#124372" opacity=".35" />
              <path d="M0 -3.2 2.55 2.55 0 1.46 -2.55 2.55Z" fill="#1474e4" stroke="white"
                strokeWidth=".82" strokeLinejoin="round" />
            </g>
          </g>
        </g>
      </svg>
      <span className="academy-north" aria-hidden="true">N</span>
      <span className="academy-map-caption"><MapTrifold size={16} />校园地图<kbd>M</kbd></span>
    </button>
    {open && <dialog ref={dialog} className="academy-map-dialog" aria-label="校园地图"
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
            <Roofs id={id} go={go} />
            {available && <use href={`#${id}-walk`} pointerEvents="none" />}
          </svg>
          <span className="academy-north" aria-hidden="true">N</span>
          <div className="academy-index">
            {ACADEMY.map(p => <button type="button" key={p.id} data-place={p.id}
              data-south={p.door[1] > 19} data-target={trip?.id === p.id}
              style={{ left: `${(p.door[0] - LEFT) / WIDTH * 100}%`, top: `${(p.door[1] - TOP) / HEIGHT * 100}%` }}
              title={p.action} onClick={() => go(p.door, p)}>
              <span><Icon name={p.icon} size={18} weight="duotone" />{p.name}</span>
            </button>)}
          </div>
        </div>
        <p>{!available ? "选择地点直接进入" : trip ? "已暂停移动，关闭地图后继续" : "点击地标前往，点击空地自由移动"}</p>
      </div>
    </dialog>}
  </div>;
}
