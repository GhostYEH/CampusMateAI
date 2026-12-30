import { useMemo } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import { SPORTS_FIELD } from "../../features/campus/campusLayout.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";

const TRACK_COLOR = "#bb5e52";
const TRACK_DARK = "#a94f47";
const COURT_TEAL = "#6595a6";
const COURT_GREEN = "#7fa273";

function stadiumShape(width, depth) {
  const straight = Math.max(0.1, width - depth);
  const radius = depth / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-straight / 2, -radius);
  shape.lineTo(straight / 2, -radius);
  shape.absarc(straight / 2, 0, radius, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(-straight / 2, radius);
  shape.absarc(-straight / 2, 0, radius, Math.PI / 2, Math.PI * 1.5, false);
  shape.closePath();
  return shape;
}

function flatStadiumGeometry(width, depth) {
  const geometry = new THREE.ShapeGeometry(stadiumShape(width, depth), 48);
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

function stadiumPoints(width, depth, segments = 96) {
  const straight = Math.max(0.1, width - depth);
  const radius = depth / 2;
  const points = [];
  for (let index = 0; index <= segments / 2; index += 1) {
    const angle = -Math.PI / 2 + (index / (segments / 2)) * Math.PI;
    points.push(new THREE.Vector3(straight / 2 + Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  for (let index = 0; index <= segments / 2; index += 1) {
    const angle = Math.PI / 2 + (index / (segments / 2)) * Math.PI;
    points.push(new THREE.Vector3(-straight / 2 + Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
  }
  return points;
}

function TrackLine({ width, depth, y = 0.105, color = "#f6f0e2", opacity = 0.82 }) {
  const object = useMemo(() => {
    const geometry = new THREE.BufferGeometry().setFromPoints(stadiumPoints(width, depth));
    const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    return new THREE.LineLoop(geometry, material);
  }, [width, depth, color, opacity]);
  return <primitive object={object} position={[0, y, 0]} />;
}

function LineBox({ position, size, color = "#f7f1e3" }) {
  return (
    <mesh position={position}>
      <boxGeometry args={[size[0], 0.012, size[1]]} />
      <meshStandardMaterial color={color} roughness={0.88} />
    </mesh>
  );
}

function FootballField() {
  return (
    <group position={[0, 0.02, 0]}>
      <LineBox position={[0, 0.08, 0]} size={[0.055, 5.1]} />
      <mesh position={[0, 0.085, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[1.1, 0.028, 4, 48]} />
        <meshStandardMaterial color="#f7f1e3" roughness={0.86} transparent opacity={0.86} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <LineBox position={[side * 3.85, 0.08, -1.1]} size={[0.05, 2.2]} />
          <LineBox position={[side * 3.85, 0.08, 1.1]} size={[0.05, 2.2]} />
          <LineBox position={[side * 4.3, 0.08, 0]} size={[0.9, 0.05]} />
          <LineBox position={[side * 4.72, 0.08, 0]} size={[0.05, 2.2]} />
        </group>
      ))}
      <Goal side={-1} />
      <Goal side={1} />
      {[[-4.7, -2.1], [-4.7, 2.1], [4.7, -2.1], [4.7, 2.1]].map(([x, z], index) => (
        <group key={index} position={[x, 0, z]}>
          <mesh position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.015, 0.02, 1.0, 5]} />
            <meshStandardMaterial color={C.cream} roughness={0.8} />
          </mesh>
          <mesh position={[0.09, 0.9, 0]} rotation={[0, 0, -0.15]}>
            <planeGeometry args={[0.18, 0.12]} />
            <meshStandardMaterial color={C.coral} side={THREE.DoubleSide} roughness={0.82} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Goal({ side }) {
  return (
    <group position={[side * 5.05, 0, 0]}>
      {[-1, 1].map((z) => (
        <mesh key={z} position={[0, 0.68, z * 1.15]}>
          <cylinderGeometry args={[0.035, 0.04, 1.35, 7]} />
          <meshStandardMaterial color={C.cream} roughness={0.7} metalness={0.08} />
        </mesh>
      ))}
      <mesh position={[0, 1.34, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, 2.3, 7]} />
        <meshStandardMaterial color={C.cream} roughness={0.7} metalness={0.08} />
      </mesh>
      <mesh position={[side * 0.28, 0.66, 0]} rotation={[0, Math.PI / 2, 0]}>
        <planeGeometry args={[2.3, 1.3]} />
        <meshStandardMaterial color="#ffffff" transparent opacity={0.16} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

function Track() {
  const { x, z, width, depth } = SPORTS_FIELD;
  const fieldWidth = width - 2.6;
  const fieldDepth = depth - 1.9;
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 0.025, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width + 0.9, depth + 0.9]} />
        <meshStandardMaterial color={C.stone} roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.05, 0]} geometry={flatStadiumGeometry(width, depth)} receiveShadow>
        <meshStandardMaterial color={TRACK_COLOR} roughness={0.94} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.068, 0]} geometry={flatStadiumGeometry(width - 0.55, depth - 0.55)}>
        <meshStandardMaterial color={TRACK_DARK} roughness={0.94} transparent opacity={0.4} side={THREE.DoubleSide} />
      </mesh>
      <mesh position={[0, 0.078, 0]} geometry={flatStadiumGeometry(fieldWidth, fieldDepth)} receiveShadow>
        <meshStandardMaterial color="#71963f" roughness={0.98} side={THREE.DoubleSide} />
      </mesh>
      {[fieldWidth + 0.45, fieldWidth + 1.15, width - 0.08].map((laneWidth) => (
        <TrackLine key={laneWidth} width={laneWidth} depth={laneWidth * (depth / width)} />
      ))}
      <group position={[0, 0.1, 0]} scale={[1, 1, 1]}>
        <FootballField />
      </group>
      <LineBox position={[-5.6, 0.1, 0]} size={[0.12, depth - 1.9]} />
    </group>
  );
}

function BasketballCourt() {
  return (
    <group position={[17, 0, 8.0]}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[5.6, 4.3]} />
        <meshStandardMaterial color={C.stone} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[5.0, 3.9]} />
        <meshStandardMaterial color={COURT_TEAL} roughness={0.93} />
      </mesh>
      <LineBox position={[0, 0.075, -1.87]} size={[4.8, 0.05]} />
      <LineBox position={[0, 0.075, 1.87]} size={[4.8, 0.05]} />
      <LineBox position={[-2.4, 0.075, 0]} size={[0.05, 3.7]} />
      <LineBox position={[2.4, 0.075, 0]} size={[0.05, 3.7]} />
      <LineBox position={[0, 0.075, 0]} size={[0.05, 3.7]} />
      <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.55, 0.025, 4, 36]} />
        <meshStandardMaterial color={C.cream} roughness={0.86} />
      </mesh>
      <Hoop side={-1} />
      <Hoop side={1} />
    </group>
  );
}

function Hoop({ side }) {
  return (
    <group position={[side * 2.6, 0, 0]}>
      <mesh position={[0, 1.15, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.09, 2.3, 8]} />
        <meshStandardMaterial color={C.metal} metalness={0.28} roughness={0.55} />
      </mesh>
      <mesh position={[-side * 0.22, 2.2, 0]} castShadow>
        <boxGeometry args={[0.06, 0.7, 1.05]} />
        <meshStandardMaterial color={C.cream} roughness={0.7} />
      </mesh>
      <mesh position={[-side * 0.38, 1.85, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.24, 0.028, 6, 18]} />
        <meshStandardMaterial color="#d9804f" roughness={0.6} metalness={0.18} />
      </mesh>
      <mesh position={[-side * 0.38, 1.62, 0]}>
        <coneGeometry args={[0.22, 0.35, 12, 1, true]} />
        <meshStandardMaterial color="#f7f0e1" transparent opacity={0.4} side={THREE.DoubleSide} roughness={0.8} />
      </mesh>
    </group>
  );
}

function TennisCourt() {
  return (
    <group position={[29, 0, 9.2]}>
      <mesh position={[0, 0.03, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4.9, 6.9]} />
        <meshStandardMaterial color={C.stone} roughness={0.95} />
      </mesh>
      <mesh position={[0, 0.055, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[4.3, 6.3]} />
        <meshStandardMaterial color={COURT_GREEN} roughness={0.93} />
      </mesh>
      {[-2.05, 2.05].map((x) => (
        <LineBox key={x} position={[x, 0.075, 0]} size={[0.05, 6.1]} />
      ))}
      {[-3.0, 0, 3.0].map((z) => (
        <LineBox key={z} position={[0, 0.075, z]} size={[4.1, 0.05]} />
      ))}
      <LineBox position={[0, 0.075, 0]} size={[2.6, 0.05]} />
      <LineBox position={[0, 0.075, 0]} size={[0.05, 2.0]} />
      <group position={[0, 0, 0]}>
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 2.12, 0.45, 0]}>
            <cylinderGeometry args={[0.04, 0.05, 0.9, 6]} />
            <meshStandardMaterial color={C.metal} metalness={0.2} roughness={0.58} />
          </mesh>
        ))}
        <mesh position={[0, 0.7, 0]}>
          <boxGeometry args={[4.24, 0.04, 0.04]} />
          <meshStandardMaterial color={C.cream} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.42, 0]}>
          <planeGeometry args={[4.2, 0.55]} />
          <meshStandardMaterial color="#f6f2e8" transparent opacity={0.5} side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
      </group>
      <mesh position={[0, 0.075, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.8, 0.83, 28]} />
        <meshStandardMaterial color={C.cream} roughness={0.9} />
      </mesh>
    </group>
  );
}

function CourtFence() {
  const posts = useMemo(() => {
    const list = [];
    for (let index = 0; index <= 6; index += 1) {
      list.push([14.05, 5.75 + index * 0.42]);
      list.push([19.95, 5.75 + index * 0.42]);
    }
    for (let index = 0; index <= 8; index += 1) {
      list.push([26.45 + (index / 8) * 0.01, 5.7 + (index / 8) * 1.6]);
    }
    return list;
  }, []);
  return (
    <group>
      {[
        [14.05, 8.0, 0.05, 4.4],
        [19.95, 8.0, 0.05, 4.4],
        [17, 5.78, 5.9, 0.05],
        [17, 10.22, 5.9, 0.05],
        [26.5, 9.2, 0.05, 6.2],
        [31.5, 9.2, 0.05, 6.2],
        [29, 6.08, 5.1, 0.05],
        [29, 12.32, 5.1, 0.05],
      ].map(([x, z, w, d], index) => (
        <mesh key={index} position={[x, 0.55, z]}>
          <boxGeometry args={[w, 0.04, d]} />
          <meshStandardMaterial color={C.metal} transparent opacity={0.45} metalness={0.2} roughness={0.7} />
        </mesh>
      ))}
      {posts.map(([x, z], index) => (
        <mesh key={index} position={[x, 0.5, z]}>
          <cylinderGeometry args={[0.03, 0.035, 1.0, 5]} />
          <meshStandardMaterial color={C.metal} metalness={0.2} roughness={0.66} />
        </mesh>
      ))}
    </group>
  );
}

function Floodlight({ position, rotation = 0 }) {
  const lampMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({
      color: "#f7f1dd",
      emissive: "#ffe9b5",
      emissiveIntensity: 0.1,
      roughness: 0.5,
    }),
    [],
  );
  useFrame(() => {
    lampMaterial.emissiveIntensity = 0.08 + campusEnvironment.night * 0.95;
  });
  return (
    <group position={position} rotation={[0, rotation, 0]} userData={{ noStaticMerge: true }}>
      <mesh position={[0, 2.4, 0]} castShadow>
        <cylinderGeometry args={[0.07, 0.1, 4.8, 8]} />
        <meshStandardMaterial color={C.metal} metalness={0.28} roughness={0.56} />
      </mesh>
      <mesh position={[0, 4.75, 0.1]} rotation={[-0.32, 0, 0]}>
        <boxGeometry args={[1.4, 0.12, 0.6]} />
        <meshStandardMaterial color={C.metal} metalness={0.25} roughness={0.58} />
      </mesh>
      {[-0.5, -0.17, 0.17, 0.5].map((x) => (
        <mesh key={x} position={[x, 4.78, 0.42]} rotation={[0.3, 0, 0]}>
          <boxGeometry args={[0.28, 0.2, 0.1]} />
          <primitive object={lampMaterial} attach="material" />
        </mesh>
      ))}
    </group>
  );
}

function Scoreboard() {
  return (
    <group position={[25.9, 0, 11.4]}>
      <mesh position={[0, 1.25, 0]} castShadow>
        <boxGeometry args={[0.18, 2.5, 0.18]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} metalness={0.2} />
      </mesh>
      <mesh position={[0, 2.45, 0.18]} castShadow>
        <boxGeometry args={[2.5, 1.3, 0.22]} />
        <meshStandardMaterial color="#3e4654" roughness={0.7} />
      </mesh>
      <mesh position={[0, 2.45, 0.31]}>
        <planeGeometry args={[2.2, 1.0]} />
        <meshStandardMaterial color="#16202b" emissive="#e8b966" emissiveIntensity={0.3} roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.7, 0.32]}>
        <boxGeometry args={[0.75, 0.16, 0.01]} />
        <meshStandardMaterial color="#f2c66f" emissive="#f2c66f" emissiveIntensity={0.55} roughness={0.5} />
      </mesh>
      <mesh position={[0, 2.38, 0.32]}>
        <boxGeometry args={[0.55, 0.1, 0.01]} />
        <meshStandardMaterial color="#e9eef3" emissive="#e9eef3" emissiveIntensity={0.4} roughness={0.5} />
      </mesh>
    </group>
  );
}

function TrackFloodlights() {
  return (
    <group>
      <Floodlight position={[12.9, 0, 12.7]} />
      <Floodlight position={[25.1, 0, 12.7]} rotation={0} />
      <Floodlight position={[12.9, 0, 19.4]} />
      <Floodlight position={[25.1, 0, 19.4]} />
    </group>
  );
}

export default function CampusSports() {
  return (
    <group>
      <Track />
      <BasketballCourt />
      <TennisCourt />
      <CourtFence />
      <TrackFloodlights />
      <Scoreboard />
    </group>
  );
}
