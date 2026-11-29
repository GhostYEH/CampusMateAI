import React from "react";
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { classroomExhibitFor } from "../../features/magicclass/classroomWorldModel.js";
import ClassroomWorldScene from "./ClassroomWorldScene.jsx";
import { worldExhibitParts } from "./ClassroomWorldExhibits.jsx";

const INITIAL_VIEW = { orbit: 0, zoomStep: 0, selectedPart: null };

export default function ClassroomWorld({ theme, title, scene, index, presenting }) {
  const [graphicsUnavailable, setGraphicsUnavailable] = React.useState(false);
  const [view, setView] = React.useState(INITIAL_VIEW);
  const orbitDrag = React.useRef(null);
  const disableGraphics = React.useCallback(() => setGraphicsUnavailable(true), []);
  const sceneId = scene.id;
  const exhibit = classroomExhibitFor(theme, scene, title, index);
  const { orbit, zoomStep, selectedPart } = view.sceneId === sceneId ? view : INITIAL_VIEW;
  const parts = worldExhibitParts(exhibit, theme);
  const part = parts[selectedPart];

  function updateView(changes) {
    setView((previous) => {
      const current = previous.sceneId === sceneId ? previous : INITIAL_VIEW;
      return { ...current, ...changes(current), sceneId };
    });
  }

  function rotate(radians) {
    updateView(({ orbit }) => ({ orbit: orbit + radians }));
  }

  function zoomBy(delta) {
    updateView(({ zoomStep }) => ({ zoomStep: Math.max(0, Math.min(2, zoomStep + delta)) }));
  }

  function startOrbitDrag(event) {
    if (event.target.tagName !== "CANVAS" || event.button !== 0) return;
    orbitDrag.current = { pointerId: event.pointerId, x: event.clientX };
    event.target.setPointerCapture(event.pointerId);
  }

  function moveOrbitDrag(event) {
    const drag = orbitDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    const offset = event.clientX - drag.x;
    if (Math.abs(offset) < 3) return;
    drag.x = event.clientX;
    rotate(-offset * 0.012);
  }

  function stopOrbitDrag(event) {
    if (orbitDrag.current?.pointerId === event.pointerId) orbitDrag.current = null;
  }

  return <section className="classroom-world" aria-label="三维演示" data-theme={theme}
    data-no-graphics={graphicsUnavailable || undefined} hidden={presenting}
    onPointerDown={startOrbitDrag} onPointerMove={moveOrbitDrag} onPointerUp={stopOrbitDrag}
    onPointerCancel={stopOrbitDrag} onLostPointerCapture={stopOrbitDrag}>
    {!graphicsUnavailable ? <WorldGraphicsBoundary onError={disableGraphics}>
      <ClassroomWorldScene theme={theme} scene={scene} exhibit={exhibit} presenting={presenting}
        orbit={orbit} zoom={1 + zoomStep * 0.15} selectedPart={selectedPart}
        onPart={(selectedPart) => updateView(() => ({ selectedPart }))} onUnavailable={disableGraphics} />
    </WorldGraphicsBoundary> : null}
    {!graphicsUnavailable ? <aside className="classroom-world__inspection" aria-label="模型操作">
      <div className="classroom-world__model-controls" role="group" aria-label="调整装置视角">
        <button type="button" aria-label="向左旋转装置" onClick={() => rotate(-Math.PI / 6)}><RotateCcw size={17} /></button>
        <button type="button" aria-label="向右旋转装置" onClick={() => rotate(Math.PI / 6)}><RotateCw size={17} /></button>
        <button type="button" aria-label="放大装置" disabled={zoomStep === 2} onClick={() => zoomBy(1)}><ZoomIn size={17} /></button>
        <button type="button" aria-label="缩小装置" disabled={zoomStep === 0} onClick={() => zoomBy(-1)}><ZoomOut size={17} /></button>
      </div>
      {parts.length ? <div className="classroom-world__readout" aria-live="polite">
        {part ? <><strong>{part.name}</strong><p>{part.detail}</p></> : <p>点击模型上的编号查看部件</p>}
      </div> : null}
    </aside> : null}
  </section>;
}

class WorldGraphicsBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() { this.props.onError(); }

  render() { return this.state.failed ? null : this.props.children; }
}
