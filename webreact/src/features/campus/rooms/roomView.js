import * as THREE from "three";
import { arriveAt, ROOM_EXPOSURE } from "./roomArrival.js";
import { buildChamber, disposeTree, roomStage } from "./roomScene.js";
export { prepareRoom } from "./roomScene.js";
import { gardenDensity, preferredQuality, travelInterval } from "../gardenQuality.js";
import { ROOMS } from "./rooms.js";
import { createRoomGuide } from "./roomGuide.js";
import { floorPlans } from "./floorPlans.js";
import { roomMotion, clamp } from "./roomMotion.js";

const floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const directions = ["KeyA", "KeyD", "KeyW", "KeyS", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"];

// One renderer, avatar and camera for the lifetime of a visit. Replacing
// a room only replaces its scenery, including during browser back/forward.
export async function createRoomView(surface, labels, signal, events, path, id) {
  signal.throwIfAborted();
  let arrival = arriveAt(path, id);
  const stage = arrival?.stage || await roomStage(signal);
  if (signal.aborted) {
    stage.dispose();
    signal.throwIfAborted();
  }
  const { scene, camera, student, shadow, marker, cursor, resources, actions, mixer } = stage;
  const canvas = arrival?.renderer.domElement || document.createElement("canvas");
  if (!arrival) canvas.className = "room-world";
  const quality = preferredQuality();
  const light = quality === "light";
  const idleInterval = light ? 47 : 31;
  let renderer;
  try {
    renderer = arrival?.renderer || new THREE.WebGLRenderer({ canvas, antialias: !light, powerPreference: "low-power" });
  } catch (error) {
    stage.dispose();
    throw error;
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = ROOM_EXPOSURE;
  renderer.shadowMap.enabled = !light;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const guide = createRoomGuide(scene, camera, renderer, signal, arrival?.carried);
  const ray = new THREE.Raycaster();
  const screen = new THREE.Vector2();
  const point = new THREE.Vector3();
  const keys = new Set();
  marker.visible = true;
  let entrance = arrival;
  // Only the final room panel changes size. During the dolly back, vary the
  // camera frustum and crop a single full-resolution multisampled buffer.
  const original = arrival && {
    fov: camera.fov, y: camera.position.y, z: camera.position.z,
    size: renderer.getSize(new THREE.Vector2()),
  };
  function mount() {
    arrival = undefined;
    canvas.removeAttribute("aria-hidden");
    canvas.style.removeProperty("clip-path");
    canvas.className = "room-world";
    canvas.tabIndex = 0;
    surface.replaceChildren(canvas);
    renderer.setScissorTest(false);
    events.ready(canvas);
  }
  if (!arrival) mount();
  else canvas.dataset.walked = "";

  let interior, roomId, plan, stations, hitZones, daylight, animate, motion, phase;
  let current = actions.idle;
  let reduced = false, visible = false, enabled = true, failed = false;
  const hasOverlay = () => document.body.classList.contains("study-summer-body-lock") ||
    Boolean(document.querySelector("body > :is(.modal-backdrop, .study-summer-breakdown-backdrop, .study-summer-immersive)"));
  let covered = hasOverlay();
  let frame = 0, elapsed = 0, last = 0, near = -1;
  let width = 0, height = 0, yaw = 0, pointer = 0;
  let density = 0;
  let releaseTimer;
  let cameraDirty = true;
  const labelPositions = [];
  let down;

  function schedule() {
    if (frame || !enabled || !visible || covered || document.hidden || failed || signal.aborted || !interior || !width) return;
    frame = requestAnimationFrame(tick);
  }

  function reset() {
    keys.clear();
    pointer = 0;
    cameraDirty = true;
    down = null;
    motion?.stop();
    schedule();
  }

  function setState(state) {
    if (arrival && (state.id !== arrival.room.id || !state.enabled || state.reduced || covered)) finishArrival();
    if (state.enabled !== enabled) {
      enabled = state.enabled;
      clearTimeout(releaseTimer);
      if (enabled) resize();
      else {
        // A long study session does not need a hidden, multisampled colour
        // and depth buffer. Keep the renderer and scene for instant return.
        releaseTimer = setTimeout(() => {
          if (enabled || signal.aborted || failed || !width) return;
          guide.release();
          renderer.setDrawingBufferSize(1, 1, 1);
          width = height = density = 0;
        }, 2000);
      }
    }
    if (state.reduced && !reduced) guide.release();
    reduced = state.reduced;
    if (state.id !== roomId) {
      reset();
      if (interior) disposeTree(interior, resources.shared);
      labelPositions.length = 0;
      roomId = state.id;
      elapsed = entrance?.elapsed || 0;
      yaw = 0;
      near = -1;
      motion = roomMotion(roomId);
      plan = floorPlans[roomId];
      hitZones = plan.stations.map(({ x, z, yaw, width, height, depth, offset }) => ({
        local: new THREE.Matrix4().makeRotationY(yaw).setPosition(x, 0, z).invert(),
        box: new THREE.Box3(
          new THREE.Vector3(-width / 2, 0, Math.min(0, offset) - depth / 2),
          new THREE.Vector3(width / 2, height, Math.max(0, offset) + depth / 2)),
      }));
      ({ interior, daylight, stations, animate } = entrance?.chamber || buildChamber(scene, resources, ROOMS[roomId]));
      renderer.shadowMap.needsUpdate = !entrance;
      phase = entrance?.phase;
      entrance = undefined;
      last = 0;
    }
    if (phase !== state.phase) {
      phase = state.phase;
      daylight(phase);
    }
    if (!enabled) { last = 0; reset(); }
    schedule();
  }

  function resize() {
    const w = surface.clientWidth;
    const h = surface.clientHeight;
    if (!enabled || signal.aborted || !w || !h) return;
    const ratio = gardenDensity(quality, w, h, window.devicePixelRatio, w < 480);
    if (width === w && height === h && density === ratio) return;
    width = w;
    height = h;
    density = ratio;
    guide.resize();
    camera.aspect = width / height;
    const roomSpan = Math.max(9.18, 11.35 / camera.aspect);
    camera.fov = 2 * Math.atan(roomSpan / 27.64) * 180 / Math.PI;
    camera.updateProjectionMatrix();
    // Changing the ratio and then the size reallocates the same MSAA
    // buffers twice. Size the drawing buffer once, without touching CSS.
    if (!arrival) renderer.setDrawingBufferSize(width, height, density);
    // Three rounds the CSS viewport but floors it after a shadow pass.
    // Keep the original rounded viewport even on the first, single draw.
    if (!arrival) renderer.setViewport(0, 0, Math.round(width * density) / density, Math.round(height * density) / density);
    cameraDirty = true;
    schedule();
  }

  function finishArrival() {
    mount();
    width = 0;
    resize();
  }

  function revealRoom() {
    const t = THREE.MathUtils.smootherstep(elapsed - arrival.elapsed, 0, .82);
    if (t === 1) {
      finishArrival();
      return 1;
    }
    const { x: w, y: h } = original.size;
    const panel = surface.getBoundingClientRect();
    const scaleX = w / window.innerWidth, scaleY = h / window.innerHeight;
    const x = Math.round(panel.left * scaleX * t);
    const top = Math.round(panel.top * scaleY * t);
    const vw = Math.round(THREE.MathUtils.lerp(w, panel.width * scaleX, t));
    const vh = Math.round(THREE.MathUtils.lerp(h, panel.height * scaleY, t));
    const bottom = h - vh - top;
    renderer.setViewport(x, bottom, vw, vh);
    renderer.setScissor(x, bottom, vw, vh);
    renderer.setScissorTest(true);
    canvas.style.clipPath = `inset(${top / scaleY}px ${(w - vw - x) / scaleX}px ${bottom / scaleY}px ${x / scaleX}px)`;
    camera.aspect = (vw / scaleX) / (vh / scaleY);
    // Match the horizontal span on tall screens as the workspace unfolds.
    const span = Math.max(9.18, 11.35 / camera.aspect);
    camera.fov = THREE.MathUtils.lerp(original.fov, 2 * Math.atan(span / 27.64) * 180 / Math.PI, t);
    camera.updateProjectionMatrix();
    cameraDirty = true;
    return t;
  }

  function choose(index) {
    if (reduced || !enabled || near === index || motion.station === index) {
      motion.stop();
      events.activate(index);
      return;
    }
    motion.approach(index);
    schedule();
  }

  function aim(event) {
    if (!down || event.pointerId !== down.id || !width || !height) return;
    const distance = Math.hypot(event.clientX - down.x, event.clientY - down.y);
    down = null;
    if (distance > 7) return;
    const rect = canvas.getBoundingClientRect();
    screen.set((event.clientX - rect.left) * 2 / rect.width - 1, 1 - (event.clientY - rect.top) * 2 / rect.height);
    // Pick the closest oriented volume. A shifted centre desk need not
    // face the camera and a taller object can stand behind a shorter one.
    ray.setFromCamera(screen, camera);
    const local = new THREE.Ray();
    let nearest = Infinity, hit = -1;
    hitZones.forEach((zone, i) => {
      local.copy(ray.ray).applyMatrix4(zone.local);
      if (!local.intersectBox(zone.box, point)) return;
      const distance = point.distanceToSquared(local.origin);
      if (distance < nearest) { hit = i; nearest = distance; }
    });
    if (hit !== -1) return choose(hit);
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

  function frameRoom(delta, moving) {
    const reveal = arrival ? revealRoom() : 1;
    const entry = reduced || arrival ? 0 : (1 - Math.min(1, elapsed / .83)) ** 3;
    const [x, z] = motion.position;
    const target = reduced ? 0 : pointer * .076 + x * .024;
    yaw = reduced ? 0 : yaw + (target - yaw) * (1 - Math.exp(-3.6 * delta));
    const distance = 13.82 + entry * 2.57;
    // Start the hand-off on the garden's centre line, then turn towards
    // the room as the camera clears the doorway.
    const bearing = yaw + plan.yaw * reveal * (1 - entry);
    const pitch = plan.pitch + entry * .106;
    const horizontal = distance * Math.cos(pitch);
    const nextCameraX = Math.sin(bearing) * horizontal;
    const centre = 1.696 + .622 * reveal;
    let nextCameraY = centre + distance * Math.sin(pitch);
    let nextCameraZ = Math.cos(bearing) * horizontal;
    if (arrival) {
      nextCameraY = THREE.MathUtils.lerp(original.y, nextCameraY, reveal);
      nextCameraZ = THREE.MathUtils.lerp(original.z, nextCameraZ, reveal);
    }
    const cameraChanged = cameraDirty || Math.abs(camera.position.x - nextCameraX) > .0001 ||
      Math.abs(camera.position.y - nextCameraY) > .0001 || Math.abs(camera.position.z - nextCameraZ) > .0001;
    if (cameraChanged) {
      camera.position.set(nextCameraX, nextCameraY, nextCameraZ);
      camera.lookAt(0, centre, 0);
      camera.updateMatrixWorld();
      cameraDirty = false;
      stations.forEach((at, i) => {
        const element = labels.children[i];
        if (!element) return;
        point.set(...at).project(camera);
        const u = Math.round((point.x + 1) * width / 2);
        const v = Math.round((1 - point.y) * height / 2);
        const previous = labelPositions[i];
        if (!previous || previous[0] !== u) element.style.setProperty("--pin-x", u + "px");
        if (!previous || previous[1] !== v) element.style.setProperty("--pin-y", v + "px");
        labelPositions[i] = [u, v];
      });
    }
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
    if (arrival) guide.land(delta, reveal);
    else guide.draw(delta, roomId, phase, reduced, moving, near, student);
    renderer.render(scene, camera);
  }

  function tick(now) {
    frame = 0;
    if (failed || !visible || covered || !enabled || !width || !height || document.hidden || signal.aborted) return;
    const active = keys.size || motion.target;
    const interval = arrival ? travelInterval(quality) : idleInterval;
    if (!active && !reduced && last && now - last < interval) return schedule();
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
      frameRoom(dt, step.moving);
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
    if (covered && arrival) finishArrival();
    if (covered) reset();
    else schedule();
  });
  bodyObserver.observe(document.body, { childList: true, attributes: true, attributeFilter: ["class"] });
  const resizeObserver = new ResizeObserver(resize);
  const intersection = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) { last = 0; schedule(); }
    else {
      if (arrival) finishArrival();
      reset();
    }
  });
  resizeObserver.observe(surface);
  intersection.observe(surface);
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
    if (width && !reduced && event.pointerType === "mouse") {
      pointer = clamp(event.offsetX / width * 2 - 1, -1, 1);
      guide.point(event.offsetX, event.offsetY);
    }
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
    clearTimeout(releaseTimer);
    resizeObserver.disconnect();
    intersection.disconnect();
    bodyObserver.disconnect();
    canvas.remove();
    stage.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }, { once: true });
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
    choose, reset, guide,
  };
}
