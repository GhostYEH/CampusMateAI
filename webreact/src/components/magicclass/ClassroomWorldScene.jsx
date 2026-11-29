import React from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import ClassroomWorldExhibit from "./ClassroomWorldExhibits.jsx";
import { ArrivalPlaza, LandscapeDetails, useWorldTerrain, WorldRelief, WorldWater } from "./ClassroomWorldScenery.jsx";

const LANDSCAPES = {
  observatory: {
    sky: "#231f43", land: "#475679", shore: "#2a3553", path: "#7b87a7", water: "#182743",
    rock: "#436082", growth: "#6c7d9e", light: "#c5d1ff", beacon: "#85ecf8",
  },
  forest: {
    sky: "#39685d", land: "#537f60", shore: "#2a5245", path: "#ad9a70", water: "#184941",
    rock: "#6b8c76", growth: "#3a6a4a", light: "#fff4d2", beacon: "#d9efa6",
  },
  archive: {
    sky: "#6d485d", land: "#ae805e", shore: "#69404b", path: "#d9ad83", water: "#4a344c",
    rock: "#916960", growth: "#90634c", light: "#ffdfb2", beacon: "#ffd090",
  },
  workshop: {
    sky: "#3c586a", land: "#61726f", shore: "#314d58", path: "#a5a28a", water: "#174652",
    rock: "#4e646e", growth: "#819387", light: "#e4f5f1", beacon: "#ffc27c",
  },
};

const SCENE_ACCENTS = { slide: "#f6ce87", interactive: "#78efdc", pbl: "#f6a884", quiz: "#c2abff" };
const STUDIO_PERIMETER = Array.from({ length: 5 }, (_, index) => {
  const angle = -2.7 + index * 1.24;
  return { id: index, angle, x: Math.cos(angle) * 12, z: Math.sin(angle) * 12 };
});
const INITIAL_CAMERA = [4.2, 7.5, 13.5];

function TeachingModel({ scene, exhibit, theme, color, selectedPart, onPart }) {
  const group = React.useRef(null);
  const progress = React.useRef(0);
  const reducedMotion = React.useMemo(() => window.matchMedia("(prefers-reduced-motion: reduce)"), []);
  useFrame((_, delta) => {
    if (!group.current || progress.current === 1) return;
    progress.current = reducedMotion.matches ? 1 : Math.min(1, progress.current + delta / 0.42);
    const ease = 1 - (1 - progress.current) ** 3;
    group.current.position.y = 0.12 - (1 - ease) * 0.56;
    group.current.scale.setScalar(0.89 + ease * 0.11);
  });
  return <group ref={group} position={[0, 0.12, 0]}>
    <ClassroomWorldExhibit exhibit={exhibit} scene={scene} theme={theme} color={color} selected={selectedPart} onSelect={onPart} />
  </group>;
}

function ClassroomCamera({ exhibit, orbit, zoom }) {
  const rig = React.useMemo(() => ({
    aim: new Vector3(0, 1.7, 0), position: new Vector3(),
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
    wide: window.matchMedia("(min-width: 900px)"),
  }), []);
  useFrame(({ camera, size }, delta) => {
    if (!size.width || !size.height) return;
    const wide = rig.wide.matches;
    const rate = rig.reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(delta, 0.08) * 7);
    const angle = 0.3 + orbit;
    const distance = Math.max(12.8, 10.8 / camera.aspect) / zoom;
    rig.aim.y += ((exhibit === "hall" ? 2 : 1.55) - rig.aim.y) * rate;
    rig.position.set(Math.sin(angle) * distance, distance * 0.43, Math.cos(angle) * distance).add(rig.aim);
    camera.position.lerp(rig.position, rate);
    camera.lookAt(rig.aim);
    const x = wide ? size.width * 0.276 : 0;
    const y = wide ? 0 : size.height * 0.315;
    const view = camera.view;
    if (view?.offsetX !== x || view?.offsetY !== y || view?.fullWidth !== size.width || view?.fullHeight !== size.height) {
      camera.setViewOffset(size.width, size.height, x, y, size.width, size.height);
    }
  });
  return null;
}

function GraphicsHealth({ onUnavailable }) {
  const canvas = useThree(({ gl }) => gl.domElement);
  React.useEffect(() => {
    canvas.addEventListener("webglcontextlost", onUnavailable);
    return () => canvas.removeEventListener("webglcontextlost", onUnavailable);
  }, [canvas, onUnavailable]);
  return null;
}

export default function ClassroomWorldScene({
  theme, scene, exhibit, presenting, orbit, zoom, selectedPart, onPart, onUnavailable,
}) {
  const colors = LANDSCAPES[theme];
  const { geometry, texture } = useWorldTerrain(colors, theme);
  return <Canvas
    aria-label="本节三维教学模型"
    className="classroom-world__canvas"
    frameloop={presenting ? "never" : "always"}
    dpr={[1, 1.5]}
    camera={{ position: INITIAL_CAMERA, fov: 48, near: 0.1, far: 105 }}
  >
    <color attach="background" args={[colors.sky]} />
    <fog attach="fog" args={[colors.sky, 28, 68]} />
    <hemisphereLight args={[colors.light, colors.shore, 2]} />
    <directionalLight position={[-15, 23, 13]} args={["#ffead4", 2]} />
    <directionalLight position={[8, 6, -17]} args={[colors.light, 0.83]} />
    <WorldWater colors={colors} />
    <mesh geometry={geometry}>
      <meshStandardMaterial attach="material-0" map={texture} roughness={1} />
      <meshStandardMaterial attach="material-1" color={colors.shore} roughness={0.87} />
    </mesh>
    <ArrivalPlaza colors={colors} />
    <WorldRelief locations={STUDIO_PERIMETER} theme={theme} colors={colors} />
    <LandscapeDetails locations={STUDIO_PERIMETER} colors={colors} theme={theme} />
    <TeachingModel key={scene.id} scene={scene} exhibit={exhibit} theme={theme}
      color={SCENE_ACCENTS[scene.type] || colors.beacon} selectedPart={selectedPart} onPart={onPart} />
    <ClassroomCamera exhibit={exhibit} orbit={orbit} zoom={zoom} />
    <GraphicsHealth onUnavailable={onUnavailable} />
  </Canvas>;
}
