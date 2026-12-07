import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";

/**
 * A soft, walkable-looking landscape beyond the campus fence. The old island
 * ended in a hard slab of soil; this meadow keeps the same ground height at the
 * fence line and folds upward into low hills and a distant ridge.
 */

const TERRAIN_WIDTH = 280;
const TERRAIN_DEPTH = 236;
const TERRAIN_SEGMENTS_X = 76;
const TERRAIN_SEGMENTS_Z = 64;

const HILLS = [
  { x: -50, z: -32, radius: 20, height: 6.4 },
  { x: -72, z: 2, radius: 27, height: 8.2 },
  { x: -46, z: 24, radius: 15, height: 7.4 },
  { x: -25, z: 36, radius: 12, height: 6.2 },
  { x: 27, z: 36, radius: 13, height: 6.4 },
  { x: 49, z: 23, radius: 16, height: 7.2 },
  { x: 71, z: 1, radius: 27, height: 7.2 },
  { x: 50, z: -23, radius: 16, height: 8.4 },
  { x: 26, z: -36, radius: 13, height: 5.4 },
  { x: 15, z: -37, radius: 13, height: 13.5 },
  { x: -30, z: -36, radius: 14, height: 5.8 },
];

const PEAKS = [
  { x: -91, z: -62, rx: 25, rz: 18, height: 18, color: "#66825b" },
  { x: -64, z: -81, rx: 29, rz: 21, height: 24, color: "#6d8a60" },
  { x: -36, z: -94, rx: 32, rz: 22, height: 28, color: "#748f65" },
  { x: -2, z: -102, rx: 34, rz: 24, height: 31, color: "#79936a" },
  { x: 34, z: -96, rx: 31, rz: 22, height: 26, color: "#7f976f" },
  { x: 66, z: -82, rx: 28, rz: 20, height: 21, color: "#849a75" },
  { x: 91, z: -53, rx: 23, rz: 18, height: 15, color: "#8a9d7b" },
  { x: -106, z: -24, rx: 22, rz: 19, height: 13, color: "#839777" },
];

function smoothstep(min, max, value) {
  const t = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return t * t * (3 - 2 * t);
}

function terrainHeight(x, z) {
  const edge = Math.max(Math.abs(x) / 48, Math.abs(z) / 31);
  const rim = smoothstep(0.99, 1.26, edge);
  let height = -0.22;

  HILLS.forEach((hill) => {
    const dx = x - hill.x;
    const dz = z - hill.z;
    const falloff = Math.exp(-(dx * dx + dz * dz) / (2 * hill.radius * hill.radius));
    height += hill.height * falloff * rim;
  });

  const waves = (
    Math.sin(x * 0.115 + z * 0.06) * 0.34
    + Math.cos(z * 0.095 - x * 0.035) * 0.22
    + Math.sin((x + z) * 0.19) * 0.1
  ) * rim;
  return height + waves;
}

function mulberry32(seed) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6D2B79F5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function Terrain() {
  const geometry = useMemo(() => {
    const positions = [];
    const colors = [];
    const indices = [];
    const meadow = new THREE.Color(C.grass);
    const meadowDeep = new THREE.Color("#6e8b4d");
    const ridge = new THREE.Color("#73866e");

    for (let iz = 0; iz <= TERRAIN_SEGMENTS_Z; iz += 1) {
      const z = -TERRAIN_DEPTH / 2 + (iz / TERRAIN_SEGMENTS_Z) * TERRAIN_DEPTH;
      for (let ix = 0; ix <= TERRAIN_SEGMENTS_X; ix += 1) {
        const x = -TERRAIN_WIDTH / 2 + (ix / TERRAIN_SEGMENTS_X) * TERRAIN_WIDTH;
        const y = terrainHeight(x, z);
        positions.push(x, y, z);

        const edge = Math.max(Math.abs(x) / 48, Math.abs(z) / 31);
        const meadowMix = smoothstep(0.98, 1.3, edge);
        const heightMix = smoothstep(0.2, 8, y);
        const color = meadow.clone().lerp(meadowDeep, Math.max(meadowMix * 0.68, heightMix * 0.6));
        if (y > 6) color.lerp(ridge, smoothstep(6, 22, y) * 0.5);
        const variation = 0.965 + 0.035 * Math.sin(x * 0.27 + z * 0.19);
        const mowing = 0.985 + 0.015 * Math.sin((x - z) * 0.48);
        color.multiplyScalar(variation * mowing);
        colors.push(color.r, color.g, color.b);
      }
    }

    for (let iz = 0; iz < TERRAIN_SEGMENTS_Z; iz += 1) {
      for (let ix = 0; ix < TERRAIN_SEGMENTS_X; ix += 1) {
        const a = iz * (TERRAIN_SEGMENTS_X + 1) + ix;
        const b = a + 1;
        const c = a + TERRAIN_SEGMENTS_X + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const mesh = new THREE.BufferGeometry();
    mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    mesh.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    mesh.setIndex(indices);
    mesh.computeVertexNormals();
    return mesh;
  }, []);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={1} />
    </mesh>
  );
}

function Peaks() {
  return (
    <group>
      {PEAKS.map((peak, index) => {
        const base = terrainHeight(peak.x, peak.z) - 0.55;
        return (
          <mesh
            key={index}
            position={[peak.x, base + peak.height / 2, peak.z]}
            scale={[peak.rx, peak.height, peak.rz]}
            rotation={[0, index * 0.83, 0]}
            receiveShadow
          >
            <coneGeometry args={[1, 1, 7, 4]} />
            <meshStandardMaterial color={peak.color} flatShading roughness={1} />
          </mesh>
        );
      })}
    </group>
  );
}

function MeadowPatches() {
  const patches = useMemo(() => {
    const random = mulberry32(3187);
    const colors = ["#78964f", "#92ad62", "#6d8948", "#9eb46b"];
    return Array.from({ length: 14 }, () => {
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * (39 + random() * 9);
      const z = Math.sin(angle) * (27 + random() * 7);
      return {
        x,
        z,
        radius: 5 + random() * 6,
        stretch: 0.55 + random() * 0.5,
        rotation: random() * Math.PI,
        color: colors[Math.floor(random() * colors.length)],
        y: terrainHeight(x, z) + 0.012,
      };
    });
  }, []);

  return (
    <group>
      {patches.map((patch, index) => (
        <mesh
          key={index}
          position={[patch.x, patch.y, patch.z]}
          rotation={[-Math.PI / 2, 0, patch.rotation]}
          scale={[patch.radius, patch.radius * patch.stretch, 1]}
        >
          <circleGeometry args={[1, 9]} />
          <meshStandardMaterial color={patch.color} roughness={1} />
        </mesh>
      ))}
    </group>
  );
}

function Boulders() {
  const rocks = useMemo(() => {
    const random = mulberry32(9921);
    return Array.from({ length: 22 }, () => {
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * (43 + random() * 6);
      const z = Math.sin(angle) * (30.5 + random() * 5);
      return {
        x,
        z,
        y: terrainHeight(x, z) + 0.25,
        scale: 0.7 + random() * 1.3,
        rotation: random() * Math.PI,
      };
    });
  }, []);

  const ref = useRef();
  const geometry = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);

  useLayoutEffect(() => {
    if (!ref.current) return;
    rocks.forEach((rock, index) => {
      const matrix = new THREE.Matrix4();
      matrix.compose(
        new THREE.Vector3(rock.x, rock.y, rock.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2 * index, rock.rotation, 0.1 * index)),
        new THREE.Vector3(rock.scale * 1.3, rock.scale * 0.72, rock.scale),
      );
      ref.current.setMatrixAt(index, matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [rocks]);

  return (
    <instancedMesh ref={ref} args={[geometry, undefined, rocks.length]} receiveShadow>
      <meshStandardMaterial color={C.stoneCool} roughness={1} flatShading />
    </instancedMesh>
  );
}

function Forest() {
  const trees = useMemo(() => {
    const random = mulberry32(20261207);
    const list = [];
    for (let index = 0; index < 132; index += 1) {
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * (46 + random() * 18);
      const z = Math.sin(angle) * (33 + random() * 16);
      if (Math.abs(x) < 7.4 && Math.abs(z) > 24) continue;
      if (Math.abs(z) < 6.5 && Math.abs(x) > 39) continue;
      list.push({
        x,
        z,
        y: terrainHeight(x, z) - 0.05,
        scale: 1.05 + random() * 0.85,
        rotation: random() * Math.PI * 2,
        tint: new THREE.Color(C.foliage[Math.floor(random() * C.foliage.length)]).multiplyScalar(0.82 + random() * 0.14),
      });
    }
    return list;
  }, []);

  const trunkRef = useRef();
  const lowerRef = useRef();
  const upperRef = useRef();

  const geometries = useMemo(() => ({
    trunk: new THREE.CylinderGeometry(0.16, 0.25, 1.2, 6).translate(0, 0.6, 0),
    lower: new THREE.ConeGeometry(1.08, 2.3, 7).translate(0, 1.75, 0),
    upper: new THREE.ConeGeometry(0.72, 1.8, 7).translate(0, 3.0, 0),
  }), []);

  useLayoutEffect(() => {
    [trunkRef.current, lowerRef.current, upperRef.current].forEach((mesh) => {
      if (!mesh) return;
      trees.forEach((tree, index) => {
        const matrix = new THREE.Matrix4();
        matrix.compose(
          new THREE.Vector3(tree.x, tree.y, tree.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, tree.rotation, 0)),
          new THREE.Vector3(tree.scale, tree.scale, tree.scale),
        );
        mesh.setMatrixAt(index, matrix);
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    });

    trees.forEach((tree, index) => {
      lowerRef.current?.setColorAt(index, tree.tint);
      upperRef.current?.setColorAt(index, tree.tint.clone().offsetHSL(0, 0, 0.035));
    });
    if (lowerRef.current?.instanceColor) lowerRef.current.instanceColor.needsUpdate = true;
    if (upperRef.current?.instanceColor) upperRef.current.instanceColor.needsUpdate = true;
  }, [trees]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[geometries.trunk, undefined, trees.length]} receiveShadow>
        <meshStandardMaterial color={C.trunk} roughness={1} />
      </instancedMesh>
      <instancedMesh ref={lowerRef} args={[geometries.lower, undefined, trees.length]} receiveShadow>
        <meshStandardMaterial color="#ffffff" roughness={1} flatShading />
      </instancedMesh>
      <instancedMesh ref={upperRef} args={[geometries.upper, undefined, trees.length]} receiveShadow>
        <meshStandardMaterial color="#ffffff" roughness={1} flatShading />
      </instancedMesh>
    </group>
  );
}

function Shrubs() {
  const shrubs = useMemo(() => {
    const random = mulberry32(7419);
    const list = [];
    for (let index = 0; index < 118; index += 1) {
      const angle = random() * Math.PI * 2;
      const x = Math.cos(angle) * (44 + random() * 7);
      const z = Math.sin(angle) * (31 + random() * 6);
      list.push({
        x,
        z,
        y: terrainHeight(x, z) + 0.25,
        scale: 0.65 + random() * 1.15,
        rotation: random() * Math.PI,
      });
    }
    return list;
  }, []);

  const ref = useRef();
  const geometry = useMemo(() => new THREE.IcosahedronGeometry(1, 0), []);

  useLayoutEffect(() => {
    if (!ref.current) return;
    shrubs.forEach((shrub, index) => {
      const matrix = new THREE.Matrix4();
      matrix.compose(
        new THREE.Vector3(shrub.x, shrub.y, shrub.z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, shrub.rotation, 0)),
        new THREE.Vector3(shrub.scale * 1.25, shrub.scale * 0.8, shrub.scale),
      );
      ref.current.setMatrixAt(index, matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
    ref.current.computeBoundingSphere();
  }, [shrubs]);

  return (
    <instancedMesh ref={ref} args={[geometry, undefined, shrubs.length]} receiveShadow>
      <meshStandardMaterial color={C.grassDeep} roughness={1} flatShading />
    </instancedMesh>
  );
}

export default function CampusHorizon() {
  return (
    <group>
      <Terrain />
      <MeadowPatches />
      <Peaks />
      <Boulders />
      <Shrubs />
      <Forest />
    </group>
  );
}
