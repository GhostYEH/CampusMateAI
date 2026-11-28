import React from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { Vector3 } from "three";
import { WORLD_LIMIT } from "../../features/magicclass/classroomWorldModel.js";
import { ArrivalPlaza, Box, Disc, LandscapeDetails, StationBuilding, useWorldTerrain } from "./ClassroomWorldScenery.jsx";

const LANDSCAPES = {
  observatory: {
    sky: "#233452", land: "#4e6876", shore: "#29384c", path: "#9d9b91", water: "#1e3b55",
    rock: "#506477", growth: "#5e7778", light: "#d1dcef", beacon: "#8be0ee",
    facade: "#a3aab7", roof: "#597487",
  },
  forest: {
    sky: "#6b958a", land: "#648564", shore: "#384d42", path: "#b9996e", water: "#4c7e83",
    rock: "#5b7262", growth: "#3d704e", light: "#fff0c1", beacon: "#d4f291",
    facade: "#b7a482", roof: "#6d7c66",
  },
  archive: {
    sky: "#8c6b78", land: "#a48167", shore: "#634e59", path: "#d1b297", water: "#70536c",
    rock: "#8c6b69", growth: "#806357", light: "#ffe2bb", beacon: "#ffce88",
    facade: "#c2a585", roof: "#826c6b",
  },
  workshop: {
    sky: "#6b8794", land: "#717975", shore: "#404f59", path: "#a9a799", water: "#3b6a7a",
    rock: "#535d63", growth: "#738373", light: "#e9f1df", beacon: "#f6bb6f",
    facade: "#bc9a75", roof: "#735e56",
  },
};

const STATION_COLORS = { slide: "#f6ce87", interactive: "#78efdc", pbl: "#f6a884", quiz: "#c2abff" };
const CAMERA_OFFSET = new Vector3(10, 27, 27);

const DUST = new Float32Array(Array.from({ length: 150 }, (_, i) => {
  const angle = i * 2.399963;
  const radius = 22 + i % 30;
  return [Math.cos(angle) * radius, 2 + (i * 17 % 29) / 2, Math.sin(angle) * radius];
}).flat());

function Trail({ x, z, color }) {
  const length = Math.hypot(x, z);
  return <group rotation={[0, Math.atan2(x, z), 0]}>
    <mesh position={[0, 0.023, length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[1.38, length]} />
      <meshStandardMaterial color={color} roughness={0.95} />
    </mesh>
    {[0.26, 0.45, 0.64, 0.83].map((part) => <group key={part} position={[0, 0, part * length]}>
      {[-0.85, 0.85].map((side) => <group key={side} position={[side, 0, 0]}>
        <Box at={[0, 0.1, 0]} size={[0.14, 0.2, 0.14]} color="#233b49" />
        <Box at={[0, 0.22, 0]} size={[0.11, 0.06, 0.11]} color="#f8d9ac" glow />
      </group>)}
    </group>)}
  </group>;
}

function Station({ station, colors, theme, completed, nearby, onTravel }) {
  const color = completed ? "#a4ed9b" : STATION_COLORS[station.type] || colors.beacon;
  return <>
    <Trail x={station.x * 1.5} z={station.z * 1.5} color={colors.path} />
    <StationBuilding station={station} colors={colors} theme={theme} color={color} />
    <group position={[station.x, 0, station.z]}>
      <Disc at={[0, 0.04, 0]} radius={1.72} color={colors.shore} />
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.32, 1.46, 40]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.56, 0]} rotation={[0.2, 0.65, 0]}>
        <octahedronGeometry args={[0.37]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.68} />
      </mesh>
      <Html position={[0, 2.65, 0]} center zIndexRange={[8, 1]}>
        <button className="classroom-world__marker" type="button" tabIndex={-1}
          data-nearby={nearby || undefined} style={{ "--station-color": color }}
          onClick={() => onTravel(station)}>
          <small>{completed ? "✓ 已完成" : station.label}</small>
          <strong>{station.title}</strong>
        </button>
      </Html>
    </group>
  </>;
}

function Avatar({ position, direction }) {
  const avatar = React.useRef(null);
  const marker = React.useRef(null);
  const arms = React.useRef([]);
  const cameraTarget = React.useMemo(() => new Vector3(), []);
  const cameraCenter = React.useMemo(() => new Vector3(), []);
  const lookingAt = React.useMemo(() => new Vector3(), []);
  useFrame(({ camera, clock }, delta) => {
    const { x, z } = position.current;
    const walking = Math.abs(avatar.current.position.x - x) + Math.abs(avatar.current.position.z - z) > 0.001;
    avatar.current.position.set(x, 0, z);
    marker.current.rotation.y = direction.current;
    marker.current.position.y = 0.04 + (walking ? Math.abs(Math.sin(clock.elapsedTime * 13)) * 0.16 : 0);
    arms.current.forEach((arm, index) => {
      arm.rotation.x = walking ? Math.sin(clock.elapsedTime * 13 + index * Math.PI) * 0.45 : 0;
    });
    const rate = 1 - Math.exp(-Math.min(delta, 0.08) * 5);
    cameraCenter.lerp(cameraTarget.set(x * 0.72, 0, z * 0.72), rate);
    camera.position.copy(cameraCenter).add(CAMERA_OFFSET);
    camera.lookAt(lookingAt.copy(cameraCenter));
  });
  return <group ref={avatar}>
    <Disc at={[0, 0.08, 0]} radius={0.68} color="#0f2430" opacity={0.55} />
    <group ref={marker}>
      <mesh position={[0, 0.62, 0]} scale={[1, 1, 0.78]}>
        <capsuleGeometry args={[0.31, 0.36, 5, 12]} />
        <meshStandardMaterial color="#e9aa55" />
      </mesh>
      <Box at={[0, 0.61, -0.29]} size={[0.44, 0.44, 0.19]} color="#32465e" />
      <mesh position={[0, 1.17, 0]}>
        <sphereGeometry args={[0.32, 14, 10]} />
        <meshStandardMaterial color="#f8e4be" />
      </mesh>
      <mesh position={[0, 1.16, 0.25]} scale={[1, 0.6, 0.49]}>
        <sphereGeometry args={[0.24, 12, 8]} />
        <meshStandardMaterial color="#436678" metalness={0.25} roughness={0.32} />
      </mesh>
      {[-0.35, 0.35].map((x, index) => <group key={x} position={[x, 0.77, 0]} ref={(arm) => { arms.current[index] = arm; }}>
        <Box at={[0, -0.16, 0]} size={[0.16, 0.36, 0.2]} color="#e0c49c" />
        <Box at={[0, -0.34, 0]} size={[0.17, 0.14, 0.19]} color="#f4e2bd" />
      </group>)}
      <Box at={[-0.17, 0.17, 0]} size={[0.21, 0.24, 0.32]} color="#ece0c3" />
      <Box at={[0.17, 0.17, 0]} size={[0.21, 0.24, 0.32]} color="#ece0c3" />
      <mesh position={[0, 1.73, 0]} rotation={[0, 0, Math.PI]}>
        <coneGeometry args={[0.13, 0.23, 4]} />
        <meshBasicMaterial color="#fff2d0" />
      </mesh>
    </group>
  </group>;
}

export default function ClassroomWorldScene({ theme, locations, active, position, direction, completed, nearbyId, onTravel, onWalk, onUnavailable }) {
  const colors = LANDSCAPES[theme];
  const { geometry, texture } = useWorldTerrain(colors, theme);
  const canvasRef = React.useRef(null);
  React.useEffect(() => {
    const canvas = canvasRef.current;
    canvas?.addEventListener("webglcontextlost", onUnavailable);
    return () => canvas?.removeEventListener("webglcontextlost", onUnavailable);
  }, [onUnavailable]);
  return <Canvas
    ref={canvasRef}
    aria-label="可探索的三维地图"
    className="classroom-world__canvas"
    dpr={[1, 1.5]}
    camera={{ position: CAMERA_OFFSET.toArray(), fov: 48, near: 0.1, far: 105 }}
    frameloop={active ? "always" : "demand"}
  >
    <color attach="background" args={[colors.sky]} />
    <fog attach="fog" args={[colors.sky, 38, 82]} />
    <hemisphereLight args={[colors.light, colors.shore, 2]} />
    <directionalLight position={[-15, 23, 13]} args={["#ffead4", 2]} />
    <directionalLight position={[8, 6, -17]} args={[colors.light, 0.83]} />
    <mesh position={[0, -1.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[240, 240]} />
      <meshStandardMaterial color={colors.water} roughness={0.47} metalness={0.31} />
    </mesh>
    <mesh geometry={geometry} onPointerDown={(event) => {
      if (active && event.button === 0) onWalk(event.point);
    }}>
      <meshStandardMaterial attach="material-0" map={texture} roughness={1} />
      <meshStandardMaterial attach="material-1" color={colors.shore} roughness={0.87} />
    </mesh>
    <ArrivalPlaza colors={colors} />
    <LandscapeDetails locations={locations} colors={colors} theme={theme} />
    {[-2, -1, 0, 1, 2].map((index) => <mesh key={index} position={[index * 17, -4, -40 - (2 - Math.abs(index)) * 6]}
      rotation={[0.12, index * 0.8, -0.1]} scale={[1.59, index % 2 ? 1.44 : 0.98, 0.92]}>
      <coneGeometry args={[9.2, 19, 7, 1]} />
      <meshStandardMaterial color={colors.rock} flatShading />
    </mesh>)}
    {locations.map((station) => <Station key={station.id} station={station} colors={colors} theme={theme}
      completed={completed.has(station.id)} nearby={nearbyId === station.id} onTravel={onTravel} />)}
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
      <ringGeometry args={[12.07, 12.65, 80]} />
      <meshStandardMaterial color={colors.path} transparent opacity={0.38} depthWrite={false} />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
      <ringGeometry args={[WORLD_LIMIT - 0.04, WORLD_LIMIT, 64]} />
      <meshBasicMaterial color={colors.light} transparent opacity={0.28} />
    </mesh>
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[DUST, 3]} /></bufferGeometry>
      <pointsMaterial color={colors.light} size={theme === "observatory" ? 0.12 : 0.07} transparent opacity={0.65} />
    </points>
    <Avatar position={position} direction={direction} />
  </Canvas>;
}
