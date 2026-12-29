// An unobstructed carpet connects all three workstations. Collisions and
// interaction distances are in metres, independent of zoom or viewport.
export const STOPS = [[-2.21, .34], [0, -1.02], [2.21, .34]];
export const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const within = ([x, z]) => [clamp(x, -2.24, 2.24), clamp(z, -1.04, 3.17)];

export function roomMotion() {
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
    get target() { return target; },
    get station() { return station; },
    get position() { return position; },
    get direction() { return direction; },
    get nearest() {
      return STOPS.findIndex(([x, z]) => Math.hypot(x - position[0], z - position[1]) < .75);
    },
  };
}
