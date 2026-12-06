import { useMemo } from "react";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";

/* ── shared pieces ────────────────────────────────────────────────── */

function createHipRoofGeometry(width, depth, height) {
  const w = width / 2;
  const d = depth / 2;
  const ridge = Math.max(0.02, (width - depth) / 2);
  const positions = new Float32Array([
    -w, 0, -d,
    w, 0, -d,
    w, 0, d,
    -w, 0, d,
    -ridge, height, 0,
    ridge, height, 0,
  ]);
  const indices = [
    3, 2, 5, 3, 5, 4,
    1, 0, 4, 1, 4, 5,
    0, 3, 4,
    2, 1, 5,
  ];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function HipRoof({ width, depth, height, color = C.roof, y = 0 }) {
  const geometry = useMemo(() => createHipRoofGeometry(width, depth, height), [width, depth, height]);
  return (
    <group position={[0, y, 0]}>
      <mesh geometry={geometry} castShadow receiveShadow>
        <meshStandardMaterial color={color} flatShading roughness={0.82} metalness={0.02} />
      </mesh>
      <mesh position={[0, -0.035, 0]}>
        <boxGeometry args={[width - 0.08, 0.07, depth - 0.08]} />
        <meshStandardMaterial color={color} roughness={0.9} />
      </mesh>
    </group>
  );
}

function archShape(width, height) {
  const radius = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-radius, 0);
  shape.lineTo(-radius, height - radius);
  shape.absarc(0, height - radius, radius, Math.PI, 0, false);
  shape.lineTo(radius, 0);
  shape.closePath();
  return shape;
}

function ArchedWindow({ position, width = 1.5, height = 1.85 }) {
  const outer = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(archShape(width + 0.22, height + 0.16), {
      depth: 0.07,
      bevelEnabled: false,
      curveSegments: 16,
    });
    return geometry;
  }, [width, height]);
  const glass = useMemo(() => {
    const geometry = new THREE.ExtrudeGeometry(archShape(width, height), {
      depth: 0.06,
      bevelEnabled: false,
      curveSegments: 16,
    });
    return geometry;
  }, [width, height]);

  return (
    <group position={position}>
      <mesh geometry={outer} position={[0, -0.08, 0]} castShadow>
        <meshStandardMaterial color={C.creamDeep} roughness={0.85} />
      </mesh>
      <mesh geometry={glass} position={[0, 0, 0.055]}>
        <meshStandardMaterial color={C.glass} emissive="#8fb8cf" emissiveIntensity={0.14} roughness={0.32} metalness={0.05} />
      </mesh>
      <mesh position={[0, height / 2, 0.125]}>
        <boxGeometry args={[0.05, height, 0.02]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
      <mesh position={[0, height * 0.5 - 0.02, 0.125]}>
        <boxGeometry args={[width, 0.05, 0.02]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

function WindowPane({ position, width = 0.58, height = 0.8, rotation = 0, warm = false }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh>
        <boxGeometry args={[width + 0.14, height + 0.14, 0.06]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.88} />
      </mesh>
      <mesh position={[0, 0, 0.045]}>
        <boxGeometry args={[width, height, 0.035]} />
        <meshStandardMaterial
          color={warm ? C.glassWarm : C.glass}
          emissive={warm ? "#f0b968" : "#7fa9c1"}
          emissiveIntensity={warm ? 0.5 : 0.1}
          roughness={0.34}
          metalness={0.04}
        />
      </mesh>
      <mesh position={[0, 0, 0.073]}>
        <boxGeometry args={[0.03, height, 0.012]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0, 0.073]}>
        <boxGeometry args={[width, 0.03, 0.012]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

function Door({ position, width = 1.05, height = 1.85, warm = false }) {
  return (
    <group position={position}>
      <mesh position={[0, 0, 0.015]} castShadow>
        <boxGeometry args={[width + 0.22, height + 0.14, 0.08]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.86} />
      </mesh>
      <mesh position={[0, 0, 0.07]}>
        <boxGeometry args={[width, height, 0.07]} />
        <meshStandardMaterial
          color={C.wood}
          emissive={warm ? "#f2bd76" : "#3a2415"}
          emissiveIntensity={warm ? 0.38 : 0.06}
          roughness={0.72}
        />
      </mesh>
      <mesh position={[0, 0, 0.11]}>
        <boxGeometry args={[0.035, height - 0.05, 0.012]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.8} />
      </mesh>
      <mesh position={[width * 0.32, -0.02, 0.12]}>
        <sphereGeometry args={[0.045, 10, 8]} />
        <meshStandardMaterial color={C.gold} roughness={0.35} metalness={0.5} />
      </mesh>
    </group>
  );
}

function EntranceSteps({ position, width = 1.9, depth = 0.9 }) {
  return (
    <group position={position}>
      {[0, 1, 2].map((step) => (
        <mesh key={step} position={[0, -0.055 - step * 0.075, step * 0.22]} receiveShadow>
          <boxGeometry args={[width - step * 0.12, 0.075, depth - step * 0.16]} />
          <meshStandardMaterial color={step % 2 ? C.creamDeep : C.cream} roughness={0.92} />
        </mesh>
      ))}
    </group>
  );
}

function WallLamp({ position }) {
  return (
    <group position={position}>
      <mesh position={[0, 0, 0.08]}>
        <sphereGeometry args={[0.09, 12, 10]} />
        <meshStandardMaterial color="#fff2cf" emissive="#ffd38a" emissiveIntensity={1.5} roughness={0.4} />
      </mesh>
      <mesh position={[0, -0.13, 0.08]}>
        <boxGeometry args={[0.05, 0.22, 0.05]} />
        <meshStandardMaterial color={C.metal} roughness={0.7} />
      </mesh>
    </group>
  );
}

function StripedAwning({ position, width = 2.6, depth = 0.9, rotation = 0 }) {
  const slats = 7;
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      {Array.from({ length: slats }, (_, index) => (
        <mesh
          key={index}
          position={[(index - (slats - 1) / 2) * (width / slats), 0, 0]}
          rotation={[0.28, 0, 0]}
          castShadow
        >
          <boxGeometry args={[width / slats, 0.035, depth]} />
          <meshStandardMaterial color={index % 2 ? C.roof : C.cream} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0, -0.38, depth / 2 - 0.03]}>
        <boxGeometry args={[width, 0.05, 0.05]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.8} />
      </mesh>
    </group>
  );
}

/* ── library ──────────────────────────────────────────────────────── */

export function Library() {
  const front = 2.1;
  return (
    <group>
      <RoundedBox args={[7, 2.6, 4.2]} radius={0.1} smoothness={3} position={[0, 1.3, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.16, 0]} castShadow>
        <boxGeometry args={[7.16, 0.32, 4.36]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <HipRoof width={7.7} depth={4.9} height={1.38} y={2.62} color={C.roof} />
      <group position={[0, 4.0, 0]}>
        <mesh castShadow>
          <cylinderGeometry args={[0.48, 0.54, 0.34, 12]} />
          <meshStandardMaterial color={C.cream} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.34, 0]}>
          <sphereGeometry args={[0.55, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color={C.roofLight} roughness={0.75} />
        </mesh>
        <mesh position={[0, 0.94, 0]}>
          <sphereGeometry args={[0.07, 10, 8]} />
          <meshStandardMaterial color={C.gold} roughness={0.35} metalness={0.45} />
        </mesh>
      </group>
      <ArchedWindow position={[0, 1.0, front + 0.02]} width={1.5} height={1.75} />
      <Door position={[0, 0.92, front + 0.06]} width={1.05} height={1.8} />
      <EntranceSteps position={[0, 0.05, front + 0.6]} width={2.1} depth={0.9} />
      {[-2.45, -1.35, 1.35, 2.45].map((x) => (
        <WindowPane key={x} position={[x, 1.42, front + 0.02]} width={0.62} height={0.92} />
      ))}
      {[-1.0, 0.15, 1.3].map((z) => (
        <WindowPane key={`side-${z}`} position={[3.52, 1.45, z - 0.75]} width={0.6} height={0.92} rotation={Math.PI / 2} />
      ))}
      <WallLamp position={[-0.82, 1.05, front + 0.1]} />
      <WallLamp position={[0.82, 1.05, front + 0.1]} />
      <mesh position={[0, 2.48, front + 0.02]}>
        <boxGeometry args={[2.2, 0.1, 0.08]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
    </group>
  );
}

/* ── teaching hall ────────────────────────────────────────────────── */

export function TeachingHall() {
  const front = 2.0;
  const columns = [-2.15, -0.72, 0.72, 2.15];
  const rows = [0.85, 1.78, 2.7];
  return (
    <group>
      <RoundedBox args={[6.4, 3.3, 4]} radius={0.1} smoothness={3} position={[0, 1.65, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.16, 0]} castShadow>
        <boxGeometry args={[6.56, 0.32, 4.16]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <HipRoof width={7.0} depth={4.6} height={1.22} y={3.32} color={C.roofDeep} />
      <Door position={[0, 0.9, front + 0.06]} width={0.95} height={1.7} />
      <EntranceSteps position={[0, 0.05, front + 0.55]} width={1.9} depth={0.85} />
      {rows.map((y) => (
        columns.map((x) => (
          <WindowPane
            key={`${x}-${y}`}
            position={[x, y + 0.05, front + 0.02]}
            width={0.6}
            height={0.72}
            warm={y > 2.5}
          />
        ))
      ))}
      {[0.9, 2.0].map((y) => (
        [-1.0, 1.1].map((z) => (
          <WindowPane
            key={`side-${y}-${z}`}
            position={[3.22, y, z - 0.55]}
            width={0.58}
            height={0.72}
            rotation={Math.PI / 2}
          />
        ))
      ))}
      <group position={[0, 2.92, front + 0.06]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.34, 0.34, 0.08, 24]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.8} />
        </mesh>
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0, 0.045]}>
          <cylinderGeometry args={[0.27, 0.27, 0.04, 24]} />
          <meshStandardMaterial color="#fbf7ea" roughness={0.7} />
        </mesh>
        <mesh position={[0, 0.09, 0.08]}>
          <boxGeometry args={[0.035, 0.18, 0.02]} />
          <meshStandardMaterial color="#4d5e57" roughness={0.6} />
        </mesh>
        <mesh position={[0.07, -0.02, 0.08]} rotation={[0, 0, -1.1]}>
          <boxGeometry args={[0.025, 0.15, 0.02]} />
          <meshStandardMaterial color="#4d5e57" roughness={0.6} />
        </mesh>
      </group>
      <group position={[0, 2.05, front + 0.45]}>
        <mesh castShadow>
          <boxGeometry args={[1.9, 0.12, 0.85]} />
          <meshStandardMaterial color={C.roofDeep} roughness={0.85} />
        </mesh>
        {[-0.8, 0.8].map((x) => (
          <mesh key={x} position={[x, -0.95, 0.28]} castShadow>
            <cylinderGeometry args={[0.05, 0.06, 1.85, 8]} />
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

/* ── study room ───────────────────────────────────────────────────── */

function StudyDesk({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.48, 0]}>
        <boxGeometry args={[0.92, 0.06, 0.5]} />
        <meshStandardMaterial color={C.wood} roughness={0.8} />
      </mesh>
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.24, 0]}>
          <boxGeometry args={[0.05, 0.48, 0.42]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0.18, 0.59, 0]}>
        <boxGeometry args={[0.16, 0.1, 0.22]} />
        <meshStandardMaterial color="#4e7a94" roughness={0.6} />
      </mesh>
    </group>
  );
}

export function StudyRoom() {
  const front = 1.5;
  return (
    <group>
      <RoundedBox args={[4, 2.15, 3]} radius={0.08} smoothness={3} position={[0, 1.08, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.14, 0]} castShadow>
        <boxGeometry args={[4.14, 0.28, 3.14]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <HipRoof width={4.5} depth={3.5} height={0.72} y={2.16} color={C.roofLight} />
      <mesh position={[0, 1.18, front + 0.01]}>
        <boxGeometry args={[3.5, 1.62, 0.06]} />
        <meshStandardMaterial color="#f6d29a" emissive="#f5c277" emissiveIntensity={0.55} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.18, front + 0.08]}>
        <boxGeometry args={[3.44, 1.56, 0.02]} />
        <meshStandardMaterial
          color={C.glassWarm}
          emissive="#ffce85"
          emissiveIntensity={0.3}
          transparent
          opacity={0.55}
          roughness={0.25}
        />
      </mesh>
      <mesh position={[0, 2.05, front + 0.085]}>
        <boxGeometry args={[3.62, 0.09, 0.08]} />
        <meshStandardMaterial color={C.cream} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.31, front + 0.085]}>
        <boxGeometry args={[3.62, 0.09, 0.08]} />
        <meshStandardMaterial color={C.cream} roughness={0.85} />
      </mesh>
      {[-1.81, 1.81].map((x) => (
        <mesh key={x} position={[x, 1.18, front + 0.085]}>
          <boxGeometry args={[0.09, 1.83, 0.08]} />
          <meshStandardMaterial color={C.cream} roughness={0.85} />
        </mesh>
      ))}
      {[-1.72, -0.58, 0.58, 1.72].map((x) => (
        <mesh key={x} position={[x, 1.18, front + 0.1]}>
          <boxGeometry args={[0.07, 1.56, 0.06]} />
          <meshStandardMaterial color={C.cream} roughness={0.85} />
        </mesh>
      ))}
      <mesh position={[0, 1.95, front + 0.1]}>
        <boxGeometry args={[3.44, 0.07, 0.06]} />
        <meshStandardMaterial color={C.cream} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.42, front + 0.1]}>
        <boxGeometry args={[3.44, 0.07, 0.06]} />
        <meshStandardMaterial color={C.cream} roughness={0.85} />
      </mesh>
      <StudyDesk position={[-1.0, 0, 0.55]} rotation={0.05} />
      <StudyDesk position={[0.75, 0, 0.3]} rotation={-0.08} />
      <mesh position={[-1.55, 1.1, -1.15]}>
        <boxGeometry args={[0.75, 1.9, 0.3]} />
        <meshStandardMaterial color={C.wood} roughness={0.85} />
      </mesh>
      {[0.55, 0.85, 1.15, 1.45].map((y, row) => (
        <mesh key={y} position={[-1.55, y, -0.98]}>
          <boxGeometry args={[0.62, 0.08, 0.18]} />
          <meshStandardMaterial color={row % 2 ? "#c1725f" : "#5f87a0"} roughness={0.85} />
        </mesh>
      ))}
      <StripedAwning position={[0, 2.02, front + 0.42]} width={2.9} depth={0.82} />
      <Door position={[-1.35, 0.82, front + 0.09]} width={0.78} height={1.55} warm />
      <group position={[1.35, 0.1, front + 0.85]}>
        <mesh position={[0, 0.38, 0]} castShadow>
          <cylinderGeometry args={[0.34, 0.34, 0.06, 20]} />
          <meshStandardMaterial color={C.wood} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.18, 0]}>
          <cylinderGeometry args={[0.05, 0.06, 0.38, 8]} />
          <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
        </mesh>
      </group>
    </group>
  );
}

/* ── cafe / campus square ─────────────────────────────────────────── */

function CafeTable({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 0.58, 0]} castShadow>
        <cylinderGeometry args={[0.46, 0.46, 0.055, 20]} />
        <meshStandardMaterial color={C.wood} roughness={0.8} />
      </mesh>
      <mesh position={[0, 0.29, 0]}>
        <cylinderGeometry args={[0.045, 0.07, 0.58, 8]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
      <mesh position={[0, 0.05, 0]}>
        <cylinderGeometry args={[0.18, 0.2, 0.06, 12]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
      {[[0.14, 0.08], [-0.12, -0.14]].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.65, z]}>
          <cylinderGeometry args={[0.055, 0.045, 0.11, 10]} />
          <meshStandardMaterial color="#fbf6ea" roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

export function Cafe() {
  const front = 1.3;
  return (
    <group>
      <RoundedBox args={[3.2, 1.95, 2.6]} radius={0.08} smoothness={3} position={[0, 0.98, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </RoundedBox>
      <mesh position={[0, 0.14, 0]} castShadow>
        <boxGeometry args={[3.34, 0.28, 2.74]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <HipRoof width={3.64} depth={3.0} height={0.62} y={1.97} color={C.roofLight} />
      <mesh position={[0, 1.02, front + 0.005]}>
        <boxGeometry args={[2.32, 1.12, 0.04]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.02, front + 0.035]}>
        <boxGeometry args={[2.2, 1.0, 0.05]} />
        <meshStandardMaterial color="#6e4d36" emissive="#f0b868" emissiveIntensity={0.4} roughness={0.6} />
      </mesh>
      <mesh position={[0, 0.86, front + 0.06]}>
        <boxGeometry args={[2.2, 0.1, 0.5]} />
        <meshStandardMaterial color={C.wood} roughness={0.82} />
      </mesh>
      <StripedAwning position={[0, 1.78, front + 0.38]} width={3.1} depth={0.85} />
      <CafeTable position={[-2.05, 0, 1.55]} rotation={0.35} />
      <mesh position={[-2.6, 0.05, 2.15]} castShadow>
        <boxGeometry args={[0.5, 0.85, 0.35]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.85} />
      </mesh>
      {[0.25, 0.42, 0.59].map((y) => (
        <mesh key={y} position={[-2.6, y, 2.33]}>
          <boxGeometry args={[0.36, 0.02, 0.02]} />
          <meshStandardMaterial color={C.gold} roughness={0.7} />
        </mesh>
      ))}
    </group>
  );
}

/* ── dormitory ────────────────────────────────────────────────────── */

export function Dormitory() {
  const front = 1.8;
  return (
    <group>
      <RoundedBox args={[2.9, 4, 3.6]} radius={0.09} smoothness={3} position={[0, 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </RoundedBox>
      <mesh position={[0, 0.15, 0]} castShadow>
        <boxGeometry args={[3.02, 0.3, 3.72]} />
        <meshStandardMaterial color={C.cream} roughness={0.92} />
      </mesh>
      <HipRoof width={3.3} depth={4.0} height={0.72} y={4.0} color={C.roofDeep} />
      {[0.95, 2.0, 3.05].map((y, floor) => (
        <group key={y}>
          <mesh position={[0, y - 0.42, front + 0.28]} castShadow>
            <boxGeometry args={[2.6, 0.09, 0.56]} />
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </mesh>
          {[-1.1, -0.5, 0.1, 0.7, 1.2].map((x) => (
            <mesh key={x} position={[x, y - 0.17, front + 0.52]}>
              <boxGeometry args={[0.045, 0.42, 0.045]} />
              <meshStandardMaterial color={C.metal} roughness={0.7} />
            </mesh>
          ))}
          <mesh position={[0, y + 0.03, front + 0.52]}>
            <boxGeometry args={[2.44, 0.045, 0.045]} />
            <meshStandardMaterial color={C.metal} roughness={0.7} />
          </mesh>
          {[-0.95, 0.45].map((x) => (
            <WindowPane
              key={`${y}-${x}`}
              position={[x, y, front + 0.01]}
              width={0.52}
              height={0.64}
              warm={floor === 1 && x > 0}
            />
          ))}
          <mesh position={[0.95, y - 0.3, front + 0.34]}>
            <boxGeometry args={[0.42, 0.16, 0.2]} />
            <meshStandardMaterial color="#6f8f52" roughness={0.9} />
          </mesh>
        </group>
      ))}
      <Door position={[0, 0.82, front + 0.06]} width={0.82} height={1.55} />
      {[0.9, 2.0, 3.05].map((y) => (
        <WindowPane
          key={`side-${y}`}
          position={[1.46, y, 0.05]}
          width={0.5}
          height={0.62}
          rotation={Math.PI / 2}
        />
      ))}
    </group>
  );
}

/* ── settings centre ─────────────────────────────────────────────── */

function GearEmblem({ position }) {
  return (
    <group position={position}>
      <mesh>
        <torusGeometry args={[0.27, 0.065, 8, 24]} />
        <meshStandardMaterial color={C.gold} roughness={0.4} metalness={0.35} />
      </mesh>
      {Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * 0.35, Math.sin(angle) * 0.35, 0]} rotation={[0, 0, angle]}>
            <boxGeometry args={[0.11, 0.15, 0.07]} />
            <meshStandardMaterial color={C.gold} roughness={0.4} metalness={0.35} />
          </mesh>
        );
      })}
      <mesh position={[0, 0, 0.01]}>
        <cylinderGeometry args={[0.11, 0.11, 0.09, 16]} />
        <meshStandardMaterial color={C.roofDeep} roughness={0.55} metalness={0.15} />
      </mesh>
    </group>
  );
}

export function SettingsCenter() {
  const front = 1.55;
  return (
    <group>
      <mesh position={[0, 0.14, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[2.05, 2.2, 0.32, 28]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.92} />
      </mesh>
      <mesh position={[0, 0.92, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[1.74, 1.88, 1.36, 24]} />
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </mesh>
      <mesh position={[0, 1.64, 0]} castShadow>
        <cylinderGeometry args={[1.82, 1.86, 0.16, 24]} />
        <meshStandardMaterial color={C.creamDeep} roughness={0.9} />
      </mesh>
      <mesh position={[0, 2.14, 0]}>
        <cylinderGeometry args={[1.5, 1.58, 0.92, 24]} />
        <meshStandardMaterial
          color={C.glass}
          emissive="#8fb8cf"
          emissiveIntensity={0.18}
          roughness={0.28}
          metalness={0.08}
          transparent
          opacity={0.58}
        />
      </mesh>
      {Array.from({ length: 12 }, (_, index) => {
        const angle = (index / 12) * Math.PI * 2;
        return (
          <mesh key={index} position={[Math.cos(angle) * 1.55, 2.14, Math.sin(angle) * 1.55]}>
            <boxGeometry args={[0.055, 0.96, 0.055]} />
            <meshStandardMaterial color={C.cream} roughness={0.82} />
          </mesh>
        );
      })}
      <mesh position={[0, 2.61, 0]} scale={[1, 0.82, 1]} castShadow>
        <sphereGeometry args={[1.72, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshStandardMaterial color={C.roofLight} flatShading roughness={0.72} />
      </mesh>
      <mesh position={[0, 3.95, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.3, 0.3, 12]} />
        <meshStandardMaterial color={C.cream} roughness={0.86} />
      </mesh>
      <mesh position={[0, 4.23, 0]}>
        <sphereGeometry args={[0.25, 18, 12]} />
        <meshStandardMaterial color={C.gold} emissive="#ffd27c" emissiveIntensity={0.7} roughness={0.38} metalness={0.25} />
      </mesh>
      <mesh position={[0, 4.55, 0]}>
        <cylinderGeometry args={[0.025, 0.035, 0.42, 8]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} metalness={0.3} />
      </mesh>
      <mesh position={[0, 4.8, 0]}>
        <sphereGeometry args={[0.075, 10, 8]} />
        <meshStandardMaterial color="#fff3c8" emissive="#ffbf66" emissiveIntensity={1.7} roughness={0.3} />
      </mesh>
      <GearEmblem position={[0, 1.67, front + 0.34]} />
      <Door position={[0, 0.8, front + 0.34]} width={0.92} height={1.56} warm />
      <EntranceSteps position={[0, 0.05, front + 0.72]} width={1.9} depth={0.86} />
      {[-1.0, 1.0].map((side) => (
        <WindowPane
          key={side}
          position={[side * 1.52, 1.22, front + 0.24]}
          width={0.52}
          height={0.8}
          rotation={side * 0.18}
          warm
        />
      ))}
      {[0.78, 1.98, 3.18, 4.38].map((angle) => (
        <group key={angle} rotation={[0, angle, 0]}>
          <WindowPane position={[0, 1.22, 1.83]} width={0.48} height={0.76} warm />
        </group>
      ))}
      <WallLamp position={[-0.78, 1.0, front + 0.4]} />
      <WallLamp position={[0.78, 1.0, front + 0.4]} />
    </group>
  );
}

/* ── props ────────────────────────────────────────────────────────── */

export function CampusFlag() {
  return (
    <group position={[-2.65, 0, 8.05]}>
      <mesh position={[0, 1.3, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.045, 2.6, 8]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} metalness={0.25} />
      </mesh>
      <mesh position={[0.32, 2.25, 0]} castShadow>
        <boxGeometry args={[0.62, 0.36, 0.03]} />
        <meshStandardMaterial color={C.roof} roughness={0.8} />
      </mesh>
      <mesh position={[0.32, 2.25, 0.02]}>
        <boxGeometry args={[0.44, 0.18, 0.01]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

export default function CampusBuildings() {
  return (
    <group>
      <group position={[-6.2, 0, -5.9]}>
        <Library />
      </group>
      <group position={[5.6, 0, -6.1]}>
        <TeachingHall />
      </group>
      <group position={[-12.0, 0, 3.4]}>
        <StudyRoom />
      </group>
      <group position={[11.2, 0, 3.2]}>
        <Cafe />
      </group>
      <group position={[-12.6, 0, -5.2]}>
        <Dormitory />
      </group>
      <group position={[11.4, 0, -4.2]}>
        <SettingsCenter />
      </group>
      <CampusFlag />
    </group>
  );
}
