import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import * as THREE from "three";
import { CAMPUS_PALETTE as C, CAMPUS_ZONES } from "../../features/campus/campusModel.js";
import {
  BENCH_POINTS,
  BIKE_RACKS,
  BIN_POINTS,
  BUS,
  CAR_COLORS,
  DIRECTION_SIGNS,
  LAMP_POINTS,
  OUTDOOR_TABLES,
  PARKING_BAYS,
  SCULPTURES,
  ZONE_SIGNS,
} from "../../features/campus/campusLayout.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";
import { DirectionSign, ZoneSign } from "./CampusSignKit.jsx";

function composeMatrix(root, localPosition, localRotation = [0, 0, 0], localScale = [1, 1, 1]) {
  const dummy = new THREE.Object3D();
  dummy.position.set(...localPosition);
  dummy.rotation.set(...localRotation);
  dummy.scale.set(...localScale);
  dummy.updateMatrix();
  return new THREE.Matrix4().multiplyMatrices(root.matrix, dummy.matrix);
}

function buildInstanced(ref, matrices, colors = null) {
  if (!ref.current) return;
  const color = new THREE.Color();
  matrices.forEach((matrix, index) => {
    ref.current.setMatrixAt(index, matrix);
    if (colors) {
      color.set(colors[index]);
      ref.current.setColorAt(index, color);
    }
  });
  ref.current.instanceMatrix.needsUpdate = true;
  if (ref.current.instanceColor) ref.current.instanceColor.needsUpdate = true;
  ref.current.computeBoundingSphere();
}

/* ── street lamps + light pools ───────────────────────────────────── */

function StreetLamps() {
  const posts = useRef();
  const bases = useRef();
  const arms = useRef();
  const globes = useRef();
  const pools = useRef();
  const globeMaterial = useMemo(
    () => new THREE.MeshStandardMaterial({ color: "#fff3d2", emissive: "#ffcf83", emissiveIntensity: 0.28, roughness: 0.36 }),
    [],
  );
  const poolMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: "#ffd995",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useLayoutEffect(() => {
    const postMatrices = [];
    const baseMatrices = [];
    const armMatrices = [];
    const globeMatrices = [];
    const poolMatrices = [];
    LAMP_POINTS.forEach((lamp) => {
      const root = new THREE.Object3D();
      root.position.set(lamp.x, 0, lamp.z);
      root.rotation.y = lamp.rotation;
      root.updateMatrix();
      postMatrices.push(composeMatrix(root, [0, 1.3, 0]));
      baseMatrices.push(composeMatrix(root, [0, 0.09, 0]));
      armMatrices.push(composeMatrix(root, [0.2, 2.56, 0], [0, 0, -0.18]));
      globeMatrices.push(composeMatrix(root, [0.43, 2.48, 0]));
      poolMatrices.push(composeMatrix(root, [0.43, 0.055, 0], [-Math.PI / 2, 0, 0], [1.1, 1.1, 1.1]));
    });
    buildInstanced(posts, postMatrices);
    buildInstanced(bases, baseMatrices);
    buildInstanced(arms, armMatrices);
    buildInstanced(globes, globeMatrices);
    buildInstanced(pools, poolMatrices);
  }, []);

  useFrame(() => {
    const night = campusEnvironment.night;
    globeMaterial.emissiveIntensity = 0.25 + night * 3.4;
    poolMaterial.opacity = Math.max(0, night) * 0.16;
  });

  return (
    <group>
      <instancedMesh ref={posts} args={[undefined, undefined, LAMP_POINTS.length]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, 2.6, 7]} />
        <meshStandardMaterial color={C.metal} roughness={0.62} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={bases} args={[undefined, undefined, LAMP_POINTS.length]}>
        <cylinderGeometry args={[0.17, 0.2, 0.18, 10]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={arms} args={[undefined, undefined, LAMP_POINTS.length]} castShadow>
        <boxGeometry args={[0.55, 0.045, 0.045]} />
        <meshStandardMaterial color={C.metal} roughness={0.62} metalness={0.2} />
      </instancedMesh>
      <instancedMesh ref={globes} args={[undefined, undefined, LAMP_POINTS.length]}>
        <sphereGeometry args={[0.14, 10, 8]} />
        <primitive object={globeMaterial} attach="material" />
      </instancedMesh>
      <instancedMesh ref={pools} args={[undefined, undefined, LAMP_POINTS.length]}>
        <circleGeometry args={[1.65, 20]} />
        <primitive object={poolMaterial} attach="material" />
      </instancedMesh>
    </group>
  );
}

/* ── benches / bins / bollards ────────────────────────────────────── */

function Benches() {
  const seats = useRef();
  const backs = useRef();
  const legs = useRef();
  useLayoutEffect(() => {
    const seatMatrices = [];
    const backMatrices = [];
    const legMatrices = [];
    BENCH_POINTS.forEach((bench) => {
      const root = new THREE.Object3D();
      root.position.set(bench.x, 0, bench.z);
      root.rotation.y = bench.rotation;
      root.updateMatrix();
      seatMatrices.push(composeMatrix(root, [0, 0.43, 0]));
      backMatrices.push(composeMatrix(root, [0, 0.71, -0.22], [-0.12, 0, 0]));
      [-0.68, 0.68].forEach((x) => {
        legMatrices.push(composeMatrix(root, [x, 0.19, 0]));
      });
    });
    buildInstanced(seats, seatMatrices);
    buildInstanced(backs, backMatrices);
    buildInstanced(legs, legMatrices);
  }, []);
  return (
    <group>
      <instancedMesh ref={seats} args={[undefined, undefined, BENCH_POINTS.length]} castShadow receiveShadow>
        <boxGeometry args={[1.65, 0.08, 0.5]} />
        <meshStandardMaterial color={C.wood} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={backs} args={[undefined, undefined, BENCH_POINTS.length]} castShadow>
        <boxGeometry args={[1.65, 0.48, 0.06]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={legs} args={[undefined, undefined, BENCH_POINTS.length * 2]}>
        <boxGeometry args={[0.08, 0.42, 0.42]} />
        <meshStandardMaterial color={C.metal} roughness={0.66} />
      </instancedMesh>
    </group>
  );
}

function Bins() {
  const bodies = useRef();
  const lids = useRef();
  useLayoutEffect(() => {
    const matrices = BIN_POINTS.map(([x, z]) => {
      const root = new THREE.Object3D();
      root.position.set(x, 0, z);
      root.updateMatrix();
      return composeMatrix(root, [0, 0.3, 0]);
    });
    const lidMatrices = BIN_POINTS.map(([x, z]) => {
      const root = new THREE.Object3D();
      root.position.set(x, 0, z);
      root.updateMatrix();
      return composeMatrix(root, [0, 0.63, 0]);
    });
    buildInstanced(bodies, matrices);
    buildInstanced(lids, lidMatrices);
  }, []);
  return (
    <group>
      <instancedMesh ref={bodies} args={[undefined, undefined, BIN_POINTS.length]} castShadow>
        <cylinderGeometry args={[0.2, 0.18, 0.56, 10]} />
        <meshStandardMaterial color="#6e8a75" roughness={0.82} />
      </instancedMesh>
      <instancedMesh ref={lids} args={[undefined, undefined, BIN_POINTS.length]}>
        <cylinderGeometry args={[0.23, 0.23, 0.07, 10]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} />
      </instancedMesh>
    </group>
  );
}

function Bollards() {
  const posts = useRef();
  const caps = useRef();
  const points = useMemo(() => {
    const list = [];
    for (let x = -5.4; x <= 5.4; x += 1.35) list.push([x, 27.35]);
    for (let z = -12.6; z <= -9.8; z += 1.4) {
      list.push([-6.6, z], [6.6, z]);
    }
    return list;
  }, []);
  useLayoutEffect(() => {
    const matrices = points.map(([x, z]) => {
      const root = new THREE.Object3D();
      root.position.set(x, 0, z);
      root.updateMatrix();
      return composeMatrix(root, [0, 0.32, 0]);
    });
    const capMatrices = points.map(([x, z]) => {
      const root = new THREE.Object3D();
      root.position.set(x, 0, z);
      root.updateMatrix();
      return composeMatrix(root, [0, 0.67, 0]);
    });
    buildInstanced(posts, matrices);
    buildInstanced(caps, capMatrices);
  }, [points]);
  return (
    <group>
      <instancedMesh ref={posts} args={[undefined, undefined, points.length]} castShadow>
        <cylinderGeometry args={[0.09, 0.12, 0.64, 8]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={caps} args={[undefined, undefined, points.length]}>
        <sphereGeometry args={[0.1, 8, 6]} />
        <meshStandardMaterial color={C.gold} roughness={0.5} metalness={0.3} />
      </instancedMesh>
    </group>
  );
}

/* ── bikes + racks ────────────────────────────────────────────────── */

function BikesAndRacks() {
  const wheels = useRef();
  const frames = useRef();
  const handlebars = useRef();
  const seats = useRef();
  const racks = useRef();
  const rackPosts = useRef();

  const dataset = useMemo(() => {
    const bikes = [];
    BIKE_RACKS.forEach((rack, rackIndex) => {
      for (let index = 0; index < rack.count; index += 1) {
        const localX = (index - (rack.count - 1) / 2) * 0.56;
        bikes.push({
          x: rack.x + localX * Math.cos(rack.rotation),
          z: rack.z + localX * Math.sin(rack.rotation),
          rotation: rack.rotation + Math.PI / 2,
          color: CAR_COLORS[(rackIndex + index) % CAR_COLORS.length],
        });
      }
    });
    return { bikes };
  }, []);

  useLayoutEffect(() => {
    const wheelMatrices = [];
    const frameMatrices = [];
    const handleMatrices = [];
    const seatMatrices = [];
    const frameColors = [];
    dataset.bikes.forEach((bike) => {
      const root = new THREE.Object3D();
      root.position.set(bike.x, 0, bike.z);
      root.rotation.y = bike.rotation;
      root.updateMatrix();
      [-0.38, 0.38].forEach((x) => {
        wheelMatrices.push(composeMatrix(root, [x, 0.27, 0], [0, 0, 0]));
      });
      frameMatrices.push(composeMatrix(root, [0, 0.44, 0], [0, 0, 0.24]));
      handleMatrices.push(composeMatrix(root, [0.38, 0.55, 0], [0, 0, 0]));
      seatMatrices.push(composeMatrix(root, [-0.22, 0.66, 0], [0, 0, 0]));
      frameColors.push(bike.color);
    });
    buildInstanced(wheels, wheelMatrices);
    buildInstanced(frames, frameMatrices, frameColors);
    buildInstanced(handlebars, handleMatrices);
    buildInstanced(seats, seatMatrices);

    const rackMatrices = [];
    const rackPostMatrices = [];
    BIKE_RACKS.forEach((rack) => {
      const root = new THREE.Object3D();
      root.position.set(rack.x, 0, rack.z);
      root.rotation.y = rack.rotation;
      root.updateMatrix();
      const length = (rack.count - 1) * 0.56 + 0.45;
      rackMatrices.push(composeMatrix(root, [0, 0.62, 0], [0, 0, 0], [length, 1, 1]));
      [-0.22, 0.22].forEach((z) => {
        rackPostMatrices.push(composeMatrix(root, [0, 0.31, z]));
      });
    });
    buildInstanced(racks, rackMatrices);
    buildInstanced(rackPosts, rackPostMatrices);
  }, [dataset]);

  return (
    <group>
      <instancedMesh ref={wheels} args={[undefined, undefined, dataset.bikes.length * 2]} castShadow>
        <torusGeometry args={[0.24, 0.028, 6, 16]} />
        <meshStandardMaterial color="#3c454b" roughness={0.72} />
      </instancedMesh>
      <instancedMesh ref={frames} args={[undefined, undefined, dataset.bikes.length]} castShadow>
        <boxGeometry args={[0.64, 0.05, 0.045]} />
        <meshStandardMaterial color="#ffffff" roughness={0.6} metalness={0.15} />
      </instancedMesh>
      <instancedMesh ref={handlebars} args={[undefined, undefined, dataset.bikes.length]}>
        <boxGeometry args={[0.04, 0.3, 0.04]} />
        <meshStandardMaterial color={C.metal} roughness={0.6} />
      </instancedMesh>
      <instancedMesh ref={seats} args={[undefined, undefined, dataset.bikes.length]}>
        <boxGeometry args={[0.18, 0.05, 0.09]} />
        <meshStandardMaterial color="#4a4139" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={racks} args={[undefined, undefined, BIKE_RACKS.length]} castShadow>
        <boxGeometry args={[1, 0.05, 0.05]} />
        <meshStandardMaterial color={C.metal} roughness={0.55} metalness={0.25} />
      </instancedMesh>
      <instancedMesh ref={rackPosts} args={[undefined, undefined, BIKE_RACKS.length * 2]}>
        <boxGeometry args={[0.05, 0.62, 0.05]} />
        <meshStandardMaterial color={C.metal} roughness={0.55} metalness={0.25} />
      </instancedMesh>
    </group>
  );
}

/* ── outdoor tables ───────────────────────────────────────────────── */

function OutdoorTables() {
  return (
    <group>
      {OUTDOOR_TABLES.map((table, index) => (
        <group key={`${table.x}-${table.z}`} position={[table.x, 0, table.z]} rotation={[0, table.rotation, 0]}>
          <mesh position={[0, 0.58, 0]} castShadow>
            <cylinderGeometry args={[0.44, 0.44, 0.055, 18]} />
            <meshStandardMaterial color={C.wood} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.045, 0.065, 0.56, 8]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
          </mesh>
          {[-0.6, 0.6].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh position={[0, 0.3, 0]}>
                <cylinderGeometry args={[0.04, 0.055, 0.56, 8]} />
                <meshStandardMaterial color={C.metal} roughness={0.64} />
              </mesh>
              <mesh position={[0, 0.57, 0]} castShadow>
                <cylinderGeometry args={[0.22, 0.22, 0.06, 14]} />
                <meshStandardMaterial color={index % 2 ? C.cream : C.roofWarm} roughness={0.82} />
              </mesh>
            </group>
          ))}
          {index < 4 && (
            <group position={[0.1, 0, 0]}>
              <mesh position={[0, 1.45, 0]}>
                <cylinderGeometry args={[0.028, 0.04, 2.5, 8]} />
                <meshStandardMaterial color={C.metal} roughness={0.6} />
              </mesh>
              <mesh position={[0, 2.68, 0]} castShadow>
                <coneGeometry args={[1.08, 0.32, 8]} />
                <meshStandardMaterial color={index % 2 ? C.cream : C.coral} side={THREE.DoubleSide} roughness={0.82} />
              </mesh>
            </group>
          )}
          {index < 4 && (
            <mesh position={[0.1, 0.67, 0.05]}>
              <cylinderGeometry args={[0.05, 0.04, 0.11, 8]} />
              <meshStandardMaterial color={C.cream} roughness={0.6} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

/* ── sculptures ───────────────────────────────────────────────────── */

function Sculpture({ item }) {
  return (
    <group position={[item.x, 0, item.z]} rotation={[0, item.rotation, 0]}>
      <mesh position={[0, 0.12, 0]} receiveShadow castShadow>
        <cylinderGeometry args={[1.0, 1.1, 0.24, 18]} />
        <meshStandardMaterial color={C.stone} roughness={0.9} />
      </mesh>
      {item.type === "orb" && (
        <group position={[0, 1.15, 0]}>
          <mesh castShadow>
            <torusGeometry args={[0.72, 0.08, 10, 32]} />
            <meshStandardMaterial color={C.gold} metalness={0.45} roughness={0.35} />
          </mesh>
          <mesh rotation={[Math.PI / 2.6, 0.4, 0]} castShadow>
            <torusGeometry args={[0.55, 0.06, 10, 32]} />
            <meshStandardMaterial color={C.roofDeep} metalness={0.3} roughness={0.4} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.25, 18, 12]} />
            <meshStandardMaterial color={C.cream} emissive="#ffd98a" emissiveIntensity={0.18} roughness={0.36} />
          </mesh>
        </group>
      )}
      {item.type === "books" && (
        <group position={[0, 0.32, 0]}>
          {[0, 1, 2, 3].map((index) => (
            <mesh key={index} position={[index * 0.03, index * 0.13, 0]} rotation={[0, index * 0.1, index % 2 ? -0.04 : 0.04]} castShadow>
              <boxGeometry args={[1.25 - index * 0.08, 0.12, 0.82]} />
              <meshStandardMaterial color={[C.roof, C.roofWarm, C.roofTeal, C.gold][index]} roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[0.1, 0.62, 0]} rotation={[0, 0, -0.18]} castShadow>
            <boxGeometry args={[0.14, 0.65, 0.14]} />
            <meshStandardMaterial color={C.cream} roughness={0.78} />
          </mesh>
        </group>
      )}
      {item.type === "ring" && (
        <mesh position={[0, 1.1, 0]} rotation={[0.2, 0.5, 0.1]} castShadow>
          <torusGeometry args={[1.0, 0.13, 12, 32]} />
          <meshStandardMaterial color={C.roofTeal} metalness={0.25} roughness={0.45} />
        </mesh>
      )}
      {item.type === "runner" && (
        <group position={[0, 0.2, 0]}>
          <mesh position={[0, 1.05, 0]} rotation={[0, 0, -0.28]} castShadow>
            <capsuleGeometry args={[0.16, 0.8, 4, 8]} />
            <meshStandardMaterial color={C.brick} roughness={0.6} metalness={0.2} />
          </mesh>
          <mesh position={[0.05, 1.82, 0]} castShadow>
            <sphereGeometry args={[0.2, 14, 10]} />
            <meshStandardMaterial color={C.gold} metalness={0.4} roughness={0.4} />
          </mesh>
          <mesh position={[-0.32, 0.55, 0]} rotation={[0, 0, 0.7]} castShadow>
            <capsuleGeometry args={[0.09, 0.62, 4, 8]} />
            <meshStandardMaterial color={C.brick} roughness={0.6} metalness={0.2} />
          </mesh>
          <mesh position={[0.36, 0.55, 0]} rotation={[0, 0, -0.9]} castShadow>
            <capsuleGeometry args={[0.09, 0.62, 4, 8]} />
            <meshStandardMaterial color={C.brick} roughness={0.6} metalness={0.2} />
          </mesh>
        </group>
      )}
    </group>
  );
}

/* ── cars, bus, shelter ───────────────────────────────────────────── */

function Car({ position, rotation = 0, color = "#c7d3dd" }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <RoundedBox args={[1.15, 0.42, 2.4]} radius={0.16} smoothness={3} position={[0, 0.42, 0]} castShadow>
        <meshStandardMaterial color={color} roughness={0.52} metalness={0.18} />
      </RoundedBox>
      <RoundedBox args={[1.0, 0.36, 1.2]} radius={0.12} smoothness={3} position={[0, 0.73, -0.1]} castShadow>
        <meshStandardMaterial color={color} roughness={0.5} metalness={0.15} />
      </RoundedBox>
      <mesh position={[0, 0.75, -0.1]}>
        <boxGeometry args={[0.88, 0.24, 1.08]} />
        <meshStandardMaterial color={C.glass} emissive="#8fb8cf" emissiveIntensity={0.12} roughness={0.28} />
      </mesh>
      {[-0.58, 0.58].map((x) => (
        <mesh key={x} position={[x, 0.75, -0.1]}>
          <boxGeometry args={[0.02, 0.24, 1.0]} />
          <meshStandardMaterial color={C.cream} roughness={0.8} />
        </mesh>
      ))}
      {[[-0.5, 0.74], [0.5, 0.74], [-0.5, -0.74], [0.5, -0.74]].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.24, z]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.16, 0.16, 0.12, 10]} />
          <meshStandardMaterial color="#3b4147" roughness={0.8} />
        </mesh>
      ))}
      {[-0.36, 0.36].map((x) => (
        <mesh key={x} position={[x, 0.45, 1.21]}>
          <boxGeometry args={[0.2, 0.1, 0.02]} />
          <meshStandardMaterial color="#fff1c6" emissive="#ffe3a2" emissiveIntensity={0.35} />
        </mesh>
      ))}
    </group>
  );
}

function Parking() {
  const cars = useMemo(() => {
    const list = [];
    PARKING_BAYS.forEach((bay, bayIndex) => {
      for (let index = 0; index < bay.count; index += 1) {
        const offset = (index - (bay.count - 1) / 2) * 2.55;
        list.push({
          x: bay.x + offset,
          z: bay.z,
          rotation: 0,
          color: CAR_COLORS[(bayIndex * 3 + index) % CAR_COLORS.length],
        });
      }
    });
    return list;
  }, []);
  return (
    <group>
      {PARKING_BAYS.map((bay) => (
        <group key={`${bay.x}-${bay.z}`}>
          <mesh position={[bay.x, 0.04, bay.z]} receiveShadow>
            <boxGeometry args={[bay.count * 2.55 + 1.2, 0.05, 2.6]} />
            <meshStandardMaterial color={C.asphalt} roughness={0.96} />
          </mesh>
          {Array.from({ length: bay.count + 1 }, (_, index) => (
            <mesh key={index} position={[bay.x + (index - bay.count / 2) * 2.55, 0.08, bay.z]}>
              <boxGeometry args={[0.06, 0.02, 2.4]} />
              <meshStandardMaterial color={C.asphaltLine} roughness={0.86} />
            </mesh>
          ))}
        </group>
      ))}
      {cars.map((car) => (
        <Car key={`${car.x}-${car.z}`} position={[car.x, 0, car.z]} rotation={car.rotation} color={car.color} />
      ))}
    </group>
  );
}

function Bus({ position, rotation = 0 }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <RoundedBox args={[2.25, 1.9, 5.6]} radius={0.35} smoothness={3} position={[0, 1.35, 0]} castShadow>
        <meshStandardMaterial color="#e7dfcf" roughness={0.58} metalness={0.08} />
      </RoundedBox>
      <mesh position={[0, 1.95, 0]}>
        <boxGeometry args={[2.05, 0.78, 5.1]} />
        <meshStandardMaterial color={C.glassDeep} emissive="#9fc6d8" emissiveIntensity={0.14} roughness={0.26} />
      </mesh>
      <mesh position={[0, 1.35, 2.81]}>
        <boxGeometry args={[1.8, 0.9, 0.06]} />
        <meshStandardMaterial color="#314351" roughness={0.3} metalness={0.15} />
      </mesh>
      <mesh position={[0, 0.98, 0]}>
        <boxGeometry args={[2.28, 0.16, 5.2]} />
        <meshStandardMaterial color="#6f97b2" roughness={0.6} />
      </mesh>
      <mesh position={[0, 2.38, -0.4]}>
        <boxGeometry args={[1.8, 0.12, 1.0]} />
        <meshStandardMaterial color="#c9c1b2" roughness={0.8} />
      </mesh>
      {[[-0.86, 1.9], [0.86, 1.9], [-0.86, -1.9], [0.86, -1.9]].map(([x, z], index) => (
        <mesh key={index} position={[x, 0.4, z]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.32, 0.32, 0.2, 12]} />
          <meshStandardMaterial color="#363d42" roughness={0.8} />
        </mesh>
      ))}
      {[-0.62, 0.62].map((x) => (
        <mesh key={x} position={[x, 0.82, 2.86]}>
          <boxGeometry args={[0.28, 0.16, 0.04]} />
          <meshStandardMaterial color="#fff1c9" emissive="#ffe2a0" emissiveIntensity={0.3} />
        </mesh>
      ))}
    </group>
  );
}

function BusStop() {
  const shelter = { x: BUS.x, z: BUS.z + 1.1 };
  return (
    <group>
      <Bus position={[BUS.x, 0, BUS.z]} rotation={Math.PI / 2} />
      <group position={[shelter.x, 0, shelter.z]}>
        <mesh position={[0, 0.06, 0]} receiveShadow>
          <boxGeometry args={[4.4, 0.12, 1.4]} />
          <meshStandardMaterial color={C.stone} roughness={0.9} />
        </mesh>
        {[-1.9, 1.9].map((x) => (
          <mesh key={x} position={[x, 1.25, 0]} castShadow>
            <boxGeometry args={[0.09, 2.3, 0.09]} />
            <meshStandardMaterial color={C.metal} roughness={0.6} />
          </mesh>
        ))}
        <mesh position={[0, 2.38, 0]} castShadow>
          <boxGeometry args={[4.5, 0.12, 1.5]} />
          <meshStandardMaterial color={C.roofTeal} roughness={0.78} />
        </mesh>
        <mesh position={[0, 0.48, -0.45]} castShadow>
          <boxGeometry args={[3.2, 0.12, 0.45]} />
          <meshStandardMaterial color={C.wood} roughness={0.86} />
        </mesh>
        <mesh position={[-1.6, 1.2, 0]}>
          <boxGeometry args={[0.08, 1.5, 0.9]} />
          <meshStandardMaterial color={C.glass} emissive="#8fb8cf" emissiveIntensity={0.12} transparent opacity={0.5} roughness={0.3} />
        </mesh>
      </group>
    </group>
  );
}

/* ── flags and small lawn details ─────────────────────────────────── */

export function CampusFlagpole({ position, rotation = 0, color = C.roof }) {
  return (
    <group position={position} rotation={[0, rotation, 0]}>
      <mesh position={[0, 2.6, 0]} castShadow>
        <cylinderGeometry args={[0.035, 0.05, 5.2, 8]} />
        <meshStandardMaterial color={C.metal} roughness={0.55} metalness={0.3} />
      </mesh>
      <mesh position={[0.6, 4.55, 0]} castShadow>
        <boxGeometry args={[1.1, 0.62, 0.03]} />
        <meshStandardMaterial color={color} roughness={0.82} />
      </mesh>
      <mesh position={[0.6, 4.55, 0.02]}>
        <boxGeometry args={[0.82, 0.3, 0.01]} />
        <meshStandardMaterial color={C.cream} roughness={0.8} />
      </mesh>
    </group>
  );
}

function LawnDetails() {
  return (
    <group>
      {[
        { x: -6.5, z: 19.4, rotation: 0.4, color: C.flowerPink },
        { x: 3.6, z: 9.2, rotation: -0.2, color: C.roof },
        { x: -16, z: 21.4, rotation: 0.8, color: C.flowerGold },
      ].map((blanket) => (
        <group key={`${blanket.x}-${blanket.z}`} position={[blanket.x, 0.03, blanket.z]} rotation={[0, blanket.rotation, 0]}>
          <mesh receiveShadow>
            <boxGeometry args={[2.2, 0.03, 1.6]} />
            <meshStandardMaterial color={blanket.color} roughness={0.92} />
          </mesh>
          <mesh position={[0.35, 0.06, 0.2]}>
            <boxGeometry args={[0.55, 0.04, 0.4]} />
            <meshStandardMaterial color={C.cream} roughness={0.9} />
          </mesh>
        </group>
      ))}
      <group position={[-14.6, 0, 18.8]}>
        <mesh position={[0, 0.5, 0]} rotation={[0, 0.4, 0]} castShadow>
          <boxGeometry args={[0.8, 0.08, 2.0]} />
          <meshStandardMaterial color={C.wood} roughness={0.9} />
        </mesh>
        {[-0.7, 0.7].map((z) => (
          <mesh key={z} position={[0, 0.25, z]} rotation={[0, 0.4, 0]}>
            <boxGeometry args={[0.7, 0.5, 0.08]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

export default function CampusProps() {
  return (
    <group>
      <StreetLamps />
      <Benches />
      <Bins />
      <Bollards />
      <BikesAndRacks />
      <OutdoorTables />
      {SCULPTURES.map((sculpture) => (
        <Sculpture key={sculpture.id} item={sculpture} />
      ))}
      <Parking />
      <BusStop />
      <CampusFlagpole position={[0, 0, 23.9]} color={C.roof} />
      <CampusFlagpole position={[-2.4, 0, -11.4]} rotation={0.2} color={C.roofWarm} />
      <CampusFlagpole position={[2.4, 0, -11.4]} rotation={-0.2} color={C.roofTeal} />
      <LawnDetails />
      {ZONE_SIGNS.map((sign) => {
        const zone = CAMPUS_ZONES.find((entry) => entry.id === sign.zone);
        return (
          <ZoneSign
            key={sign.zone}
            position={[sign.x, 0, sign.z]}
            rotation={sign.rotation}
            zone={zone || { name: sign.zone, english: "", color: C.roof }}
          />
        );
      })}
      {DIRECTION_SIGNS.map((sign) => (
        <DirectionSign key={`${sign.x}-${sign.z}`} position={[sign.x, 0, sign.z]} rotation={sign.rotation} label={sign.label} />
      ))}
    </group>
  );
}
