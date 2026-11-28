import React from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { Vector3 } from "three";
import { WORLD_LIMIT } from "../../features/magicclass/classroomWorldModel.js";

const LANDSCAPES = {
  observatory: {
    sky: "#142d4b", land: "#345670", shore: "#172948", path: "#687b91", water: "#132940",
    rock: "#233a5a", growth: "#386b75", light: "#b6dfff", beacon: "#79ebf4",
  },
  forest: {
    sky: "#4e766d", land: "#567956", shore: "#314d3e", path: "#b9996e", water: "#385e63",
    rock: "#3f6051", growth: "#32634f", light: "#fff0c1", beacon: "#d4f291",
  },
  archive: {
    sky: "#715365", land: "#9a775e", shore: "#614968", path: "#cfad84", water: "#57445b",
    rock: "#806377", growth: "#a17563", light: "#ffd5a8", beacon: "#ffce88",
  },
};

const STATION_COLORS = { slide: "#f6ce87", interactive: "#78efdc", pbl: "#f6a884", quiz: "#c2abff" };
const CAMERA_OFFSET = new Vector3(10, 27, 27);

const LANDMARKS = Array.from({ length: 28 }, (_, i) => {
  const angle = i * 2.399963;
  const radius = 19 + (i % 4) * 2.5;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius, 2.3 + (i % 7) * 0.71];
});

const DUST = new Float32Array(Array.from({ length: 150 }, (_, i) => {
  const angle = i * 2.399963;
  const radius = 22 + i % 30;
  return [Math.cos(angle) * radius, 2 + (i * 17 % 29) / 2, Math.sin(angle) * radius];
}).flat());

const GROUND_PATCHES = Array.from({ length: 31 }, (_, i) => {
  const angle = i * 2.399963;
  const radius = 4.1 + (i * 13 % 17) * 1.03;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius, 0.65 + (i % 7) * 0.33];
});

function Box({ at = [0, 0, 0], size, color, glow = false }) {
  return <mesh position={at}>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} emissive={glow ? color : "#000000"} emissiveIntensity={glow ? 0.48 : 0} />
  </mesh>;
}

function Disc({ at, radius, color, sides = 32, opacity = 1 }) {
  return <mesh position={at} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[radius, sides]} />
    <meshBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
  </mesh>;
}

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

function Growth({ at, size, theme, colors, index }) {
  if (theme === "archive") {
    return <group position={at} rotation={[0, index * 1.7, 0]}>
      <Box at={[0, size * 0.35, 0]} size={[size * 0.46, size * 0.7, size * 0.46]} color={colors.rock} />
      <Box at={[0, size * 0.73, 0]} size={[size * 0.62, 0.25, size * 0.62]} color={colors.growth} />
    </group>;
  }
  if (theme === "observatory") {
    return <group position={at} rotation={[0, index * 1.7, 0]}>
      <Box at={[0, 0.2, 0]} size={[size * 0.64, 0.4, size * 0.64]} color={colors.rock} />
      <mesh position={[0, size * 0.38, 0]}>
        <cylinderGeometry args={[0.13, 0.28, size * 0.76, 6]} />
        <meshStandardMaterial color={colors.growth} />
      </mesh>
      <mesh position={[0, size * 0.77, 0]} rotation={[Math.PI * 0.29, 0, 0]}>
        <cylinderGeometry args={[size * 0.31, size * 0.16, size * 0.22, 8]} />
        <meshStandardMaterial color={colors.rock} />
      </mesh>
      <mesh position={[0, size * 0.91, 0.18]}>
        <sphereGeometry args={[0.15, 8, 6]} />
        <meshBasicMaterial color={colors.beacon} />
      </mesh>
    </group>;
  }
  return <group position={at}>
    <mesh position={[0, size * 0.24, 0]}>
      <cylinderGeometry args={[0.15, 0.24, size * 0.48, 5]} />
      <meshStandardMaterial color={colors.shore} />
    </mesh>
    {[0.52, 0.75, 0.95].map((height, i) => <mesh key={height} position={[0, size * height, 0]} rotation={[0, index * 1.7 + i, 0]}>
      <coneGeometry args={[size * (0.32 - i * 0.065), size * 0.57, 5]} />
      <meshStandardMaterial color={i === 0 ? colors.rock : colors.growth} flatShading />
    </mesh>)}
  </group>;
}

function StationBuilding({ station, colors, theme, color }) {
  return <group position={[station.x, 0, station.z]} rotation={[0, -Math.PI / 2 - station.angle, 0]}>
    <group position={[0, 0, -8.4]}>
      <Box at={[0, 0.14, 0]} size={[5.2, 0.28, 3.8]} color={colors.shore} />
      <Box at={[0, 1.3, -0.48]} size={[4.5, 2.4, 2.55]} color={colors.rock} />
      <Box at={[0, 1.35, 0.83]} size={[3.75, 1.45, 0.09]} color={color} glow />
      <Box at={[0, 1, 0.93]} size={[0.78, 1.85, 0.13]} color={colors.shore} />
      {[-2.08, -1.04, 1.04, 2.08].map((x) => <Box key={x} at={[x, 1.35, 0.98]} size={[0.12, 2.3, 0.25]} color={colors.shore} />)}
      {station.type === "interactive" && theme !== "archive" ? <mesh position={[0, 2.47, -0.35]}>
        <sphereGeometry args={[1.38, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.12} roughness={0.25} />
      </mesh> : <mesh position={[0, 2.78, -0.34]} rotation={[0, Math.PI / 4, 0]}>
        <coneGeometry args={[3, 0.72, 4]} />
        <meshStandardMaterial color={colors.path} flatShading />
      </mesh>}
    </group>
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
  const cameraTarget = React.useMemo(() => new Vector3(), []);
  const cameraCenter = React.useMemo(() => new Vector3(), []);
  const lookingAt = React.useMemo(() => new Vector3(), []);
  useFrame(({ camera, clock }, delta) => {
    const { x, z } = position.current;
    const walking = Math.abs(avatar.current.position.x - x) + Math.abs(avatar.current.position.z - z) > 0.001;
    avatar.current.position.set(x, 0, z);
    marker.current.rotation.y = direction.current;
    marker.current.position.y = 0.04 + (walking ? Math.abs(Math.sin(clock.elapsedTime * 13)) * 0.16 : 0);
    const rate = 1 - Math.exp(-Math.min(delta, 0.08) * 5);
    cameraCenter.lerp(cameraTarget.set(x * 0.72, 0, z * 0.72), rate);
    camera.position.copy(cameraCenter).add(CAMERA_OFFSET);
    camera.lookAt(lookingAt.copy(cameraCenter));
  });
  return <group ref={avatar}>
    <Disc at={[0, 0.08, 0]} radius={0.68} color="#0f2430" opacity={0.55} />
    <group ref={marker}>
      <Box at={[0, 0.59, -0.02]} size={[0.61, 0.76, 0.43]} color="#eab26f" />
      <Box at={[0, 0.61, -0.29]} size={[0.44, 0.44, 0.19]} color="#32465e" />
      <Box at={[0, 1.14, 0.02]} size={[0.55, 0.48, 0.52]} color="#f9e5b9" />
      <Box at={[0, 1.13, 0.31]} size={[0.41, 0.22, 0.07]} color="#2d536b" glow />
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
    <fog attach="fog" args={[colors.sky, 30, 78]} />
    <hemisphereLight args={[colors.light, colors.shore, 2.25]} />
    <directionalLight position={[-12, 21, 13]} args={["#ffdfbb", 2.35]} />
    <mesh position={[0, -2.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <planeGeometry args={[240, 240]} />
      <meshStandardMaterial color={colors.water} roughness={0.82} metalness={0.25} />
    </mesh>
    <mesh position={[0, -1.1, 0]}>
      <cylinderGeometry args={[23.5, 25.8, 2.1, 15]} />
      <meshStandardMaterial color={colors.shore} flatShading />
    </mesh>
    <mesh rotation={[-Math.PI / 2, 0, 0]} onPointerDown={(event) => {
      if (active && event.button === 0) onWalk(event.point);
    }}>
      <circleGeometry args={[23.5, 15]} />
      <meshStandardMaterial color={colors.land} roughness={1} />
    </mesh>
    {GROUND_PATCHES.map(([x, z, radius], index) => (
      <Disc key={index} at={[x, 0.009, z]} radius={radius} color={index % 2 ? colors.growth : colors.shore} sides={5} opacity={0.27} />
    ))}
    <Disc at={[0, 0.035, 0]} radius={3.15} color={colors.shore} sides={16} />
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]}>
      <ringGeometry args={[2.74, 2.8, 16]} />
      <meshBasicMaterial color={colors.beacon} />
    </mesh>
    {LANDMARKS.map(([x, z, size], index) => (
      locations.some((station) => Math.hypot(station.x * 1.7 - x, station.z * 1.7 - z) < 4) ? null :
        <Growth key={index} at={[x, Math.hypot(x, z) <= 23 ? 0 : -2.1, z]} size={size} theme={theme} colors={colors} index={index} />
    ))}
    {[-1, 1].map((sign) => <mesh key={sign} position={[sign * 23, -1, -20]} rotation={[0, sign * 0.8, 0]}>
      <dodecahedronGeometry args={[8.6, 0]} />
      <meshStandardMaterial color={colors.rock} flatShading />
    </mesh>)}
    {locations.map((station) => <Station key={station.id} station={station} colors={colors} theme={theme}
      completed={completed.has(station.id)} nearby={nearbyId === station.id} onTravel={onTravel} />)}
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
