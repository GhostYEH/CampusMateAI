import { floorPlans } from "./floorPlans.js";

export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));

// An unobstructed aisle is bounded by the inward edges of the three
// furnishings. Include the rotated corners, plus room to turn at a desk.
// Keeping the aisle convex also keeps direct paths between stops clear.
export function approachPoints(id) {
  const [left, back, right] = floorPlans[id].stations;
  const clearance = .49;
  const backEdge = back.z + (back.offset + back.depth / 2) * Math.cos(back.yaw)
    + Math.abs(Math.sin(back.yaw)) * back.width / 2;
  const nearZ = Math.max(-1.04, backEdge + clearance);
  function side({ x, z, yaw, width, depth }) {
    const span = (width * Math.cos(yaw) + depth * Math.abs(Math.sin(yaw))) / 2;
    const limit = Math.min(2.24, Math.abs(x) - span - clearance);
    return [Math.sign(x) * limit, Math.max(nearZ, z + .68 * Math.cos(yaw))];
  }
  // Follow the front of the counter, keeping the stop within reach of
  // people walking straight ahead from the entrance with the keyboard.
  const alongNormal = back.x + (nearZ - back.z) * Math.tan(back.yaw);
  return [side(left), [clamp(alongNormal, -.6, .6), nearZ], side(right)];
}

export function roomMotion(id) {
  const stops = approachPoints(id);
  const within = ([x, z]) => [clamp(x, stops[0][0], stops[2][0]), clamp(z, stops[1][1], 3.17)];
  let position = [0, 2.15];
  let direction = -.36;
  let target = null;
  let station = null;

  function stop() {
    target = null;
    station = null;
  }

  function go(point, index = null) {
    target = within(point);
    station = index;
  }

  function step(delta, x, z, instant = false) {
    const input = Math.hypot(x, z);
    if (input) stop();
    const [a, b] = position;
    const dx = target ? target[0] - a : x;
    const dz = target ? target[1] - b : z;
    const distance = Math.hypot(dx, dz);
    if (distance > .0001) direction = Math.atan2(dx, dz);
    const amount = (target ? 6.8 : 3.7) * delta;
    if (target && (instant || amount >= distance)) {
      const arrived = station;
      position = target;
      stop();
      return { moving: false, arrived };
    }
    if (distance) position = within([a + dx / distance * amount, b + dz / distance * amount]);
    return { moving: Math.hypot(position[0] - a, position[1] - b) > .0001, arrived: null };
  }
  return {
    go, stop, step,
    approach(index) { go(stops[index], index); },
    get target() { return target; },
    get station() { return station; },
    get position() { return position; },
    get direction() { return direction; },
    get nearest() {
      return stops.findIndex(([x, z]) => Math.hypot(x - position[0], z - position[1]) < .75);
    },
  };
}
