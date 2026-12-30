import * as THREE from "three";
import { ACADEMY, CENTER } from "./academyMap.js";
import { getCampusClock } from "./campusClock.js";
import { FACADES } from "./architecture.js";
import { createPassage, passagePose } from "./gardenPassage.js";
import { buildGarden } from "./gardenScene.js";
import { createFrameMonitor, gardenDensity } from "./gardenQuality.js";
import { createGuideFlight } from "./heyuFlight.js";
import { rememberTeachingHall, TEACHING_VIEW } from "./teachingHall.js";

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const INITIAL_ROUTE_CAPACITY = 128;

// Follow the treads in the authored models even when approaching by hand.
function floorHeight(x, z) {
  for (const p of ACADEMY) {
    const facade = FACADES[p.id === "teaching" ? "court" : p.id];
    const u = (x - p.x) * p.cos - (z - p.z) * p.sin;
    if (Math.abs(u) > facade.half) continue;
    const d = (x - p.x) * p.sin + (z - p.z) * p.cos - facade.depth;
    if (d > 1.5 || d < -1) continue;
    let height = 0;
    for (const [edge, step] of facade.steps) {
      height += step * (1 - THREE.MathUtils.smoothstep(d, edge - .09, edge + .09));
    }
    return height;
  }
  return 0;
}

function circle(inner, outer, color, opacity = 1) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 48),
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .045;
  return mesh;
}

// Soft radial-gradient grounded shadow under the student so it matches PCF shadows.
function createStudentShadow() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, "rgba(15, 42, 38, 0.92)");
  g.addColorStop(0.55, "rgba(18, 48, 44, 0.48)");
  g.addColorStop(1, "rgba(18, 48, 44, 0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.MeshBasicMaterial({ map, transparent: true, opacity: .38, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .057;
  return mesh;
}

export async function createGardenView(canvas, hud, signal, quality) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  let passage;
  signal.addEventListener("abort", () => {
    if (passage?.transferred) return;
    renderer.dispose();
    // A StrictMode re-mount may still reuse the attached canvas.
    if (!canvas.isConnected) renderer.forceContextLoss();
  }, { once: true });
  const garden = await buildGarden(signal);
  if (signal.aborted) {
    garden.dispose();
    return;
  }
  passage = createPassage(renderer, garden);
  const { scene, student, buildings, sun, night, clock, mixer, actions } = garden;
  const camera = new THREE.PerspectiveCamera(TEACHING_VIEW.fov, 1, .15, 130);
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const lastSunPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const signs = [...hud.querySelectorAll(".academy-label")];
  const signState = signs.map(() => ({ blocked: null, x: NaN, y: NaN, target: null }));

  const ring = circle(.62, .677, 0xffe291);
  const shadow = createStudentShadow();
  const flight = createGuideFlight(canvas, scene, shadow);
  const goal = circle(.55, .66, 0xffed8c);

  // Pre-allocated reusable route geometry (no per-frame Vector3 or BufferGeometry churn).
  let routeCapacity = INITIAL_ROUTE_CAPACITY;
  let routePositions = new Float32Array(routeCapacity * 3);
  let routeDistances = new Float32Array(routeCapacity);
  const routeGeometry = new THREE.BufferGeometry();
  routeGeometry.setAttribute("position", new THREE.BufferAttribute(routePositions, 3));
  routeGeometry.setAttribute("lineDistance", new THREE.BufferAttribute(routeDistances, 1));
  const path = new THREE.Line(routeGeometry, new THREE.LineDashedMaterial({
    color: 0xfff5a9, dashSize: .38, gapSize: .23, depthTest: false, transparent: true, opacity: .95,
  }));
  path.frustumCulled = false;
  path.renderOrder = 2;
  scene.add(ring, shadow, goal, path);

  let width;
  let height;
  let action = actions.idle;
  let frozen = false;
  let lastProgress = -1;
  let lastShadow = -Infinity;
  const monitor = createFrameMonitor();
  let density;
  let constrained = false;
  let needsRedraw = true;
  let drawnRoute;

  function resize() {
    const w = Math.max(1, canvas.clientWidth);
    const h = Math.max(1, canvas.clientHeight);
    const ratio = gardenDensity(quality, w, h, window.devicePixelRatio);
    if (w === width && h === height && ratio === density) return;
    width = w;
    height = h;
    density = ratio;
    needsRedraw = true;
    renderer.setDrawingBufferSize(width, height, density);
    garden.setPixelRatio(density);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
    for (const s of signState) { s.blocked = null; s.x = NaN; s.y = NaN; }
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener("abort", () => {
    observer.disconnect();
    flight.release();
    passage.close();
    garden.dispose();
  }, { once: true });

  function pick(cx, cy) {
    const bounds = canvas.getBoundingClientRect();
    ray.setFromCamera({ x: 2 * (cx - bounds.left) / width - 1, y: 1 - 2 * (cy - bounds.top) / height }, camera);
    // A ray through the empty arch would otherwise strike the courtyard behind it.
    const gate = ACADEMY[0];
    if (buildings[0].visible && ray.ray.direction.z < 0) {
      const t = (gate.z - ray.ray.origin.z) / ray.ray.direction.z;
      ray.ray.at(t, point);
      if (t > 0 && Math.abs(point.x) < 1.95 && point.y >= 0 && point.y < 4) {
        return { point: gate.door, place: gate };
      }
    }
    const hit = ray.intersectObjects(buildings.filter(model => model.visible), true)[0];
    if (hit) {
      let node = hit.object;
      while (node && !node.userData.place) node = node.parent;
      if (node) return { point: node.userData.place.door, place: node.userData.place };
    }
    if (!ray.ray.intersectPlane(floor, point)) return;
    return { point: [point.x, point.z] };
  }

  function projectSigns(selected, guide) {
    const used = [];
    const margin = width < 700 ? 48 : 62;
    const bottomLimit = height - (width < 900 && height > 540 ? 175 : 85);
    const leftGuard = width < 700 ? 170 : 228;
    const rightGuardY = width < 900 ? 222 : 300;
    const rightGuardX = width - (width < 900 ? 160 : 246);

    for (let i = 0; i < signs.length; i++) {
      const p = ACADEMY[i];
      const sign = signs[i];
      const prev = signState[i];
      point.set(p.door[0], 3.6, p.door[1]).project(camera);
      const x = Math.round((point.x + 1) * width * .5);
      let y = Math.round((1 - point.y) * height * .5);
      if (guide && selected?.id === p.id) {
        const overlap = Math.abs(guide.x - x);
        const lift = 1 - THREE.MathUtils.smoothstep(overlap, 48, 68 + guide.radius);
        y -= Math.round(lift * Math.max(0, y + 34 + guide.radius - guide.y));
      }
      const blocked = point.z > 1 || point.z < -1 || !buildings[i].visible ||
        x < margin || x > width - margin || y < 90 || y > bottomLimit ||
        (y < 160 && x < leftGuard) ||
        (y < rightGuardY && x > rightGuardX) ||
        used.some(([a, b]) => Math.abs(a - x) < margin * 2 && Math.abs(b - y) < 48);

      if (prev.blocked !== blocked) {
        sign.hidden = blocked;
        prev.blocked = blocked;
      }
      if (blocked) continue;
      used.push([x, y]);
      if (prev.x !== x || prev.y !== y) {
        sign.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
        prev.x = x;
        prev.y = y;
      }
      const isTarget = selected?.id === p.id;
      if (prev.target !== isTarget) {
        sign.classList.toggle("is-target", isTarget);
        prev.target = isTarget;
      }
    }
  }

  function updateRouteLine(origin, route) {
    const count = 1 + route.length;
    if (count > routeCapacity) {
      routeCapacity = Math.max(count, routeCapacity * 2);
      routePositions = new Float32Array(routeCapacity * 3);
      routeDistances = new Float32Array(routeCapacity);
      routeGeometry.setAttribute("position", new THREE.BufferAttribute(routePositions, 3));
      routeGeometry.setAttribute("lineDistance", new THREE.BufferAttribute(routeDistances, 1));
    }
    let px = origin[0];
    let pz = origin[1];
    let dist = 0;
    routePositions[0] = px;
    routePositions[1] = .08;
    routePositions[2] = pz;
    routeDistances[0] = 0;
    for (let i = 0; i < route.length; i++) {
      const [ax, az] = route[i];
      const idx = (i + 1) * 3;
      routePositions[idx] = ax;
      routePositions[idx + 1] = .08;
      routePositions[idx + 2] = az;
      dist += Math.hypot(ax - px, az - pz);
      routeDistances[i + 1] = dist;
      px = ax;
      pz = az;
    }
    routeGeometry.setDrawRange(0, count);
    routeGeometry.attributes.position.needsUpdate = true;
    routeGeometry.attributes.lineDistance.needsUpdate = true;
  }

  function draw(dt, motion, movement, view, settings, frameTime) {
    // Under load, space out shadow refreshes without resizing the image.
    constrained = monitor(frameTime);
    if (quality !== settings.quality) {
      quality = settings.quality;
      resize();
    }
    const progress = getCampusClock().progress;
    if (Math.abs(progress - lastProgress) > .0002) {
      lastProgress = progress;
      needsRedraw = true;
      renderer.toneMappingExposure = garden.setLight(progress);
    }
    if (!settings.reducedMotion) clock.value += dt;

    const [x, z] = motion.position;
    const skip = settings.reducedMotion && !movement.arrived;
    const approach = skip ? 0 : motion.entranceProgress;
    const gate = motion.enteringWorld && !skip ? motion.entering : null;
    const doorway = motion.entering && !skip && passage.place === motion.entering ? motion.entering : null;
    const pose = doorway ? passagePose(doorway, approach) : null;
    const facing = gate || doorway;
    const stride = gate || (pose && (pose.progress < .31 || pose.progress > .492));
    const next = movement.running || (pose && pose.through < .96) ? actions.run : stride || movement.moving ? actions.walk : actions.idle;
    const freeze = settings.reducedMotion && !movement.moving;
    if (freeze && !frozen) {
      needsRedraw = true;
      // Apply the resting pose once before pausing the mixer. Otherwise the
      // student starts in a T-pose or stops halfway through a stride.
      mixer.stopAllAction();
      action = actions.idle.reset().play();
      mixer.update(0);
    } else if (action !== next) {
      action.fadeOut(.12);
      action = next.reset().fadeIn(.12).play();
    }
    frozen = freeze;
    if (!freeze) mixer.update(dt);
    const turn = (facing ? facing.angle + Math.PI : motion.direction) - student.rotation.y;
    const yawStep = Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-24 * dt));
    student.rotation.y += yawStep;
    student.position.set(x, .055, z);
    // Continue the stride visually while keeping a cancelled trip on walkable ground.
    if (gate) {
      student.position.x = THREE.MathUtils.lerp(x, gate.x - gate.sin * 1.3, approach);
      student.position.z = THREE.MathUtils.lerp(z, gate.z - gate.cos * 1.3, approach);
    }
    if (pose) {
      const d = pose.depth + pose.stride;
      student.position.x = THREE.MathUtils.lerp(x, doorway.x + doorway.sin * d, pose.align);
      student.position.z = THREE.MathUtils.lerp(z, doorway.z + doorway.cos * d, pose.align);
    }
    const base = floorHeight(student.position.x, student.position.z);
    student.position.y += base;
    ring.position.set(x, base + .07, z);

    // Align the student's soft grounded shadow ellipse opposite the current sun direction.
    const sunDx = sun.position.x - CENTER[0];
    const sunDz = sun.position.z - CENTER[1];
    const horiz = Math.hypot(sunDx, sunDz) || 1;
    const stretch = Math.min(1.88, 1 + .48 / Math.max(.26, sun.position.y / horiz));
    const offset = (stretch - 1) * .34;
    shadow.position.set(student.position.x - sunDx / horiz * offset, base + .057, student.position.z - sunDz / horiz * offset);
    shadow.rotation.z = Math.atan2(sunDx, sunDz);
    shadow.scale.set(.92, stretch, 1);
    shadow.material.opacity = .40 * (.52 + .48 * (1 - night.value));

    const showStudent = !motion.entering || Boolean(gate) || Boolean(pose && !pose.entered);
    if (student.visible !== showStudent) needsRedraw = true;
    student.visible = shadow.visible = showStudent;
    ring.visible = !motion.entering;

    const { zoom, pitch } = view;
    const range = (width < 650 ? 18.2 : 20.8) * zoom * (facing ? 1 : 1 - .3 * approach ** 2);
    let distance = Math.cos(pitch) * range;
    let elevation = Math.sin(pitch) * range;
    let tilt = -pitch + (height < 520 ? .114 : width < 650 ? .102 : .202);
    let yaw = view.yaw, focusX = x, focusZ = z;
    if (gate) {
      // Orbit the opening as we descend, keeping it in frame even from the
      // overhead view. Finish on the centreline regardless of walking angle.
      const align = THREE.MathUtils.smootherstep(approach, 0, .55);
      const heading = gate.angle - yaw;
      yaw += align * Math.atan2(Math.sin(heading), Math.cos(heading));
      // Clear the student's head, then ease down to eye level inside the gate.
      const lift = .56 * align * (1 - THREE.MathUtils.smoothstep(approach, .72, 1));
      tilt = THREE.MathUtils.lerp(tilt, TEACHING_VIEW.tilt, align) - lift / 16;
      focusX = THREE.MathUtils.lerp(x, gate.x - gate.sin * TEACHING_VIEW.depth, align);
      focusZ = THREE.MathUtils.lerp(z, gate.z - gate.cos * TEACHING_VIEW.depth, align);
      const rise = elevation - TEACHING_VIEW.eye;
      const angle = Math.atan2(rise, distance) * (1 - align);
      const radius = THREE.MathUtils.lerp(Math.hypot(rise, distance), 18, align)
        * (1 - THREE.MathUtils.smoothstep(approach, 0, 1)) ** 1.15;
      distance = Math.cos(angle) * radius;
      elevation = TEACHING_VIEW.eye + Math.sin(angle) * radius + lift;
    }
    if (pose) {
      const { align, depth } = pose;
      const eye = pose.eye + pose.sill;
      const heading = doorway.angle - yaw;
      yaw += align * Math.atan2(Math.sin(heading), Math.cos(heading));
      focusX = THREE.MathUtils.lerp(x, doorway.x + doorway.sin * depth, align);
      focusZ = THREE.MathUtils.lerp(z, doorway.z + doorway.cos * depth, align);
      const angle = Math.atan2(elevation - eye, distance) * (1 - align);
      const radius = THREE.MathUtils.lerp(Math.hypot(elevation - eye, distance), pose.distance, align);
      distance = Math.cos(angle) * radius;
      elevation = eye + Math.sin(angle) * radius;
      tilt = THREE.MathUtils.lerp(tilt, pose.tilt, align);
    }
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    camera.position.set(focusX + sinYaw * distance, elevation, focusZ + cosYaw * distance);
    camera.rotation.order = "YXZ";
    camera.rotation.set(tilt, yaw, 0);
    camera.updateMatrixWorld();
    const viewChanged = garden.updateAmbient(clock.value, settings.reducedMotion, motion.position, camera);

    // The route is replaced on start/cancel, and moving along it also moves
    // the camera. Ignore sub-pixel easing tails, including turns towards zero.
    if (freeze && !needsRedraw && !viewChanged && Math.abs(yawStep) < 1e-7 &&
        drawnRoute === motion.route) return;

    // Cut away a foreground building only while it is between camera and student.
    let anyCutaway = false;
    for (const model of buildings) {
      const dx = model.position.x - x;
      const dz = model.position.z - z;
      const along = dx * sinYaw + dz * cosYaw;
      const side = dx * cosYaw - dz * sinYaw;
      const p = model.userData.place;
      const visible = (facing && p.id === facing.id && (gate || pose.align >= .8)) ||
        !(along > 0 && along < distance + 4 && Math.abs(side) < Math.min(p.halfWidth, 6.5));
      model.visible = visible;
      if (!visible) anyCutaway = true;
    }

    // Keep dappled shadows moving without re-rendering the entire campus
    // shadow map on every frame. A camera cutaway must not remove its shadow.
    const shadowRate = constrained || quality === "light" ? 5 : quality === "ultra" ? 20 : 12;
    const breeze = !settings.reducedMotion && clock.value - lastShadow >= 1 / shadowRate;
    if (!anyCutaway && (breeze || sun.position.distanceToSquared(lastSunPos) > .25)) {
      renderer.shadowMap.needsUpdate = true;
      lastSunPos.copy(sun.position);
      lastShadow = clock.value;
    }

    path.visible = goal.visible = motion.route.length > 0;
    if (path.visible) {
      const end = motion.route.at(-1);
      goal.position.set(end[0], .085, end[1]);
      goal.scale.setScalar(.93 + .13 * Math.cos(clock.value * 6));
      updateRouteLine(motion.position, motion.route);
    }
    const guide = flight.draw(dt, motion, view, settings, camera, width, height, night.value, pose);
    projectSigns(motion.destination, guide);
    if (!passage.render(pose, dt, progress, camera, flight)) renderer.render(scene, camera);
    if (gate && movement.arrived) rememberTeachingHall(canvas);
    drawnRoute = motion.route;
    // An updated shadow pass can defer the new instance order by one draw.
    needsRedraw = viewChanged;
  }
  return { pick, draw, prepare: passage.prepare };
}
