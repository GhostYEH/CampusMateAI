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
  const grass = useMemo(() => slabGeometry(30, 19.2, 3.8, 0.3, 0.08), []);
  const soil = useMemo(() => slabGeometry(28.8, 18.1, 3.4, 1.48, 0.2), []);
  const rock = useMemo(() => slabGeometry(26, 16.3, 3.0, 0.3, 0.16), []);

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
      <Path x={0} z={5.05} width={1.9} depth={7.35} />
      <Path x={-6.0} z={7.4} width={12.0} depth={1.0} />
      <Path x={-8.7} z={8.6} width={9.0} depth={1.4} />
      <Path x={0} z={1.0} width={21.8} depth={1.6} />
      <Path x={-6.2} z={-1.55} width={1.4} depth={3.9} />
      <Path x={5.6} z={-1.55} width={1.4} depth={3.9} />
      <Path x={-11.6} z={2.7} width={1.3} depth={4.0} />
      <Path x={11.6} z={2.7} width={1.3} depth={4.0} />
      <Path x={-12.55} z={-1.15} width={1.2} depth={4.3} />
      <Path x={12.4} z={1.9} width={1.2} depth={2.6} />
      <Path x={0} z={-1.35} width={1.9} depth={1.0} />

      <mesh position={[0, 0.035, 1.0]} receiveShadow>
        <cylinderGeometry args={[2.62, 2.62, 0.07, 56]} />
        <meshStandardMaterial color={C.plaza} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.075, 1.0]} receiveShadow>
        <cylinderGeometry args={[1.92, 1.92, 0.03, 48]} />
        <meshStandardMaterial color={C.plazaInner} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.095, 1.0]}>
        <torusGeometry args={[2.22, 0.045, 8, 64]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.9} />
      </mesh>

      {[
        [-6.2, -3.35],
        [5.6, -3.65],
        [-12.0, 4.85],
        [11.2, 4.55],
        [-12.55, -3.35],
        [11.4, -2.0],
      ].map(([x, z]) => (
        <mesh key={`${x}-${z}`} position={[x, 0.075, z]} receiveShadow>
          <cylinderGeometry args={[0.98, 0.98, 0.05, 36]} />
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
    <group position={[0, 0, 9.4]}>
      <mesh position={[0, -0.05, 0.28]} receiveShadow>
        <boxGeometry args={[3.4, 0.18, 0.95]} />
        <meshStandardMaterial color={C.pathInner} roughness={0.92} />
      </mesh>
      {steps.map((step) => (
        <mesh key={step} position={[0, -0.2 - step * 0.19, 0.86 + step * 0.4]} receiveShadow castShadow>
          <boxGeometry args={[2.9 - step * 0.06, 0.18, 0.42]} />
          <meshStandardMaterial color={step % 2 ? C.path : C.pathInner} roughness={0.92} />
        </mesh>
      ))}
      <mesh position={[-1.55, -0.55, 1.22]} castShadow>
        <boxGeometry args={[0.24, 1.1, 1.7]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.95} />
      </mesh>
      <mesh position={[1.55, -0.55, 1.22]} castShadow>
        <boxGeometry args={[0.24, 1.1, 1.7]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.95} />
      </mesh>
    </group>
  );
}

function FrontFence() {
  const z = 8.6;
  return (
    <group>
      <FencePosts fromX={-3.1} toX={-1.35} z={z} />
      <FencePosts fromX={1.35} toX={13.2} z={z} />
      <FenceRail fromX={-3.1} toX={-1.35} y={0.36} z={z} />
      <FenceRail fromX={-3.1} toX={-1.35} y={0.68} z={z} />
      <FenceRail fromX={1.35} toX={13.2} y={0.36} z={z} />
      <FenceRail fromX={1.35} toX={13.2} y={0.68} z={z} />
      <GatePillar x={-1.35} z={z} />
      <GatePillar x={1.35} z={z} />
      <group position={[0, 0, z]}>
        <mesh position={[0, 2.28, 0]} castShadow>
          <boxGeometry args={[3.24, 0.14, 0.14]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
        <mesh position={[0, 2.09, 0.02]} castShadow>
          <boxGeometry args={[1.95, 0.46, 0.08]} />
          <meshStandardMaterial color={C.cream} roughness={0.86} />
        </mesh>
        <mesh position={[0, 2.09, 0.075]}>
          <torusGeometry args={[0.13, 0.035, 6, 16]} />
          <meshStandardMaterial color={C.gold} roughness={0.45} metalness={0.3} />
        </mesh>
        {[-1.35, 1.35].map((x) => (
          <mesh key={x} position={[x, 2.08, 0]}>
            <boxGeometry args={[0.1, 0.44, 0.1]} />
            <meshStandardMaterial color={C.creamDeep} roughness={0.86} />
          </mesh>
        ))}
      </group>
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
  { p: [-14.0, 0, 7.85], s: 1.05, tone: 1, r: 0.4 },
  { p: [-12.8, 0, 8.45], s: 0.82, tone: 2, r: 1.2 },
  { p: [13.9, 0, 8.1], s: 1.08, tone: 0, r: 0.2 },
  { p: [14.1, 0, 1.0], s: 1.14, tone: 1, r: 2.4 },
  { p: [13.8, 0, -8.3], s: 1.18, tone: 2, r: 0.8 },
  { p: [1.05, 0, -9.2], s: 1.0, tone: 0, r: 1.6 },
  { p: [-14.15, 0, 1.55], s: 1.06, tone: 3, r: 0.6 },
  { p: [-8.9, 0, -7.85], s: 0.96, tone: 1, r: 2.0 },
  { p: [3.1, 0, 5.7], s: 0.82, tone: 2, r: 0.9 },
  { p: [-4.6, 0, 2.55], s: 0.82, tone: 3, r: 1.1 },
  { p: [7.7, 0, 1.85], s: 0.9, tone: 0, r: 0.4 },
  { p: [-12.3, 0, -8.3], s: 1.02, tone: 2, r: 2.8 },
];

const BUSHES = [
  { p: [-0.7, 0, -2.45], s: 0.9, tone: 1 },
  { p: [-6.25, 0, -3.0], s: 0.8, tone: 0 },
  { p: [5.65, 0, -3.25], s: 0.82, tone: 2 },
  { p: [-12.0, 0, 5.55], s: 0.8, tone: 1 },
  { p: [11.2, 0, 5.15], s: 0.75, tone: 3 },
  { p: [-12.55, 0, -2.85], s: 0.8, tone: 0 },
  { p: [9.35, 0, 4.25], s: 0.72, tone: 2 },
  { p: [-2.2, 0, 7.55], s: 0.7, tone: 1 },
  { p: [2.2, 0, 7.55], s: 0.7, tone: 2 },
  { p: [-14.0, 0, 6.15], s: 0.78, tone: 3 },
  { p: [13.4, 0, 3.45], s: 0.72, tone: 0 },
  { p: [-4.0, 0, 4.15], s: 0.62, tone: 1 },
  { p: [10.0, 0, -2.95], s: 0.74, tone: 2 },
  { p: [6.35, 0, -1.7], s: 0.7, tone: 0 },
  { p: [-9.9, 0, 2.15], s: 0.65, tone: 3 },
  { p: [7.1, 0, 7.85], s: 0.68, tone: 1 },
];

function FlowerPatch() {
  const petals = useRef(null);
  const centers = useRef(null);

  const flowers = useMemo(() => {
    const list = [];
    for (let index = 0; index < 16; index += 1) {
      const angle = (index / 16) * Math.PI * 2;
      list.push({ x: Math.cos(angle) * 2.9, z: 1.0 + Math.sin(angle) * 2.9, s: 0.9 + (index % 3) * 0.12 });
    }
    for (let index = 0; index < 7; index += 1) {
      list.push({ x: -12.4 + index * 0.48, z: 7.9, s: 0.8 + (index % 2) * 0.16 });
    }
    for (let index = 0; index < 7; index += 1) {
      list.push({ x: 9.8 + index * 0.45, z: 7.9, s: 0.82 });
    }
    for (let index = 0; index < 6; index += 1) {
      list.push({ x: -8.9 + index * 0.42, z: 5.65, s: 0.85 });
    }
    for (let index = 0; index < 6; index += 1) {
      list.push({ x: 4.8 + index * 0.4, z: 5.5, s: 0.82 });
    }
    for (let index = 0; index < 7; index += 1) {
      const angle = (index / 7) * Math.PI * 2;
      list.push({ x: 5.8 + Math.cos(angle) * 1.62, z: 3.9 + Math.sin(angle) * 1.62, s: 0.72 });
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

/* ── pond + small campus props ────────────────────────────────────── */

function Pond({ position }) {
  const lilies = useMemo(() => ([
    [0.55, 0.32, 0.22, 0.7],
    [-0.38, 0.42, 0.18, 1.9],
    [0.08, -0.48, 0.2, 3.4],
    [-0.62, -0.22, 0.15, 4.8],
    [0.62, -0.18, 0.14, 2.6],
  ]), []);
  const reeds = useMemo(() => [
    [-1.55, 0.25, 0.9], [-1.38, -0.62, 1.1], [1.48, 0.5, 1.0],
    [1.35, -0.7, 0.85], [-0.85, 1.32, 0.95], [0.85, 1.28, 0.8],
  ], []);

  return (
    <group position={position}>
      <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.92, 40]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.98} />
      </mesh>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[1.62, 40]} />
        <meshStandardMaterial color={C.waterDeep} roughness={0.24} metalness={0.08} />
      </mesh>
      <mesh position={[0, 0.058, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.5, 40]} />
        <meshStandardMaterial color={C.water} roughness={0.16} metalness={0.1} transparent opacity={0.9} />
      </mesh>
      <mesh position={[0, 0.068, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.75, 0.075, 8, 48]} />
        <meshStandardMaterial color={C.stone} roughness={0.94} />
      </mesh>
      {Array.from({ length: 10 }, (_, index) => {
        const angle = (index / 10) * Math.PI * 2;
        const radius = 1.86 + (index % 2) * 0.12;
        return (
          <mesh
            key={index}
            position={[Math.cos(angle) * radius, 0.1 + (index % 3) * 0.03, Math.sin(angle) * radius]}
            rotation={[0, angle, 0]}
            scale={[0.24 + (index % 3) * 0.07, 0.16 + (index % 2) * 0.05, 0.2 + (index % 4) * 0.04]}
            castShadow
          >
            <dodecahedronGeometry args={[1, 0]} />
            <meshStandardMaterial color={index % 2 ? C.stone : C.stoneDeep} flatShading roughness={1} />
          </mesh>
        );
      })}
      {lilies.map(([x, z, scale, rotation], index) => (
        <group key={index} position={[x, 0.074, z]} rotation={[0, rotation, 0]} scale={scale}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.2, 12, 0.42, Math.PI * 1.72]} />
            <meshStandardMaterial color={C.foliage[index % C.foliage.length]} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
          {index % 2 === 0 ? (
            <mesh position={[0.02, 0.04, 0]}>
              <sphereGeometry args={[0.045, 6, 5]} />
              <meshStandardMaterial color={C.blossom} roughness={0.8} />
            </mesh>
          ) : null}
        </group>
      ))}
      <group position={[0, 0.06, 0]}>
        <mesh position={[0, 0.08, 0]} castShadow>
          <cylinderGeometry args={[0.26, 0.32, 0.18, 14]} />
          <meshStandardMaterial color={C.stone} roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.72, 0]}>
          <cylinderGeometry args={[0.03, 0.055, 1.26, 8]} />
          <meshStandardMaterial color={C.waterLight} transparent opacity={0.68} roughness={0.2} />
        </mesh>
        <mesh position={[0, 1.38, 0]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial color={C.waterLight} emissive="#9fdfe1" emissiveIntensity={0.3} roughness={0.2} />
        </mesh>
        <mesh position={[0, 1.38, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.44, 0.78, 14, 1, true]} />
          <meshStandardMaterial color={C.waterLight} transparent opacity={0.34} roughness={0.08} metalness={0.05} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index / 8) * Math.PI * 2;
          const radius = 0.28 + (index % 3) * 0.06;
          return (
            <mesh key={index} position={[Math.cos(angle) * radius, 1.24 + (index % 4) * 0.12, Math.sin(angle) * radius]}>
              <sphereGeometry args={[0.028, 6, 5]} />
              <meshStandardMaterial color={C.waterLight} transparent opacity={0.72} roughness={0.2} />
            </mesh>
          );
        })}
        <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.52, 0.012, 6, 32]} />
          <meshBasicMaterial color="#d8f2f2" transparent opacity={0.55} />
        </mesh>
      </group>
      {reeds.map(([x, z, scale], index) => (
        <group key={index} position={[x, 0.06, z]} scale={scale}>
          <mesh position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.012, 0.02, 0.48, 5]} />
            <meshStandardMaterial color="#6f8d4c" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <cylinderGeometry args={[0.035, 0.04, 0.12, 6]} />
            <meshStandardMaterial color="#9b7b4f" roughness={0.88} />
          </mesh>
        </group>
      ))}
      {[
        [0.42, 0.26, 0.22],
        [-0.5, -0.15, -0.5],
      ].map(([x, z, rotation], index) => (
        <group key={index} position={[x, 0.08, z]} rotation={[0, rotation, 0]} scale={0.85}>
          <mesh position={[0, 0.09, 0]} scale={[1.55, 1, 1]} castShadow>
            <sphereGeometry args={[0.12, 8, 6]} />
            <meshStandardMaterial color={C.white} roughness={0.9} />
          </mesh>
          <mesh position={[0.14, 0.19, 0]}>
            <sphereGeometry args={[0.075, 8, 6]} />
            <meshStandardMaterial color={C.white} roughness={0.9} />
          </mesh>
          <mesh position={[0.22, 0.18, 0]} rotation={[0, 0, -Math.PI / 2]}>
            <coneGeometry args={[0.032, 0.09, 6]} />
            <meshStandardMaterial color={C.gold} roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Bike({ position, rotation = 0, tone = C.roof }) {
  return (
    <group position={position} rotation={[0, rotation, 0]} scale={0.86}>
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.3, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[0.28, 0.022, 5, 14]} />
          <meshStandardMaterial color="#5a615b" roughness={0.65} metalness={0.2} />
        </mesh>
      ))}
      <mesh position={[0, 0.43, 0]} rotation={[0, 0, 0.62]}>
        <boxGeometry args={[0.62, 0.035, 0.035]} />
        <meshStandardMaterial color={tone} roughness={0.65} />
      </mesh>
      <mesh position={[0.06, 0.56, 0]} rotation={[0, 0, -0.35]}>
        <boxGeometry args={[0.5, 0.035, 0.035]} />
        <meshStandardMaterial color={tone} roughness={0.65} />
      </mesh>
      <mesh position={[-0.4, 0.37, 0]} rotation={[0, 0, 0.2]}>
        <boxGeometry args={[0.035, 0.36, 0.035]} />
        <meshStandardMaterial color={tone} roughness={0.65} />
      </mesh>
      <mesh position={[0.42, 0.55, 0]}>
        <boxGeometry args={[0.16, 0.035, 0.035]} />
        <meshStandardMaterial color="#5a615b" roughness={0.65} />
      </mesh>
      <mesh position={[0.42, 0.61, 0]}>
        <boxGeometry args={[0.12, 0.03, 0.16]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
      <mesh position={[-0.24, 0.61, 0]}>
        <boxGeometry args={[0.2, 0.04, 0.12]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
    </group>
  );
}

function BikeRack({ position }) {
  return (
    <group position={position} rotation={[0, 0.28, 0]}>
      {[-0.48, 0, 0.48].map((z, index) => (
        <Bike key={z} position={[0, 0.02, z]} tone={[C.roof, C.roofWarm, "#7f9f88"][index]} />
      ))}
      <mesh position={[0, 0.28, 0]}>
        <boxGeometry args={[0.06, 0.06, 1.55]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} metalness={0.3} />
      </mesh>
    </group>
  );
}

function RockCluster({ items }) {
  return (
    <group>
      {items.map(([x, z, scale, rotation], index) => (
        <mesh key={index} position={[x, 0.16 * scale, z]} rotation={[0, rotation, 0]} scale={[scale, scale * 0.72, scale * 0.88]} castShadow>
          <dodecahedronGeometry args={[0.55, 0]} />
          <meshStandardMaterial color={index % 2 ? C.stone : C.stoneDeep} flatShading roughness={1} />
        </mesh>
      ))}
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

function Student({ position, rotation = 0, tone = C.roof, pose = "walk", phase = 0, scale = 1 }) {
  const leftLeg = useRef(null);
  const rightLeg = useRef(null);
  const leftArm = useRef(null);
  const rightArm = useRef(null);
  const body = useRef(null);

  useFrame((state) => {
    const step = pose === "walk" ? Math.sin(state.clock.elapsedTime * 3.2 + phase) : 0;
    if (leftLeg.current) leftLeg.current.rotation.x = step * 0.42;
    if (rightLeg.current) rightLeg.current.rotation.x = -step * 0.42;
    if (leftArm.current) leftArm.current.rotation.x = -step * 0.3;
    if (rightArm.current) rightArm.current.rotation.x = step * 0.3;
    if (body.current) body.current.position.y = 0.02 + (pose === "walk" ? Math.abs(Math.sin(state.clock.elapsedTime * 3.2 + phase)) * 0.018 : 0);
  });

  return (
    <group position={position} rotation={[0, rotation, 0]} scale={scale}>
      <group ref={body}>
        {[-0.085, 0.085].map((x, index) => (
          <group key={x} ref={index === 0 ? leftLeg : rightLeg} position={[x, 0.62, 0]}>
            <mesh position={[0, -0.24, 0]} castShadow>
              <cylinderGeometry args={[0.055, 0.045, 0.48, 6]} />
              <meshStandardMaterial color="#4c5a66" roughness={0.9} />
            </mesh>
            <mesh position={[0, -0.49, 0.03]} castShadow>
              <boxGeometry args={[0.11, 0.07, 0.19]} />
              <meshStandardMaterial color="#3f484f" roughness={0.9} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.9, 0]} castShadow>
          <cylinderGeometry args={[0.16, 0.2, 0.5, 7]} />
          <meshStandardMaterial color={tone} roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.16, 0]}>
          <sphereGeometry args={[0.075, 7, 5]} />
          <meshStandardMaterial color="#efc8a5" roughness={0.9} />
        </mesh>
        <group position={[0, 1.31, 0]} rotation={[pose === "read" ? 0.32 : 0, 0, 0]}>
          <mesh castShadow>
            <sphereGeometry args={[0.145, 9, 7]} />
            <meshStandardMaterial color="#efc8a5" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.055, -0.02]} scale={[1.02, 0.65, 1.02]}>
            <sphereGeometry args={[0.15, 9, 7]} />
            <meshStandardMaterial color="#3d3631" roughness={0.95} />
          </mesh>
          {pose === "read" ? (
            <mesh position={[0, -0.22, 0.2]} rotation={[-0.35, 0, 0]} castShadow>
              <boxGeometry args={[0.3, 0.04, 0.22]} />
              <meshStandardMaterial color="#f7f0dd" roughness={0.9} />
            </mesh>
          ) : null}
        </group>
        {[-0.23, 0.23].map((x, index) => (
          <group key={x} ref={index === 0 ? leftArm : rightArm} position={[x, 1.09, 0]}>
            <mesh position={[0, -0.17, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.04, 0.34, 6]} />
              <meshStandardMaterial color={tone} roughness={0.9} />
            </mesh>
            <mesh position={[0, -0.35, 0]}>
              <sphereGeometry args={[0.047, 6, 5]} />
              <meshStandardMaterial color="#efc8a5" roughness={0.9} />
            </mesh>
          </group>
        ))}
        <mesh position={[0, 0.93, -0.17]} castShadow>
          <boxGeometry args={[0.26, 0.34, 0.15]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.92} />
        </mesh>
      </group>
    </group>
  );
}

function SportsField() {
  const trackShape = useMemo(() => stadiumShape(6.2, 3.7), []);
  const fieldShape = useMemo(() => stadiumShape(4.2, 2.25), []);
  const trackGeo = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(trackShape, { depth: 0.06, bevelEnabled: false, curveSegments: 32 });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }, [trackShape]);
  const fieldGeo = useMemo(() => flatShapeGeometry(fieldShape), [fieldShape]);
  const laneLines = useMemo(() => {
    const groups = [];
    for (const [width, depth] of [[5.7, 3.22], [5.22, 2.74]]) {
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
    <group position={[9.9, 0.02, 6.0]}>
      <mesh geometry={trackGeo} receiveShadow>
        <meshStandardMaterial color="#bd7048" roughness={0.98} />
      </mesh>
      <mesh geometry={fieldGeo} position={[0, 0.075, 0]} receiveShadow>
        <meshStandardMaterial color="#93b25a" roughness={1} />
      </mesh>
      {laneLines.map((geometry, index) => (
        <lineLoop key={index} geometry={geometry} position={[0, 0.095, 0]}>
          <lineBasicMaterial color="#fbf7ea" transparent opacity={0.9} />
        </lineLoop>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
        <ringGeometry args={[0.48, 0.53, 36]} />
        <meshBasicMaterial color="#fbf7ea" transparent opacity={0.86} side={THREE.DoubleSide} />
      </mesh>
      {[-2.1, 2.1].map((x) => (
        <group key={`goal-${x}`} position={[x, 0.08, 0]}>
          {[-0.95, 0.95].map((z) => (
            <mesh key={z} position={[0, 0.4, z]}>
              <boxGeometry args={[0.05, 0.8, 0.05]} />
              <meshStandardMaterial color="#f7f4e9" roughness={0.8} />
            </mesh>
          ))}
          <mesh position={[0, 0.8, 0]}>
            <boxGeometry args={[0.05, 0.05, 1.94]} />
            <meshStandardMaterial color="#f7f4e9" roughness={0.8} />
          </mesh>
        </group>
      ))}
      <group position={[-3.85, 0, 0]}>
        {[0, 1, 2, 3].map((step) => (
          <mesh key={step} position={[-step * 0.2, 0.1 + step * 0.12, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.24, 0.12 + step * 0.24, 3.05]} />
            <meshStandardMaterial color={step % 2 ? "#c8b49a" : "#d8c6aa"} roughness={0.94} />
          </mesh>
        ))}
        <mesh position={[-0.55, 1.0, 0]} castShadow>
          <boxGeometry args={[1.1, 0.08, 3.2]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
        </mesh>
        {[-1.45, 1.45].map((z) => (
          <mesh key={z} position={[-0.55, 0.5, z]}>
            <boxGeometry args={[0.06, 1.0, 0.06]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
          </mesh>
        ))}
      </group>
      <group position={[3.55, 0, 0]}>
        <mesh position={[0, 1.25, 0]} castShadow>
          <boxGeometry args={[0.16, 1.4, 2.2]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.7, 0]} rotation={[0, Math.PI / 2, 0]}>
          <boxGeometry args={[2.3, 0.9, 0.08]} />
          <meshStandardMaterial color="#f4ead4" roughness={0.82} />
        </mesh>
        {[-0.8, 0.8].map((z) => (
          <mesh key={z} position={[0, 0.55, z]}>
            <boxGeometry args={[0.07, 1.1, 0.07]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
          </mesh>
        ))}
      </group>
      {[[-3.4, -2.2], [3.4, -2.2]].map(([x, z]) => (
        <group key={`light-${x}-${z}`} position={[x, 0, z]}>
          <mesh position={[0, 1.15, 0]}>
            <cylinderGeometry args={[0.035, 0.045, 2.3, 6]} />
            <meshStandardMaterial color="#f2ecd9" roughness={0.82} />
          </mesh>
          <mesh position={[0, 2.35, 0]}>
            <boxGeometry args={[0.24, 0.12, 0.06]} />
            <meshStandardMaterial color="#e7b16b" roughness={0.85} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function WestFountain({ position }) {
  return (
    <group position={position} scale={0.62}>
      <Pond position={[0, 0.09, 0]} />
    </group>
  );
}

function SportsPavilion({ position }) {
  return (
    <group position={position}>
      <RoundedBox args={[2.4, 1.2, 1.6]} radius={0.08} smoothness={2} position={[0, 0.68, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 1.34, 0]} castShadow>
        <boxGeometry args={[2.7, 0.12, 1.9]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
      </mesh>
      <mesh position={[0, 1.0, 0.83]} castShadow>
        <boxGeometry args={[1.45, 0.62, 0.05]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.84} />
      </mesh>
      <mesh position={[0, 1.03, 0.87]}>
        <boxGeometry args={[1.22, 0.4, 0.035]} />
        <meshStandardMaterial color="#f0c981" emissive="#d99a48" emissiveIntensity={0.35} roughness={0.62} />
      </mesh>
      <mesh position={[0, 1.58, 0.3]} castShadow>
        <boxGeometry args={[1.8, 0.32, 0.06]} />
        <meshStandardMaterial color={C.roof} roughness={0.8} />
      </mesh>
      {[-1.15, 1.15].map((x) => (
        <mesh key={x} position={[x, 0.45, 0.55]} castShadow>
          <boxGeometry args={[0.08, 0.9, 0.08]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
        </mesh>
      ))}
      <mesh position={[0, 0.16, 0.1]} receiveShadow>
        <boxGeometry args={[2.7, 0.32, 1.9]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.96} />
      </mesh>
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
      <Pond position={[3.8, 0.09, 3.0]} />
      <WestFountain position={[-4.6, 0.02, 1.35]} />
      <SportsPavilion position={[4.2, 0, 8.35]} />
      <BikeRack position={[-10.9, 0, -2.9]} />
      <RockCluster items={[
        [-14.15, 3.35, 0.85, 0.4],
        [14.15, -2.15, 0.7, 1.5],
        [6.55, -8.95, 0.9, 2.2],
        [-1.15, -9.45, 0.72, 0.9],
        [12.95, 8.55, 0.62, 1.9],
      ]} />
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
      <Tree position={[-6.8, 0, 0.25]} scale={0.88} tone={2} rotate={1.2} sway={!reducedMotion} />
      <Tree position={[-2.75, 0, -2.15]} scale={0.78} tone={0} rotate={2.1} sway={!reducedMotion} />
      <Tree position={[5.15, 0, 9.05]} scale={0.86} tone={1} rotate={0.3} sway={!reducedMotion} />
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
      <Bench position={[-3.25, 0.02, 3.1]} rotation={0.62} />
      <Bench position={[-6.55, 0.02, 2.35]} rotation={1.25} />
      <Bench position={[6.4, 0.02, -0.25]} rotation={0.4} />
      <Bench position={[10.25, 0.02, -2.85]} rotation={-2.55} />
      <Bench position={[-13.15, 0.02, 5.6]} rotation={-0.55} />
      <Bench position={[8.15, 0.02, 7.75]} rotation={-1.15} />
      <Student position={[-0.55, 0, 3.9]} rotation={Math.PI} tone="#d98b72" pose="walk" phase={0.2} />
      <Student position={[0.55, 0, 2.15]} rotation={0.1} tone="#7d9fc4" pose="walk" phase={2.1} />
      <Student position={[7.25, 0, 2.35]} rotation={-1.35} tone="#e0b568" pose="read" phase={1.2} />
      <Student position={[2.65, 0, 3.6]} rotation={-0.45} tone="#93ac83" pose="stand" phase={2.7} />
      <Student position={[-5.85, 0, 2.25]} rotation={1.1} tone="#b58fb8" pose="read" phase={0.8} />
      <Student position={[5.65, 0, 6.9]} rotation={-1.8} tone="#d6a15f" pose="walk" phase={1.9} />
      <Student position={[12.35, 0, 7.65]} rotation={2.4} tone="#7fa9a0" pose="stand" phase={3.1} />
      <LampPost position={[-1.45, 0, 8.15]} />
      <LampPost position={[1.45, 0, 4.85]} />
      <LampPost position={[-1.45, 0, 2.25]} />
      <LampPost position={[1.45, 0, 7.95]} />
      <LampPost position={[-10.65, 0, 2.2]} />
      <LampPost position={[9.35, 0, 2.2]} />
      <LampPost position={[6.25, 0, -2.75]} />
      <LampPost position={[-4.8, 0, 5.55]} />
      <LampPost position={[-7.0, 0, 1.35]} />
      <LampPost position={[5.45, 0, 4.35]} />
    </group>
  );
}
