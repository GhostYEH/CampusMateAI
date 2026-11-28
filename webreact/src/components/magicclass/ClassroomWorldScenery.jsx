import React from "react";
import { useFrame } from "@react-three/fiber";
import { CanvasTexture, Color, DoubleSide, ExtrudeGeometry, RepeatWrapping, Shape, ShapeGeometry, SRGBColorSpace } from "three";
import ClassroomWorldArchitecture from "./ClassroomWorldArchitecture.jsx";

function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

const SHORES = {
  observatory: [1.1, 0.94, 4, 1.65],
  forest: [1.04, 1, 3, 2.7],
  archive: [1.12, 0.97, 5, 2.35],
  workshop: [1.09, 0.96, 4, 1.95],
};

function shoreOutline(theme) {
  const [wide, deep, lobes, relief] = SHORES[theme];
  return Array.from({ length: 64 }, (_, index) => {
    const angle = index / 64 * Math.PI * 2;
    const radius = 23.9 + Math.sin(angle * lobes + 1.1) * relief + Math.sin(angle * 7) * 0.52;
    return [Math.cos(angle) * radius * wide, Math.sin(angle) * radius * deep];
  });
}

export function useWorldTerrain(colors, theme) {
  const geometry = React.useMemo(() => {
    const shape = new Shape();
    shoreOutline(theme).forEach(([x, z], index) => index ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
    shape.closePath();
    const island = new ExtrudeGeometry(shape, { depth: 2.65, bevelEnabled: false });
    island.rotateX(-Math.PI / 2);
    island.translate(0, -2.65, 0);
    return island;
  }, [theme]);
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

const WATER_VERTEX = `
  varying vec3 worldPosition;
  void main() {
    worldPosition = (modelMatrix * vec4(position, 1.0)).xyz;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.0);
  }
`;

const WATER_FRAGMENT = `
  uniform vec3 deepWater;
  uniform vec3 tide;
  uniform float elapsed;
  varying vec3 worldPosition;
  void main() {
    vec2 pos = worldPosition.xz;
    float distanceToLand = length(pos);
    float shelf = 1.0 - smoothstep(17.0, 43.0, distanceToLand);
    float flow = sin(pos.x * .30 + pos.y * .24 + sin(pos.y * .23) * 1.8 - elapsed * .14);
    float ripples = sin(pos.y * .85 - pos.x * .08 + flow * 1.2 + elapsed * .33);
    float foam = smoothstep(.64, .98, ripples) * (.45 + flow * .25);
    float rings = max(0.0, sin(distanceToLand * .59 + flow * .55 - elapsed * .18));
    vec3 color = mix(deepWater, tide, shelf * (.15 + .20 * foam + .10 * rings));
    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function WorldWater({ colors }) {
  const uniforms = React.useMemo(() => ({
    deepWater: { value: new Color(colors.water) },
    tide: { value: new Color(colors.beacon) },
    elapsed: { value: 0 },
  }), [colors]);
  const animated = React.useMemo(() => !window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);
  useFrame(({ clock }) => {
    if (animated) uniforms.elapsed.value = clock.elapsedTime;
  });
  return <mesh position={[0, -1.42, 0]} rotation={[-Math.PI / 2, 0, 0]}>
    <planeGeometry args={[240, 240]} />
    <shaderMaterial vertexShader={WATER_VERTEX} fragmentShader={WATER_FRAGMENT} uniforms={uniforms} />
  </mesh>;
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
  return shoreOutline(theme).filter((_, index) => index % 4 === 0).map(([x, z], index) => (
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
  const perimeter = [...locations].sort((first, second) => first.angle - second.angle);
  return <>
    <ShoreDetails colors={colors} theme={theme} />
    {perimeter.map((site, index) => {
      const next = perimeter[index + 1]?.angle ?? perimeter[0].angle + Math.PI * 2;
      const angle = (site.angle + next) / 2;
      const radius = index % 2 ? 20.2 : 18.7;
      return <group key={site.id} position={[Math.cos(angle) * radius, 0, Math.sin(angle) * radius]} rotation={[0, -Math.PI / 2 - angle, 0]}>
        <Disc at={[0, 0.012, 0]} radius={2.45} color={colors.shore} opacity={0.42} />
        <ThemeLandmark colors={colors} theme={theme} index={index} />
      </group>;
    })}
  </>;
}

function WetlandPool({ at, scale = 1, color }) {
  const geometry = React.useMemo(() => {
    const shore = new Shape();
    shore.moveTo(-2.2, -0.58);
    shore.bezierCurveTo(-3.05, 1.17, -0.92, 1.99, 0.94, 1.57);
    shore.bezierCurveTo(2.61, 1.26, 3.14, 0.0, 2.0, -0.73);
    shore.bezierCurveTo(0.84, -1.44, -1.39, -1.66, -2.2, -0.58);
    return new ShapeGeometry(shore, 22);
  }, []);
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return <group position={at} scale={scale}>
    <mesh geometry={geometry} position={[0, 0.045, 0]} rotation={HORIZONTAL} scale={[1.1, 1.17, 1]}>
      <meshStandardMaterial color="#84a477" roughness={0.76} />
    </mesh>
    <mesh geometry={geometry} position={[0, 0.052, 0]} rotation={HORIZONTAL}>
      <meshStandardMaterial color={color} roughness={0.37} metalness={0.15} />
    </mesh>
    <mesh geometry={geometry} position={[-0.24, 0.06, -0.13]} rotation={HORIZONTAL} scale={[0.74, 0.69, 1]}>
      <meshBasicMaterial color="#204e49" transparent opacity={0.4} depthWrite={false} />
    </mesh>
    {[[-1.2, 0.09, -0.8], [0.18, 0.09, 0.57], [1.32, 0.09, -0.4]].map((point, index) => (
      <Disc key={index} at={point} radius={index === 1 ? 0.33 : 0.24} color={index === 1 ? "#dce5a9" : "#92b77c"} sides={12} />
    ))}
  </group>;
}

function WetlandRelief() {
  return <group rotation={[0, 0.41, 0]}>
    <WetlandPool at={[0.7, 0, 0.68]} scale={1.19} color="#518d80" />
    <WetlandPool at={[-2.57, 0.003, -1.3]} scale={0.83} color="#649980" />
    <WetlandPool at={[2.63, 0.006, -2.12]} scale={0.7} color="#4d8982" />
    {Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      return <Box key={i} at={[-3.55 + t * 7.1, 0.12, 1.1 - Math.sin(t * Math.PI) * 0.93]}
        size={[0.5, 0.118, 1.09]} color={i % 2 ? "#bf956d" : "#a9805f"} />;
    })}
  </group>;
}

function ObservatoryRelief({ color }) {
  return <>
    {[2.84, 3.67, 4.47].map((radius, index) => (
      <mesh key={radius} position={[0, 0.024 + index * 0.001, 0]} rotation={HORIZONTAL} scale={[1.18, 0.79, 1]}>
        <ringGeometry args={[radius - 0.027, radius, 72, 1, index * 0.48, Math.PI * 1.72]} />
        <meshBasicMaterial color={color} transparent opacity={0.68 - index * 0.13} depthWrite={false} />
      </mesh>
    ))}
    {[[-2.1, 0, 0.63], [1.2, 0, -1.32], [3.18, 0, 0.92], [-0.51, 0, 1.93]].map(([x, , z], index) => (
      <Disc key={index} at={[x, 0.029, z]} radius={index % 2 ? 0.19 : 0.14} color={color} sides={12} />
    ))}
  </>;
}

function ArchiveRelief({ color }) {
  return <group rotation={[0, 0.49, 0]}>
    {[-1.3, -0.52, 0.42, 1.36].map((z, index) => (
      <mesh key={z} position={[index % 2 ? 0.48 : -0.45, 0.017 + index * 0.003, z]} rotation={HORIZONTAL} scale={[1.27, 0.57, 1]}>
        <circleGeometry args={[2.75, 35]} />
        <meshBasicMaterial color={index % 2 ? color : "#ad745d"} transparent opacity={0.28} depthWrite={false} />
      </mesh>
    ))}
    {[-2.7, -1.26, 0.2, 1.67, 2.93].map((x, index) => (
      <Disc key={x} at={[x, 0.043, Math.sin(index * 0.68) * 0.83 - 0.31]} radius={0.19} color={color} sides={4} />
    ))}
  </group>;
}

function WorkshopRelief({ color }) {
  return <group rotation={[0, -0.33, 0]}>
    {[-0.89, 0, 0.89].map((z) => <group key={z} position={[0, 0, z]}>
      <Box at={[0.72, 0.033, 0]} size={[6.45, 0.033, 0.061]} color={color} glow />
      <Disc at={[-2.52, 0.056, 0]} radius={0.125} color={color} sides={6} />
      <Disc at={[3.99, 0.056, 0]} radius={0.125} color={color} sides={6} />
    </group>)}
  </group>;
}

const WORLD_RELIEFS = { observatory: ObservatoryRelief, forest: WetlandRelief, archive: ArchiveRelief, workshop: WorkshopRelief };
const RELIEF_SITES = [[10, 7], [8, 11], [12, 2], [-4, 9], [-11, 5], [4, -6]];

export function WorldRelief({ locations, theme, colors }) {
  const Relief = WORLD_RELIEFS[theme];
  const [x, z] = RELIEF_SITES.find(([x, z]) => locations.every((station) => Math.hypot(station.x - x, station.z - z) > 5.1)) ?? RELIEF_SITES[0];
  return <group position={[x, 0, z]}><Relief color={colors.beacon} /></group>;
}

export function StationBuilding({ station, colors, theme, color }) {
  return <group position={[station.x, 0, station.z]} rotation={[0, -Math.PI / 2 - station.angle, 0]}>
    <group position={[0, 0, -4.95]}>
      <Disc at={[0, 0.008, -0.2]} radius={3.05} color={colors.shore} opacity={0.26} />
      <ClassroomWorldArchitecture theme={theme} station={station} color={color} />
      {station.type === "interactive" ? <group position={[2.45, 0.24, 1.63]} scale={0.79}>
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
