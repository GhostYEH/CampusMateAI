import { MathUtils, Quaternion, Vector3 } from "three";
import { canStand, distance } from "./academyMap.js";

const { clamp, lerp, smootherstep } = MathUtils;

// Compress the outer quarter of the view gradually on narrow screens.
function inFrame(x, limit) {
  const edge = limit * .72;
  if (Math.abs(x) <= edge) return x;
  return Math.sign(x) * (edge + (limit - edge) * Math.tanh((Math.abs(x) - edge) / (limit - edge)));
}
// A portrait and its walk scene load independently. Only the two renderers
// inside the same viewport can share a rig. The footer and sandbox stay local.
const portraits = new WeakMap();

export function registerPortrait(canvas, mesh, pose, setFlying, signal, handOver) {
  const viewport = canvas.closest(".academy-viewport[data-status]");
  if (!viewport) return;
  const dock = canvas.closest(".heyu-guide");
  const body = mesh.clone();
  body.renderOrder = 3;
  body.frustumCulled = false;
  const portrait = { canvas, dock, body, pose, setFlying, handOver };
  portraits.set(viewport, portrait);
  signal.addEventListener("abort", () => {
    body.removeFromParent();
    if (portraits.get(viewport) === portrait) {
      portraits.delete(viewport);
      delete dock.dataset.flight;
    }
  }, { once: true });
}

// Sample the remaining polyline by distance, not by waypoint count. Looking
// through a bend lets the owl bank before the student changes direction.
function ahead(position, route, metres) {
  let from = position;
  for (const to of route) {
    const length = distance(from, to);
    if (length > metres) {
      const t = metres / length;
      return [lerp(from[0], to[0], t), lerp(from[1], to[1], t)];
    }
    metres -= length;
    from = to;
  }
  return from;
}

export function guideTarget(motion, side, yaw) {
  const { position, route, destination } = motion;
  const [x, z] = ahead(position, route, 4.25);
  const [ax, az] = ahead(position, route, 3.15);
  const [bx, bz] = ahead(position, route, 5.35);
  const near = 1 - smootherstep(distance(position, destination.door), 1, 6);
  // Keep clear of the walking line and settle beside the door, outside the
  // facade even when the camera has turned to face the opposite direction.
  const offset = side * .88;
  let tx = (ax + 2 * x + bx) / 4;
  let tz = (az + 2 * z + bz) / 4;
  const sx = offset * Math.cos(yaw), sz = -offset * Math.sin(yaw);
  // Taper the lateral offset near lamp posts and the edge of a pond.
  for (const fraction of [1, .75, .5, .25]) {
    if (!canStand([tx + sx * fraction, tz + sz * fraction])) continue;
    tx += sx * fraction;
    tz += sz * fraction;
    break;
  }
  const [dx, dz] = destination.door;
  const { sin, cos } = destination;
  tx = lerp(tx, dx + 1.25 * sin + side * 1.52 * cos, near);
  tz = lerp(tz, dz + 1.25 * cos - side * 1.52 * sin, near);
  const push = Math.max(0, 1.18 - (tx - dx) * sin - (tz - dz) * cos);
  const ux = ax - position[0], uz = az - position[1];
  const vx = bx - ax, vz = bz - az;
  const advance = Math.max(.1, Math.hypot(ux, uz));
  const across = (ux * Math.cos(yaw) - uz * Math.sin(yaw)) / advance;
  const bend = (ux * vz - uz * vx) / (advance * Math.max(.5, Math.hypot(vx, vz)));
  return { x: tx + push * sin, z: tz + push * cos, near, across, bend };
}

export function createGuideFlight(canvas, scene, groundShadow) {
  const viewport = canvas.parentElement;
  const shade = groundShadow.clone();
  shade.material = groundShadow.material.clone();
  shade.visible = false;
  scene.add(shade);
  const centre = new Vector3();
  const target = new Vector3();
  const local = new Vector3();
  const inverse = new Quaternion();
  const screen = { x: 0, y: 0, radius: 0 };
  let guide, dock, side, lastX;
  let elapsed = 0, progress = 0, bank = 0, arrival = 0, beats = 0;
  let heading = 0, pitch = 0, lastY = 0;
  const pose = { activity: "fly" };

  function release() {
    if (!guide) return;
    guide.body.removeFromParent();
    guide.body.material.color.setScalar(1);
    guide.body.material.depthTest = true;
    guide.setFlying(false);
    delete guide.dock.dataset.flight;
    guide = null;
    shade.visible = false;
    elapsed = progress = bank = arrival = beats = 0;
    heading = pitch = lastY = 0;
  }

  function measure(width, height) {
    const rect = guide.canvas.getBoundingClientRect();
    const bounds = canvas.getBoundingClientRect();
    const x = rect.left + rect.width / 2 - bounds.left;
    const y = rect.top + rect.height / 2 - bounds.top;
    dock = { x, y, size: rect.height, width, height };
  }

  function draw(dt, motion, view, settings, camera, width, height, night = 0, passage) {
    const portrait = portraits.get(viewport);
    if (guide && guide !== portrait) release();
    if (!portrait || settings.reducedMotion || portrait.dock.dataset.open === "true") {
      release();
      return;
    }
    if (settings.open) {
      if (guide) guide.body.visible = shade.visible = false;
      return;
    }
    const destination = motion.destination;
    if (!guide) {
      if (!destination || motion.entering || !portrait.canvas.dataset.ready) return;
      guide = portrait;
      measure(width, height);
      lastX = dock.x;
      lastY = dock.y;
      const dx = destination.door[0] - motion.position[0];
      const dz = destination.door[1] - motion.position[1];
      side = dx * Math.cos(view.yaw) - dz * Math.sin(view.yaw) > .1 ? 1 : -1;
      guide.dock.dataset.flight = "true";
      guide.setFlying(true);
      scene.add(guide.body);
    }
    if (width !== dock.width || height !== dock.height) measure(width, height);
    progress = clamp(progress + (destination ? dt / .72 : -dt / .64), 0, 1);
    if (!progress && !destination) { release(); return; }
    const blend = smootherstep(progress, 0, 1);
    const { body } = guide;
    body.visible = true;
    let near = 0, across = 0, bend = 0;
    if (destination) {
      const lead = guideTarget(motion, side, view.yaw);
      near = lead.near;
      across = lead.across;
      bend = lead.bend;
      const sway = .21 * Math.sin(elapsed * 3.8) * (1 - near);
      target.set(lead.x + sway * Math.cos(view.yaw), 2.31 + near * .31, lead.z - sway * Math.sin(view.yaw));
      // Exponential following keeps a redirection continuous even at low FPS.
      centre.lerp(target, elapsed ? 1 - Math.exp(-10.5 * dt) : 1);
    }
    elapsed += dt;
    if (motion.entering && !passage) arrival = Math.min(1, arrival + dt / .22);
    else arrival = 0;
    const enter = smootherstep(arrival, 0, 1);
    const flapRate = 1.65 + .68 * (1 - blend) + .28 * Math.abs(bend) - .43 * near;
    beats += dt * flapRate;
    const phase = beats * 2 * Math.PI;
    // Camera-space takeoff leaves the exact centre of the portrait. Varying
    // depth as well as scale puts the mesh in the normal 3D depth buffer.
    local.copy(centre);
    local.y += .113 * Math.cos(phase - .74) + .065 * Math.sin(elapsed * 3.2) + enter * .4;
    local.applyMatrix4(camera.matrixWorldInverse);
    const focal = height * camera.projectionMatrix.elements[5] / 2;
    const depth = Math.max(.5, -local.z);
    const span = clamp(2.25 * focal / depth, Math.min(48, height * .115), Math.min(height * .14, width * .27));
    let size = lerp(dock.size, span, blend) * (1 - enter);
    const arc = Math.sin(blend * Math.PI);
    const projectedX = local.x * focal / depth;
    const x = inFrame(projectedX, Math.max(1, width / 2 - span * .56 - 10));
    // Keep above the student during a camera reversal or a tight corner.
    const clearance = 1 - smootherstep(Math.abs(x), span * .4, span);
    const projectedY = height / 2 - local.y * focal / depth;
    const y = Math.max(height * .17, projectedY - clearance * Math.max(0, projectedY - height * .485));
    screen.x = lerp(dock.x, width / 2 + x, blend);
    screen.y = lerp(dock.y, y, blend) - height * .115 * arc;
    // Drift clear of the opening while the student steps up, then lead
    // them in a shallow arc through the centre of the portal.
    const follow = passage?.align || 0;
    let d = lerp(3, depth, blend ** 3);
    if (follow) {
      const p = passage.progress;
      const cross = Math.sin(Math.PI * smootherstep(p, .45, .93));
      const lateral = Math.min(width * .309, height * (.211 - .104 * cross));
      screen.x = lerp(screen.x, width / 2 + side * lateral, follow);
      screen.y = lerp(screen.y, height * (.424 - .155 * cross + .011 * Math.sin(phase)), follow);
      size = lerp(size, Math.min(height * .124, width * .192) * (1 - .261 * cross), follow);
      d = lerp(d, 2, follow);
    }
    body.material.depthTest = follow < .97;
    screen.radius = size / 2;
    body.position.set((screen.x - width / 2) * d / focal, (height / 2 - screen.y) * d / focal, -d);
    body.position.applyMatrix4(camera.matrixWorld);
    body.scale.setScalar(size * d / (2 * focal));
    const drift = clamp((screen.x - lastX) / (Math.max(.01, dt) * width), -1, 1);
    const verticalDrift = clamp((screen.y - lastY) / (Math.max(.01, dt) * height), -1, 1);
    lastX = screen.x;
    lastY = screen.y;
    // Anticipate bends from the route tangent. The head looks back towards
    // the student while slowing down, even when the camera is stationary.
    const facing = lerp(across + bend * .65 + .85 * drift + .16 * Math.cos(elapsed * 3.8), -side * .8, near);
    heading += (clamp(facing, -1, 1) - heading) * (1 - Math.exp(-7 * dt));
    pitch += (clamp(-verticalDrift + .24 - near * .62, -.78, .84) - pitch) * (1 - Math.exp(-7 * dt));
    const bankTarget = clamp((bend * 1.6 + across * .42) * (1 - near) + drift * .54, -.88, .88);
    bank += (bankTarget - bank) * (1 - Math.exp(-8.5 * dt));
    body.quaternion.copy(camera.quaternion);
    body.rotateZ(-bank * .49 + .035 * Math.sin(phase * .5));
    body.rotateY(heading * .64);
    body.rotateX(-pitch * .32 + .069 * Math.sin(phase - .4));
    pose.beats = beats;
    pose.airborne = smootherstep(progress, .04, .56) * (1 - enter);
    const dusk = night * pose.airborne * (1 - smootherstep(passage?.progress || 0, .54, .98));
    body.material.color.setRGB(1 - dusk * .29, 1 - dusk * .21, 1 - dusk * .08);
    pose.flightBank = bank;
    pose.flightPitch = pitch;
    pose.flightYaw = heading;
    guide.pose(dt, pose, clamp(facing, -.95, .95), -.14 - .42 * near);
    shade.visible = blend > .8 && follow < .95;
    const shift = (x - projectedX) * depth / focal;
    shade.position.set(centre.x + shift * Math.cos(view.yaw), .065, centre.z - shift * Math.sin(view.yaw));
    shade.scale.set(1.14 - .09 * Math.cos(phase), .72, 1);
    shade.material.opacity = groundShadow.material.opacity * .73 * smootherstep(blend, .8, 1) * (1 - enter) * (1 - follow);
    return screen;
  }
  function flyInside(indoor, camera, outerCamera) {
    if (!guide || !guide.body.visible) return;
    const { body } = guide;
    body.position.applyMatrix4(outerCamera.matrixWorldInverse).applyMatrix4(camera.matrixWorld);
    body.quaternion.premultiply(inverse.copy(outerCamera.quaternion).invert()).premultiply(camera.quaternion);
    indoor.add(body);
  }

  function returnOutside() {
    if (guide && guide.body.parent !== scene) scene.add(guide.body);
  }

  function handOver(indoor, renderer) {
    if (!guide) return;
    const carried = guide.handOver(indoor, renderer);
    const { mesh } = carried.actor;
    mesh.position.copy(guide.body.position);
    mesh.quaternion.copy(guide.body.quaternion);
    mesh.scale.copy(guide.body.scale);
    mesh.visible = true;
    mesh.material.color.setScalar(1);
    guide.body.removeFromParent();
    guide = null;
    return { ...carried, beats, bank, pitch, heading, size: screen.radius * 2,
      u: screen.x / dock.width, v: screen.y / dock.height };
  }
  return { draw, release, flyInside, returnOutside, handOver };
}
