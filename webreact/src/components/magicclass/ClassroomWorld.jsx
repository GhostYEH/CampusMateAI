import React from "react";
import { RotateCcw, RotateCw, ZoomIn, ZoomOut } from "lucide-react";
import { classroomExhibitFor } from "../../features/magicclass/classroomWorldModel.js";
import { useNarrowViewport } from "../../features/magicclass/workbenchLayoutModel.js";
import ClassroomWorldScene from "./ClassroomWorldScene.jsx";
import { worldExhibitParts } from "./ClassroomWorldExhibits.jsx";
import { paintTeachingBoard } from "./ClassroomTeachingBoard.jsx";
import { useSpatialLesson } from "./useSpatialLesson.js";

const INITIAL_VIEW = { orbit: 0, modelAngle: 0, zoomStep: 0, selectedPart: null };

export default function ClassroomWorld({ theme, title, scene, index, lesson, onUnavailable,
  challengePassed, onChallengePassed, onQuizGraded, highlightId, highlightTitle, toolbar }) {
  const [view, setView] = React.useState(INITIAL_VIEW);
  const [page, setPage] = React.useState({});
  const [canvas] = React.useState(() => document.createElement("canvas"));
  const [regions, setRegions] = React.useState([]);
  const compact = useNarrowViewport();
  const orbitDrag = React.useRef(null);
  const sceneId = scene.id;
  const exhibit = classroomExhibitFor(theme, scene, title, index);
  const { orbit, modelAngle, zoomStep, selectedPart } = view.sceneId === sceneId ? view : INITIAL_VIEW;
  const parts = worldExhibitParts(exhibit, theme);
  const part = parts[selectedPart];
  const lessonBoard = useSpatialLesson(sceneId, lesson, { challengePassed, onChallengePassed, onQuizGraded });
  const pageIndex = page.sceneId === sceneId ? page.index : 0;
  React.useLayoutEffect(() => {
    const next = paintTeachingBoard(canvas, lessonBoard, pageIndex,
      { id: highlightId, title: highlightTitle || Boolean(highlightId && highlightId === lesson.titleId) }, compact);
    if (next) setRegions(next);
    else onUnavailable();
  }, [canvas, lessonBoard, pageIndex, highlightId, highlightTitle, lesson.titleId, compact, onUnavailable]);

  function activate(region) {
    if (region.disabled) return;
    if (Number.isInteger(region.page)) {
      setPage({ sceneId, index: region.page });
      return;
    }
    setPage({ sceneId, index: pageIndex });
    [...lessonBoard.choices, ...lessonBoard.actions][region.index]?.run();
  }

  function updateView(changes) {
    setView((previous) => {
      const current = previous.sceneId === sceneId ? previous : INITIAL_VIEW;
      return { ...current, ...changes(current), sceneId };
    });
  }

  function rotate(radians) {
    updateView(({ modelAngle }) => ({ modelAngle: modelAngle + radians }));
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
    updateView(({ orbit }) => ({ orbit: Math.max(-0.28, Math.min(0.28, orbit - offset * 0.005)) }));
  }

  function stopOrbitDrag(event) {
    if (orbitDrag.current?.pointerId === event.pointerId) orbitDrag.current = null;
  }

  return <section className="classroom-world" aria-label="三维课堂" data-theme={theme}
    onPointerDown={startOrbitDrag} onPointerMove={moveOrbitDrag} onPointerUp={stopOrbitDrag}
    onPointerCancel={stopOrbitDrag} onLostPointerCapture={stopOrbitDrag}>
    <WorldGraphicsBoundary onError={onUnavailable}>
      <ClassroomWorldScene theme={theme} scene={scene} exhibit={exhibit}
        orbit={orbit} zoom={1 + zoomStep * 0.08} modelAngle={modelAngle} selectedPart={selectedPart}
        onPart={(selectedPart) => updateView(() => ({ selectedPart }))} onUnavailable={onUnavailable}
        board={{ canvas, regions, onRegion: activate }} />
    </WorldGraphicsBoundary>
    {toolbar}
    <section className="classroom-world__accessible-board" aria-label="教学板">
      <div className="sr-only" aria-live="polite">
        <h2>{lessonBoard.title}</h2>
        {lessonBoard.blocks.filter((block) => block.text).map(({ text }, index) => <p key={index}>{text}</p>)}
      </div>
      {regions.map((region) => <button type="button" key={region.index} aria-pressed={region.selected}
        disabled={region.disabled} onClick={() => activate(region)}>{region.label}</button>)}
    </section>
    <aside className="classroom-world__inspection" aria-label="模型操作">
      <div className="classroom-world__model-controls" role="group" aria-label="调整装置视角">
        <button type="button" aria-label="向左旋转装置" onClick={() => rotate(-Math.PI / 6)}><RotateCcw size={17} /></button>
        <button type="button" aria-label="向右旋转装置" onClick={() => rotate(Math.PI / 6)}><RotateCw size={17} /></button>
        <button type="button" aria-label="放大装置" disabled={zoomStep === 2} onClick={() => zoomBy(1)}><ZoomIn size={17} /></button>
        <button type="button" aria-label="缩小装置" disabled={zoomStep === 0} onClick={() => zoomBy(-1)}><ZoomOut size={17} /></button>
      </div>
      {parts.length ? <div className="classroom-world__readout" aria-live="polite">
        {part ? <><strong>{part.name}</strong><p>{part.detail}</p></> : <p>点击模型上的编号查看部件</p>}
      </div> : null}
    </aside>
  </section>;
}

class WorldGraphicsBoundary extends React.Component {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch() { this.props.onError(); }

  render() { return this.state.failed ? null : this.props.children; }
}
