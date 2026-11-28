import React from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { BufferAttribute, BufferGeometry, DoubleSide, QuadraticBezierCurve3, Vector3 } from "three";
import { stationBuildingPosition } from "../../features/magicclass/classroomWorldModel.js";
import { ArrivalPlaza, Box, Disc, LandscapeDetails, StationBuilding, useWorldTerrain, WorldRelief, WorldWater } from "./ClassroomWorldScenery.jsx";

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

const STATION_COLORS = { slide: "#f6ce87", interactive: "#78efdc", pbl: "#f6a884", quiz: "#c2abff" };
const CAMERA_OFFSET = new Vector3(10, 27, 27);

const DUST = new Float32Array(Array.from({ length: 150 }, (_, i) => {
  const angle = i * 2.399963;
  const radius = 22 + i % 30;
  return [Math.cos(angle) * radius, 2 + (i * 17 % 29) / 2, Math.sin(angle) * radius];
}).flat());

function Trail({ from, to, colors, spur = false }) {
  const curve = React.useMemo(() => {
    const start = new Vector3(from.x, 0, from.z);
    const end = new Vector3(to.x, 0, to.z);
    const center = start.clone().lerp(end, 0.5);
    if (!spur) center.multiplyScalar(1.22);
    return new QuadraticBezierCurve3(start, center, end);
  }, [from.x, from.z, to.x, to.z, spur]);
  const ribbon = React.useMemo(() => {
    const positions = [];
    const indices = [];
    const half = spur ? 0.56 : 0.75;
    for (let index = 0; index <= 18; index += 1) {
      const t = index / 18;
      const p = curve.getPoint(t);
      const tangent = curve.getTangent(t);
      positions.push(p.x - tangent.z * half, 0.032, p.z + tangent.x * half,
        p.x + tangent.z * half, 0.032, p.z - tangent.x * half);
      if (index) indices.push(index * 2 - 2, index * 2 - 1, index * 2, index * 2 - 1, index * 2 + 1, index * 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }, [curve, spur]);
  React.useEffect(() => () => ribbon.dispose(), [ribbon]);
  return <>
    <mesh geometry={ribbon}>
      <meshStandardMaterial color={colors.path} roughness={0.88} side={DoubleSide}
        transparent depthWrite={false} opacity={spur ? 0.6 : 0.87} />
    </mesh>
    {(!spur ? [0.24, 0.48, 0.72] : [0.44]).map((part) => {
      const p = curve.getPoint(part);
      const tangent = curve.getTangent(part);
      return <group key={part} position={[p.x + tangent.z * 0.88, 0, p.z - tangent.x * 0.88]}>
        <Box at={[0, 0.18, 0]} size={[0.13, 0.34, 0.14]} color={DEEP_PATH} />
        <Box at={[0, 0.36, 0]} size={[0.12, 0.055, 0.125]} color={colors.beacon} glow />
      </group>;
    })}
  </>;
}

const DEEP_PATH = "#223a43";

const Station = React.memo(function Station({ station, colors, theme, completed, nearby, active, inspect, selectedPart, onPart, onOpen }) {
  const color = completed ? "#a4ed9b" : STATION_COLORS[station.type] || colors.beacon;
  const canvas = useThree((state) => state.gl.domElement);
  const open = active ? (event) => {
    event.stopPropagation();
    canvas.style.cursor = "";
    onOpen(station);
  } : undefined;
  const hover = active ? (event) => {
    event.stopPropagation();
    canvas.style.cursor = "pointer";
  } : undefined;
  const unhover = active ? () => { canvas.style.cursor = ""; } : undefined;
  return <>
    <Trail from={station} to={{ x: station.x + Math.cos(station.angle) * 3.12, z: station.z + Math.sin(station.angle) * 3.12 }}
      colors={colors} spur />
    <StationBuilding station={station} colors={colors} theme={theme} color={color} inspect={inspect}
      selected={selectedPart} onSelect={onPart} onOpen={open} onHover={hover} onLeave={unhover} />
    <group position={[station.x, 0, station.z]} onClick={open} onPointerOver={hover} onPointerOut={unhover}>
      <Disc at={[0, 0.048, 0]} radius={1.54} color={colors.shore} sides={24} />
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.28, 1.35, 48]} />
        <meshBasicMaterial color={color} />
      </mesh>
      <mesh position={[0, 1.33, 0]} rotation={[0.2, 0.65, 0]}>
        <octahedronGeometry args={[0.26]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.68} />
      </mesh>
      {active ? <Html position={[0, 2.35, 0]} center zIndexRange={nearby ? [9, 6] : [7, 1]}>
        <button className="classroom-world__marker" type="button"
          data-nearby={nearby || undefined} style={{ "--station-color": color }}
          onClick={() => onOpen(station)}>
          <small>{completed ? "✓ 已完成" : station.label}</small>
          <strong>{station.title}</strong>
        </button>
      </Html> : null}
    </group>
  </>;
});

function Avatar({ position, direction }) {
  const avatar = React.useRef(null);
  const marker = React.useRef(null);
  const arms = React.useRef([]);
  useFrame(({ clock }) => {
    const { x, z } = position.current;
    const walking = Math.abs(avatar.current.position.x - x) + Math.abs(avatar.current.position.z - z) > 0.001;
    avatar.current.position.set(x, 0, z);
    marker.current.rotation.y = direction.current;
    marker.current.position.y = 0.04 + (walking ? Math.abs(Math.sin(clock.elapsedTime * 13)) * 0.16 : 0);
    arms.current.forEach((arm, index) => {
      arm.rotation.x = walking ? Math.sin(clock.elapsedTime * 13 + index * Math.PI) * 0.45 : 0;
    });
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

function WorldCamera({ position, focused, orbit, zoom }) {
  const rig = React.useMemo(() => ({
    aim: new Vector3(), nextAim: new Vector3(), nextPosition: new Vector3(), x: 0, y: 0,
    reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)"),
    wide: window.matchMedia("(min-width: 900px)"),
  }), []);
  useFrame(({ camera, size }, delta) => {
    const wide = rig.wide.matches;
    const rate = rig.reducedMotion.matches ? 1 : 1 - Math.exp(-Math.min(delta, 0.08) * 5.6);
    if (focused) {
      const center = stationBuildingPosition(focused);
      const angle = focused.angle + Math.PI + 0.35 + orbit;
      const distance = Math.max(12.8, 11 / camera.aspect) / zoom;
      rig.nextAim.set(center.x, focused.exhibit === "hall" ? 2.0 : 1.55, center.z);
      rig.nextPosition.set(Math.cos(angle) * distance, distance * 0.46, Math.sin(angle) * distance).add(rig.nextAim);
    } else {
      const { x, z } = position.current;
      rig.nextAim.set(x * 0.72, 0, z * 0.72);
      rig.nextPosition.copy(rig.nextAim).add(CAMERA_OFFSET);
    }
    rig.aim.lerp(rig.nextAim, rate);
    camera.position.lerp(rig.nextPosition, rate);
    camera.lookAt(rig.aim);
    const desiredX = focused && wide ? 0.276 : 0;
    const desiredY = focused && !wide ? 0.315 : 0;
    rig.x += (desiredX - rig.x) * rate;
    rig.y += (desiredY - rig.y) * rate;
    if (rig.x > 0.0005 || rig.y > 0.0005) {
      camera.setViewOffset(size.width, size.height, size.width * rig.x, size.height * rig.y, size.width, size.height);
    } else if (camera.view?.enabled) {
      camera.clearViewOffset();
    }
  });
  return null;
}

export default function ClassroomWorldScene({
  theme, locations, active, position, direction, completed, nearbyId, focused, orbit, zoom, selectedPart, onPart, onOpen, onWalk, onUnavailable,
}) {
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
  >
    <color attach="background" args={[colors.sky]} />
    <fog attach="fog" args={[colors.sky, 38, 82]} />
    <hemisphereLight args={[colors.light, colors.shore, 2]} />
    <directionalLight position={[-15, 23, 13]} args={["#ffead4", 2]} />
    <directionalLight position={[8, 6, -17]} args={[colors.light, 0.83]} />
    <WorldWater colors={colors} />
    <mesh geometry={geometry} onClick={active ? (event) => onWalk(event.point) : undefined}>
      <meshStandardMaterial attach="material-0" map={texture} roughness={1} />
      <meshStandardMaterial attach="material-1" color={colors.shore} roughness={0.87} />
    </mesh>
    <ArrivalPlaza colors={colors} />
    <WorldRelief locations={locations} theme={theme} colors={colors} />
    <LandscapeDetails locations={locations} colors={colors} theme={theme} />
    {locations.map((station, index) => <Trail key={station.id}
      from={locations[index - 1] || { x: 0, z: 0 }} to={station} colors={colors} />)}
    {locations.map((station) => <Station key={station.id} station={station} colors={colors} theme={theme}
      completed={completed.has(station.id)} nearby={nearbyId === station.id} active={active}
      inspect={focused?.id === station.id} selectedPart={focused?.id === station.id ? selectedPart : null} onPart={onPart} onOpen={onOpen} />)}
    {theme === "observatory" ? [27.8, 31.6].map((radius, index) => (
      <mesh key={radius} position={[-1.5, -1.39, 0]} rotation={[-Math.PI / 2, 0, 0.49]} scale={[1, 0.88, 1]}>
        <ringGeometry args={[radius, radius + 0.055 + index * 0.04, 100, 1, index * 0.38, Math.PI * 1.6]} />
        <meshBasicMaterial color={colors.beacon} transparent opacity={0.37 - index * 0.14} depthWrite={false} />
      </mesh>
    )) : null}
    <points>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[DUST, 3]} /></bufferGeometry>
      <pointsMaterial color={colors.light} size={theme === "observatory" ? 0.12 : 0.07} transparent opacity={0.65} />
    </points>
    {!focused ? <Avatar position={position} direction={direction} /> : null}
    <WorldCamera position={position} focused={focused} orbit={orbit} zoom={zoom} />
  </Canvas>;
}
