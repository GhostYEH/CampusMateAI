import * as THREE from "three";
import { createStudent, loadModels, STUDENT_MODELS } from "../campusAssets.js";
import { gardenDensity, preferredQuality } from "../gardenQuality.js";
import { ROOMS } from "./rooms.js";
import { buildInterior } from "./architecture.js";
import { addStations } from "./exhibits.js";
import { furniture } from "./furniture.js";
import { roomKit, softLight } from "./roomKit.js";
import { roomMotion, STOPS, clamp } from "./roomMotion.js";

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const directions = ["KeyA", "KeyD", "KeyW", "KeyS", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

function disposeTree(root) {
  const resources = new Set();
  root.traverse(node => {
    if (node.isInstancedMesh) resources.add(node);
    if (node.skeleton) resources.add(node.skeleton);
    if (node.shadow) resources.add(node.shadow);
    if (node.geometry) resources.add(node.geometry);
    for (const material of [node.material].flat()) {
      if (!material) continue;
      resources.add(material);
      for (const v of Object.values(material)) if (v?.isTexture) resources.add(v);
    }
  });
  for (const resource of resources) resource.dispose();
  root.removeFromParent();
}

function makeRing(radius, color) {
  const ring = new THREE.Mesh(new THREE.RingGeometry(radius - .029, radius, 50),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .85, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2;
  return ring;
}

// One renderer, avatar and camera for the lifetime of a visit. Replacing
// a room only replaces its scenery, including during browser back/forward.
export async function createRoomView(canvas, labels, signal, events) {
  const models = await loadModels(STUDENT_MODELS, signal);
  signal.throwIfAborted();
  const quality = preferredQuality();
  const light = quality === "light";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !light, powerPreference: "low-power" });
  renderer.shadowMap.enabled = !light;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#213f43");
  const camera = new THREE.PerspectiveCamera(40, 1, .1, 62);
  const ray = new THREE.Raycaster();
  const screen = new THREE.Vector2();
  const point = new THREE.Vector3();
  const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const { student, mixer, actions } = createStudent(models, paint);
  student.scale.multiplyScalar(.76);
  student.rotation.y = -.36;
  student.traverse(node => {
    if (!node.isMesh) return;
    node.castShadow = false;
    node.receiveShadow = true;
  });
  const shadow = softLight("#29150b", 1.78, .62);
  shadow.rotation.x = -Math.PI / 2;
  const marker = makeRing(.54, "#fff1ab");
  const cursor = makeRing(.23, "#fffbd0");
  const keys = new Set();
  scene.add(student, shadow, marker, cursor);
  let interior, roomId, stations, daylight, animate, motion, phase;
  let current = actions.idle;
  let reduced = false, visible = true, enabled = true, failed = false;
  const hasOverlay = () => document.body.classList.contains("study-summer-body-lock") ||
    Boolean(document.querySelector("body > :is(.modal-backdrop, .study-summer-breakdown-backdrop, .study-summer-immersive)"));
  let covered = hasOverlay();
  let frame = 0, elapsed = 0, last = 0, near = -1;
  let width = 0, height = 0, yaw = 0, pointer = 0;
  let down;

  function schedule() {
    if (frame || !enabled || !visible || covered || document.hidden || failed || signal.aborted || !interior || !width) return;
    frame = requestAnimationFrame(tick);
  }

  function reset() {
    keys.clear();
    pointer = 0;
    down = null;
    motion?.stop();
    schedule();
  }

  function setState(state) {
    enabled = state.enabled;
    reduced = state.reduced;
    if (state.id !== roomId) {
      reset();
      if (interior) disposeTree(interior);
      roomId = state.id;
      elapsed = 0;
      yaw = 0;
      near = -1;
      motion = roomMotion();
      interior = new THREE.Group();
      scene.add(interior);
      const kit = roomKit(interior);
      const furnishings = furniture(kit);
      daylight = buildInterior(interior, kit, furnishings, ROOMS[roomId]);
      stations = addStations(interior, kit, furnishings, ROOMS[roomId]);
      animate = kit.assemble();
      renderer.shadowMap.needsUpdate = true;
      phase = undefined;
      last = 0;
    }
    if (phase !== state.phase) {
      phase = state.phase;
      daylight(phase);
    }
    if (!enabled) reset();
    schedule();
  }

  function resize() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    renderer.setPixelRatio(gardenDensity(quality, width, height, window.devicePixelRatio, width < 480));
    renderer.setSize(width, height, false);
    schedule();
  }

  function choose(index) {
    if (reduced || !enabled || near === index || motion.station === index) {
      motion.stop();
      events.activate(index);
      return;
    }
    motion.go(STOPS[index], index);
    schedule();
  }

  function aim(event) {
    if (!down || event.pointerId !== down.id) return;
    const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (distance > 7) return;
    const rect = canvas.getBoundingClientRect();
    screen.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    // Hit zones follow the same camera projection as the HTML nameplates.
    const hit = stations.findIndex(([x, h, z]) => {
      point.set(x, h * .49, z).project(camera);
      return Math.abs(point.x - screen.x) * width < (x === 0 ? 3.7 : 2.04) * pixelsPerMetre()
        && Math.abs(point.y - screen.y) * height < h * pixelsPerMetre();
    });
    if (hit !== -1) return choose(hit);
    ray.setFromCamera(screen, camera);
    if (!ray.ray.intersectPlane(floor, point)) return;
    motion.go([point.x, point.z]);
    schedule();
  }

  function keyDown(event) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (directions.includes(event.code)) {
      event.preventDefault();
      keys.add(event.code);
      schedule();
    } else if (!event.repeat && (event.code === "KeyE" || event.code === "Enter") && near !== -1) {
      event.preventDefault();
      choose(near);
    } else if (event.code === "Escape" && motion.target) {
      event.stopPropagation();
      reset();
    }
  }

  const span = () => Math.max(8.65, 11.35 / camera.aspect);
  const pixelsPerMetre = () => height / span();
  function frameRoom(delta) {
    const entry = reduced ? 0 : (1 - Math.min(1, elapsed / .83)) ** 3;
    const [x, z] = motion.position;
    const target = reduced ? 0 : pointer * .076 + x * .024;
    yaw = reduced ? 0 : yaw + (target - yaw) * (1 - Math.exp(-3.6 * delta));
    const distance = 13.82 + entry * 2.57;
    const pitch = .413 + entry * .106;
    const horizontal = distance * Math.cos(pitch);
    camera.position.set(Math.sin(yaw) * horizontal, 1.696 + distance * Math.sin(pitch), Math.cos(yaw) * horizontal);
    camera.fov = 2 * Math.atan(span() / 27.64) * 180 / Math.PI;
    camera.lookAt(0, 1.696, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    stations.forEach((at, i) => {
      const element = labels.children[i];
      if (!element) return;
      point.set(...at).project(camera);
      const u = Math.round((point.x + 1) * width / 2);
      const v = Math.round((1 - point.y) * height / 2);
      if (element.style.getPropertyValue("--pin-x") !== u + "px") element.style.setProperty("--pin-x", u + "px");
      if (element.style.getPropertyValue("--pin-y") !== v + "px") element.style.setProperty("--pin-y", v + "px");
    });
    const next = motion.nearest;
    if (next !== near) {
      near = next;
      events.approach(next);
    }
    student.position.set(x, .066, z);
    shadow.position.set(x, .069, z);
    marker.position.set(x, .078, z);
    cursor.visible = !!motion.target;
    if (cursor.visible) {
      cursor.position.set(motion.target[0], .082, motion.target[1]);
      cursor.scale.setScalar(1 + Math.sin(elapsed * 8) * .146);
    }
    const angle = motion.direction - student.rotation.y;
    student.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * (reduced ? 1 : 1 - Math.exp(-19 * delta));
    animate(reduced ? 0 : elapsed);
    renderer.render(scene, camera);
  }

  function tick(now) {
    frame = 0;
    if (!visible || covered || !enabled || !width || !height || document.hidden || signal.aborted) return;
    const active = keys.size || motion.target;
    if (!active && !reduced && last && now - last < (light ? 47 : 31)) return schedule();
    const dt = last ? Math.min((now - last) / 1000, .088) : .016;
    last = now;
    elapsed += dt;
    const pressed = (a, b) => Number(keys.has(a) || keys.has(b));
    const step = motion.step(dt, pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft"),
      pressed("KeyS", "ArrowDown") - pressed("KeyW", "ArrowUp"), reduced);
    const next = !step.moving || reduced ? actions.idle : motion.target ? actions.run : actions.walk;
    if (current !== next || reduced) {
      if (reduced) mixer.stopAllAction();
      else current.fadeOut(.128);
      current = next.reset().play();
      if (!reduced) current.fadeIn(.128);
    }
    mixer.update(reduced ? 0 : dt);
    try {
      frameRoom(dt);
    } catch (error) {
      failed = true;
      events.fail(error);
      return;
    }
    if (step.arrived !== null) events.activate(step.arrived);
    if (!reduced || keys.size || motion.target) schedule();
  }

  // A modal portal covers the entire viewport. IntersectionObserver alone
  // still counts the canvas behind it as visible.
  const bodyObserver = new MutationObserver(() => {
    const hidden = hasOverlay();
    if (covered === hidden) return;
    covered = hidden;
    last = 0;
    if (covered) reset();
    else schedule();
  });
  bodyObserver.observe(document.body, { childList: true, attributes: true, attributeFilter: ["class"] });
  const resizeObserver = new ResizeObserver(resize);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { last = 0; schedule(); }
    else reset();
  });
  resizeObserver.observe(canvas);
  intersection.observe(canvas);
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal });
  listen(canvas, "webglcontextlost", () => {
    failed = true;
    events.fail();
  });
  listen(canvas, "pointerdown", event => {
    if (event.button) return;
    canvas.focus({ preventScroll: true });
    down = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  listen(canvas, "pointermove", event => {
    if (!reduced && event.pointerType === "mouse") pointer = clamp(event.offsetX / width * 2 - 1, -1, 1);
  });
  listen(canvas, "pointerleave", () => { pointer = 0; down = null; });
  listen(canvas, "pointercancel", () => { down = null; });
  listen(canvas, "pointerup", aim);
  listen(canvas, "keydown", keyDown);
  listen(canvas, "keyup", event => keys.delete(event.code));
  listen(canvas, "blur", () => { keys.clear(); });
  listen(window, "blur", reset);
  listen(document, "visibilitychange", () => {
    last = 0;
    if (document.hidden) reset();
    else schedule();
  });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    resizeObserver.disconnect();
    intersection.disconnect();
    bodyObserver.disconnect();
    mixer.stopAllAction();
    disposeTree(scene);
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });
  resize();
  return {
    setState(state) {
      if (failed) return;
      try {
        setState(state);
      } catch (error) {
        failed = true;
        events.fail(error);
      }
    },
    choose, reset,
  };
}
