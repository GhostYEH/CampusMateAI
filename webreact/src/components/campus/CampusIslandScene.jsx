import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import { useCampusClockProgress } from "../../features/campus/campusClock.js";
import { useAmbientFrames } from "./useAmbientFrames.js";
import CampusScenery from "./CampusScenery.jsx";
import CampusAtmosphere from "./CampusAtmosphere.jsx";
import CampusBoards from "./CampusBoards.jsx";
import { CampusBuildingModel } from "./CampusBuildingRegistry.jsx";
import {
  BUILDING_HEIGHT_SCALE,
  BUILDING_PLAN_SCALE,
  CAMPUS_LABELLED_BUILDINGS,
  findCampusBuilding,
} from "../../features/campus/campusModel.js";
import { BUILDING_FOOTPRINTS } from "../../features/campus/campusLayout.js";
import {
  hoverCampusBuilding,
  selectCampusBuilding,
  useCampusSelection,
} from "../../features/campus/campusSelection.js";
import { Icon } from "../Icon.jsx";

const AREA_RINGS = Object.freeze({
  sports: 7.4,
  lake: 7.2,
  garden: 4.9,
  park: 4.4,
  "bus-stop": 2.6,
});

const PAN_LIMIT_X = 36;
const PAN_LIMIT_Z = 27;
const FOCUS_LIMIT_X = 40;
const FOCUS_LIMIT_Z = 30;
const PAN_SPEED = 12;
const CLOSE_ZOOM = 1.55;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/* ── camera ───────────────────────────────────────────────────────── */

function StillClock() {
  const { tick } = useCampusClockProgress();
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { invalidate(); }, [tick, invalidate]);
  return null;
}

function CampusCamera({ reducedMotion }) {
  const controls = useRef(null);
  const { camera, size, invalidate } = useThree();
  const selectedId = useCampusSelection(state => state.selectedId);
  const focusUntil = useRef(0);
  const desired = useRef(null);
  const pressedKeys = useRef(new Set());
  const overviewMode = useRef(false);

  useAmbientFrames(30, reducedMotion, size.height);

  const view = useMemo(() => {
    const mobile = size.width < 880;
    const overviewZoom = mobile
      ? clamp(size.width / 54, 7.2, 12)
      : Math.min((size.width * 0.92) / 104, (size.height * 0.84) / 61);
    const zoom = mobile ? overviewZoom : overviewZoom * CLOSE_ZOOM;
    const target = mobile ? new THREE.Vector3(0, 0.6, 1.2) : new THREE.Vector3(-1.8, 0.6, 1.8);
    return {
      zoom,
      overviewZoom,
      target,
      mobile,
      offset: new THREE.Vector3(1, 1, 1).normalize().multiplyScalar(82),
    };
  }, [size.width, size.height]);

  useEffect(() => {
    camera.position.copy(view.target).add(view.offset);
    camera.zoom = view.zoom;
    camera.near = 0.1;
    camera.far = 320;
    camera.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.copy(view.target);
      controls.current.update();
    }
    desired.current = { target: view.target.clone(), zoom: view.zoom };
  }, [camera, view]);

  useEffect(() => {
    if (!controls.current) return undefined;
    const onStart = () => {
      focusUntil.current = 0;
    };
    const node = controls.current;
    node.addEventListener("start", onStart);
    return () => node.removeEventListener("start", onStart);
  }, []);

  useEffect(() => {
    const panKeys = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
    const isTyping = (target) => (
      target instanceof HTMLElement &&
      (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName))
    );
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
      if (!panKeys.has(event.code) || window.scrollY >= size.height) return;
      pressedKeys.current.add(event.code);
      focusUntil.current = 0;
      invalidate();
      event.preventDefault();
    };
    const onKeyUp = (event) => {
      pressedKeys.current.delete(event.code);
    };
    const onBlur = () => pressedKeys.current.clear();
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [invalidate, size.height]);

  useEffect(() => {
    const building = findCampusBuilding(selectedId);
    if (building) {
      overviewMode.current = false;
      desired.current = {
        target: new THREE.Vector3(building.focus.x, 0.8, building.focus.z),
        zoom: Math.max(view.zoom, 18) * building.focus.zoom,
      };
    } else if (overviewMode.current) {
      desired.current = { target: view.target.clone(), zoom: view.overviewZoom };
    } else {
      desired.current = { target: view.target.clone(), zoom: view.zoom };
    }
    focusUntil.current = performance.now() + 900;
    invalidate();
  }, [selectedId, view, invalidate]);

  useEffect(() => {
    const onOverview = () => {
      overviewMode.current = true;
      selectCampusBuilding(null);
      desired.current = { target: view.target.clone(), zoom: view.overviewZoom };
      focusUntil.current = performance.now() + 900;
      invalidate();
    };
    window.addEventListener("campus:overview", onOverview);
    return () => window.removeEventListener("campus:overview", onOverview);
  }, [view, invalidate]);

  useFrame((_, delta) => {
    if (!controls.current) return;
    if (document.hidden || window.scrollY >= size.height) {
      pressedKeys.current.clear();
      return;
    }
    const dt = Math.min(delta, 0.05);
    const now = performance.now();
    const t = controls.current.target;

    const keys = pressedKeys.current;
    let panX = 0;
    let panZ = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) { panX -= 1; panZ -= 1; }
    if (keys.has("KeyS") || keys.has("ArrowDown")) { panX += 1; panZ += 1; }
    if (keys.has("KeyA") || keys.has("ArrowLeft")) { panX -= 1; panZ += 1; }
    if (keys.has("KeyD") || keys.has("ArrowRight")) { panX += 1; panZ -= 1; }
    if (panX || panZ) {
      invalidate();
      const zoomScale = clamp(camera.zoom / view.overviewZoom, 0.9, 1.8);
      const step = PAN_SPEED * zoomScale * dt;
      t.x = clamp(t.x + panX * step, -PAN_LIMIT_X, PAN_LIMIT_X);
      t.z = clamp(t.z + panZ * step, -PAN_LIMIT_Z, PAN_LIMIT_Z);
      camera.position.copy(t).add(view.offset);
      focusUntil.current = 0;
    }

    if (desired.current && now < focusUntil.current) {
      if (reducedMotion) focusUntil.current = 0;
      else invalidate();
      const blend = reducedMotion ? 1 : 1 - Math.exp(-dt * 5);
      t.x += (desired.current.target.x - t.x) * blend;
      t.y += (desired.current.target.y - t.y) * blend;
      t.z += (desired.current.target.z - t.z) * blend;
      t.x = clamp(t.x, -FOCUS_LIMIT_X, FOCUS_LIMIT_X);
      t.z = clamp(t.z, -FOCUS_LIMIT_Z, FOCUS_LIMIT_Z);
      camera.zoom += (desired.current.zoom - camera.zoom) * blend;
      camera.updateProjectionMatrix();
      camera.position.copy(t).add(view.offset);
    } else {
      const nextX = clamp(t.x, -PAN_LIMIT_X, PAN_LIMIT_X);
      const nextZ = clamp(t.z, -PAN_LIMIT_Z, PAN_LIMIT_Z);
      if (nextX !== t.x || nextZ !== t.z) {
        camera.position.x += nextX - t.x;
        camera.position.z += nextZ - t.z;
        t.x = nextX;
        t.z = nextZ;
      }
    }
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableRotate={false}
      enablePan
      enableZoom
      panSpeed={0.9}
      zoomSpeed={0.85}
      enableDamping={!reducedMotion}
      dampingFactor={0.085}
      minZoom={view.overviewZoom}
      maxZoom={38}
      mouseButtons={{ LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN }}
      touches={{ ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_PAN }}
      target={[-1.8, 0.6, 1.8]}
    />
  );
}

/* ── clickable spots ──────────────────────────────────────────────── */

function SpotRing({ radius, active, reducedMotion }) {
  const ring = useRef(null);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { if (reducedMotion) invalidate(); }, [active, reducedMotion, invalidate]);
  useFrame((_, delta) => {
    if (!ring.current) return;
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * 9);
    ring.current.material.opacity += ((active ? 0.42 : 0) - ring.current.material.opacity) * blend;
    ring.current.visible = active || ring.current.material.opacity > 0.0001;
  });
  return (
    <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.075, 0]}>
      <ringGeometry args={[radius * 0.7, radius, 64]} />
      <meshBasicMaterial color="#ffe6a3" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  );
}

function useSpotHighlight(id) {
  return useCampusSelection(state => state.selectedId === id || state.hoveredId === id);
}

function BuildingSpot({ building, reducedMotion }) {
  const lift = useRef(null);
  const active = useSpotHighlight(building.id);
  const footprint = BUILDING_FOOTPRINTS[building.id] || [5, 4];
  const radius = Math.max(footprint[0], footprint[1]) * (building.scale || 1) * BUILDING_PLAN_SCALE * 0.68 + 0.5;

  useFrame((_, delta) => {
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * 10);
    if (lift.current) lift.current.position.y += ((active ? 0.06 : 0) - lift.current.position.y) * blend;
  });

  const select = (event) => {
    event.stopPropagation();
    selectCampusBuilding(building.id);
  };
  const enter = (event) => {
    event.stopPropagation();
    hoverCampusBuilding(building.id);
    document.body.style.cursor = "pointer";
  };
  const leave = () => {
    hoverCampusBuilding(null);
    document.body.style.cursor = "";
  };

  return (
    <group position={[building.position[0], 0.08, building.position[1]]} rotation={[0, building.rotation || 0, 0]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.02, 0]}
        onClick={select}
        onPointerOver={enter}
        onPointerOut={leave}
      >
        <circleGeometry args={[radius, 28]} />
        <meshBasicMaterial visible={false} />
      </mesh>
      <SpotRing radius={radius} active={active} reducedMotion={reducedMotion} />
      <group
        ref={lift}
        scale={[
          (building.scale || 1) * BUILDING_PLAN_SCALE,
          (building.scale || 1) * BUILDING_HEIGHT_SCALE,
          (building.scale || 1) * BUILDING_PLAN_SCALE,
        ]}
        onClick={select}
        onPointerOver={enter}
        onPointerOut={leave}
      >
        <CampusBuildingModel id={building.id} />
      </group>
    </group>
  );
}

function AreaSpot({ building, reducedMotion }) {
  const active = useSpotHighlight(building.id);
  const radius = AREA_RINGS[building.id] || 4.5;
  const elongated = building.id === "sports";

  const select = (event) => {
    event.stopPropagation();
    selectCampusBuilding(building.id);
  };
  const enter = (event) => {
    event.stopPropagation();
    hoverCampusBuilding(building.id);
    document.body.style.cursor = "pointer";
  };
  const leave = () => {
    hoverCampusBuilding(null);
    document.body.style.cursor = "";
  };

  return (
    <group position={[building.position[0], 0.02, building.position[1]]} rotation={[0, building.rotation || 0, 0]}>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.03, 0]}
        scale={elongated ? [13, 8, 1] : [radius * 1.3, radius * 1.3, 1]}
        onClick={select}
        onPointerOver={enter}
        onPointerOut={leave}
      >
        {elongated ? <planeGeometry args={[1, 1]} /> : <circleGeometry args={[1, 32]} />}
        <meshBasicMaterial visible={false} />
      </mesh>
      <SpotRing radius={radius} active={active} reducedMotion={reducedMotion} />
    </group>
  );
}

/* ── labels ───────────────────────────────────────────────────────── */

function LabelButton({ building, register }) {
  const selected = useCampusSelection(state => state.selectedId === building.id);
  const hovered = useCampusSelection(state => state.hoveredId === building.id);
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) register(building.id, ref.current);
    return () => register(building.id, null);
  }, [building.id, register]);

  return (
    <button
      ref={ref}
      type="button"
      className={`campus-scene-label campus-scene-label--projected${selected ? " is-selected" : ""}${hovered ? " is-hovered" : ""}`}
      style={{ "--label-tone": building.color }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => {
        event.preventDefault();
        event.stopPropagation();
        selectCampusBuilding(building.id);
      }}
      onPointerEnter={() => hoverCampusBuilding(building.id)}
      onPointerLeave={() => hoverCampusBuilding(null)}
    >
      <span className="campus-scene-label__icon"><Icon name={building.icon} size={13} weight="bold" /></span>
      <span>{building.name}</span>
    </button>
  );
}

function intersection(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

function CampusLabels() {
  const { camera, size, invalidate } = useThree();
  const buttons = useRef(new Map());
  const sizes = useRef(new Map());
  const labelState = useRef(new Map());
  const lastView = useRef(null);
  const dirty = useRef(true);
  const register = useMemo(
    () => (id, node) => {
      if (node) {
        buttons.current.set(id, node);
        const measure = () => {
          if (!node.isConnected) return;
          sizes.current.set(id, { width: node.offsetWidth || 112, height: node.offsetHeight || 30 });
          dirty.current = true;
          invalidate();
        };
        requestAnimationFrame(measure);
      } else {
        buttons.current.delete(id);
        sizes.current.delete(id);
        labelState.current.delete(id);
      }
    },
    [invalidate],
  );
  const ordered = useMemo(() => {
    const core = new Set(["library", "teaching", "canteen", "sports", "community", "lab"]);
    return [...CAMPUS_LABELLED_BUILDINGS].sort(
      (a, b) => Number(core.has(b.id)) - Number(core.has(a.id)) || a.priority - b.priority,
    );
  }, []);

  useFrame(() => {
    if (!size.width || !size.height) return;
    const view = lastView.current;
    const viewChanged =
      !view ||
      Math.abs(view.x - camera.position.x) > 0.0005 ||
      Math.abs(view.y - camera.position.y) > 0.0005 ||
      Math.abs(view.z - camera.position.z) > 0.0005 ||
      Math.abs(view.zoom - camera.zoom) > 0.0001 ||
      view.width !== size.width ||
      view.height !== size.height;
    if (!viewChanged && !dirty.current) return;
    lastView.current = {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z,
      zoom: camera.zoom,
      width: size.width,
      height: size.height,
    };
    dirty.current = false;

    const obstacles = [
      { left: 0, top: 0, right: size.width, bottom: 92 },
      { left: 0, top: size.height - (size.width < 900 ? 205 : 120), right: size.width, bottom: size.height },
    ];
    const placed = [];
    const point = new THREE.Vector3();

    ordered.forEach((building) => {
      const node = buttons.current.get(building.id);
      if (!node) return;
      point.set(building.label[0], building.label[1], building.label[2]).project(camera);
      const behind = point.z > 1;
      const x = (point.x * 0.5 + 0.5) * size.width;
      const y = (-point.y * 0.5 + 0.5) * size.height;
      const cached = sizes.current.get(building.id);
      const width = cached?.width || 112;
      const height = cached?.height || 30;
      const rect = { left: x - width / 2 - 4, right: x + width / 2 + 4, top: y - height / 2 - 4, bottom: y + height / 2 + 4 };
      const blocked =
        behind || rect.left < 8 || rect.right > size.width - 8 ||
        (!building.dock && camera.zoom < 25) ||
        obstacles.some((obstacle) => intersection(rect, obstacle)) ||
        placed.some((other) => intersection(rect, other));

      const previous = labelState.current.get(building.id);
      if (blocked) {
        if (!previous || previous.visible) {
          node.style.visibility = "hidden";
          node.style.pointerEvents = "none";
          labelState.current.set(building.id, { visible: false, x, y });
        }
        return;
      }

      placed.push(rect);
      if (!previous || !previous.visible || Math.abs(previous.x - x) > 0.2 || Math.abs(previous.y - y) > 0.2) {
        node.style.visibility = "visible";
        node.style.pointerEvents = "auto";
        node.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
        labelState.current.set(building.id, { visible: true, x, y });
      }
    });
  });

  return (
    <Html fullscreen zIndexRange={[32, 18]} style={{ pointerEvents: "none" }}>
      <div className="campus-label-layer">
        {ordered.map((building) => (
          <LabelButton key={building.id} building={building} register={register} />
        ))}
      </div>
    </Html>
  );
}

/* ── scene shell ──────────────────────────────────────────────────── */

function FloatingCampus({ children }) {
  // Keep the whole island rock steady. A slow vertical bob moved every roof,
  // road edge and shadow by a fraction of a pixel each frame, which read as
  // shimmering on high-DPI screens and fought the frozen shadow map.
  return <group>{children}</group>;
}

function CampusInterior({ reducedMotion, bulletin, onNavigate }) {
  useEffect(() => {
    document.body.style.cursor = "";
    const onKeyDown = (event) => {
      if (event.key === "Escape") selectCampusBuilding(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.cursor = "";
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const models = CAMPUS_LABELLED_BUILDINGS.filter((building) => building.kind === "building");
  const areas = CAMPUS_LABELLED_BUILDINGS.filter((building) => building.kind === "area");

  return (
    <Suspense fallback={null}>
      <CampusCamera reducedMotion={reducedMotion} />
      {reducedMotion && <StillClock />}
      <CampusAtmosphere reducedMotion={reducedMotion} />

      <FloatingCampus>
        <CampusScenery reducedMotion={reducedMotion} />
        {models.map((building) => (
          <BuildingSpot key={building.id} building={building} reducedMotion={reducedMotion} />
        ))}
        {areas.map((building) => (
          <AreaSpot key={building.id} building={building} reducedMotion={reducedMotion} />
        ))}
        <CampusBoards
          todayCourses={bulletin?.todayCourses || []}
          scheduleLoading={bulletin?.scheduleLoading}
          priorityItems={bulletin?.priorityItems || []}
          pendingCount={bulletin?.pendingCount || 0}
          now={bulletin?.now || Date.now()}
          onNavigate={onNavigate}
        />
      </FloatingCampus>

      <CampusLabels />
    </Suspense>
  );
}

/**
 * Low-poly isometric campus world. The Canvas is code-split from the page
 * shell; the orthographic camera is fixed to a true isometric angle while
 * left-drag pans, wheel zooms and the overview button resets the framing.
 */
export default function CampusIslandScene({ reducedMotion = false, bulletin = null, onNavigate }) {
  return (
    <Canvas
      className="campus-canvas"
      frameloop="demand"
      shadows="soft"
      dpr={[1, 1.65]}
      orthographic
      camera={{ position: [26, 26, 32], zoom: 20, near: 0.1, far: 320 }}
      // Fiber otherwise requests the high-performance adapter by default.
      gl={{ antialias: true, alpha: true, powerPreference: "default" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.04;
        gl.shadowMap.autoUpdate = false;
        gl.shadowMap.needsUpdate = true;
      }}
      onPointerMissed={() => selectCampusBuilding(null)}
    >
      <CampusInterior reducedMotion={reducedMotion} bulletin={bulletin} onNavigate={onNavigate} />
    </Canvas>
  );
}

