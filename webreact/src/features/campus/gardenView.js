import * as THREE from "three";
import { ACADEMY, CENTER } from "./academyMap.js";
import { getCampusClock } from "./campusClock.js";
import { buildGarden } from "./gardenScene.js";
import { createFrameMonitor, gardenDensity } from "./gardenQuality.js";
import { createGuideFlight } from "./heyuFlight.js";
import { teachingHallImage } from "./teachingHall.js";

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const INITIAL_ROUTE_CAPACITY = 128;
const GATE_EYE = 2.32;

// The stone arch is open. Put the hall just inside its back edge so that
// the existing pillars and arch occlude it as the camera travels through.
function teachingHall(scene) {
  const gate = ACADEMY.find(place => place.id === "teaching");
  const size = new THREE.Vector2();
  const width = 4.26;
  const height = GATE_EYE * 2;
  let image;
  let hall;
  return (camera, motion, progress) => {
    if (!image && (progress || motion.destination?.route === gate.route)) image = teachingHallImage();
    if (!hall && progress && image.complete && image.naturalWidth) {
      const map = new THREE.Texture(image);
      map.colorSpace = THREE.SRGBColorSpace;
      map.needsUpdate = true;
      hall = new THREE.Mesh(new THREE.PlaneGeometry(width, height),
        new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false, fog: false }));
      hall.position.set(gate.x, GATE_EYE, gate.z - .72);
      scene.add(hall);
    }
    if (!hall) return;
    const { map } = hall.material;
    hall.visible = progress > .46;
    if (!hall.visible) return;
    hall.material.opacity = THREE.MathUtils.smoothstep(progress, .46, .68);
    // Match the next page's centered background-size: cover at the threshold,
    // including when the viewport is narrower than the arch.
    camera.getViewSize(camera.position.z - hall.position.z, size);
    const ratio = image.naturalWidth / image.naturalHeight;
    const span = Math.max(size.y, size.x / ratio);
    map.repeat.set(width / (span * ratio), height / span);
    map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2);
  };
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
  signal.addEventListener("abort", () => renderer.dispose(), { once: true });
  const garden = await buildGarden(signal);
  if (signal.aborted) {
    garden.dispose();
    return;
  }
  const { scene, student, buildings, sun, night, clock, mixer, actions } = garden;
  const drawHall = teachingHall(scene);
  const camera = new THREE.PerspectiveCamera(54, 1, .15, 130);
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
    const ratio = gardenDensity(quality, w, h, window.devicePixelRatio, constrained);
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
    const limited = monitor(frameTime);
    if (quality !== settings.quality || limited !== constrained) {
      quality = settings.quality;
      constrained = limited;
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
    const approach = settings.reducedMotion ? 0 : motion.entranceProgress;
    const gate = motion.enteringWorld && !settings.reducedMotion ? motion.entering : null;
    const next = gate || movement.running ? actions.run : movement.moving ? actions.walk : actions.idle;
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
    const turn = (gate ? gate.angle + Math.PI : motion.direction) - student.rotation.y;
    const yawStep = Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-24 * dt));
    student.rotation.y += yawStep;
    student.position.set(x, .055, z);
    // Keep the last stride going behind the arch without moving the actual
    // player outside the walkable area if the trip is cancelled.
    if (gate) {
      student.position.x -= gate.sin * approach * 9;
      student.position.z -= gate.cos * approach * 9;
    }
    ring.position.set(x, .07, z);

    // Align the student's soft grounded shadow ellipse opposite the current sun direction.
    const sunDx = sun.position.x - CENTER[0];
    const sunDz = sun.position.z - CENTER[1];
    const horiz = Math.hypot(sunDx, sunDz) || 1;
    const stretch = Math.min(1.88, 1 + .48 / Math.max(.26, sun.position.y / horiz));
    const offset = (stretch - 1) * .34;
    shadow.position.set(student.position.x - sunDx / horiz * offset, .057, student.position.z - sunDz / horiz * offset);
    shadow.rotation.z = Math.atan2(sunDx, sunDz);
    shadow.scale.set(.92, stretch, 1);
    shadow.material.opacity = .40 * (.52 + .48 * (1 - night.value));

    const showStudent = gate ? approach < .7 : !motion.entering;
    if (student.visible !== showStudent) needsRedraw = true;
    student.visible = shadow.visible = showStudent;
    ring.visible = !motion.entering;

    const { zoom, pitch } = view;
    const range = (width < 650 ? 18.2 : 20.8) * zoom * (gate ? 1 : 1 - .3 * approach ** 2);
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
      tilt *= 1 - align;
      focusX = THREE.MathUtils.lerp(x, gate.x, align);
      focusZ = THREE.MathUtils.lerp(z, gate.z, align);
      const rise = elevation - GATE_EYE;
      const angle = Math.atan2(rise, distance) * (1 - align);
      const radius = THREE.MathUtils.lerp(Math.hypot(rise, distance), 18, align)
        * (1 - THREE.MathUtils.smoothstep(approach, 0, 1)) ** 1.15;
      distance = Math.cos(angle) * radius;
      elevation = GATE_EYE + Math.sin(angle) * radius;
    }
    const sinYaw = Math.sin(yaw);
    const cosYaw = Math.cos(yaw);
    camera.position.set(focusX + sinYaw * distance, elevation, focusZ + cosYaw * distance);
    camera.rotation.order = "YXZ";
    camera.rotation.set(tilt, yaw, 0);
    camera.updateMatrixWorld();
    drawHall(camera, motion, gate ? approach : 0);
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
      const visible = (gate && p.id === gate.id) ||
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
    const guide = flight.draw(dt, motion, view, settings, camera, width, height, night.value);
    projectSigns(motion.destination, guide);
    renderer.render(scene, camera);
    drawnRoute = motion.route;
    // An updated shadow pass can defer the new instance order by one draw.
    needsRedraw = viewChanged;
  }
  return { pick, draw };
}
