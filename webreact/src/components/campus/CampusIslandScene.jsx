import { Suspense, useEffect, useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import CampusScenery from "./CampusScenery.jsx";
import CampusAtmosphere from "./CampusAtmosphere.jsx";
import CampusBoards from "./CampusBoards.jsx";
import { Cafe, CampusFlag, Dormitory, Library, SettingsCenter, StudyRoom, TeachingHall, Administration, Laboratory, Canteen, ActivityCenter } from "./CampusBuildings.jsx";
import { CAMPUS_BUILDINGS, findCampusBuilding } from "../../features/campus/campusModel.js";
import { advanceCampusClock, setCampusClockPlaying } from "../../features/campus/campusClock.js";
import {
  hoverCampusBuilding,
  selectCampusBuilding,
  useCampusSelection,
} from "../../features/campus/campusSelection.js";
import { Icon } from "../Icon.jsx";

const SCENE_SPOTS = Object.freeze({
  library: { position: [-9.0, 0, -6.9], ring: 5.4, scale: 1.22 },
  teaching: { position: [7.0, 0, -7.1], ring: 5.2, scale: 1.22 },
  study: { position: [-19.0, 0, 0.2], ring: 3.5, scale: 1.12 },
  community: { position: [8.6, 0, 0.4], ring: 3.3, scale: 1.12 },
  profile: { position: [-19.0, 0, -6.8], ring: 3.2, scale: 1.12 },
  settings: { position: [17.0, 0, 1.2], ring: 3.1, scale: 1.0 },
  admin: { position: [0, 0, -11.2], ring: 3.8, scale: 1.05 },
  lab: { position: [17.2, 0, -4.2], ring: 4.0, scale: 1.12 },
  canteen: { position: [-12.0, 0, 6.5], ring: 4.2, scale: 1.12 },
  activity: { position: [-6.5, 0, 4.8], ring: 3.3, scale: 1.12 },
});

function CampusCamera({ reducedMotion }) {
  const controls = useRef(null);
  const { camera, size } = useThree();
  const { selectedId } = useCampusSelection();

  const view = useMemo(() => {
    const mobile = size.width < 900;
    const zoom = mobile
      ? Math.min((size.width * 0.9) / 40, 14)
      : Math.min((size.height * 0.98) / 28, (size.width * 0.98) / 46);
    const target = mobile ? new THREE.Vector3(0, 0.8, 8) : new THREE.Vector3(0, 1.5, 0.0);
    return { zoom, target, mobile };
  }, [size.width, size.height]);

  useEffect(() => {
    const offset = new THREE.Vector3(1, 1.02, 1.22).normalize().multiplyScalar(46);
    camera.position.copy(view.target).add(offset);
    camera.zoom = view.zoom;
    camera.near = 0.1;
    camera.far = 260;
    camera.updateProjectionMatrix();
    if (controls.current) {
      controls.current.target.copy(view.target);
      controls.current.update();
    }
  }, [camera, view]);

  useFrame((_, delta) => {
    if (!controls.current || reducedMotion) return;
    const selected = view.mobile ? null : findCampusBuilding(selectedId);
    const desiredTarget = selected
      ? new THREE.Vector3(selected.focus.x, 0.9, selected.focus.z)
      : view.target;
    const desiredZoom = view.zoom * (selected ? selected.focus.zoom : 1);
    const blend = 1 - Math.exp(-delta * 3.4);
    const deltaTarget = desiredTarget.clone().sub(controls.current.target).multiplyScalar(blend);
    controls.current.target.add(deltaTarget);
    camera.position.add(deltaTarget);
    camera.zoom += (desiredZoom - camera.zoom) * blend;
    camera.updateProjectionMatrix();
  });

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enabled={!view.mobile}
      enablePan={false}
      enableZoom={false}
      enableDamping
      dampingFactor={0.075}
      rotateSpeed={0.55}
      minPolarAngle={0.72}
      maxPolarAngle={1.16}
      minAzimuthAngle={0.18}
      maxAzimuthAngle={1.08}
      target={[0, 1, 1]}
    />
  );
}

function FloatingCampus({ reducedMotion, children }) {
  const group = useRef(null);
  useFrame((state) => {
    if (!group.current) return;
    group.current.position.y = reducedMotion ? 0 : Math.sin(state.clock.elapsedTime * 0.55) * 0.025;
  });
  return <group ref={group}>{children}</group>;
}

function CampusClockDriver({ reducedMotion = false }) {
  useEffect(() => {
    if (reducedMotion) setCampusClockPlaying(false);
  }, [reducedMotion]);

  useFrame((_, delta) => {
    advanceCampusClock(Math.min(delta, 0.08));
  });
  return null;
}

function BuildingSpot({ building, radius, children }) {
  const { selectedId, hoveredId } = useCampusSelection();
  const lift = useRef(null);
  const ring = useRef(null);
  const active = selectedId === building.id || hoveredId === building.id;
  const spot = SCENE_SPOTS[building.id];

  useFrame((_, delta) => {
    const blend = 1 - Math.exp(-delta * 9);
    if (lift.current) lift.current.position.y += ((active ? 0.075 : 0) - lift.current.position.y) * blend;
    if (ring.current) {
      ring.current.material.opacity += ((active ? 0.5 : 0) - ring.current.material.opacity) * blend;
    }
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
    <group position={spot.position}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.09, 0]}>
        <ringGeometry args={[radius * 0.72, radius, 56]} />
        <meshBasicMaterial color="#ffe6a3" transparent opacity={0} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <group ref={lift} scale={spot.scale || 1} onClick={select} onPointerOver={enter} onPointerOut={leave}>
        {children}
      </group>
    </group>
  );
}

function CampusLabelButton({ building }) {
  const { selectedId, hoveredId } = useCampusSelection();
  const buttonRef = useRef(null);

  useEffect(() => {
    const node = buttonRef.current;
    if (!node) return undefined;
    const onClick = (event) => {
      // The label lives in a drei HTML portal above the canvas. Stop the native
      // click before it reaches the R3F event root, otherwise the pointer-missed
      // handler would immediately clear the selection we just made.
      event.preventDefault();
      event.stopPropagation();
      selectCampusBuilding(building.id);
    };
    const onEnter = () => hoverCampusBuilding(building.id);
    const onLeave = () => hoverCampusBuilding(null);
    node.addEventListener("click", onClick);
    node.addEventListener("pointerenter", onEnter);
    node.addEventListener("pointerleave", onLeave);
    return () => {
      node.removeEventListener("click", onClick);
      node.removeEventListener("pointerenter", onEnter);
      node.removeEventListener("pointerleave", onLeave);
    };
  }, [building.id]);

  return (
    <button
      ref={buttonRef}
      type="button"
      className={`campus-scene-label${selectedId === building.id ? " is-selected" : ""}${hoveredId === building.id ? " is-hovered" : ""}`}
      style={{ "--label-tone": building.color }}
    >
      <span className="campus-scene-label__icon"><Icon name={building.icon} size={13} weight="bold" /></span>
      <span>{building.name}</span>
    </button>
  );
}

function CampusLabels() {
  return CAMPUS_BUILDINGS.map((building) => (
    <Html
      key={building.id}
      position={building.label}
      center
      zIndexRange={[30, 0]}
      wrapperClass="campus-label-anchor"
    >
      <CampusLabelButton building={building} />
    </Html>
  ));
}

function CampusInterior({ reducedMotion, bulletin, onNavigate }) {
  const { selectedId } = useCampusSelection();

  useEffect(() => {
    document.body.style.cursor = "";
    return () => { document.body.style.cursor = ""; };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === "Escape" && selectedId) selectCampusBuilding(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedId]);

  return (
    <Suspense fallback={null}>
      <CampusClockDriver reducedMotion={reducedMotion} />
      <CampusCamera reducedMotion={reducedMotion} />
      <CampusAtmosphere reducedMotion={reducedMotion} />

      <FloatingCampus reducedMotion={reducedMotion}>
        <CampusScenery reducedMotion={reducedMotion} />
        {CAMPUS_BUILDINGS.filter((building) => building.id !== "sports").map((building) => (
          <BuildingSpot key={building.id} building={building} radius={SCENE_SPOTS[building.id].ring}>
            {building.id === "library" ? <Library /> : null}
            {building.id === "teaching" ? <TeachingHall /> : null}
            {building.id === "study" ? <StudyRoom /> : null}
            {building.id === "community" ? <Cafe /> : null}
            {building.id === "profile" ? <Dormitory /> : null}
            {building.id === "settings" ? <SettingsCenter /> : null}
            {building.id === "admin" ? <Administration /> : null}
            {building.id === "lab" ? <Laboratory /> : null}
            {building.id === "canteen" ? <Canteen /> : null}
            {building.id === "activity" ? <ActivityCenter /> : null}
          </BuildingSpot>
        ))}
        <CampusFlag />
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
 * Low-poly pastel campus island for the CampusMate homepage.
 *
 * Code-split from the homepage chunk on purpose: three.js only loads on
 * this route, after the page shell is already interactive.
 */
export default function CampusIslandScene({ reducedMotion = false, bulletin = null, onNavigate }) {
  return (
    <Canvas
      className="campus-canvas"
      shadows="soft"
      dpr={[1, 1.8]}
      orthographic
      camera={{ position: [26, 26, 32], zoom: 34, near: 0.1, far: 260 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      onCreated={({ gl }) => {
        gl.toneMapping = THREE.ACESFilmicToneMapping;
        gl.toneMappingExposure = 1.05;
      }}
      onPointerMissed={() => selectCampusBuilding(null)}
    >
      <CampusInterior reducedMotion={reducedMotion} bulletin={bulletin} onNavigate={onNavigate} />
    </Canvas>
  );
}
