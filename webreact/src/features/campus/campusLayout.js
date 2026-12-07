/**
 * Spatial layout for the expanded 86 × 58 campus island.
 *
 * Everything here is declarative: roads, planting clusters, furniture,
 * vehicles and NPC routes. The scene components only turn these numbers into
 * meshes, which keeps the world easy to re-balance without hunting through
 * JSX.
 */

import { BUILDING_PLAN_SCALE, CAMPUS_BUILDINGS, CAMPUS_ZONES } from "./campusModel.js";

export const CAMPUS_WORLD = Object.freeze({
  width: 86,
  depth: 58,
  halfWidth: 43,
  halfDepth: 29,
  topY: 0,
  fenceX: 40.6,
  fenceZ: 26.8,
  gateZ: 26.8,
  ringHalfWidth: 36.2,
  ringHalfDepth: 22.4,
  ringWidth: 3.2,
});

/** Approximate footprint (width × depth) for planting / pad generation. */
const BASE_BUILDING_FOOTPRINTS = {
  library: [11.5, 6.8],
  teaching: [7.7, 4.8],
  study: [4.2, 3.2],
  community: [4.3, 3.5],
  profile: [4, 4.8],
  settings: [4, 4.6],
  admin: [5.9, 4],
  lab: [7.5, 5.3],
  canteen: [7.3, 5],
  activity: [6.2, 4.4],
  "teaching-b": [8, 5],
  "cs-center": [5, 4],
  lecture: [7, 5.5],
  "chem-lab": [7, 4.5],
  "physics-lab": [5.5, 5.5],
  engineering: [8, 5],
  innovation: [5, 4],
  history: [5, 4],
  auditorium: [6.5, 5.2],
  "dorm-a": [8, 3.4],
  "dorm-b": [7, 4.5],
  supermarket: [6, 4],
  "lakeside-cafe": [3.6, 3.2],
  gym: [7, 5.5],
};

export const BUILDING_FOOTPRINTS = Object.freeze(
  Object.fromEntries(
    Object.entries(BASE_BUILDING_FOOTPRINTS).map(([id, [width, depth]]) => [
      id,
      [width * BUILDING_PLAN_SCALE, depth * BUILDING_PLAN_SCALE],
    ]),
  ),
);

const buildingRects = CAMPUS_BUILDINGS.filter(
  (building) => building.kind === "building" && BUILDING_FOOTPRINTS[building.id],
).map((building) => {
  const [width, depth] = BUILDING_FOOTPRINTS[building.id];
  const [x, z] = building.position;
  const scale = building.scale || 1;
  return {
    x,
    z,
    halfWidth: (width * scale) / 2,
    halfDepth: (depth * scale) / 2,
    rotation: building.rotation || 0,
  };
});

export const LAKE = Object.freeze({
  x: -3,
  z: 15.2,
  radiusX: 5.8,
  radiusZ: 4,
  promenadeX: 7.6,
  promenadeZ: 5.6,
});

export const SPORTS_FIELD = Object.freeze({
  x: 19,
  z: 16,
  width: 13,
  depth: 8,
});

export const CENTRAL_PLAZA = Object.freeze({ x: 0, z: 1.2, radius: 7.2 });
export const LIBRARY_PLAZA = Object.freeze({ x: 0, z: -11.2, width: 13, depth: 4.4 });
export const GATE_PLAZA = Object.freeze({ x: 0, z: 24.8, width: 12, depth: 4.6 });
export const GARDEN = Object.freeze({ x: -8, z: 8, radiusX: 4.4, radiusZ: 2.6 });

/** Long, connected vehicular / pedestrian network. */
export const ROADS = Object.freeze([
  {
    id: "main-gate",
    kind: "asphalt",
    width: 4.2,
    points: [[0, 27.6], [0, 21.2]],
  },
  {
    id: "cross-avenue-west",
    kind: "asphalt",
    width: 3.6,
    points: [[-33.6, 4.5], [-7.6, 4.5]],
  },
  {
    id: "cross-avenue-east",
    kind: "asphalt",
    width: 3.6,
    points: [[7.6, 4.5], [33.6, 4.5]],
  },
  {
    id: "north-street",
    kind: "asphalt",
    width: 3,
    points: [[-33.6, -6.8], [33.6, -6.8]],
  },
  {
    id: "north-spine",
    kind: "paving",
    width: 4.4,
    points: [[0, 11.8], [0, 8.6]],
  },
  {
    id: "library-spine",
    kind: "paving",
    width: 5,
    points: [[0, -6.0], [0, -13.6]],
  },
  {
    id: "canteen-spine",
    kind: "paving",
    width: 2.8,
    points: [[-18.5, 4.5], [-18.5, 9.7]],
  },
  {
    id: "canteen-front",
    kind: "paving",
    width: 2.4,
    points: [[-19, 9.6], [-12.4, 9.6]],
  },
  {
    id: "sports-street",
    kind: "paving",
    width: 2.4,
    points: [[10.8, 4.5], [10.8, 11.3]],
  },
  {
    id: "east-research-street",
    kind: "paving",
    width: 2.4,
    points: [[13.4, -6.8], [13.4, -8.2]],
  },
  {
    id: "dorm-a-link",
    kind: "paving",
    width: 2.0,
    points: [[-21.5, 20.8], [-21.5, 22.4]],
  },
  {
    id: "dorm-b-link",
    kind: "paving",
    width: 2.0,
    points: [[-31, 20.9], [-31, 22.4]],
  },
  {
    id: "west-gate",
    kind: "asphalt",
    width: 3.4,
    points: [[-36.2, 0], [-40.6, 0]],
  },
  {
    id: "east-gate",
    kind: "asphalt",
    width: 3.4,
    points: [[36.2, 0], [40.6, 0]],
  },
  {
    id: "north-gate",
    kind: "asphalt",
    width: 3.2,
    points: [[0, -22.4], [0, -26.8]],
  },
  {
    id: "sports-link",
    kind: "paving",
    width: 2.2,
    points: [[10.8, 11.3], [12.2, 11.3]],
  },
  {
    id: "gym-link",
    kind: "paving",
    width: 2.2,
    points: [[25.8, 19], [27.2, 19]],
  },
]);

/** Curved promenades around the lake (two branches that rejoin). */
export const LAKE_PROMENADES = Object.freeze([
  {
    id: "lake-east",
    width: 2.6,
    points: [
      [0, 21.2],
      [4.8, 20.6],
      [5.4, 18.6],
      [4.7, 15.9],
      [3.9, 13.2],
      [1.9, 12],
      [0, 11.8],
    ],
  },
  {
    id: "lake-west",
    width: 2.6,
    points: [
      [0, 21.2],
      [-5.8, 20.7],
      [-10, 18.2],
      [-10.4, 14.8],
      [-5.6, 12.2],
      [0, 11.8],
    ],
  },
]);

/** Short entrance spurs from building pads to the nearest street. */
export const CONNECTORS = Object.freeze([
  { width: 2.2, points: [[-18, -13.1], [-18, -6.8]] },
  { width: 2, points: [[-30, -15.5], [-30, -6.8]] },
  { width: 2, points: [[-25.7, -9.1], [-25.7, -6.8]] },
  { width: 2, points: [[-31.5, -11.2], [-31.5, -6.8]] },
  { width: 2.2, points: [[0, -13.6], [0, -14.1]] },
  { width: 2, points: [[-10.5, -17], [-10.5, -13.6]] },
  { width: 2, points: [[9.5, -16.2], [9.5, -13.6]] },
  { width: 2, points: [[-8.5, -8.9], [-8.5, -6.8]] },
  { width: 2, points: [[7.5, -8.3], [7.5, -6.8]] },
  { width: 2.2, points: [[17.5, -14.5], [17.5, -6.8]] },
  { width: 2, points: [[28.5, -16], [28.5, -6.8]] },
  { width: 2, points: [[32, -10.5], [32, -6.8]] },
  { width: 2, points: [[23.5, -9.2], [23.5, -6.8]] },
  { width: 2, points: [[14.5, -8.2], [14.5, -6.8]] },
  { width: 2, points: [[12, -4.6], [12, -6.8]] },
  { width: 2, points: [[9, 15.6], [9, 11.2]] },
  { width: 2.2, points: [[6.8, 7.75], [6.8, 6.3]] },
  { width: 2, points: [[29.5, 14.75], [29.5, 12.5]] },
  { width: 2, points: [[-31.5, -0.5], [-31.5, 4.5]] },
  { width: 2, points: [[-31, 20.9], [-31, 12.5]] },
  { width: 2, points: [[-21.5, 20.8], [-21.5, 14.2]] },
  { width: 1.8, points: [[-29, 9.4], [-27.3, 9.4]] },
]);

/** Stone aprons under buildings. */
export const BUILDING_PADS = Object.freeze(
  CAMPUS_BUILDINGS.filter(
    (building) => building.kind === "building" && BUILDING_FOOTPRINTS[building.id],
  ).map((building) => {
    const [width, depth] = BUILDING_FOOTPRINTS[building.id];
    const scale = building.scale || 1;
    return {
      id: building.id,
      x: building.position[0],
      z: building.position[1],
      width: width * scale + 1.5,
      depth: depth * scale + 1.5,
      rotation: building.rotation || 0,
    };
  }),
);

/* ── deterministic scatter helpers ─────────────────────────────────── */

function mulberry32(seed) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = mulberry32(20261206);

function pointInRect(x, z, rect, padding = 0) {
  if (rect.rotation) {
    const dx = x - rect.x;
    const dz = z - rect.z;
    const cos = Math.cos(-rect.rotation);
    const sin = Math.sin(-rect.rotation);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    return (
      Math.abs(localX) <= rect.halfWidth + padding &&
      Math.abs(localZ) <= rect.halfDepth + padding
    );
  }
  return (
    Math.abs(x - rect.x) <= rect.halfWidth + padding &&
    Math.abs(z - rect.z) <= rect.halfDepth + padding
  );
}

function pointInEllipse(x, z, ellipse, padding = 0) {
  const rx = ellipse.radiusX + padding;
  const rz = ellipse.radiusZ + padding;
  return ((x - ellipse.x) / rx) ** 2 + ((z - ellipse.z) / rz) ** 2 <= 1;
}

function distanceToSegment(px, pz, [ax, az], [bx, bz]) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz || 1;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / lengthSq));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

export function isOnRoad(x, z, padding = 0.4) {
  const all = [...ROADS, ...LAKE_PROMENADES, ...CONNECTORS];
  return all.some((road) => {
    for (let index = 0; index < road.points.length - 1; index += 1) {
      if (distanceToSegment(x, z, road.points[index], road.points[index + 1]) < road.width / 2 + padding) {
        return true;
      }
    }
    return false;
  });
}

export function isBlockedForPlanting(x, z, padding = 0.5) {
  if (pointInEllipse(x, z, LAKE, 1.6)) return true;
  if (pointInEllipse(x, z, GARDEN, 0.4)) return true;
  if (pointInEllipse(x, z, { ...CENTRAL_PLAZA, radiusX: CENTRAL_PLAZA.radius, radiusZ: CENTRAL_PLAZA.radius }, 0.4)) return true;
  if (
    Math.abs(x - LIBRARY_PLAZA.x) <= LIBRARY_PLAZA.width / 2 + 0.6 &&
    Math.abs(z - LIBRARY_PLAZA.z) <= LIBRARY_PLAZA.depth / 2 + 0.6
  ) return true;
  if (
    Math.abs(x - GATE_PLAZA.x) <= GATE_PLAZA.width / 2 + 0.4 &&
    Math.abs(z - GATE_PLAZA.z) <= GATE_PLAZA.depth / 2 + 0.4
  ) return true;
  if (
    Math.abs(x - SPORTS_FIELD.x) <= SPORTS_FIELD.width / 2 + 1 &&
    Math.abs(z - SPORTS_FIELD.z) <= SPORTS_FIELD.depth / 2 + 1
  ) return true;
  if (isOnRoad(x, z, padding)) return true;
  return buildingRects.some((rect) => pointInRect(x, z, rect, padding));
}

const TREE_CLUSTERS = [
  { x: -37, z: -19, radius: 3.8, count: 7, kinds: ["broad", "pine"] },
  { x: -24, z: -22, radius: 4, count: 5, kinds: ["broad"] },
  { x: -8, z: -22.5, radius: 4.4, count: 6, kinds: ["broad", "blossom"] },
  { x: 5, z: -22.4, radius: 3.6, count: 5, kinds: ["blossom", "broad"] },
  { x: 16, z: -22, radius: 4, count: 5, kinds: ["pine", "broad"] },
  { x: 27, z: -21.8, radius: 3.6, count: 4, kinds: ["broad"] },
  { x: 35.5, z: -18, radius: 3.2, count: 4, kinds: ["pine", "broad"] },
  { x: -36.8, z: -8, radius: 3, count: 5, kinds: ["broad"] },
  { x: -37.2, z: 9, radius: 3.6, count: 7, kinds: ["broad", "pine"] },
  { x: 37, z: -7, radius: 3.4, count: 5, kinds: ["broad", "blossom"] },
  { x: 37.2, z: 6.5, radius: 3.2, count: 5, kinds: ["pine", "broad"] },
  { x: 34, z: 22.8, radius: 3.4, count: 4, kinds: ["broad"] },
  { x: 25, z: 23.2, radius: 3.6, count: 4, kinds: ["broad"] },
  { x: 12, z: 23.4, radius: 3, count: 3, kinds: ["blossom"] },
  { x: 2, z: 23.6, radius: 3.2, count: 4, kinds: ["broad", "blossom"] },
  { x: -5, z: 23.4, radius: 2.6, count: 3, kinds: ["willow", "broad"] },
  { x: -17, z: 23, radius: 3, count: 5, kinds: ["broad"] },
  { x: -26, z: 22, radius: 2.6, count: 3, kinds: ["pine"] },
  { x: -34, z: 22, radius: 2.4, count: 3, kinds: ["broad"] },
  { x: -12.2, z: 18.2, radius: 2.4, count: 4, kinds: ["willow"] },
  { x: 3.8, z: 19.6, radius: 2.6, count: 4, kinds: ["willow", "blossom"] },
  { x: -15.2, z: 5.6, radius: 2.2, count: 3, kinds: ["broad"] },
  { x: 5.6, z: 2.2, radius: 2.8, count: 4, kinds: ["blossom"] },
  { x: -4, z: -6, radius: 2, count: 2, kinds: ["blossom"] },
  { x: 14, z: 0, radius: 2.6, count: 3, kinds: ["broad"] },
  { x: -24, z: 4, radius: 2.4, count: 3, kinds: ["broad"] },
  { x: 6, z: -15.2, radius: 2, count: 2, kinds: ["blossom"] },
  { x: -25, z: -12.6, radius: 2.2, count: 2, kinds: ["pine"] },
  { x: 20, z: -7.6, radius: 2.2, count: 2, kinds: ["blossom"] },
  { x: -29, z: -20.5, radius: 3.1, count: 5, kinds: ["broad", "pine"] },
  { x: -20, z: -20.2, radius: 3.2, count: 5, kinds: ["blossom", "broad"] },
  { x: -10, z: -19.6, radius: 2.8, count: 4, kinds: ["broad"] },
  { x: -1, z: -21.8, radius: 2.6, count: 3, kinds: ["blossom"] },
  { x: 12, z: -21.4, radius: 2.8, count: 4, kinds: ["pine", "broad"] },
  { x: 25, z: -21.2, radius: 2.8, count: 4, kinds: ["broad"] },
  { x: 34, z: -15, radius: 2.6, count: 3, kinds: ["blossom"] },
  { x: -34, z: -1, radius: 2.8, count: 4, kinds: ["broad", "pine"] },
  { x: -34, z: 8.6, radius: 2.8, count: 4, kinds: ["broad"] },
  { x: -27, z: 13.2, radius: 2.5, count: 3, kinds: ["blossom"] },
  { x: -8, z: 22.2, radius: 2.8, count: 4, kinds: ["willow", "broad"] },
  { x: 5.8, z: 21.4, radius: 2.8, count: 4, kinds: ["blossom"] },
  { x: 30, z: 21.4, radius: 2.6, count: 3, kinds: ["pine", "broad"] },
  { x: 33, z: 4.8, radius: 2.6, count: 4, kinds: ["broad"] },
  { x: 21, z: 0.8, radius: 2.5, count: 3, kinds: ["blossom"] },
  { x: -12, z: 0.2, radius: 2.4, count: 3, kinds: ["broad"] },
  { x: -4, z: 4.8, radius: 2.2, count: 2, kinds: ["blossom"] },
  { x: 31, z: -2.2, radius: 2.2, count: 2, kinds: ["broad"] },
  { x: 33.4, z: -6.4, radius: 2.2, count: 3, kinds: ["blossom"] },
  { x: 27.2, z: -4.0, radius: 2.0, count: 3, kinds: ["broad"] },
  { x: 16.8, z: -4.6, radius: 2.0, count: 2, kinds: ["blossom"] },
  { x: -12.6, z: -3.6, radius: 2.2, count: 3, kinds: ["broad"] },
  { x: -5.2, z: -19.0, radius: 2.4, count: 3, kinds: ["blossom"] },
  { x: -21.6, z: 18.6, radius: 2.4, count: 3, kinds: ["willow"] },
  { x: 0.4, z: 21.0, radius: 2.2, count: 3, kinds: ["blossom"] },
  { x: 12.4, z: 21.0, radius: 2.2, count: 3, kinds: ["broad"] },
  { x: 24.6, z: 7.6, radius: 2.2, count: 3, kinds: ["pine"] },
  { x: 9.2, z: -20.2, radius: 2.4, count: 3, kinds: ["broad"] },
  { x: -32.6, z: 13.0, radius: 2.2, count: 2, kinds: ["blossom"] },
  { x: -23.6, z: -2.4, radius: 2.0, count: 2, kinds: ["broad"] },
  { x: 35.2, z: 12.2, radius: 2.2, count: 3, kinds: ["pine"] },
  { x: -6.2, z: 12.6, radius: 1.8, count: 2, kinds: ["blossom"] },
];

export const TREE_POINTS = (() => {
  const points = [];
  const max = 300;
  for (const cluster of TREE_CLUSTERS) {
    let placed = 0;
    let attempts = 0;
    while (placed < cluster.count && attempts < cluster.count * 22 && points.length < max) {
      attempts += 1;
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * cluster.radius;
      const x = cluster.x + Math.cos(angle) * radius;
      const z = cluster.z + Math.sin(angle) * radius;
      if (Math.abs(x) > 41.5 || Math.abs(z) > 27.5) continue;
      if (isBlockedForPlanting(x, z, 1.35)) continue;
      if (isOnRoad(x, z, 3.0)) continue;
      const kind = cluster.kinds[Math.floor(random() * cluster.kinds.length)];
      points.push({
        x,
        z,
        kind,
        scale: 0.9 + random() * 0.46,
        rotation: random() * Math.PI * 2,
        tone: Math.floor(random() * 4),
      });
      placed += 1;
    }
  }

  // Formal street trees on the two main avenues and the north street. Keeping
  // them on a fixed offset gives the roads a planted verge instead of letting
  // scatter clusters spill onto the asphalt.
  const avenueRoads = new Set([
    "cross-avenue-west",
    "cross-avenue-east",
    "north-street",
    "main-gate",
  ]);
  const avenueKinds = ["broad", "blossom", "broad", "pine"];
  for (const road of ROADS) {
    if (!avenueRoads.has(road.id)) continue;
    for (let segment = 0; segment < road.points.length - 1; segment += 1) {
      const [ax, az] = road.points[segment];
      const [bx, bz] = road.points[segment + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const spacing = road.id === "main-gate" ? 6 : 7.2;
      const count = Math.max(1, Math.floor((length - 3) / spacing));
      for (let side = -1; side <= 1; side += 2) {
        for (let index = 0; index <= count; index += 1) {
          const t = 0.08 + (0.84 * index) / Math.max(1, count);
          const offset = road.width / 2 + 4.9;
          const x = ax + dx * t + nx * offset * side;
          const z = az + dz * t + nz * offset * side;
          if (Math.abs(x) > 41.2 || Math.abs(z) > 27.2) continue;
          if (isBlockedForPlanting(x, z, 0.85)) continue;
          if (isOnRoad(x, z, 2.1)) continue;
          const kind = avenueKinds[(index + (side > 0 ? 1 : 0) + segment) % avenueKinds.length];
          points.push({
            x,
            z,
            kind,
            scale: 0.78 + random() * 0.24,
            rotation: random() * Math.PI * 2,
            tone: Math.floor(random() * 4),
          });
        }
      }
    }
  }
  return points;
})();

/** A few hero trees keep their own gentle sway and define the skyline. */
export const HERO_TREES = Object.freeze([
  { x: -12, z: -0.5, scale: 1.04, kind: "blossom" },
  { x: 7, z: -2.5, scale: 1.4, kind: "broad" },
  { x: -22, z: -20.5, scale: 1.35, kind: "pine" },
  { x: 22, z: -15.5, scale: 1.3, kind: "broad" },
  { x: -15.5, z: 15, scale: 1.45, kind: "willow" },
  { x: 20, z: 21.5, scale: 1.3, kind: "broad" },
]);

/** Hedges / low planting belts, expressed as line segments. */
export const HEDGES = Object.freeze([
  { points: [[-22, -13.1], [-14, -13.1]], spacing: 0.85, size: 0.55 },
  { points: [[-34, -12.8], [-27.2, -12.8]], spacing: 0.9, size: 0.55 },
  { points: [[-34.6, -10.4], [-34.6, -5.8]], spacing: 0.8, size: 0.5 },
  { points: [[-13.5, -13.8], [-5.8, -13.8]], spacing: 0.8, size: 0.5 },
  { points: [[5.8, -13.8], [12.8, -13.8]], spacing: 0.8, size: 0.5 },
  { points: [[13.2, -18.4], [21, -18.4]], spacing: 0.8, size: 0.5 },
  { points: [[24.8, -18.4], [32.4, -18.4]], spacing: 0.8, size: 0.5 },
  { points: [[20, -13.2], [28, -13.2]], spacing: 0.8, size: 0.5 },
  { points: [[28.2, -12.8], [33.8, -12.8]], spacing: 0.8, size: 0.5 },
  { points: [[-20.8, 7.2], [-13.2, 7.2]], spacing: 0.8, size: 0.55 },
  { points: [[-34.6, 4.7], [-27.5, 4.7]], spacing: 0.85, size: 0.5 },
  { points: [[-34.6, 13.7], [-28, 13.7]], spacing: 0.8, size: 0.5 },
  { points: [[-27.2, 19], [-19.2, 19]], spacing: 0.8, size: 0.5 },
  { points: [[26.2, 17.6], [33, 17.6]], spacing: 0.8, size: 0.5 },
  { points: [[12.7, 20.2], [25.4, 20.2]], spacing: 1, size: 0.45 },
  { points: [[-10.5, 23.6], [-2, 23.6]], spacing: 1, size: 0.45 },
]);

export const BUSH_POINTS = (() => {
  const points = [];
  for (const hedge of HEDGES) {
    for (let index = 0; index < hedge.points.length - 1; index += 1) {
      const [ax, az] = hedge.points[index];
      const [bx, bz] = hedge.points[index + 1];
      const length = Math.hypot(bx - ax, bz - az);
      const steps = Math.max(1, Math.floor(length / hedge.spacing));
      for (let step = 0; step <= steps; step += 1) {
        const t = step / steps;
        const x = ax + (bx - ax) * t + (random() - 0.5) * 0.18;
        const z = az + (bz - az) * t + (random() - 0.5) * 0.18;
        if (isBlockedForPlanting(x, z, 0.1)) continue;
        points.push({
          x,
          z,
          scale: hedge.size * (0.82 + random() * 0.36),
          tone: Math.floor(random() * 4),
        });
      }
    }
  }
  // Informal shrub beds at plaza / lake corners.
  const beds = [
    { x: -6.2, z: -2.8, r: 2.4, count: 14 },
    { x: 6.4, z: -0.6, r: 2.2, count: 12 },
    { x: -8.4, z: 20.8, r: 2, count: 10 },
    { x: 4.4, z: 22.2, r: 1.7, count: 8 },
    { x: -4.5, z: 7.4, r: 2.2, count: 12 },
    { x: 13.2, z: 6.6, r: 2, count: 10 },
  ];
  for (const bed of beds) {
    for (let index = 0; index < bed.count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * bed.r;
      const x = bed.x + Math.cos(angle) * radius;
      const z = bed.z + Math.sin(angle) * radius;
      if (isOnRoad(x, z, 0.3)) continue;
      points.push({ x, z, scale: 0.36 + random() * 0.3, tone: Math.floor(random() * 4) });
    }
  }

  // Low clipped hedges hug the kerb of the main avenues, so every arterial
  // road reads as a planted boulevard rather than a grey ribbon.
  const vergeRoads = new Set([
    "cross-avenue-west",
    "cross-avenue-east",
    "north-street",
    "main-gate",
  ]);
  for (const road of ROADS) {
    if (!vergeRoads.has(road.id)) continue;
    for (let segment = 0; segment < road.points.length - 1; segment += 1) {
      const [ax, az] = road.points[segment];
      const [bx, bz] = road.points[segment + 1];
      const dx = bx - ax;
      const dz = bz - az;
      const length = Math.hypot(dx, dz) || 1;
      const nx = -dz / length;
      const nz = dx / length;
      const spacing = 2.3;
      const count = Math.max(1, Math.floor((length - 1.6) / spacing));
      for (let side = -1; side <= 1; side += 2) {
        for (let index = 0; index <= count; index += 1) {
          const t = 0.05 + (0.9 * index) / Math.max(1, count);
          const offset = road.width / 2 + 2.0;
          const x = ax + dx * t + nx * offset * side + (random() - 0.5) * 0.16;
          const z = az + dz * t + nz * offset * side + (random() - 0.5) * 0.16;
          if (Math.abs(x) > 40.8 || Math.abs(z) > 26.9) continue;
          if (isOnRoad(x, z, 0.4)) continue;
          if (isBlockedForPlanting(x, z, 0.2)) continue;
          points.push({ x, z, scale: 0.3 + random() * 0.14, tone: Math.floor(random() * 4) });
        }
      }
    }
  }
  return points;
})();

/** Flower patches: color dots on top of selected beds. */
export const FLOWER_POINTS = (() => {
  const points = [];
  const beds = [
    { x: -8, z: 8, r: 3.5, count: 60 },
    { x: 0, z: 0.4, r: 5.4, count: 46 },
    { x: -6.4, z: -2.7, r: 1.8, count: 26 },
    { x: 6.3, z: -0.4, r: 1.7, count: 24 },
    { x: 6.8, z: 9.5, r: 2.4, count: 26 },
    { x: -17, z: 9.5, r: 2.2, count: 22 },
    { x: -3, z: 22.2, r: 2.4, count: 24 },
    { x: -13, z: 19, r: 1.8, count: 18 },
    { x: 0, z: -8.0, r: 2.6, count: 30 },
    { x: 25.6, z: -5.4, r: 2.2, count: 24 },
    { x: 10.4, z: 9.8, r: 1.6, count: 16 },
  ];
  const colors = ["flower", "flowerPink", "flowerGold", "flowerLilac"];
  for (const bed of beds) {
    for (let index = 0; index < bed.count; index += 1) {
      const angle = random() * Math.PI * 2;
      const radius = Math.sqrt(random()) * bed.r;
      const x = bed.x + Math.cos(angle) * radius;
      const z = bed.z + Math.sin(angle) * radius;
      if (isOnRoad(x, z, 0.25)) continue;
      points.push({
        x,
        z,
        scale: 0.6 + random() * 0.7,
        color: colors[Math.floor(random() * colors.length)],
      });
    }
  }
  return points;
})();

/** Street lamp anchors. `main` lamps also carry a night point light. */
export const LAMP_POINTS = (() => {
  const points = [];
  const push = (x, z, rotation = 0, main = false) => {
    if (isBlockedForPlanting(x, z, 0.2)) return;
    points.push({ x, z, rotation, main });
  };
  // Ring road, both sides, skipping gate mouths.
  for (let x = -30; x <= 30; x += 10) {
    push(x, -24.1, Math.PI, false);
    if (Math.abs(x) > 5) push(x, 24.1, 0, Math.abs(x) < 16);
  }
  for (let z = -16; z <= 16; z += 8) {
    push(-37.9, z, -Math.PI / 2, false);
    push(37.9, z, Math.PI / 2, false);
  }
  // Main axis.
  for (let z = -5; z <= 20; z += 6.2) {
    if (z > 10 && z < 13) continue;
    push(-2.9, z, Math.PI, z > -1 && z < 7);
  }
  // Cross avenue.
  for (let x = -30; x <= 30; x += 9) push(x, 7.1, Math.PI, Math.abs(x) < 12);
  // North street.
  for (let x = -28; x <= 28; x += 9.5) push(x, -5.2, 0, Math.abs(x) < 10);
  // Lake promenade.
  push(-11.1, 16.8, -Math.PI / 2, true);
  push(6.2, 16.2, Math.PI / 2, true);
  // Living street.
  push(-17.2, 14.5, Math.PI / 2, false);
  push(-17.2, 20.2, Math.PI / 2, false);
  // Sports.
  push(11.9, 15.8, Math.PI, true);
  push(26.5, 11.5, 0, false);
  return points;
})();

export const BENCH_POINTS = Object.freeze([
  { x: -4.6, z: 4.4, rotation: -0.8 },
  { x: 4.6, z: 4.2, rotation: 0.8 },
  { x: -9.4, z: 1.2, rotation: Math.PI / 2 },
  { x: 9.2, z: 1.4, rotation: -Math.PI / 2 },
  { x: -1.8, z: 8.2, rotation: 0 },
  { x: -11.6, z: 10.6, rotation: 0.7 },
  { x: -5.2, z: 12.2, rotation: 2.2 },
  { x: 2.2, z: 12.4, rotation: -0.6 },
  { x: -9.2, z: 18.2, rotation: Math.PI / 2 },
  { x: 3.4, z: 18.8, rotation: -Math.PI / 2 },
  { x: 0.2, z: 20.6, rotation: Math.PI },
  { x: -12.2, z: 22.2, rotation: 0.2 },
  { x: -18.2, z: -2.8, rotation: 0.4 },
  { x: 16.2, z: -3.2, rotation: -0.4 },
  { x: -25.2, z: -3.4, rotation: 0.2 },
  { x: 26.4, z: -3.5, rotation: -0.2 },
  { x: -5.4, z: -12.6, rotation: Math.PI },
  { x: 7.2, z: -13.5, rotation: Math.PI },
  { x: -14.2, z: 15.8, rotation: Math.PI / 2 },
  { x: -16.4, z: 19.2, rotation: 0.6 },
  { x: 13.8, z: 11.4, rotation: 0 },
  { x: 25.2, z: 11.2, rotation: 0 },
  { x: -27.4, z: 12.4, rotation: Math.PI },
  { x: -33.2, z: 12.2, rotation: Math.PI },
]);

export const BIN_POINTS = Object.freeze([
  [-4.2, 3.4], [4.2, 3.2], [-8.4, 0.6], [8.2, 0.8], [-10.8, 10.2],
  [-4.6, 12], [2.8, 12.4], [-8.8, 17.8], [3.8, 18.4], [-11.8, 21.8],
  [-17.4, -3.6], [15.8, -3.8], [-24.6, -3.8], [25.8, -3.8], [-5, -12],
  [8.4, -13.2], [-13.8, 13.4], [-28.2, 12.6], [13.4, 11.6], [24.8, 11.4],
]);

export const BIKE_RACKS = Object.freeze([
  { x: -19.0, z: -9.8, rotation: 0.2, count: 5 },
  { x: -19.0, z: -11.0, rotation: 0.2, count: 4 },
  { x: 11.4, z: -9.2, rotation: -0.4, count: 5 },
  { x: -11.8, z: -9.5, rotation: 0.1, count: 4 },
  { x: -22, z: 6.2, rotation: Math.PI / 2, count: 5 },
  { x: -26, z: -1.5, rotation: 0, count: 4 },
  { x: 12.9, z: 10.4, rotation: 0.3, count: 4 },
  { x: 24.4, z: 22.6, rotation: Math.PI, count: 5 },
]);

export const OUTDOOR_TABLES = Object.freeze([
  { x: -5.4, z: 5.1, rotation: 0.2 },
  { x: 5.4, z: 5.3, rotation: -0.3 },
  { x: -4.4, z: -1.3, rotation: 0.5 },
  { x: 4.6, z: -1.1, rotation: -0.4 },
  { x: -13.8, z: 15.4, rotation: -0.3 },
  { x: -13.2, z: 8.4, rotation: 0.1 },
  { x: -23.2, z: 8.2, rotation: -0.2 },
  { x: -16.5, z: 18.0, rotation: 0.6 },
]);

export const SCULPTURES = Object.freeze([
  { id: "orb", x: -5.8, z: -8.8, rotation: 0.3, type: "orb" },
  { id: "stack", x: 2.9, z: -7.2, rotation: -0.3, type: "books" },
  { id: "ring", x: -11.2, z: 2.6, rotation: 0.4, type: "ring" },
  { id: "runner", x: 13.2, z: 13.2, rotation: -0.8, type: "runner" },
]);

export const ZONE_SIGNS = Object.freeze([
  { zone: "teaching", x: -33.2, z: -3.4, rotation: 0.12 },
  { zone: "research", x: 31.2, z: -3.6, rotation: -0.14 },
  { zone: "culture", x: -4.4, z: -9.4, rotation: 0 },
  { zone: "living", x: -20.2, z: 0.8, rotation: 0.08 },
  { zone: "sports", x: 13.8, z: 10.6, rotation: -0.08 },
  { zone: "leisure", x: -4.2, z: 22.8, rotation: 0.04 },
]);

export const DIRECTION_SIGNS = Object.freeze([
  { x: -4.4, z: -4.6, rotation: 0, label: "图书馆 / 教学楼" },
  { x: 5.4, z: 13.2, rotation: Math.PI, label: "南门 / 校园巴士" },
  { x: -19.2, z: 13.4, rotation: 0, label: "宿舍 / 食堂" },
  { x: 12.6, z: 8.8, rotation: 0, label: "运动场 / 体育馆" },
  { x: 2.2, z: 4.9, rotation: 0, label: "科研区 →" },
]);

export const PARKING_BAYS = Object.freeze([
  { x: 17, z: 25.35, rotation: 0, count: 4 },
  { x: -20, z: 25.35, rotation: 0, count: 3 },
]);

export const CAR_COLORS = Object.freeze([
  "#d9e2ea", "#d5a08a", "#8fa9c2", "#e8d5a8", "#a9b7a2", "#c7b6d4",
]);

export const BUS = Object.freeze({ x: -9, z: 24.9, rotation: Math.PI / 2 });

export const NOTICE_WALL = Object.freeze({ x: -10.6, z: 21.2, rotation: 0.18, scale: 0.82 });

/** NPC walking loops (x, z). */
export const NPC_ROUTES = Object.freeze([
  [[0, 23.8], [0, 18.6], [0, 12.4], [0, 7.6], [0, 2.6], [0, -4.8]],
  [[-4.6, -10.2], [4.6, -10.2], [4.6, -13.1], [-4.6, -13.1]],
  [[-18, -12.2], [-18, -7.8], [-22.2, -7.8], [-22.2, -12.2]],
  [[-19.4, 7.2], [-13.6, 7.2], [-13.6, 11.6], [-19.4, 11.6]],
  [[0, 20.4], [4.8, 19.4], [5.6, 16], [3.4, 12.4], [-2.2, 11.4], [-8.6, 12.6], [-10.2, 17.2], [-5.6, 20.8]],
  [[14.2, 14.1], [19, 13.2], [23.8, 14.2], [24.4, 17.8], [19, 18.9], [13.8, 17.7]],
  [[4.2, 7.6], [9.2, 7.6], [9.2, 12], [4.2, 12]],
  [[-10.8, 9.6], [-3.4, 9.6], [-3.4, 6.2], [-10.8, 6.2]],
  [[12.4, -6.2], [22.6, -6.2], [29.6, -6.4], [33.2, -8.4]],
  [[-18.2, 5.8], [-18.2, 12.4], [-18.2, 19.6]],
  [[-3.8, 24.8], [3.8, 24.8], [3.8, 23], [-3.8, 23]],
  [[-14.4, 24.6], [-6.4, 24.6]],
  [[-9.2, -13.8], [-2.2, -13.8], [2.2, -9.6], [-2.2, -6.4]],
  [[26.8, 11.4], [32.4, 11.4], [33.2, 8.6]],
  [[-33.2, 10.8], [-29.2, 12.6], [-24.8, 13.2]],
  [[6.2, 20.8], [10.8, 20.8], [13.4, 18.6]],
]);

export const ZONE_MARKERS = CAMPUS_ZONES;
