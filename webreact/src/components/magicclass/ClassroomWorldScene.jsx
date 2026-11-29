import React from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import ClassroomWorldExhibit from "./ClassroomWorldExhibits.jsx";
import ClassroomTeachingBoard from "./ClassroomTeachingBoard.jsx";
import { Box, Disc, TeachingPlinth } from "./ClassroomWorldScenery.jsx";

const HALL_COLORS = {
  observatory: { sky: "#231f43", shore: "#2a3553", rock: "#436082", light: "#c5d1ff", beacon: "#85ecf8" },
  forest: { sky: "#39685d", shore: "#2a5245", rock: "#6b8c76", light: "#fff4d2", beacon: "#d9efa6" },
  archive: { sky: "#6d485d", shore: "#69404b", rock: "#916960", light: "#ffdfb2", beacon: "#ffd090" },
  workshop: { sky: "#3c586a", shore: "#314d58", rock: "#4e646e", light: "#e4f5f1", beacon: "#ffc27c" },
};

const SCENE_ACCENTS = { slide: "#f6ce87", interactive: "#78efdc", pbl: "#f6a884", quiz: "#c2abff" };
const INITIAL_CAMERA = [1.2, 7.9, 18];

function TeachingModel({ scene, exhibit, theme, color, selectedPart, onPart, modelAngle }) {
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
  return <group ref={group} position={[0, 0.12, 0]} rotation={[0, modelAngle, 0]}>
    <ClassroomWorldExhibit exhibit={exhibit} scene={scene} theme={theme} color={color} selected={selectedPart} onSelect={onPart} />
  </group>;
}

function ClassroomCamera({ narrow, orbit, zoom }) {
  const rig = React.useMemo(() => ({
    aim: new Vector3(0, 5.25, 0), position: new Vector3(),
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
  }), []);
  useFrame(({ camera, size }, delta) => {
    if (!size.width || !size.height) return;
    const rate = rig.reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(delta, 0.08) * 7);
    const angle = (narrow ? 0 : 0.075) + orbit;
    const distance = (narrow ? Math.max(15.8, 18.4 / camera.aspect) : Math.max(17, 25 / camera.aspect)) / zoom;
    rig.aim.set(narrow ? 0 : -0.27, narrow ? 4.35 : 5.1, -0.5);
    rig.position.set(Math.sin(angle) * distance, distance * (narrow ? 0.09 : 0.115), Math.cos(angle) * distance).add(rig.aim);
    camera.position.lerp(rig.position, rate);
    camera.lookAt(rig.aim);
  });
  return null;
}

function LectureHall({ colors }) {
  return <>
    <Disc at={[0, -0.08, -2.1]} radius={25} color="#101d2d" sides={88} />
    <Disc at={[0, -0.043, -2.1]} radius={13.2} color={colors.shore} sides={56} />
    <Disc at={[0, -0.024, -2.1]} radius={11.4} color="#182b3b" sides={56} />
    {[14, 20].map((radius) => <mesh key={radius} position={[0, 0.014, -2.1]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[radius, radius + 0.035, 84]} />
      <meshBasicMaterial color={colors.beacon} transparent opacity={0.34} />
    </mesh>)}
    {Array.from({ length: 13 }, (_, index) => {
      const angle = Math.PI * (0.03 + index * 0.078);
      return <group key={index} position={[Math.cos(angle) * 18, 0, -Math.sin(angle) * 14 - 3]} rotation={[0, angle - Math.PI / 2, 0]}>
        <Box at={[0, 6.6, -0.5]} size={[4.45, 13.2, 0.8]} color={colors.shore} metalness={0.45} />
        <Box at={[0, 6.6, -0.02]} size={[0.065, 11.7, 0.045]} color={colors.beacon} glow />
        <Box at={[0, 1.1, 0.05]} size={[4.18, 0.045, 0.1]} color={colors.beacon} glow />
      </group>;
    })}
    <mesh position={[0, 12.9, -2.1]} rotation={[Math.PI / 2, 0, 0]}>
      <torusGeometry args={[14, 0.12, 10, 96]} />
      <meshStandardMaterial color={colors.beacon} emissive={colors.beacon} emissiveIntensity={0.48} />
    </mesh>
    <gridHelper args={[44, 44, "#244459", "#243b4d"]} position={[0, 0, -2.1]} />
  </>;
}

function ClassroomSetup({ colors, theme, scene, exhibit, orbit, zoom, modelAngle, selectedPart, onPart, board }) {
  const { width, height } = useThree(({ size }) => size);
  const narrow = width < 835 || width / Math.max(height, 1) < 1.2;
  const accent = SCENE_ACCENTS[scene.type] || colors.beacon;
  return <>
    <LectureHall colors={colors} />
    <group position={narrow ? [0, 0.02, 4.4] : [-6.7, 0.55, 1.8]} scale={narrow ? 0.64 : 1}>
      {narrow ? null : <Box at={[0, -0.34, 0]} size={[4.1, 0.52, 3.65]} color={colors.shore} metalness={0.45} />}
      <TeachingPlinth colors={colors} />
      <TeachingModel key={scene.id} scene={scene} exhibit={exhibit} theme={theme}
        color={accent} selectedPart={selectedPart} onPart={onPart} modelAngle={modelAngle} />
    </group>
    <group position={narrow ? [0, 6.3, -1.9] : [2.8, 5.95, -1.65]} rotation={[0, narrow ? 0 : -0.1, 0]}>
      <Box at={[-4.4, -5.13, -0.38]} size={[0.31, 2.4, 0.7]} color="#293b47" metalness={0.55} />
      <Box at={[4.4, -5.13, -0.38]} size={[0.31, 2.4, 0.7]} color="#293b47" metalness={0.55} />
      <ClassroomTeachingBoard {...board} accent={accent} />
    </group>
    <ClassroomCamera narrow={narrow} orbit={orbit} zoom={zoom} />
  </>;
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
  theme, scene, exhibit, orbit, zoom, modelAngle, selectedPart, onPart, onUnavailable, board,
}) {
  const colors = HALL_COLORS[theme];
  return <Canvas
    aria-label="三维教室、讲台和教学板"
    className="classroom-world__canvas"
    dpr={[1, 1.5]}
    camera={{ position: INITIAL_CAMERA, fov: 43, near: 0.1, far: 105 }}
  >
    <color attach="background" args={[colors.sky]} />
    <fog attach="fog" args={[colors.sky, 28, 68]} />
    <hemisphereLight args={[colors.light, colors.shore, 2]} />
    <directionalLight position={[-15, 23, 13]} args={["#ffead4", 2]} />
    <directionalLight position={[8, 6, -17]} args={[colors.light, 0.83]} />
    <ClassroomSetup colors={colors} theme={theme} scene={scene} exhibit={exhibit} orbit={orbit}
      zoom={zoom} modelAngle={modelAngle} selectedPart={selectedPart} onPart={onPart} board={board} />
    <GraphicsHealth onUnavailable={onUnavailable} />
  </Canvas>;
}
