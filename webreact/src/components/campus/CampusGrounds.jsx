import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import {
  BUILDING_PADS,
  CAMPUS_WORLD,
  CONNECTORS,
  GATE_PLAZA,
  LAKE_PROMENADES,
  LIBRARY_PLAZA,
  ROADS,
} from "../../features/campus/campusLayout.js";
import { useTextTexture } from "./CampusSignKit.jsx";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";

/* ── geometry helpers ─────────────────────────────────────────────── */

export function roundedRectShape(width, depth, radius) {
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

export function slabGeometry(width, depth, radius, thickness, bevel = 0.14) {
  const geometry = new THREE.ExtrudeGeometry(roundedRectShape(width, depth, radius), {
    depth: thickness,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export function flatShapeGeometry(shape) {
  const geometry = new THREE.ShapeGeometry(shape, 40);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

/* ── island + lawns ───────────────────────────────────────────────── */

function IslandBase() {
  const grass = useMemo(() => slabGeometry(CAMPUS_WORLD.width, CAMPUS_WORLD.depth, 9.5, 0.3, 0.12), []);
  const soil = useMemo(() => slabGeometry(84.2, 56.2, 9, 1.45, 0.22), []);
  const soilLight = useMemo(() => slabGeometry(83.2, 55.2, 8.8, 0.45, 0.18), []);
  const rock = useMemo(() => slabGeometry(79.4, 51.4, 8.2, 0.35, 0.16), []);

  return (
    <group>
      <mesh geometry={grass} position={[0, -0.45, 0]} receiveShadow>
        <meshStandardMaterial color={C.grass} roughness={1} />
      </mesh>
      <mesh geometry={soilLight} position={[0, -1.5, 0]} receiveShadow>
        <meshStandardMaterial color={C.soil} roughness={1} />
      </mesh>
      <mesh geometry={soil} position={[0, -1.95, 0]} receiveShadow>
        <meshStandardMaterial color={C.soilDeep} roughness={1} />
      </mesh>
      <mesh geometry={rock} position={[0, -1.25, 0]}>
        <meshStandardMaterial color={C.soilBottom} roughness={1} />
      </mesh>
      <mesh geometry={rock} position={[0, -2.65, 0]} scale={[0.86, 1, 0.86]}>
        <meshStandardMaterial color="#6d4b38" roughness={1} />
      </mesh>
    </group>
  );
}

function LawnPatches() {
  const patches = useMemo(
    () => [
      { x: -22, z: -18, w: 25, d: 11, r: 4, color: C.grassLight },
      { x: 24, z: -18, w: 21, d: 10, r: 4, color: C.lawn },
      { x: 0, z: 13.5, w: 17, d: 8, r: 3.5, color: C.grassLight },
      { x: -27, z: 19.5, w: 15, d: 7, r: 3, color: C.lawnWarm },
      { x: 19, z: 20.8, w: 16, d: 4.6, r: 2, color: C.grassDeep },
      { x: 5, z: -13.5, w: 12, d: 3.2, r: 1.5, color: C.grassLight },
      { x: -31, z: 2.5, w: 10, d: 8, r: 2.5, color: C.lawn },
      { x: 33, z: 18, w: 8, d: 8, r: 2.5, color: C.lawnWarm },
    ],
    [],
  );
  return (
    <group>
      {patches.map((patch, index) => (
        <mesh
          key={index}
          geometry={flatShapeGeometry(roundedRectShape(patch.w, patch.d, patch.r))}
          position={[patch.x, 0.01 + index * 0.0015, patch.z]}
          receiveShadow
        >
          <meshStandardMaterial color={patch.color} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

/* ── road network ─────────────────────────────────────────────────── */

function RoadSegment({ from, to, width, kind = "paving", lift = 0 }) {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const angle = -Math.atan2(to[1] - from[1], to[0] - from[0]);
  const radius = 0.014;
  const asphalt = kind === "asphalt";
  return (
    <group position={[(from[0] + to[0]) / 2, lift, (from[1] + to[1]) / 2]} rotation={[0, angle, 0]}>
      <RoundedBox args={[length + width * 0.28, 0.045, width + 0.62]} radius={radius} smoothness={2} position={[0, 0.018, 0]} receiveShadow>
        <meshStandardMaterial color={asphalt ? C.stoneDeep : C.pathBorder} roughness={0.98} />
      </RoundedBox>
      <RoundedBox args={[length + width * 0.18, 0.035, width]} radius={radius} smoothness={2} position={[0, 0.043, 0]} receiveShadow>
        <meshStandardMaterial color={asphalt ? C.asphalt : C.path} roughness={0.96} />
      </RoundedBox>
      {asphalt && length > 4 && [-1, 1].map((side) => (
        <RoundedBox
          key={`verge-${side}`}
          args={[length + width * 0.16, 0.018, 1.35]}
          radius={0.02}
          smoothness={2}
          position={[0, 0.014, side * (width / 2 + 1.08)]}
          receiveShadow
        >
          <meshStandardMaterial color={C.grassDeep} roughness={1} />
        </RoundedBox>
      ))}
      {asphalt && [-1, 1].map((side) => (
        <mesh key={side} position={[0, 0.064, side * (width / 2 - 0.09)]}>
          <boxGeometry args={[length, 0.012, 0.06]} />
          <meshStandardMaterial color={C.asphaltLine} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function RoadNetwork() {
  return (
    <group>
      {ROADS.map((road) => (
        <group key={road.id}>
          {road.points.slice(0, -1).map((point, index) => (
            <RoadSegment key={index} from={point} to={road.points[index + 1]} width={road.width} kind={road.kind} />
          ))}
        </group>
      ))}
      {LAKE_PROMENADES.map((road) => (
        <group key={road.id}>
          {road.points.slice(0, -1).map((point, index) => (
            <RoadSegment key={index} from={point} to={road.points[index + 1]} width={road.width} kind="paving" lift={-0.0025} />
          ))}
        </group>
      ))}
      {CONNECTORS.map((road, roadIndex) => (
        <group key={roadIndex}>
          {road.points.slice(0, -1).map((point, index) => (
            <RoadSegment
              key={index}
              from={point}
              to={road.points[index + 1]}
              width={road.width}
              kind="paving"
              lift={-0.004 - (roadIndex % 5) * 0.0004}
            />
          ))}
        </group>
      ))}
    </group>
  );
}

function RingRoad() {
  const halfW = CAMPUS_WORLD.ringHalfWidth;
  const halfD = CAMPUS_WORLD.ringHalfDepth;
  const width = CAMPUS_WORLD.ringWidth;
  const sides = [
    { key: "south", position: [0, 0, halfD], args: [halfW * 2 + width, 0.055, width] },
    { key: "north", position: [0, 0, -halfD], args: [halfW * 2 + width, 0.055, width] },
    { key: "east", position: [halfW, 0, 0], args: [width, 0.055, halfD * 2 + width] },
    { key: "west", position: [-halfW, 0, 0], args: [width, 0.055, halfD * 2 + width] },
  ];
  return (
    <group>
      {sides.map((side) => (
        <RoundedBox
          key={`walk-${side.key}`}
          args={[side.args[0] + 2.2, 0.045, side.args[2] + 2.2]}
          radius={0.02}
          smoothness={4}
          position={[side.position[0], 0.02, side.position[2]]}
          receiveShadow
        >
          <meshStandardMaterial color={C.pathBorder} roughness={0.98} />
        </RoundedBox>
      ))}
      {sides.map((side) => (
        <RoundedBox
          key={`road-${side.key}`}
          args={side.args}
          radius={0.02}
          smoothness={4}
          position={[side.position[0], 0.045, side.position[2]]}
          receiveShadow
        >
          <meshStandardMaterial color={C.asphalt} roughness={0.96} />
        </RoundedBox>
      ))}
      {[
        { key: "inner-south", position: [0, 0.03, halfD - width / 2 - 0.45], args: [halfW * 2 - width, 0.035, 0.9] },
        { key: "inner-north", position: [0, 0.03, -halfD + width / 2 + 0.45], args: [halfW * 2 - width, 0.035, 0.9] },
        { key: "inner-east", position: [halfW - width / 2 - 0.45, 0.03, 0], args: [0.9, 0.035, halfD * 2 - width] },
        { key: "inner-west", position: [-halfW + width / 2 + 0.45, 0.03, 0], args: [0.9, 0.035, halfD * 2 - width] },
      ].map((side) => (
        <RoundedBox
          key={side.key}
          args={side.args}
          radius={0.015}
          smoothness={2}
          position={side.position}
          receiveShadow
        >
          <meshStandardMaterial color={C.stone} roughness={0.94} />
        </RoundedBox>
      ))}
      {[
        { key: "curb-south", position: [0, 0.065, halfD + width / 2 + 0.1], args: [halfW * 2 + width + 0.4, 0.04, 0.18] },
        { key: "curb-north", position: [0, 0.065, -halfD - width / 2 - 0.1], args: [halfW * 2 + width + 0.4, 0.04, 0.18] },
        { key: "curb-east", position: [halfW + width / 2 + 0.1, 0.065, 0], args: [0.18, 0.04, halfD * 2 + width + 0.4] },
        { key: "curb-west", position: [-halfW - width / 2 - 0.1, 0.065, 0], args: [0.18, 0.04, halfD * 2 + width + 0.4] },
      ].map((curb) => (
        <mesh key={curb.key} position={curb.position}>
          <boxGeometry args={curb.args} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

function Crosswalk({ x, z, width = 5.2, rotation = 0 }) {
  return (
    <group position={[x, 0, z]} rotation={[0, rotation, 0]}>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh key={index} position={[0, 0.07, (index - 2) * 0.92]}>
          <boxGeometry args={[width, 0.012, 0.5]} />
          <meshStandardMaterial color={C.asphaltLine} roughness={0.88} />
        </mesh>
      ))}
    </group>
  );
}

function RoadMarkings() {
  const ref = useRef();
  const matrices = useMemo(() => {
    const list = [];
    const pushDash = (ax, az, bx, bz, skipCenter = false) => {
      const length = Math.hypot(bx - ax, bz - az);
      const count = Math.floor(length / 2.6);
      const angle = -Math.atan2(bz - az, bx - ax);
      for (let index = 1; index < count; index += 1) {
        const t = index / count;
        const x = ax + (bx - ax) * t;
        const z = az + (bz - az) * t;
        if (skipCenter && Math.abs(x) < 3.2) continue;
        const matrix = new THREE.Matrix4();
        matrix.compose(
          new THREE.Vector3(x, 0.075, z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, angle, 0)),
          new THREE.Vector3(1, 1, 1),
        );
        list.push(matrix);
      }
    };
    ROADS.filter((road) => road.kind === "asphalt").forEach((road) => {
      road.points.slice(0, -1).forEach((point, index) => {
        const next = road.points[index + 1];
        pushDash(point[0], point[1], next[0], next[1], road.id === "main-gate" || road.id === "north-gate");
      });
    });
    pushDash(-33.4, 22.4, 33.4, 22.4, true);
    pushDash(-33.4, -22.4, 33.4, -22.4, true);
    pushDash(36.2, -21.6, 36.2, 21.6, true);
    pushDash(-36.2, -21.6, -36.2, 21.6, true);
    return list;
  }, []);

  useLayoutEffect(() => {
    if (!ref.current) return;
    matrices.forEach((matrix, index) => ref.current.setMatrixAt(index, matrix));
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [matrices]);

  return (
    <instancedMesh ref={ref} args={[undefined, undefined, matrices.length]}>
      <boxGeometry args={[0.8, 0.012, 0.13]} />
      <meshStandardMaterial color={C.asphaltLine} roughness={0.86} transparent opacity={0.82} />
    </instancedMesh>
  );
}

function BuildingPads() {
  return (
    <group>
      {BUILDING_PADS.map((pad) => (
        <group key={pad.id} position={[pad.x, 0, pad.z]} rotation={[0, pad.rotation, 0]}>
          <RoundedBox args={[pad.width, 0.055, pad.depth]} radius={0.02} smoothness={2} position={[0, 0.045, 0]} receiveShadow>
            <meshStandardMaterial color={C.pathInner} roughness={0.95} />
          </RoundedBox>
          <RoundedBox args={[pad.width - 0.5, 0.02, pad.depth - 0.5]} radius={0.008} smoothness={2} position={[0, 0.08, 0]} receiveShadow>
            <meshStandardMaterial color={C.pad} roughness={0.92} />
          </RoundedBox>
        </group>
      ))}
    </group>
  );
}

/* ── plaza + fountain ─────────────────────────────────────────────── */

function Fountain() {
  const jetGroup = useRef();
  const waterMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({
      color: C.waterLight,
      transparent: true,
      opacity: 0.72,
      emissive: "#8adfe3",
      emissiveIntensity: 0.18,
      roughness: 0.18,
      metalness: 0.05,
    }),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (jetGroup.current) {
      jetGroup.current.rotation.y = t * 0.35;
      jetGroup.current.children.forEach((child, index) => {
        const pulse = 0.88 + Math.sin(t * 2.4 + index * 0.8) * 0.12;
        child.scale.y = pulse;
      });
    }
    waterMaterial.emissiveIntensity = 0.15 + campusEnvironment.night * 0.55;
  });
  return (
    <group position={[0, 0, 1.2]} userData={{ noStaticMerge: true }}>
      <mesh position={[0, 0.20, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.35, 2.5, 0.34, 40]} />
        <meshStandardMaterial color={C.stone} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.39, 0]} receiveShadow>
        <cylinderGeometry args={[2.08, 2.08, 0.06, 36]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.43, 0]}>
        <cylinderGeometry args={[2.0, 2.0, 0.04, 36]} />
        <primitive object={waterMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.95, 1.05, 0.55, 24]} />
        <meshStandardMaterial color={C.stone} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.1, 0]} castShadow>
        <cylinderGeometry args={[1.5, 1.35, 0.14, 28]} />
        <meshStandardMaterial color={C.stone} roughness={0.88} />
      </mesh>
      <mesh position={[0, 1.18, 0]}>
        <cylinderGeometry args={[1.28, 1.28, 0.04, 28]} />
        <primitive object={waterMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 1.6, 0]} castShadow>
        <cylinderGeometry args={[0.34, 0.46, 0.95, 16]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, 2.1, 0]} castShadow>
        <cylinderGeometry args={[0.72, 0.55, 0.16, 20]} />
        <meshStandardMaterial color={C.stone} roughness={0.86} />
      </mesh>
      <mesh position={[0, 2.2, 0]}>
        <cylinderGeometry args={[0.58, 0.58, 0.04, 20]} />
        <primitive object={waterMaterial} attach="material" />
      </mesh>
      <mesh position={[0, 2.55, 0]}>
        <sphereGeometry args={[0.18, 14, 10]} />
        <meshStandardMaterial color={C.gold} roughness={0.35} metalness={0.45} />
      </mesh>
      <group ref={jetGroup}>
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index / 8) * Math.PI * 2;
          return (
            <mesh key={index} position={[Math.cos(angle) * 1.55, 1.45, Math.sin(angle) * 1.55]}>
              <cylinderGeometry args={[0.025, 0.04, 1.4, 6]} />
              <primitive object={waterMaterial} attach="material" />
            </mesh>
          );
        })}
        <mesh position={[0, 2.85, 0]}>
          <cylinderGeometry args={[0.035, 0.075, 1.2, 8]} />
          <primitive object={waterMaterial} attach="material" />
        </mesh>
      </group>
      <mesh position={[0, 0.46, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.03, 0.025, 6, 64]} />
        <meshStandardMaterial color={C.waterDeep} roughness={0.4} />
      </mesh>
    </group>
  );
}

function CentralPlaza() {
  const radial = useMemo(() => Array.from({ length: 12 }, (_, index) => (index / 12) * Math.PI * 2), []);
  return (
    <group position={[0, 0, 1.2]}>
      <mesh position={[0, 0.035, 0]} receiveShadow>
        <cylinderGeometry args={[7.2, 7.2, 0.07, 64]} />
        <meshStandardMaterial color={C.plaza} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.075, 0]} receiveShadow>
        <cylinderGeometry args={[6.1, 6.1, 0.04, 64]} />
        <meshStandardMaterial color={C.plazaInner} roughness={0.96} />
      </mesh>
      {[6.55, 4.15].map((radius) => (
        <mesh key={radius} position={[0, 0.095, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <torusGeometry args={[radius, 0.055, 8, 80]} />
          <meshStandardMaterial color={C.pathBorder} roughness={0.9} />
        </mesh>
      ))}
      {radial.map((angle, index) => (
        <mesh key={index} position={[Math.cos(angle) * 5.15, 0.09, Math.sin(angle) * 5.15]} rotation={[0, -angle, 0]}>
          <boxGeometry args={[2.0, 0.012, 0.06]} />
          <meshStandardMaterial color={C.pathBorder} roughness={0.92} />
        </mesh>
      ))}
      <Fountain />
    </group>
  );
}

function LibraryPlaza() {
  const { x, z, width, depth } = LIBRARY_PLAZA;
  return (
    <group position={[x, 0, z]}>
      <RoundedBox args={[width, 0.07, depth]} radius={0.015} smoothness={3} position={[0, 0.04, 0]} receiveShadow>
        <meshStandardMaterial color={C.plaza} roughness={0.96} />
      </RoundedBox>
      <mesh position={[0, 0.085, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.35, 0.05, 8, 48]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.9} />
      </mesh>
      <mesh position={[0, 0.087, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[1.1, 40]} />
        <meshStandardMaterial color={C.plazaWarm} roughness={0.94} />
      </mesh>
    </group>
  );
}

function GatePlaza() {
  const { x, z, width, depth } = GATE_PLAZA;
  return (
    <group position={[x, 0, z]}>
      <RoundedBox args={[width, 0.08, depth]} radius={0.03} smoothness={3} position={[0, 0.04, 0]} receiveShadow>
        <meshStandardMaterial color={C.plaza} roughness={0.95} />
      </RoundedBox>
      <RoundedBox args={[width - 1.6, 0.03, depth - 1.2]} radius={0.02} smoothness={3} position={[0, 0.09, 0]}>
        <meshStandardMaterial color={C.plazaWarm} roughness={0.94} />
      </RoundedBox>
      <mesh position={[0, 0.11, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[2.4, 0.06, 8, 48]} />
        <meshStandardMaterial color={C.pathBorder} roughness={0.92} />
      </mesh>
    </group>
  );
}

/* ── fences + gates ───────────────────────────────────────────────── */

const FENCE_X = CAMPUS_WORLD.fenceX;
const FENCE_Z = CAMPUS_WORLD.fenceZ;

const FENCE_SEGMENTS = [
  { axis: "x", from: -FENCE_X, to: -3.7, fixed: FENCE_Z },
  { axis: "x", from: 3.7, to: FENCE_X, fixed: FENCE_Z },
  { axis: "x", from: -FENCE_X, to: -2.5, fixed: -FENCE_Z },
  { axis: "x", from: 2.5, to: FENCE_X, fixed: -FENCE_Z },
  { axis: "z", from: -FENCE_Z, to: -2.3, fixed: -FENCE_X },
  { axis: "z", from: 2.3, to: FENCE_Z, fixed: -FENCE_X },
  { axis: "z", from: -FENCE_Z, to: -2.3, fixed: FENCE_X },
  { axis: "z", from: 2.3, to: FENCE_Z, fixed: FENCE_X },
];

function Fence() {
  const postMatrices = useMemo(() => {
    const matrices = [];
    FENCE_SEGMENTS.forEach((segment) => {
      const length = Math.abs(segment.to - segment.from);
      const count = Math.max(2, Math.round(length / 2.3));
      for (let index = 0; index <= count; index += 1) {
        const value = segment.from + ((segment.to - segment.from) * index) / count;
        const x = segment.axis === "x" ? value : segment.fixed;
        const z = segment.axis === "x" ? segment.fixed : value;
        const matrix = new THREE.Matrix4();
        matrix.makeTranslation(x, 0.52, z);
        matrices.push(matrix);
      }
    });
    return matrices;
  }, []);
  const postRef = useRef();
  useLayoutEffect(() => {
    if (postRef.current) {
      postMatrices.forEach((matrix, index) => postRef.current.setMatrixAt(index, matrix));
      postRef.current.instanceMatrix.needsUpdate = true;
      postRef.current.computeBoundingSphere();
    }
  }, [postMatrices]);

  return (
    <group>
      {FENCE_SEGMENTS.map((segment, index) => {
        const length = Math.abs(segment.to - segment.from);
        const mid = (segment.from + segment.to) / 2;
        const x = segment.axis === "x" ? mid : segment.fixed;
        const z = segment.axis === "x" ? segment.fixed : mid;
        return (
          <group key={index} position={[x, 0, z]}>
            <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
              <boxGeometry args={segment.axis === "x" ? [length, 0.2, 0.2] : [0.2, 0.2, length]} />
              <meshStandardMaterial color={C.stoneDeep} roughness={0.94} />
            </mesh>
            {[0.45, 0.82].map((y) => (
              <mesh key={y} position={[0, y, 0]} castShadow>
                <boxGeometry args={segment.axis === "x" ? [length, 0.04, 0.04] : [0.04, 0.04, length]} />
                <meshStandardMaterial color={C.metal} roughness={0.58} metalness={0.22} />
              </mesh>
            ))}
          </group>
        );
      })}
      <instancedMesh ref={postRef} args={[undefined, undefined, postMatrices.length]} castShadow>
        <cylinderGeometry args={[0.045, 0.055, 1.0, 6]} />
        <meshStandardMaterial color={C.metal} roughness={0.58} metalness={0.22} />
      </instancedMesh>
    </group>
  );
}

function GatePillar({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.9, 2.3, 0.9]} />
        <meshStandardMaterial color={C.stone} roughness={0.92} />
      </mesh>
      <mesh position={[0, 2.36, 0]} castShadow>
        <boxGeometry args={[1.1, 0.16, 1.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.58, 0]}>
        <sphereGeometry args={[0.18, 12, 10]} />
        <meshStandardMaterial color={C.gold} metalness={0.42} roughness={0.38} />
      </mesh>
      <mesh position={[0, 1.35, 0.46]}>
        <boxGeometry args={[0.5, 0.7, 0.03]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

function SouthGate() {
  const texture = useTextTexture({
    title: "CampusMate 校园南门",
    accent: "#6d97c8",
    width: 900,
    height: 240,
    small: true,
  });
  return (
    <group position={[0, 0, 26.8]}>
      <GatePillar position={[-3.7, 0, 0]} />
      <GatePillar position={[3.7, 0, 0]} />
      <mesh position={[0, 2.92, 0]} castShadow>
        <boxGeometry args={[7.6, 0.2, 0.28]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, 3.22, 0.02]}>
        <planeGeometry args={[5.8, 1.55]} />
        <meshStandardMaterial map={texture} roughness={0.72} />
      </mesh>
      <mesh position={[0, 3.22, -0.02]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.8, 1.55]} />
        <meshStandardMaterial map={texture} roughness={0.72} />
      </mesh>
      <group position={[3.35, 0.95, 0]}>
        <mesh position={[-2.0, 0, 0]} rotation={[0, 0, 0]}>
          <boxGeometry args={[4.0, 0.12, 0.12]} />
          <meshStandardMaterial color={C.cream} roughness={0.78} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[-2.0 + side * 1.0, 0, 0]}>
            <boxGeometry args={[0.7, 0.12, 0.12]} />
            <meshStandardMaterial color={C.coral} roughness={0.8} />
          </mesh>
        ))}
      </group>
      <group position={[4.9, 0, 0.1]}>
        <mesh position={[0, 1.15, 0]} castShadow>
          <boxGeometry args={[1.9, 2.2, 1.7]} />
          <meshStandardMaterial color={C.cream} roughness={0.9} />
        </mesh>
        <mesh position={[0, 1.45, 0.88]}>
          <boxGeometry args={[1.45, 1.1, 0.06]} />
          <meshStandardMaterial color={C.glass} emissive="#8fb8cf" emissiveIntensity={0.24} transparent opacity={0.7} roughness={0.28} />
        </mesh>
        <mesh position={[0, 2.35, 0]} castShadow>
          <boxGeometry args={[2.15, 0.15, 1.95]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
      </group>
      {Array.from({ length: 5 }, (_, index) => (
        <mesh key={index} position={[0, -0.06 - index * 0.09, 0.6 + index * 0.42]} receiveShadow>
          <boxGeometry args={[7.2 - index * 0.15, 0.12, 0.46]} />
          <meshStandardMaterial color={index % 2 ? C.creamDeep : C.cream} roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
}

function SideGate({ position, rotation = 0, label = "东门" }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <GatePillar position={[-2.3, 0, 0]} />
      <GatePillar position={[2.3, 0, 0]} />
      <mesh position={[0, 2.25, 0]}>
        <boxGeometry args={[4.2, 0.16, 0.2]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, 1.0, 0]}>
        <boxGeometry args={[3.8, 0.1, 0.1]} />
        <meshStandardMaterial color={C.coral} roughness={0.8} />
      </mesh>
      <mesh position={[0, 2.55, 0.12]}>
        <planeGeometry args={[2.0, 0.44]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

/* ── exports ──────────────────────────────────────────────────────── */

export default function CampusGrounds({ onSelectArea }) {
  return (
    <group>
      <IslandBase />
      <LawnPatches />
      <BuildingPads />
      <RingRoad />
      <RoadNetwork />
      <RoadMarkings />
      <Crosswalk x={0} z={22.1} />
      <Crosswalk x={0} z={9.9} />
      <Crosswalk x={-8.3} z={4.5} rotation={Math.PI / 2} width={4.6} />
      <Crosswalk x={8.3} z={4.5} rotation={Math.PI / 2} width={4.6} />
      <CentralPlaza />
      <LibraryPlaza />
      <GatePlaza />
      <Fence />
      <SouthGate />
      <SideGate position={[CAMPUS_WORLD.fenceX, 0, 0]} rotation={-Math.PI / 2} label="东门" />
      <SideGate position={[-CAMPUS_WORLD.fenceX, 0, 0]} rotation={Math.PI / 2} label="西门" />
      <SideGate position={[0, 0, -CAMPUS_WORLD.fenceZ]} rotation={Math.PI} label="北门" />
    </group>
  );
}
