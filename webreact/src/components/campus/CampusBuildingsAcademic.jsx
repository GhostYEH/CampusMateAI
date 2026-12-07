import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import {
  Door,
  EntranceSteps,
  WallLamp,
  WindowPane,
} from "./CampusBuildings.jsx";

function Parapet({ width, depth, y, height = 0.28, color = C.creamDeep }) {
  return (
    <group position={[0, y, 0]}>
      {[
        [0, -depth / 2 + 0.05, width, 0.16],
        [0, depth / 2 - 0.05, width, 0.16],
        [-width / 2 + 0.05, 0, 0.16, depth],
        [width / 2 - 0.05, 0, 0.16, depth],
      ].map(([x, z, w, d], index) => (
        <mesh key={index} position={[x, height / 2, z]} castShadow>
          <boxGeometry args={[w, height, d]} />
          <meshStandardMaterial color={color} roughness={0.88} />
        </mesh>
      ))}
    </group>
  );
}

function SolarPanel({ position, rotation = 0, width = 1.8, depth = 0.9 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.22, 0]} rotation={[-0.18, 0, 0]} castShadow>
        <boxGeometry args={[width, 0.06, depth]} />
        <meshStandardMaterial color="#3f5d76" metalness={0.45} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.18, 0]}>
        <boxGeometry args={[width - 0.16, 0.04, depth - 0.12]} />
        <meshStandardMaterial color="#6f93b1" metalness={0.4} roughness={0.3} />
      </mesh>
      {[-0.4, 0.4].map((x) => (
        <mesh key={x} position={[x * width, 0.08, 0]}>
          <boxGeometry args={[0.05, 0.22, 0.05]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

function GlassCurtain({ width, height, position, rotation = 0, rows = 3, columns = 4, warm = false }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh>
        <boxGeometry args={[width, height, 0.08]} />
        <meshStandardMaterial
          color={warm ? C.glassWarm : C.glass}
          emissive={warm ? "#e8ac5f" : "#7fa9c1"}
          emissiveIntensity={warm ? 0.36 : 0.12}
          transparent
          opacity={0.72}
          roughness={0.24}
          metalness={0.08}
        />
      </mesh>
      {Array.from({ length: columns + 1 }, (_, index) => (
        <mesh key={`v-${index}`} position={[-width / 2 + (index * width) / columns, 0, 0.06]}>
          <boxGeometry args={[0.05, height, 0.03]} />
          <meshStandardMaterial color={C.cream} roughness={0.82} />
        </mesh>
      ))}
      {Array.from({ length: rows + 1 }, (_, index) => (
        <mesh key={`h-${index}`} position={[0, -height / 2 + (index * height) / rows, 0.06]}>
          <boxGeometry args={[width, 0.05, 0.03]} />
          <meshStandardMaterial color={C.cream} roughness={0.82} />
        </mesh>
      ))}
    </group>
  );
}

/* ── teaching hall B ──────────────────────────────────────────────── */

export function TeachingComplexB() {
  const front = 2.3;
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[8.1, 0.32, 5.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[4.9, 3.1, 4.3]} radius={0.08} smoothness={3} position={[-1.3, 1.7, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <RoundedBox args={[3.1, 2.4, 3.3]} radius={0.08} smoothness={3} position={[2.3, 1.35, 1.0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.creamWarm} roughness={0.9} />
      </RoundedBox>
      <Parapet width={5.0} depth={4.4} y={3.28} />
      <Parapet width={3.2} depth={3.4} y={2.58} />
      <group position={[0.55, 0, -0.7]}>
        <RoundedBox args={[1.55, 4.6, 1.55]} radius={0.06} smoothness={3} position={[0, 2.3, 0]} castShadow>
          <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
        </RoundedBox>
        <GlassCurtain width={1.3} height={3.4} position={[0, 2.5, 0.79]} rows={4} columns={2} />
        <mesh position={[0, 4.72, 0]} castShadow>
          <boxGeometry args={[1.9, 0.14, 1.9]} />
          <meshStandardMaterial color={C.roof} roughness={0.78} />
        </mesh>
      </group>
      <SolarPanel position={[-2.3, 3.45, -0.8]} rotation={0.15} width={2.1} depth={1.0} />
      <SolarPanel position={[-2.3, 3.45, 0.45]} rotation={0.15} width={2.1} depth={1.0} />
      <group position={[-1.4, 3.35, 0.7]}>
        <mesh position={[0, 0.28, 0]} castShadow>
          <boxGeometry args={[2.4, 0.5, 1.1]} />
          <meshStandardMaterial color={C.wood} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.55, 0]} castShadow>
          <boxGeometry args={[2.3, 0.12, 1.0]} />
          <meshStandardMaterial color={C.foliage[0]} roughness={0.94} />
        </mesh>
      </group>

      <mesh position={[-1.3, 2.0, front + 0.67]} castShadow>
        <boxGeometry args={[3.5, 0.14, 1.35]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.82} />
      </mesh>
      <Door position={[-1.3, 1.0, front + 0.02]} width={1.1} height={1.85} warm />
      <EntranceSteps position={[-1.3, 0.05, front + 0.85]} width={2.6} depth={0.9} />
      <GlassCurtain width={2.2} height={1.7} position={[2.3, 1.35, 2.68]} rows={2} columns={3} warm />
      <Door position={[2.3, 0.88, 2.66]} width={0.9} height={1.6} />
      {[-2.9, -2.1, 1.2, 2.0].map((x, index) => (
        <WindowPane key={x} position={[x, 1.5, front + 0.02]} width={0.54} height={0.9} warm={index % 2 === 0} />
      ))}
      {[-2.9, -2.1].map((x) => (
        <WindowPane key={`high-${x}`} position={[x, 2.55, front + 0.02]} width={0.54} height={0.62} warm />
      ))}
      {[-1.2, 0.4].map((z) => (
        <WindowPane key={z} position={[-3.78, 1.7, z]} width={0.48} height={0.76} rotation={-Math.PI / 2} />
      ))}
      <WallLamp position={[-1.95, 1.2, front + 0.08]} />
      <WallLamp position={[-0.65, 1.2, front + 0.08]} />
    </group>
  );
}

/* ── computer teaching centre ─────────────────────────────────────── */

export function ComputerCenter() {
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.2, 0.32, 4.2]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <RoundedBox args={[4.7, 3.3, 3.6]} radius={0.06} smoothness={3} position={[0, 1.83, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.86} />
      </RoundedBox>
      <GlassCurtain width={4.4} height={2.75} position={[0, 1.85, 1.84]} rows={3} columns={5} />
      <Parapet width={4.8} depth={3.7} y={3.62} height={0.32} color={C.roofSlate} />
      <mesh position={[0, 3.9, 0]} castShadow>
        <boxGeometry args={[4.2, 0.28, 3.1]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.8} />
      </mesh>
      <SolarPanel position={[-1.1, 4.15, -0.5]} width={2.0} depth={1.0} />
      <mesh position={[1.2, 4.06, 0.5]} castShadow>
        <boxGeometry args={[1.1, 0.5, 0.6]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} />
      </mesh>
      <group position={[0, 2.8, 1.96]}>
        <mesh>
          <boxGeometry args={[3.3, 0.62, 0.12]} />
          <meshStandardMaterial color="#26362f" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.08]}>
          <boxGeometry args={[3.08, 0.46, 0.02]} />
          <meshStandardMaterial color="#8fe0c2" emissive="#5ad0a5" emissiveIntensity={0.8} roughness={0.4} />
        </mesh>
        {[-1.1, -0.55, 0, 0.55, 1.1].map((x) => (
          <mesh key={x} position={[x, -0.02, 0.1]}>
            <boxGeometry args={[0.26, 0.16, 0.02]} />
            <meshStandardMaterial color="#d9f6e9" emissive="#8fe0c2" emissiveIntensity={0.5} />
          </mesh>
        ))}
      </group>
      <Door position={[0, 1.02, 1.85]} width={1.25} height={1.9} warm />
      <EntranceSteps position={[0, 0.05, 2.35]} width={2.6} depth={0.9} />
      <mesh position={[0, 2.55, 2.5]} castShadow>
        <boxGeometry args={[3.2, 0.1, 1.15]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.78} />
      </mesh>
      {[-3.2, 3.2].map((x) => (
        <WindowPane key={x} position={[x, 1.65, 1.83]} width={0.46} height={0.8} warm />
      ))}
      <mesh position={[-2.15, 2.55, 1.9]}>
        <boxGeometry args={[0.35, 0.9, 0.05]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.7} />
      </mesh>
    </group>
  );
}

/* ── fan-shaped lecture hall ──────────────────────────────────────── */

export function LectureHall() {
  const tiers = [
    { radius: 3.4, height: 0.9, color: C.creamDeep },
    { radius: 2.75, height: 1.25, color: C.cream },
    { radius: 2.0, height: 1.55, color: C.creamWarm },
  ];
  return (
    <group>
      <mesh position={[0, 0.12, 0]} receiveShadow>
        <cylinderGeometry args={[3.8, 3.8, 0.24, 48]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      {tiers.map((tier, index) => (
        <mesh key={index} position={[0, tier.height / 2 + 0.22, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[tier.radius, tier.radius + 0.18, tier.height, 48, 1, false, -Math.PI / 2, Math.PI]} />
          <meshStandardMaterial color={tier.color} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 2.05, 0]} rotation={[-Math.PI / 2, 0, 0]} castShadow>
        <circleGeometry args={[3.0, 48, Math.PI, Math.PI]} />
        <meshStandardMaterial color={C.roofLight} roughness={0.78} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 1.65, 2.3]} rotation={[0, 0, 0]}>
        <boxGeometry args={[4.8, 1.8, 0.08]} />
        <meshStandardMaterial color={C.glassWarm} emissive="#f0b566" emissiveIntensity={0.4} transparent opacity={0.7} roughness={0.28} />
      </mesh>
      {[-1.8, -0.6, 0.6, 1.8].map((x) => (
        <mesh key={x} position={[x, 1.65, 2.36]}>
          <boxGeometry args={[0.07, 1.85, 0.04]} />
          <meshStandardMaterial color={C.cream} roughness={0.82} />
        </mesh>
      ))}
      <Door position={[0, 0.92, 2.38]} width={1.2} height={1.7} warm />
      <EntranceSteps position={[0, 0.05, 3.45]} width={4.4} depth={1.7} />
      {[-2.9, -2.2, 2.2, 2.9].map((x) => (
        <mesh key={x} position={[x, 0.16, 2.55]}>
          <boxGeometry args={[0.55, 0.32, 0.55]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, 2.86, 1.4]}>
        <boxGeometry args={[2.6, 0.12, 0.6]} />
        <meshStandardMaterial color={C.roof} roughness={0.8} />
      </mesh>
      <WallLamp position={[-2.35, 1.0, 2.42]} />
      <WallLamp position={[2.35, 1.0, 2.42]} />
    </group>
  );
}

/* ── chemistry lab ────────────────────────────────────────────────── */

export function ChemistryLab() {
  const front = 2.0;
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[7.1, 0.32, 4.6]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      {[-1.6, 1.6].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <RoundedBox args={[2.9, 2.7, 3.9]} radius={0.08} smoothness={3} position={[0, 1.5, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </RoundedBox>
          <mesh position={[0, 2.92, 0]} castShadow>
            <boxGeometry args={[3.0, 0.14, 4.0]} />
            <meshStandardMaterial color={C.roofTeal} roughness={0.8} />
          </mesh>
          <Parapet width={3.0} depth={4.0} y={2.99} height={0.22} color={C.metalLight} />
          <mesh position={[0.75, 3.32, -0.6]} castShadow>
            <cylinderGeometry args={[0.18, 0.22, 1.15, 10]} />
            <meshStandardMaterial color={C.metal} roughness={0.55} metalness={0.2} />
          </mesh>
          <mesh position={[0.75, 3.95, -0.6]}>
            <cylinderGeometry args={[0.26, 0.2, 0.16, 10]} />
            <meshStandardMaterial color={C.metalLight} roughness={0.5} />
          </mesh>
        </group>
      ))}
      <group position={[0, 0, 0.7]}>
        <RoundedBox args={[1.55, 3.2, 2.2]} radius={0.06} smoothness={3} position={[0, 1.75, 0]} castShadow>
          <meshStandardMaterial color={C.creamWarm} roughness={0.88} />
        </RoundedBox>
        <GlassCurtain width={1.3} height={2.4} position={[0, 1.8, 1.16]} rows={3} columns={2} />
      </group>
      <group position={[-2.8, 0, 1.6]}>
        <mesh position={[0, 0.8, 0]} castShadow>
          <cylinderGeometry args={[0.48, 0.52, 1.55, 16]} />
          <meshStandardMaterial color={C.metalLight} roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.62, 0]} castShadow>
          <sphereGeometry args={[0.48, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={C.roofTeal} roughness={0.6} />
        </mesh>
      </group>
      <group position={[2.65, 0, 1.7]}>
        <mesh position={[0, 0.55, 0]} castShadow>
          <cylinderGeometry args={[0.38, 0.42, 1.1, 14]} />
          <meshStandardMaterial color={C.metalLight} roughness={0.6} metalness={0.2} />
        </mesh>
        <mesh position={[0, 1.18, 0]} castShadow>
          <sphereGeometry args={[0.38, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={C.metal} roughness={0.55} />
        </mesh>
      </group>
      <Door position={[0, 0.95, 2.22]} width={1.1} height={1.8} warm />
      <EntranceSteps position={[0, 0.05, 2.62]} width={2.2} depth={0.85} />
      <mesh position={[0, 2.3, 2.2]} castShadow>
        <boxGeometry args={[2.4, 0.12, 0.9]} />
        <meshStandardMaterial color={C.roofTeal} roughness={0.8} />
      </mesh>
      {[-0.95, 0.95].map((x) => (
        <WindowPane key={x} position={[x, 1.35, front + 0.02]} width={0.46} height={0.7} warm />
      ))}
      <mesh position={[0, 2.45, front + 0.06]}>
        <boxGeometry args={[1.7, 0.42, 0.05]} />
        <meshStandardMaterial color="#3e7d74" roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.45, front + 0.1]}>
        <boxGeometry args={[0.08, 0.26, 0.02]} />
        <meshStandardMaterial color="#f4f0df" roughness={0.6} />
      </mesh>
      <mesh position={[0.17, 2.45, front + 0.1]}>
        <boxGeometry args={[0.08, 0.2, 0.02]} />
        <meshStandardMaterial color="#f4f0df" roughness={0.6} />
      </mesh>
      <WallLamp position={[-1.1, 1.1, 2.2]} />
      <WallLamp position={[1.1, 1.1, 2.2]} />
    </group>
  );
}

/* ── physics lab + observatory ───────────────────────────────────── */

export function PhysicsLab() {
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.6, 0.32, 5.6]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <RoundedBox args={[5.0, 2.8, 4.2]} radius={0.08} smoothness={3} position={[0, 1.56, -0.3]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <Parapet width={5.1} depth={4.3} y={3.02} height={0.24} color={C.metalLight} />
      <group position={[0, 0, -0.9]}>
        <mesh position={[0, 3.1, 0]} castShadow>
          <cylinderGeometry args={[1.45, 1.55, 1.3, 26]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
        </mesh>
        <mesh position={[0, 3.75, 0]} scale={[1, 0.76, 1]} castShadow>
          <sphereGeometry args={[1.45, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={C.roofSlate} flatShading roughness={0.7} />
        </mesh>
        <mesh position={[0, 4.28, 0.65]} rotation={[0.36, 0, 0]}>
          <boxGeometry args={[0.34, 1.3, 0.24]} />
          <meshStandardMaterial color="#2f3a42" roughness={0.6} />
        </mesh>
        <mesh position={[0, 3.55, 1.42]}>
          <boxGeometry args={[0.2, 0.7, 0.04]} />
          <meshStandardMaterial color={C.glass} emissive="#a8d4e6" emissiveIntensity={0.3} roughness={0.3} />
        </mesh>
      </group>
      <group position={[1.6, 3.35, 1.1]}>
        <mesh position={[0, 0.3, 0]} rotation={[0.4, 0, 0]} castShadow>
          <cylinderGeometry args={[0.55, 0.55, 0.1, 18]} />
          <meshStandardMaterial color={C.white} roughness={0.5} />
        </mesh>
        <mesh position={[0, 0.15, 0]}>
          <cylinderGeometry args={[0.06, 0.08, 0.3, 8]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
      </group>
      <SolarPanel position={[-1.5, 3.0, 0.7]} rotation={0.25} width={1.6} depth={0.9} />
      <GlassCurtain width={3.6} height={1.9} position={[0, 1.55, 1.84]} rows={2} columns={4} warm />
      <Door position={[0, 0.95, 1.86]} width={1.05} height={1.75} warm />
      <EntranceSteps position={[0, 0.05, 2.35]} width={2.3} depth={0.9} />
      <mesh position={[0, 2.62, 2.1]} castShadow>
        <boxGeometry args={[3.9, 0.12, 1.0]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.8} />
      </mesh>
      <mesh position={[-2.05, 1.7, 1.85]}>
        <boxGeometry args={[0.5, 1.4, 0.05]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.8} />
      </mesh>
      <WallLamp position={[-1.2, 1.2, 1.9]} />
      <WallLamp position={[1.2, 1.2, 1.9]} />
    </group>
  );
}

/* ── engineering training centre ──────────────────────────────────── */

export function EngineeringCenter() {
  const teeth = [-2.4, 0, 2.4];
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[8.1, 0.32, 5.1]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.94} />
      </mesh>
      <RoundedBox args={[7.6, 2.7, 4.6]} radius={0.05} smoothness={2} position={[0, 1.55, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.creamWarm} roughness={0.92} />
      </RoundedBox>
      {teeth.map((x) => (
        <group key={x} position={[x, 2.95, 0]}>
          <mesh rotation={[0, 0, Math.PI / 4]} castShadow>
            <boxGeometry args={[2.85, 2.85, 4.7]} />
            <meshStandardMaterial color={C.roofSlate} flatShading roughness={0.82} />
          </mesh>
          <mesh position={[0.7, 0.35, 0]} rotation={[0, 0, 0]}>
            <boxGeometry args={[1.4, 0.06, 4.4]} />
            <meshStandardMaterial color="#7c93a6" metalness={0.3} roughness={0.4} />
          </mesh>
        </group>
      ))}
      <mesh position={[-2.6, 1.35, 2.33]} castShadow>
        <boxGeometry args={[2.3, 2.2, 0.1]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} metalness={0.15} />
      </mesh>
      {[-3.4, -2.6, -1.8].map((x) => (
        <mesh key={x} position={[x, 1.35, 2.39]}>
          <boxGeometry args={[0.06, 2.1, 0.03]} />
          <meshStandardMaterial color={C.metalLight} roughness={0.55} />
        </mesh>
      ))}
      <GlassCurtain width={2.6} height={1.8} position={[1.5, 1.4, 2.34]} rows={2} columns={3} warm />
      <Door position={[1.5, 0.85, 2.36]} width={1.1} height={1.55} />
      <mesh position={[1.5, 2.5, 2.55]} castShadow>
        <boxGeometry args={[3.0, 0.12, 0.9]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.8} />
      </mesh>
      <group position={[2.9, 0, 3.0]}>
        <mesh position={[0, 0.5, 0]} castShadow>
          <boxGeometry args={[1.1, 0.55, 0.8]} />
          <meshStandardMaterial color={C.gold} roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh position={[0, 0.9, 0]}>
          <boxGeometry args={[0.8, 0.28, 0.5]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
      </group>
      <group position={[-3.8, 0, 3.0]}>
        <mesh position={[0, 0.7, 0]} rotation={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.8, 1.2, 0.8]} />
          <meshStandardMaterial color={C.wood} roughness={0.9} />
        </mesh>
      </group>
      {[-2.9, -1.9].map((x) => (
        <WindowPane key={x} position={[x, 2.0, 2.33]} width={0.5} height={0.6} warm={x > -2.5} />
      ))}
      <mesh position={[0, 2.72, 2.33]}>
        <boxGeometry args={[7.4, 0.18, 0.06]} />
        <meshStandardMaterial color={C.roofSlate} roughness={0.8} />
      </mesh>
      <WallLamp position={[0.55, 1.1, 2.38]} />
      <WallLamp position={[2.45, 1.1, 2.38]} />
    </group>
  );
}

/* ── innovation lab ───────────────────────────────────────────────── */

export function InnovationLab() {
  return (
    <group>
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.1, 0.28, 4.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <RoundedBox args={[4.4, 2.2, 3.4]} radius={0.05} smoothness={3} position={[0, 1.35, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.85} />
      </RoundedBox>
      <GlassCurtain width={4.1} height={1.85} position={[0, 1.36, 1.73]} rows={2} columns={5} warm />
      <mesh position={[0, 2.52, 0]} rotation={[-0.08, 0, 0]} castShadow>
        <boxGeometry args={[4.8, 0.16, 3.8]} />
        <meshStandardMaterial color={C.foliage[0]} roughness={0.94} />
      </mesh>
      <mesh position={[0, 2.7, -0.9]} rotation={[0.14, 0, 0]} castShadow>
        <boxGeometry args={[4.3, 0.1, 1.8]} />
        <meshStandardMaterial color={C.grassDeep} roughness={0.94} />
      </mesh>
      <group position={[2.5, 0, 1.3]}>
        <mesh position={[0, 1.5, 0]} rotation={[0, 0, -0.18]} castShadow>
          <boxGeometry args={[1.0, 2.8, 0.16]} />
          <meshStandardMaterial color={C.roofTerracotta} roughness={0.7} />
        </mesh>
      </group>
      <group position={[0, 2.28, 1.86]}>
        <mesh>
          <boxGeometry args={[2.4, 0.5, 0.08]} />
          <meshStandardMaterial color="#3c5a51" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0, 0.06]}>
          <boxGeometry args={[2.1, 0.3, 0.02]} />
          <meshStandardMaterial color="#b8f0d4" emissive="#6be0b0" emissiveIntensity={0.6} />
        </mesh>
      </group>
      <Door position={[0, 0.9, 1.75]} width={1.0} height={1.65} warm />
      <mesh position={[0, 0.55, 1.98]} castShadow>
        <boxGeometry args={[3.0, 0.1, 1.1]} />
        <meshStandardMaterial color={C.roofTerracotta} roughness={0.7} />
      </mesh>
      {[-1.6, 1.6].map((x) => (
        <group key={x} position={[x, 0.3, 2.3]}>
          <mesh position={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.65, 0.5, 0.65]} />
            <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow>
            <sphereGeometry args={[0.3, 10, 8]} />
            <meshStandardMaterial color={x > 0 ? C.flowerPink : C.foliage[2]} roughness={0.9} flatShading />
          </mesh>
        </group>
      ))}
      <WallLamp position={[-1.2, 1.0, 1.86]} />
      <WallLamp position={[1.2, 1.0, 1.86]} />
    </group>
  );
}
