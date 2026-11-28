import React from "react";
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Quaternion, Vector3 } from "three";

const DECK = "#17272d";
const IVORY = "#f3e1bf";
const BRASS = "#be8655";

function Plinth({ size = 2.8, color, sides = 12 }) {
  return <>
    <mesh position={[0, 0.1, 0]}>
      <cylinderGeometry args={[size, size * 1.08, 0.22, sides]} />
      <meshStandardMaterial color={DECK} />
    </mesh>
    <mesh position={[0, 0.236, 0]}>
      <cylinderGeometry args={[size * 0.95, size, 0.065, sides]} />
      <meshStandardMaterial color={color} roughness={0.73} />
    </mesh>
  </>;
}

function Beam({ from, to, radius = 0.07, color = IVORY, glow = false }) {
  const a = new Vector3(...from);
  const b = new Vector3(...to);
  const direction = b.clone().sub(a);
  const orientation = new Vector3(0, 1, 0);
  const quaternion = new Quaternion().setFromUnitVectors(orientation, direction.clone().normalize());
  return <mesh position={a.lerp(b, 0.5)} quaternion={quaternion}>
    <cylinderGeometry args={[radius, radius, direction.length(), 6]} />
    <meshStandardMaterial color={color} emissive={color} emissiveIntensity={glow ? 0.55 : 0} />
  </mesh>;
}

function Rail({ points, radius = 0.045, color, glow = 0 }) {
  const curve = React.useMemo(() => new CatmullRomCurve3(points.map((point) => new Vector3(...point))), [points]);
  return <mesh>
    <tubeGeometry args={[curve, points.length * 3, radius, 5, false]} />
    <meshStandardMaterial color={color} roughness={0.54} emissive={color} emissiveIntensity={glow} />
  </mesh>;
}

function OrbitRing({ radius, tilt, color, glow = 0, at = [0, 0, 0], span = 2 * Math.PI, tube = 0.075 }) {
  return <mesh position={at} rotation={tilt}>
    <torusGeometry args={[radius, tube, 9, 72, span]} />
    <meshStandardMaterial color={color} metalness={0.35} roughness={0.36} emissive={color} emissiveIntensity={glow} />
  </mesh>;
}

function ArmillaryHall({ station, color }) {
  const lab = station.type === "interactive";
  return <>
    <Plinth color="#273e5b" />
    <group position={[0, lab ? 3.15 : 2.7, 0]}>
      <OrbitRing radius={2.7} tilt={[1.05, 0.45, -0.27]} color="#ccb999" tube={0.12} />
      <OrbitRing radius={2.55} tilt={[0.28, -0.75, -0.31]} color="#849dbf" tube={0.1} span={Math.PI * 1.83} />
      <OrbitRing radius={2.38} tilt={[1.2, -0.53, 0.48]} color={color} glow={0.58} tube={0.052} />
      <OrbitRing radius={1.95} tilt={[0.2, 1, 0]} color="#405775" tube={0.095} span={Math.PI * 1.5} />
      <mesh scale={[1, 0.96, 1]}>
        <icosahedronGeometry args={[lab ? 1.16 : 0.93, 2]} />
        <meshStandardMaterial color={lab ? "#a5b4dc" : "#607fae"} emissive="#3c5d92" emissiveIntensity={0.5}
          roughness={0.29} metalness={0.14} flatShading />
      </mesh>
      <OrbitRing radius={1.43} tilt={[0.77, 0.2, 0.39]} color="#e6d9be" tube={0.025} glow={0.38} />
      <mesh position={[1.38, 0.88, 0.27]}>
        <sphereGeometry args={[0.18, 14, 10]} />
        <meshStandardMaterial color="#ffd795" emissive="#ffd795" emissiveIntensity={0.72} />
      </mesh>
    </group>
    {[-1, 1].map((side) => (
      <Beam key={side} from={[side * 1.76, 0.27, -0.57]} to={[side * 1.2, 2.79, -0.43]}
        radius={0.13} color="#6883a0" />
    ))}
    <OrbitRing radius={2.54} at={[0, 0.3, 0]} tilt={[-Math.PI / 2, 0, 0]} color={color} tube={0.032} glow={0.54} />
  </>;
}

function leafPoint(t, gutter) {
  const spread = Math.pow(Math.sin(t * Math.PI), 0.75) * (2.45 - 0.5 * t);
  const x = (t - 0.5) * 6.42;
  return [x, 2.22 + 1.56 * t + 0.52 * Math.sin(t * Math.PI) - Math.abs(gutter) * spread * 0.48,
    gutter * spread + t * t * 0.76];
}

function LeafSkin({ side, color }) {
  const geometry = React.useMemo(() => {
    const vertices = [];
    const index = [];
    for (let row = 0; row <= 20; row += 1) {
      for (let column = 0; column <= 6; column += 1) {
        vertices.push(...leafPoint(row / 20, column / 6 * side));
        if (row && column) {
          const edge = row * 7 + column;
          index.push(edge - 8, edge - 7, edge, edge - 8, edge, edge - 1);
        }
      }
    }
    const roof = new BufferGeometry();
    roof.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
    roof.setIndex(index);
    roof.computeVertexNormals();
    return roof;
  }, [side]);
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry}>
    <meshStandardMaterial side={DoubleSide} color={color} roughness={0.46} metalness={0.12} />
  </mesh>;
}

const LEAF_STEPS = Array.from({ length: 12 }, (_, i) => i / 11);
const LEAF_RIBS = [0.21, 0.34, 0.47, 0.6, 0.73, 0.85];

function VeinPavilion({ color }) {
  return <>
    <Plinth size={2.85} color="#635844" sides={10} />
    <LeafSkin side={1} color="#357f67" />
    <LeafSkin side={-1} color="#75a278" />
    {[-1, 0, 1].map((side) => (
      <Rail key={side} points={LEAF_STEPS.map((t) => leafPoint(t, side))} radius={side ? 0.068 : 0.113} color={side ? "#aace8f" : IVORY} />
    ))}
    {LEAF_RIBS.map((t) => (
      <Rail key={t} points={[-1, -0.5, 0, 0.5, 1].map((side) => leafPoint(t + Math.abs(side) * 0.085, side))}
        radius={0.035} color="#c9dfaa" />
    ))}
    {[-1, 1].map((side) => (
      <Beam key={side} from={[side * 0.99, 0.27, -0.58]} to={leafPoint(side < 0 ? 0.26 : 0.72, -0.3)}
        radius={0.13} color="#bc9467" />
    ))}
    <OrbitRing radius={2.5} at={[0, 0.3, 0]} tilt={[-Math.PI / 2, 0, 0]} color={color} tube={0.023} glow={0.12} />
  </>;
}

function PageCanopy({ offset, color, side }) {
  const geometry = React.useMemo(() => {
    const vertices = [];
    const indices = [];
    for (let v = 0; v <= 2; v += 1) {
      for (let u = 0; u <= 16; u += 1) {
        const x = u / 16 * 3.1;
        vertices.push(side * x, 1.2 + x * 0.43 + x * x * 0.205 + offset, (v - 1) * 1.62);
        if (v && u) {
          const edge = v * 17 + u;
          indices.push(edge - 18, edge - 17, edge, edge - 18, edge, edge - 1);
        }
      }
    }
    const leaf = new BufferGeometry();
    leaf.setAttribute("position", new BufferAttribute(new Float32Array(vertices), 3));
    leaf.setIndex(indices);
    leaf.computeVertexNormals();
    return leaf;
  }, [offset, side]);
  React.useEffect(() => () => geometry.dispose(), [geometry]);
  return <>
    <mesh geometry={geometry}>
      <meshStandardMaterial side={DoubleSide} color={color} roughness={0.54} />
    </mesh>
    <Rail points={Array.from({ length: 8 }, (_, i) => {
      const x = i / 7 * 3.1;
      return [side * x, 1.2 + x * 0.43 + x * x * 0.205 + offset, 1.62];
    })} radius={0.03} color="#f7d293" />
  </>;
}

function FoldedArchive({ color }) {
  return <>
    <Plinth size={2.9} color="#5a453e" sides={10} />
    {[-1, 1].map((side) => (
      <group key={side} rotation={[0, side * 0.095, 0]}>
        <PageCanopy offset={-0.36} color="#805047" side={side} />
        <PageCanopy offset={0} color={side < 0 ? "#dfa672" : "#d08763"} side={side} />
        <PageCanopy offset={0.39} color={side < 0 ? "#f0c58f" : "#e9af7c"} side={side} />
        <Beam from={[side * 1.94, 0.25, -1.05]} to={[side * 2.05, 3.1, -1.05]} radius={0.14} color="#8d5946" />
      </group>
    ))}
    {[-0.97, 0, 0.97].map((z) => <Beam key={z} from={[0, 0.25, z]} to={[0, 1.39, z]} radius={0.125} color={BRASS} />)}
    <Beam from={[0, 1.39, -1.55]} to={[0, 1.39, 1.55]} radius={0.083} color={color} glow />
  </>;
}

function FluxFoundry({ color }) {
  return <>
    <Plinth size={2.95} color="#374149" sides={6} />
    {[0.48, 1.75, 3.05].map((height, index) => (
      <OrbitRing key={height} radius={2.32 - index * 0.24} at={[0, height, 0]} tilt={[-Math.PI / 2, 0, Math.PI / 6]}
        color={index === 1 ? color : "#d79963"} glow={index === 1 ? 0.55 : 0.1} tube={index === 1 ? 0.048 : 0.13} />
    ))}
    {Array.from({ length: 6 }, (_, index) => {
      const angle = index * Math.PI / 3;
      return <Beam key={angle} from={[Math.cos(angle) * 2.41, 0.32, Math.sin(angle) * 2.41]}
        to={[Math.cos(angle + 0.5) * 1.85, 3.1, Math.sin(angle + 0.5) * 1.85]} radius={0.13} color="#bb9379" />;
    })}
    <mesh position={[0, 1.53, 0]} rotation={[0.25, 0, Math.PI / 2.8]}>
      <capsuleGeometry args={[0.71, 1.68, 8, 18]} />
      <meshStandardMaterial color="#32626c" roughness={0.32} metalness={0.43} />
    </mesh>
    {[-0.66, -0.36, -0.06, 0.24, 0.54].map((x) => (
      <OrbitRing key={x} radius={0.78} at={[x, 1.53 - x * 0.515, 0]} tilt={[1.2, 0.23, -0.82]} color={color} glow={0.82} tube={0.043} />
    ))}
    <mesh position={[0.26, 3.34, -0.21]} rotation={[0.04, Math.PI / 6, -0.27]}>
      <cylinderGeometry args={[1.67, 2.19, 0.2, 6]} />
      <meshStandardMaterial color="#354953" metalness={0.48} roughness={0.34} />
    </mesh>
  </>;
}

const ARCHITECTURE = { observatory: ArmillaryHall, forest: VeinPavilion, archive: FoldedArchive, workshop: FluxFoundry };

export default function ClassroomWorldArchitecture({ theme, station, color }) {
  const Building = ARCHITECTURE[theme];
  return <group scale={station.type === "interactive" ? 1.08 : 0.82}>
    <Building color={color} station={station} />
  </group>;
}
