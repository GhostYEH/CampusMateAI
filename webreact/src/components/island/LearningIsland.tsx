"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import {
  CircleGeometry, Color, CylinderGeometry, DynamicDrawUsage, RingGeometry, Sphere, SphereGeometry, Vector3, type Group,
} from "three";
import { buildTerrain, UNIT, type Layer, type Tile, type TileKind } from "./islandTerrain";
import { useAmbientFrames } from "../campus/useAmbientFrames.js";
import { useGuideEnabled } from "../campus/useGuideEnabled.js";
import { IslandGuide } from "./IslandGuide";
import { useApp } from "../../app/AppContext.jsx";

// ── 小单元、绵密感 ──
const GRID_X = { min: -12, max: 12 };
const GRID_Z = { min: -8, max: 8 };
const INITIAL_TILES = 150;
const TILES_PER_CHECKIN = 5;

type SceneType = "rain" | "snow" | "cloud";

// ── 场景调色板接口（新增 sceneLight 双场色 + villageTop 收归） ──
interface ScenePalette {
  treeTrunk: string;
  treeCrown1: string;
  treeCrown2: string;
  treeCrown3: string;
  treeCrown4: string;
  mountain1: string;
  mountain2: string;
  mountainSnow: string;
  fern1: string;
  fern2: string;
  rock1: string;
  rock2: string;
  pond: string;
  pondFlower: string;
  waterTop: string;
  rockTop: string;
  mossTop: string;
  forestTop: string;
  tileSide: string;
  riverTop: string;
  riverEmissive: string;
  villageWall: string;
  villageRoof: string;
  villageTop: string;
  sceneSky: string;
  sceneGround: string;
  sceneIntensity: number;
}

// ── 雨林调色板（原 PALETTE + 补 villageTop 与场景光） ──
const PALETTE_RAIN: ScenePalette = {
  treeTrunk: "#6b5a3e",
  treeCrown1: "#4d9e6a",
  treeCrown2: "#5ead78",
  treeCrown3: "#6dbf8a",
  treeCrown4: "#82cf9d",
  mountain1: "#4d8a6a",
  mountain2: "#5e9a78",
  mountainSnow: "#98c9a8",
  fern1: "#55a870",
  fern2: "#6dbd85",
  rock1: "#5e8a6e",
  rock2: "#789d80",
  pond: "#6ec98a",
  pondFlower: "#e8bbc8",
  waterTop: "#5ab8b0",
  rockTop: "#649075",
  mossTop: "#6dbd85",
  forestTop: "#5eaa78",
  tileSide: "#244839",
  riverTop: "#3b9ec8",
  riverEmissive: "#0a2a3a",
  villageWall: "#d4c8a8",
  villageRoof: "#c47a4a",
  villageTop: "#8a9e7a",
  sceneSky: "#d4f0e0",
  sceneGround: "#0d241a",
  sceneIntensity: 1.3,
};

// ── 雪景调色板（雪山 + 盖雪欧洲小镇，灰蓝 + 暖木屋） ──
const PALETTE_SNOW: ScenePalette = {
  treeTrunk: "#7a6e62",
  treeCrown1: "#f4f8fb",
  treeCrown2: "#e4eaf0",
  treeCrown3: "#d0dae6",
  treeCrown4: "#c0cee0",
  mountain1: "#6a7a8c",
  mountain2: "#5a6a7c",
  mountainSnow: "#f8faff",
  fern1: "#d0dae6",
  fern2: "#e4eaf0",
  rock1: "#5a6a7c",
  rock2: "#7a8a9c",
  pond: "#c0cee0",
  pondFlower: "#e4eaf0",
  waterTop: "#9ab0c8",
  rockTop: "#d0dae6",
  mossTop: "#e4eaf0",
  forestTop: "#d8e2ee",
  tileSide: "#2e3e4e",
  riverTop: "#d0dae6",
  riverEmissive: "#1a2a38",
  villageWall: "#e8ddd0",
  villageRoof: "#a89888",
  villageTop: "#f0f4f8",
  sceneSky: "#f0f5f9",
  sceneGround: "#1e2e3e",
  sceneIntensity: 1.22,
};

// ── 暖云调色板（欧洲小镇 + 云层山脉，米白 + 暖陶瓦） ──
const PALETTE_CLOUD: ScenePalette = {
  treeTrunk: "#8a7a62",
  treeCrown1: "#faf4e4",
  treeCrown2: "#f2e8cc",
  treeCrown3: "#e8dcba",
  treeCrown4: "#dcd0a6",
  mountain1: "#8a9aaa",
  mountain2: "#a0aeb8",
  mountainSnow: "#fefcf4",
  fern1: "#d8dfc4",
  fern2: "#e8ecd4",
  rock1: "#aaa08a",
  rock2: "#c4bca6",
  pond: "#c8d6de",
  pondFlower: "#f0dcd4",
  waterTop: "#9ab4c4",
  rockTop: "#e4dcc8",
  mossTop: "#f0e8d2",
  forestTop: "#d4dcb8",
  tileSide: "#3e3a2e",
  riverTop: "#a8c0d0",
  riverEmissive: "#2a2e34",
  villageWall: "#f4ead4",
  villageRoof: "#b0784a",
  villageTop: "#f0e4cc",
  sceneSky: "#faf4e4",
  sceneGround: "#3a362e",
  sceneIntensity: 1.28,
};

// ── Context：子组件（Tree / Fern / Rock / TileMesh 等）统一读 palette ──
const PaletteContext = createContext<ScenePalette>(PALETTE_RAIN);
function usePalette(): ScenePalette {
  return useContext(PaletteContext);
}

function paletteForScene(scene: SceneType): ScenePalette {
  if (scene === "snow") return PALETTE_SNOW;
  if (scene === "cloud") return PALETTE_CLOUD;
  return PALETTE_RAIN;
}

// ── 生成所有 tile ──
const allTilesRaw: Array<{ x: number; z: number }> = [];
for (let z = GRID_Z.min; z <= GRID_Z.max; z++) {
  for (let x = GRID_X.min; x <= GRID_X.max; x++) {
    const ex = x / (GRID_X.max + 1);
    const ez = z / (GRID_Z.max + 1);
    if (ex * ex + ez * ez > 1.05) continue;
    allTilesRaw.push({ x, z });
  }
}

// ── 种子随机数（Mulberry32） ──
function mulberry32(seed: number): () => number {
  return () => {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// ── 随机解锁顺序（种子固定，保证每次渲染一致） ──
function buildShuffledUnlockOrder(tiles: Array<{ x: number; z: number }>): Map<string, number> {
  const rng = mulberry32(20260804); // 固定种子
  const shuffled = [...tiles];
  // Fisher-Yates
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const map = new Map<string, number>();
  shuffled.forEach((t, i) => map.set(`${t.x},${t.z}`, i + 1));
  return map;
}

const unlockOrderMap = buildShuffledUnlockOrder(allTilesRaw);

// ── 噪声函数 ──
function noise2D(x: number, z: number, seed: number): number {
  return Math.sin(x * 0.37 + seed) * Math.cos(z * 0.41 + seed * 1.3);
}

// ── 河流路径：蛇形穿越岛屿 ──
function isOnRiver(x: number, z: number): boolean {
  const riverCenter = Math.sin(x * 0.22) * 3.5 + Math.sin(x * 0.13 + 1.5) * 2 + Math.cos(x * 0.08) * 1.5;
  return Math.abs(z - riverCenter) < 0.85;
}
const riverCells = new Set<string>();
for (const { x, z } of allTilesRaw) {
  if (isOnRiver(x, z)) riverCells.add(`${x},${z}`);
}

// ── 村庄：河流旁的低地小聚落 ──
const villageCoords = [
  [-3, -1], [-2, -2], [-1, -1],  // 左岸村落
  [4, 1], [5, 0], [4, 2],         // 右岸村落
];
const villageCells = new Set(villageCoords.map(([x, z]) => `${x},${z}`));

// ── 瀑布：河流上 3 处落差点 ──
const waterfallCoords = [
  [-5, -1], [1, 2], [7, -2],
];
const waterfallCells = new Set(waterfallCoords.map(([x, z]) => `${x},${z}`));

// ── 村庄周围的平原（砍掉高树） ──
const villageClearing = new Set<string>();
for (const [vx, vz] of villageCoords) {
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      villageClearing.add(`${vx + dx},${vz + dz}`);
    }
  }
}

function cellKind(key: string, x: number, z: number): TileKind {
  if (waterfallCells.has(key)) return "waterfall";
  if (riverCells.has(key)) return "river";
  if (villageCells.has(key)) return "village";
  // 村庄周围清成苔藓平原，不种高树
  if (villageClearing.has(key)) return "moss";
  const h = ((x * 17 + z * 31 + 100) % 101);
  if (h < 6) return "water";
  if (h < 18) return "rock";
  if (h < 38) return "moss";
  return "forest";
}

const tiles: Tile[] = allTilesRaw.map(({ x, z }) => {
  const key = `${x},${z}`;
  const kind = cellKind(key, x, z);

  // 到中心的归一化距离（0=中心, 1=边缘）
  const ex = x / (GRID_X.max + 1);
  const ez = z / (GRID_Z.max + 1);
  const distFromCenter = Math.hypot(ex, ez);

  // 中心隆起 — 中间高、两边低
  const centerPeak = Math.max(0, 1 - distFromCenter) * 1.6;
  const centerRamp = Math.max(0, 1 - distFromCenter * 0.7) * 0.8;

  // 多层噪声叠加
  const n1 = noise2D(x, z, 0) * 0.4;
  const n2 = noise2D(x, z, 5) * 0.35;
  const n3 = Math.sin(x * 0.25 + z * 0.3) * Math.cos(z * 0.2 - x * 0.15) * 0.5;
  const n4 = Math.abs(noise2D(x, z, 10)) * 0.4;

  // 浮空
  const floatChance = Math.abs(Math.sin(x * 0.7 + z * 0.9 + 2)) * Math.abs(Math.cos(z * 0.6 + x * 0.8));
  const isFloating = floatChance > 0.72 && distFromCenter < 0.6; // 只在中心区域浮空
  const floatBoost = isFloating ? 0.4 + Math.abs(noise2D(x, z, 15)) * 0.6 : 0;

  // 合成海拔：中心峰值 + 噪声 + 浮空加成 - 边缘衰减
  let rawElevation = centerPeak + centerRamp * 0.5 + n1 + n2 + n3 * 0.4 + n4 * 0.3 + floatBoost - distFromCenter * 0.3;

  // 村庄区域压平，让木屋露出来
  if (villageClearing.has(key)) {
    rawElevation = 0.15;
  } else if (villageCoords.some(([vx, vz]) => Math.abs(x - vx) <= 2 && Math.abs(z - vz) <= 2)) {
    // 村庄外一圈柔和过渡
    rawElevation = rawElevation * 0.35 + 0.1;
  }

  const elevation = kind === "water" ? rawElevation - 0.6
    : kind === "river" || kind === "waterfall" ? rawElevation - 0.35
    : Math.round(rawElevation * 100) / 100;

  // 柱体高度：中心区域更高
  const baseHeight = 0.2 + Math.abs((x * 13 + z * 19 + 60) % 7) * 0.07 + (1 - distFromCenter) * 0.3;
  const height = isFloating ? baseHeight + 0.15 : baseHeight;

  const delay = 0.02 + distFromCenter * 0.05;

  return {
    x,
    z,
    height,
    elevation,
    delay,
    kind,
    unlockOrder: unlockOrderMap.get(key) ?? 999,
  };
});

const totalTiles = tiles.length;

// ============================================================
// ── 装饰组件（按新比例缩小） ──
// ============================================================

// Keep one set of GPU buffers per island. Individual meshes still sort
// from back to front as the user turns the camera over the water.
function decorationGeometry() {
  return {
    halo: new RingGeometry(0.14, 0.22, 32),
    core: new SphereGeometry(0.04, 6, 4),
    glow: new SphereGeometry(0.08, 6, 4),
    spark: new SphereGeometry(0.035, 5, 3),
    cascade: new CylinderGeometry(0.04, 0.06, 0.35, 8),
    foam: new SphereGeometry(0.07, 6, 4),
    spray: new SphereGeometry(0.05, 5, 3),
    pool: new CircleGeometry(0.1, 8),
    surface: new CircleGeometry(0.13, 8),
    ripple: new RingGeometry(0.05, 0.07, 16),
  };
}

type Decoration = { geometry: ReturnType<typeof decorationGeometry> };

function NewTileSparkle({ geometry, color, reducedMotion }: Decoration & { color: string; reducedMotion: boolean }) {
  const group = useRef<Group>(null);
  useFrame((state, delta) => {
    if (reducedMotion) return;
    if (!group.current) return;
    const t = state.clock.elapsedTime;
    group.current.children.forEach((child, i) => {
      if (i === 0) return;
      const offset = Math.sin(t * 2.0 + i * 0.9) * (0.05 + (i % 3) * 0.03);
      child.position.y = 0.16 + offset;
    });
    const breathe = 1 + Math.sin(t * 1.2) * 0.1;
    group.current.scale.setScalar(breathe);
    const ring = group.current.children[0];
    if (ring) ring.rotation.z += 0.24 * delta;
  });
  return (
    <group ref={group}>
      <mesh geometry={geometry.halo} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]}>
        <meshBasicMaterial color={color} transparent opacity={0.7} side={2} forceSinglePass />
      </mesh>
      <mesh geometry={geometry.core} position={[0, 0.11, 0]}>
        <meshBasicMaterial color="#fffef0" transparent opacity={0.9} />
      </mesh>
      <mesh geometry={geometry.glow} position={[0, 0.1, 0]}>
        <meshBasicMaterial color={color} transparent opacity={0.3} />
      </mesh>
      {Array.from({ length: 6 }).map((_, i) => {
        const angle = (i / 6) * Math.PI * 2;
        const radius = 0.2;
        return (
          <mesh geometry={geometry.spark} key={i} position={[Math.cos(angle) * radius, 0.16, Math.sin(angle) * radius]}>
            <meshBasicMaterial color="#fffbe6" transparent opacity={0.85} />
          </mesh>
        );
      })}
    </group>
  );
}

function Waterfall({ geometry }: Decoration) {
  const palette = usePalette();
  return (
    <group>
      {/* 水流柱 */}
      <mesh geometry={geometry.cascade} position={[0, -0.12, 0]}>
        <meshStandardMaterial color={palette.riverTop} roughness={0.1} emissive={palette.riverEmissive} emissiveIntensity={0.5} transparent opacity={0.75} />
      </mesh>
      {/* 水花 */}
      <mesh geometry={geometry.foam} position={[0.03, -0.26, 0.02]}>
        <meshBasicMaterial color={palette.waterTop} transparent opacity={0.25} />
      </mesh>
      <mesh geometry={geometry.spray} position={[-0.04, -0.28, -0.01]}>
        <meshBasicMaterial color={palette.waterTop} transparent opacity={0.2} />
      </mesh>
      {/* 顶部小水池 */}
      <mesh geometry={geometry.pool} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color={palette.riverTop} roughness={0.15} emissive={palette.riverEmissive} emissiveIntensity={0.3} transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

function RiverSurface({ geometry }: Decoration) {
  const palette = usePalette();
  return (
    <group>
      <mesh geometry={geometry.surface} position={[0, 0.01, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshStandardMaterial color={palette.riverTop} roughness={0.15} emissive={palette.riverEmissive} emissiveIntensity={0.4} transparent opacity={0.9} />
      </mesh>
      {/* 波纹 */}
      <mesh geometry={geometry.ripple} position={[0.04, 0.02, 0.02]} rotation={[-Math.PI / 2, 0, 0]}>
        <meshBasicMaterial color={palette.waterTop} transparent opacity={0.35} side={2} forceSinglePass />
      </mesh>
    </group>
  );
}

function LayerGeometry({ layer }: { layer: Layer }) {
  const width = UNIT * 0.92;
  switch (layer) {
    case "pond": return <circleGeometry args={[0.055, 6]} />;
    case "pondFlower": return <sphereGeometry args={[0.022, 6, 4]} />;
    case "villageWall": return <boxGeometry args={[0.18, 0.2, 0.15]} />;
    case "villageRoof": return <coneGeometry args={[0.15, 0.12, 4]} />;
    case "door": return <boxGeometry args={[0.035, 0.08, 0.01]} />;
    case "window": return <boxGeometry args={[0.03, 0.04, 0.01]} />;
    case "wood": return <boxGeometry />;
    case "tileSide": return <boxGeometry args={[width, 1, width]} />;
    case "treeTrunk": return <cylinderGeometry args={[0.03, 0.05, 0.4, 5]} />;
    case "treeCrown1": return <icosahedronGeometry args={[0.18, 0]} />;
    case "treeCrown2": return <icosahedronGeometry args={[0.14, 0]} />;
    case "treeCrown3": return <icosahedronGeometry args={[0.13, 0]} />;
    case "treeCrown4": return <icosahedronGeometry args={[0.12, 0]} />;
    case "fern": return <coneGeometry args={[0.032, 0.17, 4]} />;
    case "rock1": return <dodecahedronGeometry args={[0.13, 0]} />;
    case "rock2": return <dodecahedronGeometry args={[0.1, 0]} />;
    default: return <boxGeometry args={[width, 0.04, width]} />;
  }
}

const roughness: Partial<Record<Layer, number>> = {
  villageRoof: 0.95, villageWall: 0.85, pond: 0.75, pondFlower: 1, door: 0.8,
  tileSide: 0.96, waterTop: 0.34, treeTrunk: 1, treeCrown1: 0.94, treeCrown2: 0.92,
  treeCrown3: 0.92, treeCrown4: 0.9, rock1: 1, rock2: 1, fern: 1,
};

function LayerMaterial({ layer }: { layer: Layer }) {
  const palette = usePalette();
  if (layer === "window") return <meshBasicMaterial color="#fdf6e3" />;
  const color = layer === "landTop" || layer === "fern" ? "#ffffff"
    : layer === "door" || layer === "wood" ? palette.treeTrunk : palette[layer];
  const flat = layer === "villageRoof" || /^(treeCrown|fern|rock[12])/.test(layer);
  const glow = layer === "waterTop" ? "#124f4a" : layer === "riverTop" ? palette.riverEmissive
    : layer === "pondFlower" ? "#7a4058" : "#000000";
  const intensity = layer === "waterTop" ? 0.4 : layer === "riverTop" ? 0.35 : layer === "pondFlower" ? 0.2 : 0;
  return <meshStandardMaterial color={color} roughness={roughness[layer] ?? 0.9}
    flatShading={flat} emissive={glow} emissiveIntensity={intensity} />;
}

function Island({ unlockedCount, todayCount, reducedMotion }: { unlockedCount: number; todayCount: number; reducedMotion: boolean }) {
  const island = useRef<Group>(null);
  const hovered = useRef(-1);
  const invalidate = useThree(state => state.invalidate);
  const palette = usePalette();
  const terrain = useMemo(() => buildTerrain(tiles, unlockedCount), [unlockedCount]);
  const geometry = useMemo(decorationGeometry, []);
  useEffect(() => () => {
    Object.values(geometry).forEach(shape => shape.dispose());
  }, [geometry]);
  const todayStartOrder = Math.max(1, unlockedCount - todayCount + 1);

  function hover(index: number) {
    if (hovered.current === index) return;
    hovered.current = index;
    invalidate();
  }

  useFrame((state, delta) => {
    if (!island.current) return;
    const time = state.clock.elapsedTime;
    island.current.position.y = reducedMotion ? 0 : Math.sin(time * 0.55) * 0.025;
    if (terrain.update(time, delta, reducedMotion, hovered.current)) invalidate();
  });

  return (
    <group ref={island} rotation={[0, -0.18, 0]}>
      {terrain.layers.map(batch => {
        const { layer, parts } = batch;
        const ground = layer === "tileSide" || layer.endsWith("Top");
        return <instancedMesh
          key={layer}
          args={[undefined, undefined, parts.length]}
          ref={mesh => {
            batch.mesh = mesh;
            if (!mesh) return;
            // The bounds must include the grown island, even if the first
            // pointer event arrives while the columns are just sprouting.
            if (!mesh.boundingSphere) mesh.boundingSphere = new Sphere(new Vector3(0, 1, 0), 9);
            mesh.instanceMatrix.setUsage(DynamicDrawUsage);
            if (layer === "landTop" || layer === "fern") {
              const color = new Color();
              parts.forEach(({ tint }, i) => {
                if (tint) mesh.setColorAt(i, color.set(palette[tint]));
              });
              if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
            }
          }}
          castShadow={!["wood", "door", "window", "pond", "pondFlower"].includes(layer)} receiveShadow={ground}
          onPointerOver={e => {
            e.stopPropagation();
            if (e.instanceId !== undefined) hover(parts[e.instanceId].cell.index);
          }}
          onPointerOut={() => hover(-1)}
        >
          <LayerGeometry layer={layer} />
          <LayerMaterial layer={layer} />
        </instancedMesh>;
      })}
      {/* Transparent water and sparkles keep their individual depth sorting. */}
      {terrain.cells.map(cell => {
        const { index, tile } = cell;
        const today = todayCount > 0 && tile.unlockOrder >= todayStartOrder;
        if (!today && tile.kind !== "river" && tile.kind !== "waterfall") return null;
        return <group key={index} matrixAutoUpdate={false}
          ref={node => { cell.decoration = node; if (node) node.matrix.copy(cell.transform); }}
          onPointerOver={e => { e.stopPropagation(); hover(index); }}
          onPointerOut={() => hover(-1)}>
          <group position={[0, tile.height + 0.04, 0]}>
            {tile.kind === "river" && <RiverSurface geometry={geometry} />}
            {tile.kind === "waterfall" && <Waterfall geometry={geometry} />}
          </group>
          {today && <group position={[0, tile.height + 0.22, 0]}>
            <NewTileSparkle geometry={geometry} color="#fff9c4" reducedMotion={reducedMotion} />
          </group>}
        </group>;
      })}
    </group>
  );
}

function useSystemReducedMotion() {
  const [reducedMotion, setReducedMotion] = useState(() => typeof window !== "undefined"
    && typeof window.matchMedia === "function"
    && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return undefined;
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(media.matches);
    update();
    media.addEventListener?.("change", update);
    media.addListener?.(update);
    return () => {
      media.removeEventListener?.("change", update);
      media.removeListener?.(update);
    };
  }, []);
  return reducedMotion;
}

// ── 场景光：跟随 palette（雪/雨两套完全不同的环境色） ──
function SceneLights() {
  const palette = usePalette();
  return (
    <hemisphereLight args={[palette.sceneSky, palette.sceneGround, palette.sceneIntensity]} />
  );
}

// ============================================================
// ── 导出 ──
// ============================================================

// Orthographic zoom is pixels per world unit. Leave enough room for
// the full island at every angle, including the floating outer tiles.
function IslandFraming({ reducedMotion }: { reducedMotion: boolean }) {
  const { camera, size, invalidate } = useThree();
  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    camera.zoom = Math.min(size.width / 11, size.height / 7.6, 110);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  useAmbientFrames(60, reducedMotion);
  return null;
}

type LearningIslandProps = {
  scene?: SceneType;
  totalCheckins?: number;
  streak?: number;
  totalHours?: number;
  todayCheckins?: number;
};

export function LearningIsland({
  scene = "rain",
  totalCheckins = 0,
  streak = 0,
  totalHours = 0,
  todayCheckins = 0,
}: LearningIslandProps) {
  const { reduceMotion: appReduceMotion } = useApp();
  const systemReduceMotion = useSystemReducedMotion();
  const guideEnabled = useGuideEnabled();
  const reducedMotion = appReduceMotion || systemReduceMotion;
  const unlockedCount = Math.min(totalTiles, INITIAL_TILES + totalCheckins * TILES_PER_CHECKIN);

  return (
    <PaletteContext.Provider value={paletteForScene(scene)}>
      <div
        className="island-landscape"
        role="img"
        aria-label={`小岛，累计 ${totalCheckins} 次打卡，连续 ${streak} 天，学习 ${Math.round(totalHours * 10) / 10} 小时`}
      >
        <Canvas
          frameloop="demand"
          dpr={[1, 1.5]}
          shadows="basic"
          orthographic
          camera={{ position: [8, 8, 9], near: 0.1, far: 120 }}
          gl={{ antialias: true, alpha: true, powerPreference: "default" }}
        >
          <IslandFraming reducedMotion={reducedMotion} />
          <ambientLight intensity={1.4} />
          <SceneLights />
          <directionalLight
            castShadow
            position={[5, 10, 4]}
            intensity={2.0}
            color="#f0faf0"
            shadow-mapSize-width={1024}
            shadow-mapSize-height={1024}
            shadow-camera-left={-8}
            shadow-camera-right={8}
            shadow-camera-top={8}
            shadow-camera-bottom={-8}
          />
          <Island unlockedCount={unlockedCount} todayCount={todayCheckins} reducedMotion={reducedMotion} />
          {guideEnabled && !reducedMotion && <IslandGuide weather={scene} />}
          <OrbitControls
            makeDefault
            enablePan={false}
            enableZoom={false}
            minPolarAngle={Math.PI / 3.2}
            maxPolarAngle={Math.PI / 2.4}
            minAzimuthAngle={-Infinity}
            maxAzimuthAngle={Infinity}
            target={[0, 0.3, 0]}
          />
        </Canvas>
        <div className="island-gesture" aria-hidden="true">拖动旋转小岛</div>
      </div>
    </PaletteContext.Provider>
  );
}
