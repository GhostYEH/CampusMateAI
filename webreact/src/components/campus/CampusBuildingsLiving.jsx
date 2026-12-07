import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import {
  Door,
  EntranceSteps,
  StripedAwning,
  WallLamp,
  WindowPane,
} from "./CampusBuildings.jsx";

function Balcony({ y, width = 6.8, z = 1.7, warm = false }) {
  return (
    <group position={[0, y, z]}>
      <mesh castShadow>
        <boxGeometry args={[width, 0.1, 0.62]} />
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </mesh>
      {Array.from({ length: 9 }, (_, index) => (
        <mesh key={index} position={[-width / 2 + 0.35 + (index * (width - 0.7)) / 8, 0.24, 0.27]}>
          <boxGeometry args={[0.045, 0.42, 0.045]} />
          <meshStandardMaterial color={C.metal} roughness={0.68} />
        </mesh>
      ))}
      <mesh position={[0, 0.46, 0.27]}>
        <boxGeometry args={[width, 0.045, 0.045]} />
        <meshStandardMaterial color={C.metal} roughness={0.68} />
      </mesh>
      {warm && (
        <mesh position={[1.6, 0.18, 0.05]}>
          <boxGeometry args={[0.7, 0.26, 0.08]} />
          <meshStandardMaterial color={C.flowerPink} roughness={0.9} />
        </mesh>
      )}
    </group>
  );
}

/* ── dormitory slab ───────────────────────────────────────────────── */

export function DormitoryTower() {
  const floors = 6;
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[8.1, 0.32, 3.5]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[7.7, 6.9, 3.0]} radius={0.06} smoothness={2} position={[0, 3.75, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.creamWarm} roughness={0.92} />
      </RoundedBox>
      <mesh position={[0, 7.24, 0]} castShadow>
        <boxGeometry args={[7.9, 0.16, 3.2]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
      </mesh>
      <mesh position={[0, 7.42, 0]} castShadow>
        <boxGeometry args={[7.9, 0.18, 0.14]} />
        <meshStandardMaterial color={C.cream} roughness={0.88} />
      </mesh>
      <mesh position={[0, 7.42, 1.53]} castShadow>
        <boxGeometry args={[7.9, 0.18, 0.14]} />
        <meshStandardMaterial color={C.cream} roughness={0.88} />
      </mesh>
      {[-2.9, 2.9].map((x) => (
        <group key={x}>
          <mesh position={[x, 3.8, 0]} castShadow>
            <boxGeometry args={[1.35, 7.1, 3.25]} />
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </mesh>
          <mesh position={[x, 7.5, 0]} castShadow>
            <boxGeometry args={[1.55, 0.3, 3.4]} />
            <meshStandardMaterial color={C.creamDeep} roughness={0.86} />
          </mesh>
          <mesh position={[x, 8.0, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.24, 0.75, 10]} />
            <meshStandardMaterial color={C.metalLight} roughness={0.55} />
          </mesh>
        </group>
      ))}
      {Array.from({ length: floors }, (_, floor) => {
        const y = 0.95 + floor * 1.02;
        return (
          <group key={floor}>
            <Balcony y={y} width={4.6} z={1.62} warm={floor % 3 === 1} />
            {[-1.6, -0.55, 0.55, 1.6].map((x) => (
              <WindowPane
                key={x}
                position={[x, y + 0.38, 1.52]}
                width={0.5}
                height={0.62}
                warm={floor === 2 || (floor === 4 && x > 0)}
              />
            ))}
            <mesh position={[2.35, y + 0.18, 1.69]}>
              <boxGeometry args={[0.55, 0.36, 0.08]} />
              <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
            </mesh>
          </group>
        );
      })}
      <group position={[-2.9, 0, 1.8]}>
        <Door position={[0, 0.92, 0]} width={1.05} height={1.75} warm />
        <EntranceSteps position={[0, 0.05, 0.52]} width={2.2} depth={0.9} />
        <mesh position={[0, 2.35, 0.6]} castShadow>
          <boxGeometry args={[2.4, 0.12, 1.0]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
        <WallLamp position={[-0.75, 1.3, 0.1]} />
        <WallLamp position={[0.75, 1.3, 0.1]} />
      </group>
      <group position={[2.9, 0, 1.8]}>
        <Door position={[0, 0.92, 0]} width={1.05} height={1.75} warm />
        <EntranceSteps position={[0, 0.05, 0.52]} width={2.2} depth={0.9} />
      </group>
      <mesh position={[0, 7.62, -0.8]} castShadow>
        <boxGeometry args={[1.5, 0.5, 0.9]} />
        <meshStandardMaterial color={C.metalLight} roughness={0.6} />
      </mesh>
      <mesh position={[0, 7.95, -0.8]}>
        <boxGeometry args={[1.3, 0.14, 0.75]} />
        <meshStandardMaterial color="#3f5d76" metalness={0.4} roughness={0.35} />
      </mesh>
      <mesh position={[-1.5, 0.85, 2.0]}>
        <boxGeometry args={[1.0, 0.35, 0.4]} />
        <meshStandardMaterial color={C.foliage[0]} roughness={0.92} />
      </mesh>
    </group>
  );
}

/* ── courtyard dormitory ──────────────────────────────────────────── */

export function DormitoryCourt() {
  return (
    <group>
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <boxGeometry args={[7.1, 0.32, 4.6]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[7, 4.8, 1.35]} radius={0.05} smoothness={2} position={[0, 2.65, -1.55]} castShadow receiveShadow>
        <meshStandardMaterial color={C.creamWarm} roughness={0.92} />
      </RoundedBox>
      {[-2.85, 2.85].map((x) => (
        <RoundedBox key={x} args={[1.3, 4.8, 3.4]} radius={0.05} smoothness={2} position={[x, 2.65, 0.15]} castShadow receiveShadow>
          <meshStandardMaterial color={C.creamWarm} roughness={0.92} />
        </RoundedBox>
      ))}
      <mesh position={[0, 5.12, -1.55]} castShadow>
        <boxGeometry args={[7.2, 0.18, 1.55]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
      </mesh>
      {[-2.85, 2.85].map((x) => (
        <mesh key={x} position={[x, 5.12, 0.15]} castShadow>
          <boxGeometry args={[1.55, 0.18, 3.6]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
      ))}
      {Array.from({ length: 4 }, (_, floor) => {
        const y = 1.0 + floor * 1.02;
        return (
          <group key={floor}>
            {[-1.6, -0.55, 0.55, 1.6].map((x) => (
              <WindowPane key={x} position={[x, y + 0.3, -0.86]} width={0.48} height={0.58} warm={floor === 1} />
            ))}
            {[-2.85, 2.85].map((x) => (
              <group key={x}>
                <WindowPane position={[x, y + 0.3, 1.88]} width={0.46} height={0.56} warm={floor === 2} />
                <mesh position={[x, y - 0.18, 1.9]}>
                  <boxGeometry args={[1.1, 0.08, 0.44]} />
                  <meshStandardMaterial color={C.cream} roughness={0.88} />
                </mesh>
              </group>
            ))}
          </group>
        );
      })}
      <group position={[0, 0, 1.9]}>
        <Door position={[0, 0.95, 0]} width={1.1} height={1.75} warm />
        <EntranceSteps position={[0, 0.05, 0.48]} width={2.2} depth={0.85} />
        <mesh position={[0, 2.3, 0.5]} castShadow>
          <boxGeometry args={[2.6, 0.12, 0.9]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
        <WallLamp position={[-0.8, 1.25, 0.12]} />
        <WallLamp position={[0.8, 1.25, 0.12]} />
      </group>
      {/* courtyard laundry line + table */}
      <group position={[0, 0.1, 0.2]}>
        <mesh position={[0, 0.75, 0]} castShadow>
          <boxGeometry args={[2.4, 0.08, 0.7]} />
          <meshStandardMaterial color={C.wood} roughness={0.88} />
        </mesh>
        {[-1.0, 1.0].map((x) => (
          <mesh key={x} position={[x, 0.38, 0]}>
            <boxGeometry args={[0.08, 0.75, 0.6]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 1.65, 0]}>
          <boxGeometry args={[2.6, 0.03, 0.03]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
        {[-0.9, -0.3, 0.4, 0.95].map((x) => (
          <mesh key={x} position={[x, 1.3, 0]} rotation={[0, 0, 0.02]}>
            <boxGeometry args={[0.34, 0.6, 0.02]} />
            <meshStandardMaterial color={x < 0 ? C.flowerPink : C.glass} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ── campus supermarket ───────────────────────────────────────────── */

export function Supermarket() {
  return (
    <group>
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
        <boxGeometry args={[6.1, 0.28, 4.1]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <RoundedBox args={[5.8, 2.3, 3.8]} radius={0.06} smoothness={2} position={[0, 1.3, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 2.55, 0]} castShadow>
        <boxGeometry args={[6.0, 0.22, 4.0]} />
        <meshStandardMaterial color={C.roofTerracotta} roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.25, 1.92]}>
        <boxGeometry args={[4.8, 1.55, 0.08]} />
        <meshStandardMaterial color={C.glassWarm} emissive="#f4bc70" emissiveIntensity={0.48} transparent opacity={0.75} roughness={0.28} />
      </mesh>
      {[-1.9, -0.95, 0, 0.95, 1.9].map((x) => (
        <mesh key={x} position={[x, 1.25, 1.99]}>
          <boxGeometry args={[0.06, 1.6, 0.04]} />
          <meshStandardMaterial color={C.cream} roughness={0.8} />
        </mesh>
      ))}
      <StripedAwning position={[0, 2.15, 2.2]} width={5.2} depth={1.0} />
      <mesh position={[0, 2.5, 2.22]}>
        <boxGeometry args={[3.0, 0.46, 0.08]} />
        <meshStandardMaterial color="#cf5f4f" roughness={0.72} />
      </mesh>
      <mesh position={[0, 2.5, 2.28]}>
        <boxGeometry args={[2.7, 0.26, 0.02]} />
        <meshStandardMaterial color="#fff2d6" emissive="#ffcf8c" emissiveIntensity={0.4} />
      </mesh>
      <Door position={[0, 0.9, 1.94]} width={1.3} height={1.7} warm />
      {[-2.3, 2.3].map((x) => (
        <group key={x} position={[x, 0.2, 2.7]}>
          <mesh position={[0, 0.35, 0]} castShadow>
            <boxGeometry args={[0.7, 0.55, 0.7]} />
            <meshStandardMaterial color={x < 0 ? C.gold : C.roof} roughness={0.75} />
          </mesh>
          <mesh position={[0, 0.68, 0]}>
            <boxGeometry args={[0.74, 0.08, 0.74]} />
            <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
          </mesh>
        </group>
      ))}
      <group position={[2.75, 0, 2.4]}>
        <mesh position={[0, 0.55, 0]} rotation={[0, 0.3, 0]}>
          <boxGeometry args={[0.6, 0.9, 0.5]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
        <mesh position={[0.18, 0.62, 0.18]}>
          <boxGeometry args={[0.22, 0.35, 0.1]} />
          <meshStandardMaterial color={C.cream} roughness={0.8} />
        </mesh>
      </group>
      <WallLamp position={[-1.7, 2.2, 2.04]} />
      <WallLamp position={[1.7, 2.2, 2.04]} />
    </group>
  );
}

/* ── lakeside cafe ────────────────────────────────────────────────── */

export function LakesideCafe() {
  return (
    <group>
      <mesh position={[0, 0.1, 0]} receiveShadow>
        <boxGeometry args={[4.6, 0.2, 4.0]} />
        <meshStandardMaterial color={C.wood} roughness={0.92} />
      </mesh>
      <group position={[0, 0.2, 0]}>
        <RoundedBox args={[3.1, 2.1, 2.7]} radius={0.05} smoothness={2} position={[-0.3, 1.1, 0]} castShadow receiveShadow>
          <meshStandardMaterial color={C.woodLight} roughness={0.9} />
        </RoundedBox>
        <mesh position={[-0.3, 2.2, 0]} castShadow>
          <boxGeometry args={[3.5, 0.14, 3.1]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.88} />
        </mesh>
        <mesh position={[-0.3, 1.15, 1.38]}>
          <boxGeometry args={[2.5, 1.3, 0.06]} />
          <meshStandardMaterial color={C.glassWarm} emissive="#f2b76b" emissiveIntensity={0.5} transparent opacity={0.72} roughness={0.28} />
        </mesh>
        {[-1.15, -0.3, 0.55].map((x) => (
          <mesh key={x} position={[x, 1.15, 1.43]}>
            <boxGeometry args={[0.055, 1.35, 0.04]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.8} />
          </mesh>
        ))}
        <mesh position={[-0.3, 2.28, 1.5]}>
          <boxGeometry args={[2.9, 0.36, 0.06]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.8} />
        </mesh>
        <mesh position={[-0.3, 2.28, 1.56]}>
          <boxGeometry args={[2.2, 0.2, 0.02]} />
          <meshStandardMaterial color="#fff3d2" emissive="#ffd08a" emissiveIntensity={0.6} />
        </mesh>
        {[-2.0, 1.4].map((x) => (
          <mesh key={x} position={[x, 1.2, 1.55]}>
            <cylinderGeometry args={[0.045, 0.055, 2.4, 8]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
          </mesh>
        ))}
        {[0.0, 0.9].map((y) => (
          <mesh key={y} position={[1.4, y + 0.9, 1.55]}>
            <boxGeometry args={[0.75, 0.55, 0.04]} />
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </mesh>
        ))}
      </group>
      <group position={[1.6, 0.2, 1.55]}>
        <mesh position={[0, 0.58, 0]} castShadow>
          <cylinderGeometry args={[0.44, 0.44, 0.06, 18]} />
          <meshStandardMaterial color={C.wood} roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.3, 0]}>
          <cylinderGeometry args={[0.045, 0.06, 0.55, 8]} />
          <meshStandardMaterial color={C.metal} roughness={0.6} />
        </mesh>
        <mesh position={[0, 1.9, 0]}>
          <cylinderGeometry args={[0.03, 0.03, 2.7, 6]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
        </mesh>
        <mesh position={[0, 2.7, 0]} rotation={[0, 0, 0.0]}>
          <coneGeometry args={[0.85, 0.35, 12, 1, true]} />
          <meshStandardMaterial color={C.cream} roughness={0.9} side={THREE.DoubleSide} />
        </mesh>
      </group>
      <mesh position={[-1.6, 2.9, 1.4]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#ffe3a8" emissive="#ffc46a" emissiveIntensity={1.8} />
      </mesh>
      <mesh position={[0.8, 2.9, 1.4]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshStandardMaterial color="#ffe3a8" emissive="#ffc46a" emissiveIntensity={1.8} />
      </mesh>
    </group>
  );
}

/* ── gymnasium ───────────────────────────────────────────────────── */

export function Gymnasium() {
  return (
    <group>
      <mesh position={[0, 0.18, 0]} receiveShadow castShadow>
        <boxGeometry args={[7.1, 0.36, 5.6]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <RoundedBox args={[6.6, 3.2, 5.0]} radius={0.08} smoothness={3} position={[0, 1.8, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 3.42, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, 0.62]} castShadow>
        <cylinderGeometry args={[3.2, 3.2, 5.0, 28, 1, false, 0, Math.PI]} />
        <meshStandardMaterial color={C.roofTeal} flatShading roughness={0.72} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 3.36, 2.48]}>
        <boxGeometry args={[5.4, 1.1, 0.08]} />
        <meshStandardMaterial color={C.roofTeal} roughness={0.78} />
      </mesh>
      <mesh position={[0, 2.1, 2.55]}>
        <boxGeometry args={[4.4, 1.5, 0.06]} />
        <meshStandardMaterial color={C.glass} emissive="#9bc9db" emissiveIntensity={0.28} transparent opacity={0.7} roughness={0.28} />
      </mesh>
      {[-1.6, -0.55, 0.55, 1.6].map((x) => (
        <mesh key={x} position={[x, 2.1, 2.6]}>
          <boxGeometry args={[0.06, 1.55, 0.04]} />
          <meshStandardMaterial color={C.cream} roughness={0.82} />
        </mesh>
      ))}
      <Door position={[0, 1.0, 2.56]} width={1.3} height={1.9} warm />
      <EntranceSteps position={[0, 0.05, 3.1]} width={3.6} depth={1.2} />
      <mesh position={[0, 3.2, 2.9]} castShadow>
        <boxGeometry args={[4.2, 0.12, 1.1]} />
        <meshStandardMaterial color={C.roofTeal} roughness={0.8} />
      </mesh>
      <group position={[2.6, 2.1, 2.72]}>
        <mesh>
          <boxGeometry args={[1.1, 0.6, 0.08]} />
          <meshStandardMaterial color="#243c38" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.06]}>
          <boxGeometry args={[0.9, 0.4, 0.02]} />
          <meshStandardMaterial color="#f7c95f" emissive="#f7c95f" emissiveIntensity={0.6} />
        </mesh>
      </group>
      {[-2.75, 2.75].map((x) => (
        <WindowPane key={x} position={[x, 2.1, 2.54]} width={0.5} height={0.8} warm />
      ))}
      <mesh position={[0, 5.15, 0]}>
        <boxGeometry args={[6.4, 0.1, 0.16]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.7} />
      </mesh>
      <WallLamp position={[-1.9, 1.2, 2.6]} />
      <WallLamp position={[1.9, 1.2, 2.6]} />
    </group>
  );
}
