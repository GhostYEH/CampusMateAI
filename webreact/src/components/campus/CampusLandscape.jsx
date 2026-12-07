import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import { GARDEN, LAKE } from "../../features/campus/campusLayout.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";

function Gazebo({ radius = 1.05, height = 2.0, roofHeight = 0.7, color = C.roofTerracotta }) {
  return (
    <group>
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[radius + 0.16, radius + 0.22, 0.28, 6]} />
        <meshStandardMaterial color={C.stone} roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.32, 0]} receiveShadow>
        <cylinderGeometry args={[radius, radius, 0.08, 6]} />
        <meshStandardMaterial color={C.wood} roughness={0.9} />
      </mesh>
      {Array.from({ length: 6 }, (_, index) => {
        const angle = (index / 6) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * radius * 0.82, height / 2 + 0.3, Math.sin(angle) * radius * 0.82]} castShadow>
            <cylinderGeometry args={[0.05, 0.06, height, 7]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.88} />
          </mesh>
        );
      })}
      <mesh position={[0, height + 0.3, 0]} rotation={[0, Math.PI / 6, 0]} castShadow>
        <coneGeometry args={[radius + 0.32, roofHeight, 6]} />
        <meshStandardMaterial color={color} flatShading roughness={0.8} />
      </mesh>
      <mesh position={[0, height + 0.3 + roofHeight, 0]}>
        <sphereGeometry args={[0.09, 10, 8]} />
        <meshStandardMaterial color={C.gold} metalness={0.4} roughness={0.35} />
      </mesh>
      {[0, 1, 2].map((index) => {
        const angle = (index / 3) * Math.PI * 2;
        return (
          <mesh key={`seat-${index}`} position={[Math.cos(angle) * radius * 0.5, 0.55, Math.sin(angle) * radius * 0.5]} rotation={[0, -angle, 0]} castShadow>
            <boxGeometry args={[0.75, 0.08, 0.32]} />
            <meshStandardMaterial color={C.wood} roughness={0.86} />
          </mesh>
        );
      })}
    </group>
  );
}

/* ── lake ─────────────────────────────────────────────────────────── */

function LakeWater() {
  const ripples = useRef();
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: C.water,
        transparent: true,
        opacity: 0.9,
        roughness: 0.16,
        metalness: 0.08,
        emissive: "#6fb8c4",
        emissiveIntensity: 0.1,
      }),
    [],
  );
  const shimmer = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: C.waterLight,
        transparent: true,
        opacity: 0.28,
        roughness: 0.1,
        metalness: 0.1,
        side: THREE.DoubleSide,
      }),
    [],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    material.emissiveIntensity = 0.08 + campusEnvironment.night * 0.5;
    material.color.set(campusEnvironment.night > 0.5 ? C.waterNight : C.water);
    if (ripples.current) {
      ripples.current.children.forEach((child, index) => {
        const phase = (t * 0.18 + index * 0.26) % 1;
        child.material.opacity = (1 - phase) * 0.3;
        const scale = 1 + phase * 0.6;
        child.scale.set(scale, scale, 1);
      });
    }
  });

  return (
    <group position={[LAKE.x, 0, LAKE.z]}>
      <mesh position={[0, 0.045, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX + 0.12, LAKE.radiusZ + 0.12, 1]} receiveShadow>
        <circleGeometry args={[1, 64]} />
        <meshStandardMaterial color={C.waterDeep} roughness={0.5} />
      </mesh>
      <mesh position={[0, 0.1, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX, LAKE.radiusZ, 1]} receiveShadow>
        <circleGeometry args={[1, 64]} />
        <primitive object={material} attach="material" />
      </mesh>
      <mesh position={[0, 0.105, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX * 0.84, LAKE.radiusZ * 0.8, 1]}>
        <circleGeometry args={[1, 56]} />
        <primitive object={shimmer} attach="material" />
      </mesh>
      <group ref={ripples} position={[0, 0.02, 0]}>
        {[0, 1, 2, 3].map((index) => (
          <mesh key={index} position={[0.6 - index * 0.35, 0.1, -0.3 + index * 0.2]} rotation={[-Math.PI / 2, 0, 0]} scale={[1 + index * 0.1, 1 + index * 0.1, 1]}>
            <ringGeometry args={[0.35, 0.4, 32]} />
            <meshBasicMaterial color={C.waterLight} transparent opacity={0.3} depthWrite={false} />
          </mesh>
        ))}
      </group>
      <LakeLilies />
      <Ducks />
      <LakeJets />
    </group>
  );
}

function LakeLilies() {
  const pads = useMemo(
    () => [
      [-3.4, -1.8, 0.42], [-2.4, 2.0, 0.34], [1.2, 1.0, 0.38], [2.1, -1.2, 0.32],
      [-4.2, 0.7, 0.3], [0.1, -2.6, 0.36], [3.0, 0.4, 0.28], [-1.5, 2.6, 0.3],
    ],
    [],
  );
  return (
    <group>
      {pads.map(([x, z, scale], index) => (
        <group key={index} position={[x, 0.11, z]} scale={scale}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[1, 18, 0.25, Math.PI * 1.6]} />
            <meshStandardMaterial color={index % 2 ? "#6f9c62" : "#7fae6d"} roughness={0.9} side={THREE.DoubleSide} />
          </mesh>
          {index % 3 === 0 && (
            <mesh position={[0.2, 0.05, 0.1]}>
              <sphereGeometry args={[0.12, 8, 6]} />
              <meshStandardMaterial color={C.flowerPink} roughness={0.82} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function Ducks() {
  const group = useRef();
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (!group.current) return;
    group.current.children.forEach((duck, index) => {
      duck.position.y = 0.15 + Math.sin(t * 1.4 + index * 2) * 0.025;
      duck.rotation.y = t * 0.14 + index * 2.1;
    });
  });
  return (
    <group ref={group}>
      {[[-1.8, 0.6], [1.7, -0.8], [0.2, 2.3]].map(([x, z], index) => (
        <group key={index} position={[x, 0.15, z]}>
          <mesh position={[0, 0, 0]} castShadow>
            <sphereGeometry args={[0.16, 10, 8]} />
            <meshStandardMaterial color="#f5eee0" roughness={0.82} />
          </mesh>
          <mesh position={[0.12, 0.13, 0.02]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color="#f5eee0" roughness={0.82} />
          </mesh>
          <mesh position={[0.2, 0.12, 0.02]}>
            <boxGeometry args={[0.12, 0.03, 0.04]} />
            <meshStandardMaterial color="#e8a24f" roughness={0.7} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function LakeJets() {
  const group = useRef();
  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: C.waterLight,
        transparent: true,
        opacity: 0.5,
        emissive: "#9be8ec",
        emissiveIntensity: 0.2,
        roughness: 0.2,
      }),
    [],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    material.emissiveIntensity = 0.15 + campusEnvironment.night * 0.7;
    if (group.current) {
      group.current.children.forEach((jet, index) => {
        jet.scale.y = 0.85 + Math.sin(t * 2.2 + index * 1.2) * 0.15;
      });
    }
  });
  return (
    <group ref={group} position={[-6.2, 0.1, 1.0]}>
      {[-0.5, 0, 0.5].map((x, index) => (
        <mesh key={x} position={[x, 1.25 + index * 0.08, 0]}>
          <cylinderGeometry args={[0.045, 0.075, 2.5, 8]} />
          <primitive object={material} attach="material" />
        </mesh>
      ))}
      <mesh position={[0, 2.7, 0]}>
        <sphereGeometry args={[0.12, 10, 8]} />
        <primitive object={material} attach="material" />
      </mesh>
    </group>
  );
}

function LakeShore() {
  return (
    <group position={[LAKE.x, 0, LAKE.z]}>
      <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX + 0.45, LAKE.radiusZ + 0.45, 1]} receiveShadow>
        <ringGeometry args={[0.91, 1.0, 72]} />
        <meshStandardMaterial color={C.stone} roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX + 1.05, LAKE.radiusZ + 1.05, 1]} receiveShadow>
        <ringGeometry args={[0.95, 1.15, 72]} />
        <meshStandardMaterial color={C.wood} roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.55, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[LAKE.radiusX + 1.0, LAKE.radiusZ + 1.0, 1]}>
        <torusGeometry args={[1, 0.05, 6, 96]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
      </mesh>
      {Array.from({ length: 18 }, (_, index) => {
        const angle = (index / 18) * Math.PI * 2;
        const x = Math.cos(angle) * (LAKE.radiusX + 0.85);
        const z = Math.sin(angle) * (LAKE.radiusZ + 0.85);
        return (
          <mesh key={index} position={[x, 0.55, z]} castShadow>
            <cylinderGeometry args={[0.035, 0.04, 1.0, 6]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        );
      })}
    </group>
  );
}

function LakeBridgeAndIsland() {
  return (
    <group position={[LAKE.x, 0, LAKE.z]}>
      <group position={[0.2, 0, 0]}>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[1.25, 1.45, 0.4, 10]} />
          <meshStandardMaterial color={C.stoneDeep} roughness={0.94} />
        </mesh>
        <mesh position={[0, 0.4, 0]} receiveShadow>
          <cylinderGeometry args={[1.18, 1.18, 0.12, 12]} />
          <meshStandardMaterial color={C.grassDeep} roughness={0.98} />
        </mesh>
        <group position={[0, 0.48, 0]} scale={0.72}>
          <Gazebo radius={1.05} height={1.9} roofHeight={0.68} color={C.roofDeep} />
        </group>
      </group>
      <group position={[2.0, 0.15, 0]}>
        {[0, 1, 2, 3, 4].map((step) => (
          <mesh key={step} position={[step * 0.24 - 0.48, step < 2 ? step * 0.05 : (4 - step) * 0.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.08, 0.9]} />
            <meshStandardMaterial color={step % 2 ? C.woodDeep : C.wood} roughness={0.92} />
          </mesh>
        ))}
        {[-0.5, 0.5].map((z) => (
          <mesh key={z} position={[0, 0.48, z]}>
            <boxGeometry args={[1.4, 0.04, 0.04]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

function LakeDeck() {
  return (
    <group position={[-8.7, 0, 13.6]} rotation={[0, 0.18, 0]}>
      <mesh position={[0, 0.09, 0]} receiveShadow>
        <boxGeometry args={[3.0, 0.16, 3.0]} />
        <meshStandardMaterial color={C.wood} roughness={0.93} />
      </mesh>
      {Array.from({ length: 8 }, (_, index) => (
        <mesh key={index} position={[0, 0.17, -1.3 + index * 0.36]}>
          <boxGeometry args={[2.9, 0.015, 0.3]} />
          <meshStandardMaterial color={index % 2 ? C.woodLight : C.wood} roughness={0.92} />
        </mesh>
      ))}
      {[-1.45, 1.45].map((x) => (
        <mesh key={x} position={[x, 0.55, 0.4]}>
          <boxGeometry args={[0.05, 0.7, 0.05]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
        </mesh>
      ))}
      {[-1.3, 0.2, 1.4].map((z) => (
        <mesh key={z} position={[-1.42, 0.9, z]}>
          <boxGeometry args={[0.04, 0.04, 0.06]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
        </mesh>
      ))}
    </group>
  );
}

/* ── central garden ───────────────────────────────────────────────── */

function CentralGarden() {
  const { x, z, radiusX, radiusZ } = GARDEN;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[radiusX + 0.25, radiusZ + 0.25, 1]} receiveShadow>
        <circleGeometry args={[1, 56]} />
        <meshStandardMaterial color={C.stone} roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[radiusX, radiusZ, 1]} receiveShadow>
        <circleGeometry args={[1, 56]} />
        <meshStandardMaterial color={C.lawnWarm} roughness={0.98} />
      </mesh>
      <mesh position={[0, 0.07, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[radiusX - 0.5, radiusZ - 0.35, 1]}>
        <circleGeometry args={[1, 48]} />
        <meshStandardMaterial color={C.flowerGold} roughness={0.96} transparent opacity={0.2} />
      </mesh>
      <mesh position={[0, 0.09, 0]}>
        <boxGeometry args={[radiusX * 1.9, 0.02, 0.65]} />
        <meshStandardMaterial color={C.path} roughness={0.94} />
      </mesh>
      <mesh position={[0, 0.09, 0]}>
        <boxGeometry args={[0.65, 0.02, radiusZ * 1.9]} />
        <meshStandardMaterial color={C.path} roughness={0.94} />
      </mesh>
      <group position={[0, 0, -1.25]}>
        {[-1.4, 1.4].map((px) => (
          <mesh key={px} position={[px, 1.2, 0]} castShadow>
            <boxGeometry args={[0.09, 2.4, 0.09]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0, 2.42, 0]} castShadow>
          <boxGeometry args={[3.4, 0.1, 0.12]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
        </mesh>
        {Array.from({ length: 7 }, (_, index) => (
          <mesh key={index} position={[-1.45 + index * 0.48, 2.3, 0]} rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.16, 0.04, 1.5]} />
            <meshStandardMaterial color={C.wood} roughness={0.9} />
          </mesh>
        ))}
        {[-1.2, 1.2].map((px) => (
          <mesh key={`vine-${px}`} position={[px, 1.7, 0]} castShadow>
            <icosahedronGeometry args={[0.32, 1]} />
            <meshStandardMaterial color={C.foliage[0]} flatShading roughness={0.94} />
          </mesh>
        ))}
      </group>
      <mesh position={[0, 0.28, 0]} castShadow>
        <cylinderGeometry args={[0.55, 0.62, 0.42, 16]} />
        <meshStandardMaterial color={C.stone} roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.55, 0]}>
        <sphereGeometry args={[0.32, 14, 10]} />
        <meshStandardMaterial color={C.flowerLilac} roughness={0.88} />
      </mesh>
    </group>
  );
}

/* ── leisure park ─────────────────────────────────────────────────── */

function LeisurePark() {
  return (
    <group position={[-13, 0, 19]}>
      <mesh position={[0, -0.2, 0]} scale={[4.1, 1.5, 2.6]} receiveShadow castShadow>
        <sphereGeometry args={[1, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={C.grassDeep} roughness={1} />
      </mesh>
      <mesh position={[0, -0.18, 0]} scale={[4.1, 1.51, 2.6]}>
        <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={C.grassLight} roughness={1} transparent opacity={0.28} />
      </mesh>
      <group position={[0, 1.28, -0.2]} scale={0.86}>
        <Gazebo radius={1.0} height={1.85} roofHeight={0.65} color={C.roofTeal} />
      </group>
      <group position={[0, 0.03, 2.2]}>
        {[0, 1, 2].map((step) => (
          <mesh key={step} position={[step * 0.28, 0.04 + step * 0.28, -step * 0.34]} rotation={[0, step * 0.16, 0]} receiveShadow>
            <boxGeometry args={[1.1, 0.08, 0.6]} />
            <meshStandardMaterial color={step % 2 ? C.path : C.pathInner} roughness={0.94} />
          </mesh>
        ))}
      </group>
      {[[-2.8, 1.2, 0.5], [3.1, 0.8, 0.4], [-1.2, 2.1, 0.34], [2.2, -1.5, 0.3]].map(([x, z, scale], index) => (
        <mesh key={index} position={[x, 0.18 * scale, z]} rotation={[index, index * 0.5, 0]} castShadow>
          <dodecahedronGeometry args={[scale, 0]} />
          <meshStandardMaterial color={index % 2 ? C.stoneDeep : C.stone} roughness={0.96} flatShading />
        </mesh>
      ))}
    </group>
  );
}

export default function CampusLandscape() {
  return (
    <group>
      <LakeShore />
      <LakeWater />
      <LakeBridgeAndIsland />
      <LakeDeck />
      <CentralGarden />
      <LeisurePark />
    </group>
  );
}
