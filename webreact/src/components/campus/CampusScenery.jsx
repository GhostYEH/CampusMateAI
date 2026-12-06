import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";

/* ── geometry helpers ─────────────────────────────────────────────── */

function roundedRectShape(width, depth, radius) {
  const x = -width / 2;
  const y = -depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + radius, y);
  shape.lineTo(x + width - radius, y);
  shape.absarc(x + width - radius, y + radius, radius, -Math.PI / 2, 0, false);
  shape.lineTo(x + width, y + depth - radius);
  shape.absarc(x + width - radius, y + depth - radius, radius, 0, Math.PI / 2, false);
  shape.lineTo(x + radius, y + depth);
  shape.absarc(x + radius, y + depth - radius, radius, Math.PI / 2, Math.PI, false);
  shape.lineTo(x, y + radius);
  shape.absarc(x + radius, y + radius, radius, Math.PI, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function slabGeometry(width, depth, radius, thickness, bevel = 0.14) {
  const geometry = new THREE.ExtrudeGeometry(roundedRectShape(width, depth, radius), {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 18,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function stadiumShape(width, depth) {
  const radius = depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2 + radius, -depth / 2);
  shape.lineTo(width / 2 - radius, -depth / 2);
  shape.absarc(width / 2 - radius, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-width / 2 + radius, depth / 2);
  shape.absarc(-width / 2 + radius, 0, radius, Math.PI / 2, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function flatShapeGeometry(shape) {
  const geometry = new THREE.ShapeGeometry(shape, 32);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/* ── island base ──────────────────────────────────────────────────── */

function IslandBase() {
  const grass = useMemo(() => slabGeometry(23, 16.5, 3.2, 0.3, 0.08), []);
  const soil = useMemo(() => slabGeometry(21.9, 15.4, 2.9, 1.38, 0.2), []);
  const rock = useMemo(() => slabGeometry(19.4, 13, 2.6, 0.3, 0.16), []);

  return (
    <group>
      <mesh geometry={grass} position={[0, -0.3, 0]} receiveShadow>
        <meshStandardMaterial color={C.grass} roughness={1} />
      </mesh>
      <mesh geometry={soil} position={[0, -1.66, 0]} receiveShadow>
        <meshStandardMaterial color={C.soil} roughness={1} />
      </mesh>
      <mesh geometry={soil} position={[0, -1.85, 0]} scale={[0.985, 1, 0.985]}>
        <meshStandardMaterial color={C.soilDeep} roughness={1} />
      </mesh>
      <mesh geometry={rock} position={[0, -1.5, 0]}>
        <meshStandardMaterial color={C.soilBottom} roughness={1} />
      </mesh>
    </group>
  );
}

/* ── paving ───────────────────────────────────────────────────────── */

function Path({ x, z, width, depth }) {
  return (
    <RoundedBox args={[width, 0.06, depth]} radius={0.12} smoothness={2} position={[x, 0.03, z]} receiveShadow>
      <meshStandardMaterial color={C.path} roughness={0.96} />
    </RoundedBox>
  );
}

function Paving() {
  return (
    <group>
      <Path x={0} z={4.55} width={1.7} depth={6.1} />
      <Path x={0} z={1.0} width={16.6} depth={1.5} />
      <Path x={-4.8} z={-0.55} width={1.3} depth={3.1} />
      <Path x={4.7} z={-0.6} width={1.3} depth={3.2} />
      <Path x={-6.7} z={2.95} width={1.2} depth={3.9} />
      <Path x={4.9} z={2.95} width={1.2} depth={3.9} />
      <Path x={-9.55} z={-0.95} width={1.1} depth={3.9} />
      <Path x={0} z={-1.35} width={1.7} depth={1.0} />

      <mesh position={[0, 0.035, 1.0]} receiveShadow>
        <cylinderGeometry args={[2.35, 2.35, 0.07, 56]} />
        <meshStandardMaterial color={C.plaza} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.075, 1.0]} receiveShadow>
        <cylinderGeometry args={[1.72, 1.72, 0.03, 48]} />
        <meshStandardMaterial color={C.plazaInner} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.095, 1.0]}>
        <torusGeometry args={[2.02, 0.045, 8, 64]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.9} />
      </mesh>

      {[
        [-4.8, -1.85],
        [4.7, -2.2],
        [-6.7, 4.85],
        [4.9, 4.85],
        [-9.55, -2.75],
      ].map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, 0.075, z]} receiveShadow>
          <cylinderGeometry args={[0.92, 0.92, 0.05, 36]} />
          <meshStandardMaterial color={C.pad} roughness={0.94} />
        </mesh>
      ))}
    </group>
  );
}

/* ── front gate, fence and lamps ──────────────────────────────────── */

function FenceRail({ fromX, toX, y, z }) {
  const length = Math.abs(toX - fromX);
  return (
    <mesh position={[(fromX + toX) / 2, y, z]} castShadow>
      <boxGeometry args={[length, 0.055, 0.06]} />
      <meshStandardMaterial color={C.metal} roughness={0.55} metalness={0.25} />
    </mesh>
  );
}

function FencePosts({ fromX, toX, z }) {
  const posts = [];
  const count = Math.max(2, Math.round(Math.abs(toX - fromX) / 1.2));
  for (let index = 0; index <= count; index += 1) {
    const x = fromX + ((toX - fromX) * index) / count;
    posts.push(
      <mesh key={`${x.toFixed(2)}`} position={[x, 0.44, z]} castShadow>
        <boxGeometry args={[0.11, 0.88, 0.11]} />
        <meshStandardMaterial color={C.white} roughness={0.85} />
      </mesh>,
    );
  }
  return posts;
}

function GatePillar({ x, z }) {
  const light = useRef(null);
  useFrame(() => {
    if (light.current) light.current.intensity = campusEnvironment.night * 3.2;
  });

  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.78, 0]} castShadow>
        <boxGeometry args={[0.52, 1.56, 0.52]} />
        <meshStandardMaterial color={C.cream} roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <boxGeometry args={[0.66, 0.16, 0.66]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.92, 0]}>
        <sphereGeometry args={[0.23, 20, 16]} />
        <meshStandardMaterial color="#fff7df" emissive="#ffd489" emissiveIntensity={1.35} roughness={0.35} />
      </mesh>
      <pointLight ref={light} position={[0, 1.95, 0.12]} intensity={0} distance={6} color="#ffdca8" decay={2} />
    </group>
  );
}

function Stairs() {
  const steps = [0, 1, 2, 3];
  return (
    <group position={[0, 0, 8.2]}>
      <mesh position={[0, -0.05, 0.28]} receiveShadow>
        <boxGeometry args={[3.15, 0.18, 0.9]} />
        <meshStandardMaterial color={C.pathInner} roughness={0.92} />
      </mesh>
      {steps.map((step) => (
        <mesh key={step} position={[0, -0.2 - step * 0.19, 0.86 + step * 0.4]} receiveShadow castShadow>
          <boxGeometry args={[2.7 - step * 0.06, 0.18, 0.42]} />
          <meshStandardMaterial color={step % 2 ? C.path : C.pathInner} roughness={0.92} />
        </mesh>
      ))}
      <mesh position={[-1.45, -0.55, 1.22]} castShadow>
        <boxGeometry args={[0.22, 1.1, 1.7]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.95} />
      </mesh>
      <mesh position={[1.45, -0.55, 1.22]} castShadow>
        <boxGeometry args={[0.22, 1.1, 1.7]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.95} />
      </mesh>
    </group>
  );
}

function FrontFence() {
  const z = 7.42;
  return (
    <group>
      <FencePosts fromX={-9.9} toX={-1.25} z={z} />
      <FencePosts fromX={1.25} toX={9.9} z={z} />
      <FenceRail fromX={-9.9} toX={-1.25} y={0.36} z={z} />
      <FenceRail fromX={-9.9} toX={-1.25} y={0.68} z={z} />
      <FenceRail fromX={1.25} toX={9.9} y={0.36} z={z} />
      <FenceRail fromX={1.25} toX={9.9} y={0.68} z={z} />
      <GatePillar x={-1.25} z={z} />
      <GatePillar x={1.25} z={z} />
      <Stairs />
    </group>
  );
}

function LampPost({ position }) {
  const globe = useRef(null);
  const light = useRef(null);
  useFrame((state) => {
    const night = campusEnvironment.night;
    if (globe.current) {
      const base = 1.15 + Math.sin(state.clock.elapsedTime * 1.6 + position[0]) * 0.06;
      globe.current.material.emissiveIntensity = base * (0.5 + night * 2.6);
    }
    if (light.current) light.current.intensity = night * 2.1;
  });

  return (
    <group position={position}>
      <mesh position={[0, 0.07, 0]}>
        <cylinderGeometry args={[0.16, 0.2, 0.14, 12]} />
        <meshStandardMaterial color={C.metal} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.86, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, 1.65, 10]} />
        <meshStandardMaterial color="#5f6b60" roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 1.72, 0]} ref={globe}>
        <sphereGeometry args={[0.155, 16, 12]} />
        <meshStandardMaterial color="#fff8e6" emissive="#ffd78f" emissiveIntensity={1.15} roughness={0.4} />
      </mesh>
      <pointLight ref={light} position={[0, 1.75, 0.15]} intensity={0} distance={5} color="#ffdda6" decay={2} />    </group>
  );
}

/* ── greenery ─────────────────────────────────────────────────────── */

function Tree({ position, scale = 1, tone = 0, rotate = 0, sway = true }) {
  const canopy = useRef(null);
  useFrame((state) => {
    if (!canopy.current || !sway) return;
    canopy.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.6 + position[0] * 1.7) * 0.018;
  });

  const greens = [C.foliage[tone % C.foliage.length], C.foliage[(tone + 1) % C.foliage.length], C.foliage[(tone + 2) % C.foliage.length]];

  return (
    <group position={position} rotation={[0, rotate, 0]} scale={scale}>
      <mesh position={[0, 0.72, 0]} castShadow>
        <cylinderGeometry args={[0.12, 0.17, 1.45, 8]} />
        <meshStandardMaterial color={C.trunk} roughness={1} />
      </mesh>
      <group ref={canopy} position={[0, 1.62, 0]}>
        <mesh position={[0, 0.32, 0]} scale={[1.02, 0.94, 1.02]} castShadow>
          <icosahedronGeometry args={[0.72, 1]} />
          <meshStandardMaterial color={greens[0]} flatShading roughness={0.92} />
        </mesh>
        <mesh position={[-0.42, 0.2, 0.16]} scale={[0.78, 0.72, 0.78]} castShadow>
          <icosahedronGeometry args={[0.62, 1]} />
          <meshStandardMaterial color={greens[1]} flatShading roughness={0.92} />
        </mesh>
        <mesh position={[0.42, 0.16, -0.12]} scale={[0.72, 0.66, 0.72]} castShadow>
          <icosahedronGeometry args={[0.6, 1]} />
          <meshStandardMaterial color={greens[2]} flatShading roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}

function Bush({ position, scale = 1, tone = 0 }) {
  const color = C.foliage[tone % C.foliage.length];
  return (
    <group position={position} scale={scale}>
      <mesh position={[0, 0.24, 0]} scale={[1.25, 0.72, 1]} castShadow>
        <icosahedronGeometry args={[0.38, 1]} />
        <meshStandardMaterial color={color} flatShading roughness={0.95} />
      </mesh>
      <mesh position={[0.26, 0.2, 0.1]} scale={[0.8, 0.62, 0.8]} castShadow>
        <icosahedronGeometry args={[0.3, 1]} />
        <meshStandardMaterial color={C.foliage[(tone + 1) % C.foliage.length]} flatShading roughness={0.95} />
      </mesh>
    </group>
  );
}

const TREES = [
  { p: [-10.4, 0, 6.35], s: 1.05, tone: 1, r: 0.4 },
  { p: [-2.9, 0, 6.9], s: 0.9, tone: 2, r: 1.2 },
  { p: [10.35, 0, 1.9], s: 1.12, tone: 0, r: 0.2 },
  { p: [9.65, 0, -7.0], s: 1.22, tone: 1, r: 2.4 },
  { p: [0.1, 0, -7.35], s: 0.94, tone: 2, r: 0.8 },
  { p: [-10.8, 0, 0.15], s: 1.05, tone: 0, r: 1.6 },
  { p: [-10.15, 0, 4.35], s: 0.78, tone: 3, r: 0.6 },
  { p: [2.45, 0, 5.9], s: 0.8, tone: 1, r: 2.0 },
  { p: [-3.55, 0, 4.55], s: 0.74, tone: 2, r: 0.9 },
  { p: [7.7, 0, 0.55], s: 0.88, tone: 3, r: 1.1 },
];

const BUSHES = [
  { p: [-0.65, 0, -2.25], s: 0.9, tone: 1 },
  { p: [-4.9, 0, -1.35], s: 0.8, tone: 0 },
  { p: [4.7, 0, -1.45], s: 0.82, tone: 2 },
  { p: [-6.7, 0, 5.85], s: 0.8, tone: 1 },
  { p: [4.9, 0, 5.55], s: 0.75, tone: 3 },
  { p: [-9.55, 0, -2.85], s: 0.8, tone: 0 },
  { p: [8.9, 0, 4.25], s: 0.72, tone: 2 },
  { p: [-1.95, 0, 6.95], s: 0.7, tone: 1 },
  { p: [1.95, 0, 6.95], s: 0.7, tone: 2 },
  { p: [-10.35, 0, 5.25], s: 0.78, tone: 3 },
  { p: [10.0, 0, 3.45], s: 0.72, tone: 0 },
  { p: [-3.0, 0, 4.05], s: 0.62, tone: 1 },
];

function FlowerPatch() {
  const petals = useRef(null);
  const centers = useRef(null);

  const flowers = useMemo(() => {
    const list = [];
    for (let index = 0; index < 14; index += 1) {
      const angle = (index / 14) * Math.PI * 2;
      list.push({ x: Math.cos(angle) * 2.62, z: 1.0 + Math.sin(angle) * 2.62, s: 0.9 + (index % 3) * 0.12 });
    }
    for (let index = 0; index < 9; index += 1) {
      list.push({ x: -2.55 + index * 0.55, z: 6.85, s: 0.8 + (index % 2) * 0.16 });
    }
    for (let index = 0; index < 6; index += 1) {
      list.push({ x: -5.85 + index * 0.38, z: 5.65, s: 0.85 });
    }
    for (let index = 0; index < 6; index += 1) {
      list.push({ x: 3.35 + index * 0.4, z: 5.55, s: 0.82 });
    }
    return list;
  }, []);

  useLayoutEffect(() => {
    const dummy = new THREE.Object3D();
    flowers.forEach((flower, index) => {
      dummy.position.set(flower.x, 0.15, flower.z);
      dummy.scale.setScalar(flower.s);
      dummy.rotation.set(0, index * 0.7, 0);
      dummy.updateMatrix();
      petals.current?.setMatrixAt(index, dummy.matrix);
      dummy.position.y = 0.185;
      dummy.scale.setScalar(flower.s * 0.42);
      dummy.updateMatrix();
      centers.current?.setMatrixAt(index, dummy.matrix);
    });
    if (petals.current) petals.current.instanceMatrix.needsUpdate = true;
    if (centers.current) centers.current.instanceMatrix.needsUpdate = true;
  }, [flowers]);

  return (
    <group>
      <instancedMesh ref={petals} args={[undefined, undefined, flowers.length]} castShadow={false}>
        <sphereGeometry args={[0.085, 6, 5]} />
        <meshStandardMaterial color={C.flower} roughness={0.9} />
      </instancedMesh>
      <instancedMesh ref={centers} args={[undefined, undefined, flowers.length]}>
        <sphereGeometry args={[0.085, 5, 4]} />
        <meshStandardMaterial color={C.gold} roughness={0.8} />
      </instancedMesh>
    </group>
  );
}

/* ── street furniture ─────────────────────────────────────────────── */

function Bench({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.42, 0]} castShadow>
        <boxGeometry args={[1.16, 0.07, 0.4]} />
        <meshStandardMaterial color={C.wood} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.55, -0.19]} rotation={[-0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.16, 0.26, 0.06]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
      {[-0.44, 0.44].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 0.21, 0.14]}>
            <boxGeometry args={[0.07, 0.42, 0.07]} />
            <meshStandardMaterial color="#5f685d" roughness={0.6} metalness={0.25} />
          </mesh>
          <mesh position={[0, 0.21, -0.14]}>
            <boxGeometry args={[0.07, 0.42, 0.07]} />
            <meshStandardMaterial color="#5f685d" roughness={0.6} metalness={0.25} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function SportsField() {
  const trackShape = useMemo(() => stadiumShape(4.3, 2.6), []);
  const fieldShape = useMemo(() => stadiumShape(2.9, 1.36), []);
  const trackGeo = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(trackShape, { depth: 0.06, bevelEnabled: false, curveSegments: 32 });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, [trackShape]);
  const fieldGeo = useMemo(() => flatShapeGeometry(fieldShape), [fieldShape]);
  const laneLines = useMemo(() => {
    const groups = [];
    for (const [width, depth] of [[3.86, 2.2], [3.42, 1.82]]) {
      const points = stadiumShape(width, depth).getPoints(80);
      const positions = new Float32Array(points.length * 3);
      points.forEach((point, index) => {
        positions[index * 3] = point.x;
        positions[index * 3 + 1] = 0;
        positions[index * 3 + 2] = -point.y;
      });
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
      groups.push(geometry);
    }
    return groups;
  }, []);

  return (
    <group position={[8.85, 0.02, 5.8]}>
      <mesh geometry={trackGeo} receiveShadow>
        <meshStandardMaterial color="#cf8f6b" roughness={0.98} />
      </mesh>
      <mesh geometry={fieldGeo} position={[0, 0.075, 0]} receiveShadow>
        <meshStandardMaterial color="#93b25a" roughness={1} />
      </mesh>
      {laneLines.map((geometry, index) => (
        <lineLoop key={index} geometry={geometry} position={[0, 0.095, 0]}>
          <lineBasicMaterial color="#fbf7ea" transparent opacity={0.9} />
        </lineLoop>
      ))}
      {[-1.28, 1.28].map((x) => (
        <group key={x} position={[x, 0.08, 0]}>
          <mesh position={[0, 0.32, 0]}>
            <boxGeometry args={[0.05, 0.64, 0.05]} />
            <meshStandardMaterial color="#f7f4e9" roughness={0.8} />
          </mesh>
          <mesh position={[x > 0 ? 0.11 : -0.11, 0.55, 0]}>
            <boxGeometry args={[0.22, 0.3, 0.03]} />
            <meshStandardMaterial color="#f7f4e9" roughness={0.8} />
          </mesh>
        </group>
      ))}
      {[[-1.95, -1.2], [1.95, -1.2], [-1.95, 1.2], [1.95, 1.2]].map(([x, z]) => (
        <group key={`${x}-${z}`} position={[x, 0, z]}>
          <mesh position={[0, 0.28, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.56, 6]} />
            <meshStandardMaterial color="#f2ecd9" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.58, 0]}>
            <boxGeometry args={[0.2, 0.1, 0.02]} />
            <meshStandardMaterial color="#e7b16b" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ── scenery root ─────────────────────────────────────────────────── */

export default function CampusScenery({ reducedMotion = false }) {
  return (
    <group>
      <IslandBase />
      <Paving />
      <FrontFence />
      <SportsField />
      <group position={[0.1, 0.08, 0.9]}>
        <mesh receiveShadow>
          <cylinderGeometry args={[1.2, 1.32, 0.22, 36]} />
          <meshStandardMaterial color={C.pathBorder} roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.13, 0]} receiveShadow>
          <cylinderGeometry args={[1.02, 1.02, 0.06, 36]} />
          <meshStandardMaterial color={C.soil} roughness={1} />
        </mesh>
      </group>
      <Tree position={[0.1, 0.18, 0.9]} scale={1.3} tone={1} rotate={0.55} sway={!reducedMotion} />
      {TREES.map((tree, index) => (
        <Tree
          key={`tree-${index}`}
          position={tree.p}
          scale={tree.s}
          tone={tree.tone}
          rotate={tree.r}
          sway={!reducedMotion}
        />
      ))}
      {BUSHES.map((bush, index) => (
        <Bush key={`bush-${index}`} position={bush.p} scale={bush.s} tone={bush.tone} />
      ))}
      <FlowerPatch />
      <Bench position={[-2.95, 0.02, 2.7]} rotation={0.6} />
      <Bench position={[-9.15, 0.02, 5.95]} rotation={-0.5} />
      <Bench position={[6.55, 0.02, 6.5]} rotation={-1.15} />
      <LampPost position={[-1.35, 0, 6.2]} />
      <LampPost position={[1.35, 0, 4.35]} />
      <LampPost position={[-1.35, 0, 2.25]} />
      <LampPost position={[1.35, 0, 7.05]} />
    </group>
  );
}
