import { useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import {
  Door,
  EntranceSteps,
  HipRoof,
  WallLamp,
  WindowPane,
} from "./CampusBuildings.jsx";

function Gable({ width, height, depth, color, position }) {
  const geometry = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-width / 2, 0);
    shape.lineTo(width / 2, 0);
    shape.lineTo(0, height);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
    geo.translate(0, 0, -depth / 2);
    return geo;
  }, [width, height, depth]);
  return (
    <mesh geometry={geometry} position={position} castShadow>
      <meshStandardMaterial color={color} flatShading roughness={0.8} />
    </mesh>
  );
}

function ClockFace({ position, radius = 0.42 }) {
  return (
    <group position={position}>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius, radius, 0.08, 28]} />
        <meshStandardMaterial color={C.cream} roughness={0.7} />
      </mesh>
      <mesh position={[0, 0, 0.055]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[radius * 0.84, radius * 0.84, 0.02, 28]} />
        <meshStandardMaterial color="#fbf8ee" roughness={0.65} />
      </mesh>
      <mesh position={[0, 0.1, 0.07]}>
        <boxGeometry args={[0.035, radius * 0.52, 0.02]} />
        <meshStandardMaterial color={C.ink} roughness={0.6} />
      </mesh>
      <mesh position={[0.12, 0.01, 0.07]} rotation={[0, 0, -1.1]}>
        <boxGeometry args={[0.03, radius * 0.4, 0.02]} />
        <meshStandardMaterial color={C.ink} roughness={0.6} />
      </mesh>
    </group>
  );
}

/* ── grand library ────────────────────────────────────────────────── */

export function GrandLibrary() {
  const front = 2.9;
  const columns = [-1.75, -0.6, 0.6, 1.75];
  return (
    <group>
      <RoundedBox args={[12, 0.4, 7]} radius={0.12} smoothness={3} position={[0, 0.2, 0]} receiveShadow castShadow>
        <meshStandardMaterial color={C.creamDeep} roughness={0.94} />
      </RoundedBox>
      <mesh position={[0, 0.42, 0]} receiveShadow>
        <boxGeometry args={[11.4, 0.08, 6.4]} />
        <meshStandardMaterial color={C.pad} roughness={0.9} />
      </mesh>

      <RoundedBox args={[8.2, 3.0, 5.2]} radius={0.1} smoothness={3} position={[0, 1.9, 0.2]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      {[-4.55, 4.55].map((x) => (
        <group key={x} position={[x, 0, 0.5]}>
          <RoundedBox args={[2.2, 2.3, 4.4]} radius={0.08} smoothness={3} position={[0, 1.55, 0]} castShadow receiveShadow>
            <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
          </RoundedBox>
          <HipRoof width={2.7} depth={5} height={0.85} y={2.72} color={C.roofLight} />
        </group>
      ))}

      <HipRoof width={8.9} depth={5.9} height={1.5} y={3.4} color={C.roof} />

      <group position={[0, 0, -0.9]}>
        <RoundedBox args={[2.7, 4.0, 2.7]} radius={0.08} smoothness={3} position={[0, 2.55, 0]} castShadow>
          <meshStandardMaterial color={C.cream} roughness={0.9} />
        </RoundedBox>
        <mesh position={[0, 4.55, 0]} castShadow>
          <cylinderGeometry args={[1.25, 1.4, 0.24, 24]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
        </mesh>
        <mesh position={[0, 4.72, 0]} scale={[1, 0.72, 1]} castShadow>
          <sphereGeometry args={[1.18, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={C.roof} flatShading roughness={0.72} />
        </mesh>
        <mesh position={[0, 5.55, 0]}>
          <sphereGeometry args={[0.16, 14, 10]} />
          <meshStandardMaterial color={C.gold} metalness={0.45} roughness={0.35} />
        </mesh>
        <mesh position={[0, 5.85, 0]}>
          <cylinderGeometry args={[0.018, 0.03, 0.5, 8]} />
          <meshStandardMaterial color={C.metal} roughness={0.5} />
        </mesh>
        <ClockFace position={[0, 4.0, 1.42]} radius={0.44} />
      </group>

      {/* portico */}
      <group position={[0, 0, front]}>
        <mesh position={[0, 0.28, 0]} receiveShadow castShadow>
          <boxGeometry args={[5.2, 0.28, 2.0]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
        </mesh>
        {columns.map((x) => (
          <mesh key={x} position={[x, 1.55, 0.72]} castShadow>
            <cylinderGeometry args={[0.16, 0.2, 2.5, 12]} />
            <meshStandardMaterial color={C.cream} roughness={0.88} />
          </mesh>
        ))}
        <mesh position={[0, 2.88, 0.72]} castShadow>
          <boxGeometry args={[4.4, 0.24, 0.36]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.86} />
        </mesh>
        <Gable width={4.8} height={0.78} depth={0.3} color={C.creamDeep} position={[0, 3.0, 0.9]} />
        <mesh position={[0, 3.28, 1.08]}>
          <cylinderGeometry args={[0.32, 0.32, 0.06, 20]} />
          <meshStandardMaterial color={C.gold} metalness={0.35} roughness={0.4} />
        </mesh>
        <Door position={[0, 1.12, -0.05]} width={1.45} height={2.05} warm />
        <ArchedWindowLibrary position={[0, 1.95, 0.02]} width={2.2} height={2.5} />
      </group>
      <EntranceSteps position={[0, 0.06, front + 1.15]} width={4.8} depth={1.6} />
      {[-1.4, 1.4].map((x) => (
        <group key={x} position={[x, 0.35, front + 1.9]}>
          <mesh position={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.9, 0.5, 0.9]} />
            <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow>
            <sphereGeometry args={[0.42, 14, 10]} />
            <meshStandardMaterial color={C.foliage[0]} roughness={0.92} flatShading />
          </mesh>
        </group>
      ))}

      {[-3.3, -2.3, 2.3, 3.3].map((x) => (
        <WindowPane key={`front-${x}`} position={[x, 1.4, 2.82]} width={0.62} height={1.1} warm={x > 0} />
      ))}
      {[-3.3, -2.3, 2.3, 3.3].map((x) => (
        <WindowPane key={`front-top-${x}`} position={[x, 2.55, 2.82]} width={0.62} height={0.62} warm />
      ))}
      {[-4.9, -4.2, 4.2, 4.9].map((x) => (
        <WindowPane key={`wing-${x}`} position={[x, 1.45, 2.72]} width={0.46} height={0.94} rotation={0} warm />
      ))}
      {[-1.6, -0.1, 1.4].map((z) => (
        <WindowPane key={`side-${z}`} position={[5.67, 1.65, z]} width={0.55} height={1.0} rotation={Math.PI / 2} />
      ))}
      <WallLamp position={[-2.5, 1.2, front + 0.2]} />
      <WallLamp position={[2.5, 1.2, front + 0.2]} />
      <mesh position={[-4.6, 1.65, 2.74]}>
        <boxGeometry args={[1.3, 0.12, 0.06]} />
        <meshStandardMaterial color={C.gold} roughness={0.6} metalness={0.25} />
      </mesh>
    </group>
  );
}

function ArchedWindowLibrary({ position, width, height }) {
  return (
    <group position={position}>
      <mesh>
        <boxGeometry args={[width + 0.25, height + 0.2, 0.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0, 0.065]}>
        <boxGeometry args={[width, height, 0.04]} />
        <meshStandardMaterial color={C.glassWarm} emissive="#f3bd72" emissiveIntensity={0.5} roughness={0.3} metalness={0.05} />
      </mesh>
      {[-0.5, 0, 0.5].map((x) => (
        <mesh key={x} position={[x * width, 0, 0.09]}>
          <boxGeometry args={[0.045, height, 0.02]} />
          <meshStandardMaterial color={C.cream} roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, height * 0.18, 0.09]}>
        <boxGeometry args={[width, 0.045, 0.02]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

/* ── history museum ───────────────────────────────────────────────── */

export function HistoryMuseum() {
  return (
    <group>
      <mesh position={[0, 0.18, 0]} receiveShadow castShadow>
        <boxGeometry args={[5.2, 0.36, 4.2]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[5, 2.3, 3.8]} radius={0.08} smoothness={3} position={[0, 1.45, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.stone} roughness={0.94} />
      </RoundedBox>
      <mesh position={[0, 2.62, 0]} castShadow>
        <cylinderGeometry args={[1.75, 1.8, 2.0, 28]} />
        <meshStandardMaterial color={C.stone} roughness={0.94} />
      </mesh>
      <mesh position={[0, 3.62, 0]} castShadow>
        <cylinderGeometry args={[1.9, 1.95, 0.16, 28]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.7, 0]} scale={[1, 0.62, 1]} castShadow>
        <sphereGeometry args={[1.76, 26, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={C.roofTeal} flatShading roughness={0.75} />
      </mesh>
      <mesh position={[0, 4.72, 0]}>
        <cylinderGeometry args={[0.07, 0.1, 0.42, 8]} />
        <meshStandardMaterial color={C.gold} metalness={0.45} roughness={0.35} />
      </mesh>

      {[-1.55, -0.85, 0.85, 1.55].map((x) => (
        <mesh key={x} position={[x, 1.35, 1.92]} castShadow>
          <cylinderGeometry args={[0.12, 0.15, 1.9, 10]} />
          <meshStandardMaterial color={C.cream} roughness={0.9} />
        </mesh>
      ))}
      <Gable width={3.6} height={0.5} depth={0.26} color={C.creamDeep} position={[0, 2.4, 2.02]} />
      <Door position={[0, 1.0, 1.96]} width={1.15} height={1.85} warm />
      <EntranceSteps position={[0, 0.05, 2.5]} width={3.4} depth={1.0} />
      {[-1.75, 1.75].map((x) => (
        <WindowPane key={x} position={[x, 1.55, 1.93]} width={0.5} height={0.8} warm />
      ))}
      <mesh position={[-1.95, 2.2, 2.0]}>
        <boxGeometry args={[0.04, 1.4, 0.02]} />
        <meshStandardMaterial color={C.roofTerracotta} roughness={0.85} />
      </mesh>
      <mesh position={[-2.15, 2.2, 2.0]}>
        <boxGeometry args={[0.36, 1.3, 0.02]} />
        <meshStandardMaterial color={C.roofTerracotta} roughness={0.85} />
      </mesh>
      <WallLamp position={[-1.0, 1.1, 2.02]} />
      <WallLamp position={[1.0, 1.1, 2.02]} />
    </group>
  );
}

/* ── auditorium ───────────────────────────────────────────────────── */

export function Auditorium() {
  return (
    <group>
      <mesh position={[0, 0.2, 0]} receiveShadow castShadow>
        <boxGeometry args={[6.5, 0.4, 5.2]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[6, 2.7, 4.6]} radius={0.1} smoothness={3} position={[0, 1.7, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 3.25, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.78]} castShadow>
        <cylinderGeometry args={[2.35, 2.35, 4.6, 26, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color={C.roofTerracotta} flatShading roughness={0.78} side={THREE.DoubleSide} />
      </mesh>
      <group position={[0, 0, 2.3]}>
        <mesh position={[0, 1.25, 0.05]}>
          <boxGeometry args={[4.8, 2.1, 0.1]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.8} />
        </mesh>
        <mesh position={[0, 1.28, 0.11]}>
          <boxGeometry args={[4.6, 1.9, 0.04]} />
          <meshStandardMaterial color={C.glassWarm} emissive="#f1b66a" emissiveIntensity={0.42} roughness={0.28} />
        </mesh>
        {[-1.53, -0.51, 0.51, 1.53].map((x) => (
          <mesh key={x} position={[x, 1.28, 0.15]}>
            <boxGeometry args={[0.06, 1.9, 0.04]} />
            <meshStandardMaterial color={C.cream} roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, 2.35, 0.35]} castShadow>
          <boxGeometry args={[5.5, 0.14, 0.9]} />
          <meshStandardMaterial color={C.creamDeep} roughness={0.85} />
        </mesh>
        {[-2.2, -1.4, -0.6, 0.6, 1.4, 2.2].map((x) => (
          <mesh key={x} position={[x, 2.2, 0.72]}>
            <sphereGeometry args={[0.06, 8, 6]} />
            <meshStandardMaterial color="#fff1c7" emissive="#ffcf80" emissiveIntensity={1.5} />
          </mesh>
        ))}
      </group>
      <Door position={[0, 1.0, 2.37]} width={1.2} height={1.9} warm />
      <EntranceSteps position={[0, 0.05, 3.1]} width={5.6} depth={1.5} />
      <Gable width={5.8} height={0.55} depth={0.28} color={C.creamDeep} position={[0, 3.0, 2.34]} />
      <mesh position={[0, 3.28, 2.5]}>
        <boxGeometry args={[2.2, 0.5, 0.06]} />
        <meshStandardMaterial color={C.roofTerracotta} roughness={0.82} />
      </mesh>
      {[-3.1, 3.1].map((x) => (
        <WindowPane key={x} position={[x, 1.5, 2.33]} width={0.5} height={1.0} rotation={0} warm={x > 0} />
      ))}
      {[-1.6, -0.2, 1.2].map((z) => (
        <WindowPane key={z} position={[3.07, 1.6, z]} width={0.54} height={0.9} rotation={Math.PI / 2} />
      ))}
      <WallLamp position={[-2.05, 1.15, 2.45]} />
      <WallLamp position={[2.05, 1.15, 2.45]} />
    </group>
  );
}
