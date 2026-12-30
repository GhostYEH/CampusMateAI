import { clamp, distance, doorAt, outsideEntrance, steer, walkingRoute } from "./academyMap.js";

export const GATE_SECONDS = 1.9;
export const DOOR_SECONDS = 2.65;
export const COURT_SECONDS = 1.72;

// Shared by keyboard, touch and point-and-click. Positions are metres and
// velocities are metres per second, independent of the display refresh rate.
export function createMotion(buildingId) {
  let { position, direction } = outsideEntrance(buildingId);
  let route = [];
  let destination;
  let entering;
  let progress = 0;
  // The guide also uses the teaching gate for shorter trips to a specific task or course.
  const enteringWorld = () => entering?.route === "/classroom/world";

  function stop() {
    route = [];
    destination = undefined;
    entering = undefined;
    progress = 0;
  }

  function go(point, building = doorAt(point)) {
    stop();
    route = walkingRoute(position, building?.door || point).slice(1);
    destination = route.length ? building : undefined;
  }

  function step(dt, input, yaw, sprint, reducedMotion = false, passage) {
    if (entering) {
      const court = passage?.id === "court" ? COURT_SECONDS : 0;
      const duration = reducedMotion ? .22 : enteringWorld() ? GATE_SECONDS : passage ? court + DOOR_SECONDS : .22;
      // Hold for a late chunk at the closed door, then fall back to direct navigation.
      const limit = !reducedMotion && passage?.loading ? (court + DOOR_SECONDS * .39) / duration : 1;
      progress = Math.min(limit, progress + dt / duration);
      return { arrived: progress === 1 ? entering : undefined, moving: false };
    }
    const strength = clamp(Math.hypot(...input), 0, 1);
    const manual = strength > .08;
    const origin = position;
    if (manual && route.length) stop();
    const speed = manual ? (sprint ? 9.5 : 6.2) * strength : 8.2;
    const angle = Math.atan2(...input) + yaw;
    let left = speed * dt;
    while (left > .00001 && (manual || route.length)) {
      const amount = Math.min(.135, left);
      if (manual) {
        direction = angle;
        position = steer(position, Math.sin(angle) * amount, Math.cos(angle) * amount);
        left -= amount;
      } else {
        const [x, z] = position;
        const to = route[0];
        const length = distance(position, to);
        direction = Math.atan2(to[0] - x, to[1] - z);
        if (length <= amount) {
          position = route.shift();
          left -= length;
        } else {
          position = [x + (to[0] - x) * amount / length, z + (to[1] - z) * amount / length];
          left -= amount;
        }
      }
      // Passing near a different door on an automatic route must not take
      // the player away from their original destination.
      entering = manual ? doorAt(position, .92) : !route.length && destination;
      if (entering) break;
    }
    const moving = distance(origin, position) > .0001;
    return { moving, running: moving && speed > 4.3 };
  }

  return {
    stop, go, step,
    get position() { return position; },
    get route() { return route; },
    get direction() { return direction; },
    get destination() { return destination; },
    get entering() { return entering; },
    get enteringWorld() { return enteringWorld(); },
    get entranceProgress() { return progress; },
  };
}
