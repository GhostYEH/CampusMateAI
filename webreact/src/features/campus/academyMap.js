import { findCampusBuilding } from "./campusModel.js";

// Positions are metres in the XZ plane. North is -Z. The facade of each
// model faces local +Z, so the entrance, collision box and sign turn together.
export const SPAWN = [0, 11];
export const CENTER = [0, 9];
export const distance = ([x, z], [a, b]) => Math.hypot(x - a, z - b);
export const clamp = (n, low, high) => Math.max(low, Math.min(n, high));

function facility(id, model, x, z, angle, scale, halfWidth, depth, overrides) {
  const { name, icon, action, route } = findCampusBuilding(id);
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const door = [x + sin * depth, z + cos * depth];
  return { id, name, icon, action, route, model, x, z, angle, scale, halfWidth, depth, sin, cos, door, ...overrides };
}

export const ACADEMY = [
  facility("teaching", "gate", 0, -7, 0, .64, 10, .3),
  facility("library", "library", -16, -5.4, .4, .71, 6.4, 3.2, { action: "查看课程课件" }),
  facility("lab", "observatory", 16.8, -6, -.42, .44, 7.8, 3.9,
    { name: "观星台", icon: "PhPlanet", action: "查看学习模型", route: "/learning-state" }),
  facility("community", "guild", -22, 11, 1.3, .92, 4.6, 3.25, { name: "校园社区" }),
  facility("innovation", "atelier", 22, 11, -1.3, 1.05, 4.2, 3.2,
    { name: "AI 工坊", icon: "PhRobot", action: "询问 AI 校园助手", route: "/counselor" }),
  facility("study", "conservatory", -10, 26, 2.67, 1, 5.4, 4.6),
  facility("profile", "scriptorium", 10, 26, -2.67, .9, 5.5, 3.7),
];

// Step beyond the trigger radius so an arriving player can turn around
// without immediately crossing the same threshold.
export function outsideEntrance(buildingId) {
  const place = ACADEMY.find(building => building.id === buildingId);
  if (!place) return { position: SPAWN, direction: Math.PI, yaw: 0 };
  const { door, sin, cos, angle } = place;
  return { position: [door[0] + sin * 1.65, door[1] + cos * 1.65], direction: angle, yaw: angle };
}

export const LAKES = [[-8.7, 8.8, 5.1, 3.95], [8.7, 8.8, 5.1, 3.95]];
export const ROADS = [
  [[0, -20], [0, 36]],
  [[-15, -3], [-12, .8], [-7, 2.3], [0, 3], [7, 2.3], [12, .8], [15, -3]],
  [[-12, .8], [-15, 4.4], [-16.6, 10], [-16, 14], [-12, 17], [-7, 18.5], [0, 19],
    [7, 18.5], [12, 17], [16, 14], [16.6, 10], [15, 4.4], [12, .8]],
  ...[3, 4, 5, 6].map((i, n) => [ACADEMY[i].door, [[-16.6, 10], [16.6, 10], [-7, 18.5], [7, 18.5]][n]]),
];
export const GROVE = [
  [-5.6, -.8, "blossom", .68], [5.6, -.8, "elm", .72],
  [-18.5, 2.6, "elm", .93], [18.5, 2.6, "blossom", .87],
  [-13.8, 14.1, "elm", .55], [14, 14.2, "blossom", .55],
  [-18, 19, "spruce", .91], [18, 19, "elm", .9],
  [-4.1, 23.8, "blossom", .61], [4.1, 23.8, "elm", .64],
];
// Off the centreline of both the library and observatory approaches.
export const POND_LAMP = [10.24, 3.86];
export const LAMPS = [-1, 1].flatMap(side => [
  [side * 2.64, -3.5], [side * 2.64, 5.85], [side * 2.64, 14.7],
  [side * POND_LAMP[0], POND_LAMP[1]], [side * 16.3, 16.5], [side * 4.1, 16.4],
]);

export function doorAt(point, range = 1) {
  return ACADEMY.find(place => distance(point, place.door) < range);
}

export function canStand([x, z]) {
  if (x < -20 || x > 20 || z < -7.2 || z > 25.5) return false;
  for (const [a, b, rx, rz] of LAKES) {
    if (((x - a) / (rx + .25)) ** 2 + ((z - b) / (rz + .25)) ** 2 < 1) return false;
  }
  for (const p of ACADEMY) {
    const u = (x - p.x) * p.cos - (z - p.z) * p.sin;
    const v = (x - p.x) * p.sin + (z - p.z) * p.cos;
    if (Math.abs(u) > p.halfWidth + .3 || v < -p.depth - 1) continue;
    if (p.id === "teaching" && Math.abs(u) < 1.65) continue;
    if (v < p.depth - .15) return false;
  }
  for (const [a, b] of GROVE) if ((x - a) ** 2 + (z - b) ** 2 < .64) return false;
  for (const [a, b] of LAMPS) if ((x - a) ** 2 + (z - b) ** 2 < .2) return false;
  return true;
}

// Joystick movement slides along a blocked axis. Limit each integration
// step so slow frames cannot tunnel across a wall or skip a doorway.
export function steer([x, z], dx, dz) {
  if (canStand([x + dx, z + dz])) return [x + dx, z + dz];
  if (canStand([x + dx, z])) return [x + dx, z];
  if (canStand([x, z + dz])) return [x, z + dz];
  return [x, z];
}

function clearLine(a, b) {
  const steps = Math.ceil(distance(a, b) / .16);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    if (!canStand([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])) return false;
  }
  return true;
}

const COLS = 85;
// Interiors only need the door coordinates. Build the outdoor grid the
// first time an obstacle prevents a direct walk and reuse it thereafter.
let navigationGrid;
function getNavigationGrid() {
  navigationGrid ??= Array.from({ length: COLS * 71 }, (_, i) => {
    const point = [(i % COLS) / 2 - 21, Math.floor(i / COLS) / 2 - 8];
    return canStand(point) ? point : null;
  });
  return navigationGrid;
}
const offsets = [1, -1, COLS, -COLS, COLS + 1, COLS - 1, -COLS + 1, -COLS - 1];

function closestCell(cells, [x, z]) {
  let min = Infinity;
  let best;
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const d = (x - cells[i][0]) ** 2 + (z - cells[i][1]) ** 2;
    if (d < min) {
      best = i;
      min = d;
    }
  }
  return best;
}

// Mouse commands take a direct line whenever possible. Otherwise search
// the connected half-metre grid, smoothing corners against the same colliders.
export function walkingRoute(start, end) {
  if (canStand(end) && clearLine(start, end)) return [start, end];
  const cells = getNavigationGrid();
  const first = closestCell(cells, start);
  const last = closestCell(cells, end);
  const target = canStand(end) ? end : cells[last];
  const previous = new Int32Array(cells.length).fill(-1);
  const queue = [first];
  previous[first] = first;
  for (let i = 0; i < queue.length && previous[last] < 0; i++) {
    const current = queue[i];
    for (const offset of offsets) {
      const next = current + offset;
      if (cells[next] && previous[next] < 0 && clearLine(cells[current], cells[next])) {
        previous[next] = current;
        queue.push(next);
      }
    }
  }
  if (previous[last] < 0) return [];
  const reverse = [target];
  for (let node = last; node !== first; node = previous[node]) reverse.push(cells[node]);
  const result = [start];
  for (let i = reverse.length - 1; i >= 0; i--) {
    while (i > 0 && clearLine(result.at(-1), reverse[i - 1])) i--;
    result.push(reverse[i]);
  }
  return result;
}
