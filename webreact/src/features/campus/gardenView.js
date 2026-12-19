import * as THREE from "three";
import { ACADEMY, CENTER } from "./academyMap.js";
import { getCampusClock } from "./campusClock.js";
import { buildGarden } from "./gardenScene.js";

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

function circle(inner, outer, color, opacity = 1) {
  const mesh = new THREE.Mesh(
    new THREE.RingGeometry(inner, outer, 48),
    new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = .045;
  return mesh;
}

export async function createGardenView(canvas, hud, signal) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  signal.addEventListener("abort", () => renderer.dispose(), { once: true });
  const garden = await buildGarden();
  if (signal.aborted) {
    garden.dispose();
    return;
  }
  const { scene, student, buildings, sun, night, clock, mixer, actions } = garden;
  const camera = new THREE.PerspectiveCamera(54, 1, .15, 130);
  const ray = new THREE.Raycaster();
  const point = new THREE.Vector3();
  const lastSunPos = new THREE.Vector3(Infinity, Infinity, Infinity);
  const signs = [...hud.querySelectorAll(".academy-label")];
  const ring = circle(.62, .677, 0xffe291);
  const shadow = circle(0, .58, 0x153530, .28);
  const goal = circle(.55, .66, 0xffed8c);
  const path = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineDashedMaterial({
    color: 0xfff5a9, dashSize: .38, gapSize: .23, depthTest: false, transparent: true, opacity: .95,
  }));
  path.frustumCulled = false;
  path.renderOrder = 2;
  scene.add(ring, shadow, goal, path);

  let width;
  let height;
  let action = actions.idle;
  let lastProgress = -1;
  let density = Math.min(window.devicePixelRatio || 1, 1.5);
  let slowFrames = 0;
  let rendered = 0;

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    renderer.setPixelRatio(density);
    renderer.setSize(Math.max(1, width), Math.max(1, height), false);
    camera.aspect = width / Math.max(height, 1);
    camera.updateProjectionMatrix();
  }
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  signal.addEventListener("abort", () => {
    observer.disconnect();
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

  function projectSigns(selected) {
    const used = [];
    for (let i = 0; i < signs.length; i++) {
      const p = ACADEMY[i];
      const sign = signs[i];
      point.set(p.door[0], 3.6, p.door[1]).project(camera);
      const x = Math.round((point.x + 1) * width * .5);
      const y = Math.round((1 - point.y) * height * .5);
      const margin = width < 700 ? 48 : 62;
      const blocked = point.z > 1 || point.z < -1 || !buildings[i].visible ||
        x < margin || x > width - margin || y < 90 || y > height - (width < 900 && height > 540 ? 175 : 85) ||
        (y < 160 && x < (width < 700 ? 170 : 228)) ||
        (y < (width < 900 ? 222 : 300) && x > width - (width < 900 ? 160 : 246)) ||
        used.some(([a, b]) => Math.abs(a - x) < margin * 2 && Math.abs(b - y) < 48);
      sign.hidden = blocked;
      if (blocked) continue;
      used.push([x, y]);
      sign.style.transform = `translate3d(${x}px,${y}px,0) translate(-50%,-50%)`;
      sign.classList.toggle("is-target", selected === p);
    }
  }

  function draw(dt, motion, movement, view, settings) {
    const progress = getCampusClock().progress;
    if (Math.abs(progress - lastProgress) > .0002) {
      lastProgress = progress;
      garden.setLight(progress);
    }
    if (!settings.reducedMotion) clock.value += dt;
    garden.updateAmbient(clock.value, settings.reducedMotion);

    const [x, z] = motion.position;
    const next = movement.running ? actions.run : movement.moving ? actions.walk : actions.idle;
    if (action !== next) {
      action.fadeOut(.12);
      action = next.reset().fadeIn(.12).play();
    }
    if (movement.moving || !settings.reducedMotion) mixer.update(dt);
    const turn = motion.direction - student.rotation.y;
    student.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-24 * dt));
    student.position.set(x, .055, z);
    ring.position.set(x, .07, z);

    // Align the student's grounded shadow ellipse opposite the current sun direction.
    const sunDx = sun.position.x - CENTER[0];
    const sunDz = sun.position.z - CENTER[1];
    const horiz = Math.hypot(sunDx, sunDz) || 1;
    const stretch = Math.min(1.88, 1 + .48 / Math.max(.26, sun.position.y / horiz));
    const offset = (stretch - 1) * .34;
    shadow.position.set(x - sunDx / horiz * offset, .057, z - sunDz / horiz * offset);
    shadow.rotation.z = Math.atan2(sunDx, sunDz);
    shadow.scale.set(.92, stretch, 1);
    shadow.material.opacity = .29 * (.52 + .48 * (1 - night.value));

    student.visible = !motion.entering;
    ring.visible = shadow.visible = student.visible;

    const { yaw, zoom, pitch } = view;
    const range = (width < 650 ? 18.2 : 20.8) * zoom;
    const distance = Math.cos(pitch) * range;
    camera.position.set(x + Math.sin(yaw) * distance, Math.sin(pitch) * range, z + Math.cos(yaw) * distance);
    camera.rotation.order = "YXZ";
    camera.rotation.set(-pitch + (height < 520 ? .114 : width < 650 ? .102 : .202), yaw, 0);
    camera.updateMatrixWorld();

    // Cut away a foreground building only while it is between camera and student.
    let anyCutaway = false;
    for (const model of buildings) {
      const dx = model.position.x - x;
      const dz = model.position.z - z;
      const along = dx * Math.sin(yaw) + dz * Math.cos(yaw);
      const side = dx * Math.cos(yaw) - dz * Math.sin(yaw);
      const p = model.userData.place;
      const visible = !(along > 0 && along < distance + 4 && Math.abs(side) < Math.min(p.halfWidth, 6.5));
      model.visible = visible;
      if (!visible) anyCutaway = true;
    }

    // Re-bake the directional shadow map only when the sun actually moves.
    if (!anyCutaway && sun.position.distanceToSquared(lastSunPos) > .25) {
      renderer.shadowMap.needsUpdate = true;
      lastSunPos.copy(sun.position);
    }

    path.visible = goal.visible = motion.route.length > 0;
    if (path.visible) {
      const end = motion.route.at(-1);
      goal.position.set(end[0], .085, end[1]);
      goal.scale.setScalar(.93 + .13 * Math.cos(clock.value * 6));
      const positions = [motion.position, ...motion.route].map(([a, b]) => new THREE.Vector3(a, .08, b));
      if (path.geometry.attributes.position?.count !== positions.length) {
        path.geometry.dispose();
        path.geometry = new THREE.BufferGeometry();
      }
      path.geometry.setFromPoints(positions);
      path.computeLineDistances();
    }
    projectSigns(motion.destination);
    renderer.render(scene, camera);
    // Reduce fill cost on low-end GPUs without changing movement or hit testing.
    if (++rendered > 4 && dt > .11 && ++slowFrames === 10 && density > .8) {
      density = .8;
      resize();
    }
  }
  return { pick, draw };
}
