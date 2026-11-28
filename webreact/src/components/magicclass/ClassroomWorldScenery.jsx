import React from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, DoubleSide, ExtrudeGeometry, RepeatWrapping, Shape, SRGBColorSpace } from "three";

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const EDGE = Array.from({ length: 48 }, (_, index) => {
  const angle = index / 48 * Math.PI * 2;
  const radius = 23.5 + Math.sin(angle * 7 + 1.2) * 0.78 + Math.sin(angle * 4) * 1.18;
  return [Math.cos(angle) * radius, Math.sin(angle) * radius];
});

export function useWorldTerrain(colors, theme) {
  const geometry = React.useMemo(() => {
    const shape = new Shape();
    EDGE.forEach(([x, z], index) => index ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
    shape.closePath();
    const island = new ExtrudeGeometry(shape, { depth: 2.65, bevelEnabled: false });
    island.rotateX(-Math.PI / 2);
    island.translate(0, -2.65, 0);
    return island;
  }, []);
  const texture = React.useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const context = canvas.getContext("2d");
    const random = seededRandom(91);
    context.fillStyle = colors.land;
    context.fillRect(0, 0, 512, 512);
    for (let index = 0; index < 2600; index += 1) {
      const x = random() * 512;
      const y = random() * 512;
      const radius = 0.4 + random() * (index < 32 ? 39 : 2.2);
      context.beginPath();
      context.ellipse(x, y, radius, radius * 0.67, 0.42, 0, Math.PI * 2);
      context.fillStyle = index % 2 ? colors.growth : colors.path;
      context.globalAlpha = index < 32 ? 0.07 : 0.23;
      context.fill();
    }
    if (theme === "workshop") {
      context.globalAlpha = 0.22;
      context.strokeStyle = colors.shore;
      context.beginPath();
      for (let unit = 0; unit <= 512; unit += 128) {
        context.moveTo(0, unit); context.lineTo(512, unit);
        context.moveTo(unit, 0); context.lineTo(unit, 512);
      }
      context.stroke();
    }
    const surface = new CanvasTexture(canvas);
    surface.colorSpace = SRGBColorSpace;
    surface.wrapS = surface.wrapT = RepeatWrapping;
    surface.repeat.setScalar(1 / 10);
    surface.anisotropy = 4;
    return surface;
  }, [colors, theme]);
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  React.useEffect(() => () => texture.dispose(), [texture]);
  return { geometry, texture };
}

export function Box({ at = [0, 0, 0], size, color, glow = false, rotation, metalness = 0 }) {
  return <mesh position={at} rotation={rotation}>
    <boxGeometry args={size} />
    <meshStandardMaterial color={color} metalness={metalness} roughness={0.65}
      emissive={glow ? color : "#000000"} emissiveIntensity={glow ? 0.52 : 0} />
  </mesh>;
}

export function Disc({ at, radius, color, sides = 32, opacity = 1 }) {
  return <mesh position={at} rotation={[-Math.PI / 2, 0, 0]}>
    <circleGeometry args={[radius, sides]} />
    <meshBasicMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
  </mesh>;
}

function Column({ at, radii, height, color, sides = 12, rotation, glow = false }) {
  return <mesh position={at} rotation={rotation}>
    <cylinderGeometry args={[...radii, height, sides]} />
    <meshStandardMaterial color={color} roughness={0.72}
      emissive={glow ? color : "#000000"} emissiveIntensity={glow ? 0.52 : 0} />
  </mesh>;
}

function Ring({ at, radius, tube = 0.075, color, rotation }) {
  return <mesh position={at} rotation={rotation}>
    <torusGeometry args={[radius, tube, 6, 32]} />
    <meshStandardMaterial color={color} metalness={0.24} roughness={0.51} />
  </mesh>;
}

const HORIZONTAL = [-Math.PI / 2, 0, 0];
const TRIM = "#e4d0a7";

function CircuitConsole({ color }) {
  return <group>
    <Box at={[0, 0.68, 0]} size={[1.3, 1.3, 0.64]} color="#2a3c4a" />
    <Box at={[0, 1.37, 0.12]} size={[1.54, 0.48, 0.72]} color="#556870" rotation={[-0.28, 0, 0]} />
    <Box at={[0.28, 1.46, 0.48]} size={[0.67, 0.24, 0.05]} color={color} glow />
    {[-0.55, -0.33, -0.11].map((x) => <Box key={x} at={[x, 1.35, 0.49]} size={[0.1, 0.08, 0.06]} color="#efb760" glow />)}
    {[-0.44, 0.44].map((x) => <Column key={x} at={[x, 0.64, 0.38]} radii={[0.08, 0.08]} height={0.57} color={TRIM} />)}
  </group>;
}

function Specimen({ color }) {
  return <group>
    <Column at={[0, 0.28, 0]} radii={[0.55, 0.67]} height={0.56} color="#334958" sides={8} />
    <Ring at={[0, 1.28, 0]} radius={0.7} color={TRIM} rotation={[0.15, -0.4, 0.25]} />
    <Ring at={[0, 1.28, 0]} radius={0.71} color={color} rotation={[1.02, 0.6, -0.3]} />
    <mesh position={[0, 1.26, 0]} rotation={[0.3, 0.65, 0.1]}>
      <icosahedronGeometry args={[0.43, 1]} />
      <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.18} roughness={0.28} />
    </mesh>
  </group>;
}

function EvidenceBoard({ color }) {
  return <group>
    <Box at={[0, 1.2, 0]} size={[1.85, 1.12, 0.15]} color="#5a4f44" />
    <Box at={[0, 1.2, 0.09]} size={[1.67, 0.94, 0.04]} color="#233743" />
    <Box at={[0, 1.2, 0.13]} size={[1.45, 0.045, 0.04]} color={color} glow />
    {[-0.58, 0, 0.58].map((x) => <Box key={x} at={[x, 1.2, 0.158]} size={[0.19, 0.19, 0.04]} color={TRIM} glow />)}
    {[-0.68, 0.68].map((x) => <Box key={x} at={[x, 0.47, -0.01]} size={[0.12, 0.94, 0.2]} color="#5a4f44" />)}
  </group>;
}

function Arch({ radius, color, depth = 0.55 }) {
  return <>
    <mesh position={[0, radius + 0.34, 0]}>
      <torusGeometry args={[radius, depth / 2, 6, 24, Math.PI]} />
      <meshStandardMaterial color={color} roughness={0.86} />
    </mesh>
    {[-radius, radius].map((x) => <Box key={x} at={[x, (radius + 0.34) / 2, 0]}
      size={[depth, radius + 0.34, 0.65]} color={color} />)}
  </>;
}

function ObservatoryDish({ colors }) {
  return <group>
    <Column at={[0, 0.27, 0]} radii={[1.42, 1.7]} height={0.54} color={colors.rock} />
    <Column at={[0, 1.14, 0]} radii={[0.43, 0.81]} height={1.4} color={TRIM} />
    <group position={[0, 2.2, 0]} rotation={[0.6, 0.65, 0.24]}>
      <mesh rotation={[0, 0, Math.PI]}>
        <sphereGeometry args={[1.72, 24, 12, 0, Math.PI * 2, 0, 0.88]} />
        <meshStandardMaterial color="#b5c9d2" roughness={0.33} metalness={0.15} side={DoubleSide} />
      </mesh>
      <Ring at={[0, -1.09, 0]} radius={1.34} tube={0.085} color="#e7d8bf" rotation={HORIZONTAL} />
      <Column at={[0, -0.88, 0]} radii={[0.08, 0.08]} height={1.45} color={colors.beacon} glow />
    </group>
  </group>;
}

function Turbine({ colors }) {
  const blades = React.useRef(null);
  useFrame((_, dt) => { blades.current.rotation.z += Math.min(dt, 0.06) * 1.3; });
  return <group rotation={[0, -0.42, 0]}>
    <Column at={[0, 0.17, 0]} radii={[0.8, 1.02]} height={0.33} color={colors.rock} />
    <Column at={[0, 2.8, 0]} radii={[0.13, 0.28]} height={5.4} color="#d5e2dc" />
    <Box at={[0, 5.5, 0.18]} size={[0.41, 0.4, 0.78]} color={TRIM} />
    <group ref={blades} position={[0, 5.5, 0.66]}>
      {[0, 2 * Math.PI / 3, 4 * Math.PI / 3].map((angle) => <group key={angle} rotation={[0, 0, angle]}>
        <Box at={[0, 0.93, 0]} size={[0.19, 1.84, 0.08]} color="#e8ecdf" rotation={[0.09, 0, -0.08]} />
        <Box at={[0.08, 1.77, 0]} size={[0.15, 0.31, 0.09]} color="#d1904d" />
      </group>)}
    </group>
  </group>;
}

function SolarArray({ colors }) {
  return <group rotation={[0, -0.24, 0]}>
    <Column at={[-0.9, 0.44, 0]} radii={[0.11, 0.13]} height={0.88} color={colors.rock} />
    <Column at={[0.9, 0.44, 0]} radii={[0.11, 0.13]} height={0.88} color={colors.rock} />
    <group position={[0, 1.02, 0]} rotation={[-0.53, 0, 0]}>
      <Box size={[3.1, 0.14, 1.85]} color="#526570" />
      {[-1.1, -0.37, 0.37, 1.1].map((x) =>
        <Box key={x} at={[x, 0.097, 0]} size={[0.67, 0.055, 1.61]} color="#315b7e" metalness={0.47} />)}
      {[-0.51, 0, 0.51].map((z) =>
        <Box key={z} at={[0, 0.13, z]} size={[2.9, 0.012, 0.022]} color="#96b1c1" />)}
    </group>
  </group>;
}

function DockCrane({ colors }) {
  const crane = "#c99b63";
  return <group position={[0, 0, -0.65]}>
    <Box at={[0, 0.11, -1.67]} size={[4.8, 0.22, 6.3]} color={colors.path} />
    {[-1.98, 1.98].map((x) => <group key={x} position={[x, 0, 0]}>
      <Box at={[0, -0.7, -3.96]} size={[0.28, 1.5, 0.28]} color={colors.rock} />
      <Box at={[0, 1.96, -0.59]} size={[0.23, 3.9, 0.32]} color={crane} />
      <Box at={[0, 1.88, -1.21]} size={[0.16, 4.02, 0.16]} color={colors.rock} rotation={[-0.37, 0, 0]} />
      <Box at={[0, 0.245, -2.42]} size={[0.12, 0.055, 3.65]} color={TRIM} />
    </group>)}
    <Box at={[0, 3.86, -0.61]} size={[4.3, 0.25, 0.33]} color={crane} />
    <Box at={[0.48, 3.63, -0.61]} size={[0.54, 0.24, 0.46]} color={colors.rock} />
    <Box at={[0.48, 2.86, -0.61]} size={[0.039, 1.35, 0.039]} color="#263940" />
    <Ring at={[0.48, 2.13, -0.61]} radius={0.13} tube={0.037} color={crane} />
    {[-1.25, 0.85].map((x) => <group key={x} position={[x, 0.21, -2.53]}>
      <Box at={[0, 0.36, 0]} size={[1.29, 0.72, 0.91]} color={x < 0 ? "#8a6553" : "#627f7d"} />
      <Box at={[0, 0.43, 0.47]} size={[0.96, 0.036, 0.033]} color={TRIM} glow />
    </group>)}
  </group>;
}

function Tree({ size, colors, at }) {
  return <group position={at} scale={size}>
    <Column at={[0, 0.51, 0]} radii={[0.1, 0.23]} height={1.02} color="#514237" sides={8} />
    {[[0, 1.85, 0, 0.93], [-0.49, 1.43, 0.23, 0.59], [0.46, 1.46, -0.12, 0.66]].map(([x, y, z, radius], index) => (
      <mesh key={x} position={[x, y, z]} rotation={[0, x + 0.25, 0]} scale={[1, 1.27, 0.89]}>
        <icosahedronGeometry args={[radius, 1]} />
        <meshStandardMaterial color={index % 2 ? colors.land : colors.growth} flatShading />
      </mesh>
    ))}
  </group>;
}

function ShoreDetails({ colors, theme }) {
  return EDGE.filter((_, index) => index % 3 === 0).map(([x, z], index) => (
    <group key={index} position={[x * 0.94, 0, z * 0.94]} rotation={[0, index * 1.6, 0]}>
      <mesh position={[0, 0.05, 0]} scale={[1.3, 0.42, 0.88]}>
        <dodecahedronGeometry args={[0.61 + (index % 3) * 0.22, 0]} />
        <meshStandardMaterial color={colors.rock} flatShading />
      </mesh>
      {theme === "forest" && index % 2 === 0 ? <>
        <Tree at={[0.65, 0, 0.38]} size={0.84} colors={colors} />
        <Tree at={[-0.53, 0, 0.74]} size={0.56} colors={colors} />
      </> : null}
      {theme === "workshop" && index % 3 === 0 ? <>
        <Box at={[0.73, 0.32, 0.44]} size={[0.77, 0.64, 0.62]} color="#786452" />
        <Box at={[0.73, 0.35, 0.764]} size={[0.61, 0.075, 0.028]} color="#d8b37c" />
      </> : null}
    </group>
  ));
}

function Boardwalk({ colors }) {
  return <>
    <Disc at={[0, 0.044, -0.25]} radius={2.7} color="#507b77" sides={23} />
    <Disc at={[0.27, 0.052, -0.36]} radius={2.13} color={colors.water} sides={20} />
    <Ring at={[0.27, 0.066, -0.36]} radius={1.49} tube={0.022} color="#8cbbb0" rotation={HORIZONTAL} />
    {Array.from({ length: 10 }, (_, index) => <Box key={index} at={[-2.4 + index * 0.53, 0.24, 0.11]}
      size={[0.49, 0.17, 1.04]} color={index % 2 ? "#aa875e" : "#94764b"} />)}
    <Tree at={[-1.75, 0, -1.75]} size={1.3} colors={colors} />
    <Tree at={[1.92, 0, -1.35]} size={0.94} colors={colors} />
  </>;
}

function ThemeLandmark({ colors, theme, index }) {
  if (theme === "workshop") {
    if (index === 0) return <DockCrane colors={colors} />;
    return index % 2 ? <Turbine colors={colors} /> : <SolarArray colors={colors} />;
  }
  if (theme === "observatory") {
    return <group scale={index % 2 ? 0.7 : 1.04}><ObservatoryDish colors={colors} /></group>;
  }
  if (theme === "forest") {
    return index % 2 ? <Boardwalk colors={colors} /> : <>
      <Tree at={[0, 0, -0.6]} colors={colors} size={1.66} />
      <Tree at={[-1.45, 0, 0.6]} colors={colors} size={0.95} />
      <Tree at={[1.38, 0, 0.8]} colors={colors} size={1.22} />
      <Tree at={[-1.33, 0, -1.5]} colors={colors} size={0.91} />
      <Tree at={[1.41, 0, -1.25]} colors={colors} size={1.15} />
    </>;
  }
  return <>
    <Arch radius={1.12} color={colors.path} />
    <Arch radius={0.69} color={colors.rock} depth={0.38} />
    <Box at={[0, 0.1, 0.26]} size={[3.2, 0.2, 1.43]} color={colors.rock} />
    <Box at={[-1.63, 0.33, -0.2]} size={[0.4, 0.66, 0.55]} color={colors.path} rotation={[0, 0.3, -0.24]} />
  </>;
}

export function LandscapeDetails({ locations, colors, theme }) {
  return <>
    <ShoreDetails colors={colors} theme={theme} />
    {locations.map((site, index) => {
      const angle = site.angle + Math.PI / locations.length;
      const radius = index % 2 ? 20.2 : 19.8;
      return <group key={site.id} position={[Math.cos(angle) * radius, 0, Math.sin(angle) * radius]} rotation={[0, -Math.PI / 2 - angle, 0]}>
        <Disc at={[0, 0.012, 0]} radius={2.45} color={colors.shore} opacity={0.42} />
        <ThemeLandmark colors={colors} theme={theme} index={index} />
      </group>;
    })}
  </>;
}

export function StationBuilding({ station, colors, theme, color }) {
  const lab = station.type === "interactive";
  const summit = station.type === "quiz";
  const wall = theme === "archive" ? colors.path : colors.facade;
  return <group position={[station.x, 0, station.z]} rotation={[0, -Math.PI / 2 - station.angle, 0]}>
    <group position={[0, 0, -6.8]}>
      <Disc at={[0, 0.008, -0.2]} radius={3.34} color={colors.shore} opacity={0.43} />
      <Box at={[0, 0.11, 0]} size={[5.8, 0.22, 4.05]} color={colors.rock} />
      <Box at={[0, 0.24, 0]} size={[5.25, 0.22, 3.52]} color={wall} />
      <Box at={[0, 0.12, 2.12]} size={[1.8, 0.24, 0.43]} color={wall} />
      <Box at={[0, 1.49, -0.52]} size={[4.6, 2.33, 2.42]} color={wall} />
      <Box at={[0, 1.25, 0.73]} size={[1, 1.83, 0.09]} color={colors.shore} />
      {[-1.57, 1.57].map((x) => <group key={x} position={[x, 0, 0]}>
        <Box at={[0, 1.55, 0.76]} size={[1.21, 1.11, 0.105]} color={colors.shore} />
        <Box at={[0, 1.55, 0.824]} size={[1.01, 0.88, 0.034]} color={color} glow />
        <Box at={[0, 1.55, 0.86]} size={[0.065, 0.97, 0.05]} color={wall} />
        <Box at={[0, 1.02, 0.87]} size={[1.37, 0.12, 0.29]} color={TRIM} />
      </group>)}
      <Box at={[0, 2.53, 0.81]} size={[4.88, 0.15, 0.35]} color={colors.shore} />
      <Box at={[0, 2.26, 0.98]} size={[0.62, 0.085, 0.18]} color={color} glow />
      {[-1.65, 0, 1.65].map((x) => <Box key={x} at={[x, 1.93, -1.74]}
        size={[0.74, 0.19, 0.04]} color={colors.roof} />)}
      {[-2.32, 2.32].map((x) => <group key={x} position={[x, 1.47, -0.63]}>
        <Box size={[0.09, 0.88, 1.27]} color={colors.shore} />
        <Box at={[Math.sign(x) * 0.05, 0.02, 0]} size={[0.035, 0.69, 1.04]} color={color} glow />
        <Box at={[Math.sign(x) * 0.08, 0.01, 0]} size={[0.034, 0.82, 0.06]} color={wall} />
      </group>)}
      {theme === "archive" || summit ? <group position={[0, 0.32, 1.2]}>
        <Arch radius={0.89} color={wall} depth={0.34} />
        <Box at={[0, 2.43, -0.95]} size={[4.95, 0.39, 2.66]} color={colors.rock} />
      </group> : lab && theme === "observatory" ? <>
        <Column at={[0, 2.75, -0.48]} radii={[1.49, 1.58]} height={0.26} color="#899c9f" />
        <mesh position={[0, 2.89, -0.48]}>
          <sphereGeometry args={[1.4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={color} roughness={0.26} metalness={0.26} />
        </mesh>
        <Ring at={[0, 2.9, -0.48]} radius={1.44} color={TRIM} rotation={HORIZONTAL} />
      </> : <>
        <Box at={[0, 2.77, -0.55]} size={[5.18, 0.24, 3.3]} color={colors.roof} />
        {theme === "forest" ? [-1, 1].map((side) => <Box key={side} at={[0, 3.07, -0.55 + side * 0.76]}
          size={[5.12, 0.16, 1.77]} color={side > 0 ? colors.roof : colors.rock} rotation={[side * 0.33, 0, 0]} />) : <>
          <Box at={[0, 2.96, -0.59]} size={[4.6, 0.17, 2.77]} color={colors.rock} />
          <Box at={[-1.25, 3.19, -0.86]} size={[0.83, 0.37, 0.84]} color={colors.facade} />
          {[-0.42, 0, 0.42].map((offset) => <Box key={offset} at={[1.24 + offset, 3.1, -0.45]}
            size={[0.37, 0.09, 1.07]} color={color} metalness={0.3} />)}
        </>}
      </>}
      {lab ? <group position={[2.02, 0.22, 1.68]} scale={0.78}>
        {station.widgetType === "visualization3d" ? <Specimen color={color} />
          : station.widgetType === "diagram" ? <EvidenceBoard color={color} />
            : <CircuitConsole color={color} />}
      </group> : null}
    </group>
  </group>;
}

export function ArrivalPlaza({ colors }) {
  return <>
    <Column at={[0, 0.013, 0]} radii={[3.3, 3.42]} height={0.09} color={colors.rock} sides={28} />
    <Disc at={[0, 0.062, 0]} radius={2.95} color={colors.shore} sides={28} />
    <Ring at={[0, 0.077, 0]} radius={2.81} tube={0.038} color={TRIM} rotation={HORIZONTAL} />
    <Ring at={[0, 0.071, 0]} radius={2.24} tube={0.021} color={colors.beacon} rotation={HORIZONTAL} />
    {Array.from({ length: 8 }, (_, index) => <group key={index} rotation={[0, index * Math.PI / 4, 0]}>
      <Box at={[0, 0.085, 2.56]} size={[0.065, 0.015, 0.35]} color={index % 2 ? colors.beacon : TRIM} glow />
    </group>)}
  </>;
}
