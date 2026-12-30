import { MathUtils, Vector3, Vector4 } from "three";

// Keep each room's greeting short so the guide can look up from a book,
// watch the student, or point at a station without looping an entrance.
export const ROOM_GESTURES = {
  lecture: "Read", board: "Inspect", clock: "Ring", commons: "Greet",
  post: "Ring", lab: "Stargaze", atelier: "Inspect", studio: "Listen",
  greenhouse: "Stretch", archive: "Read", quarters: "Cheer", registrar: "Nod",
};
const daylight = { dawn: "Stretch", day: "Cheer", dusk: "Stargaze", night: "Drowse" };
const { clamp, lerp, smootherstep } = MathUtils;

// Project the HTML guide button into the room's camera. This reuses the
// room's MSAA buffer and animation clock, even during a panoramic transition.
export function createRoomGuide(scene, camera, renderer, signal, carried) {
  const canvas = renderer.domElement;
  const frame = new Vector4();
  let anchor, details, actor = carried?.actor, controller = carried?.controller, failed = false;
  let dirty = true, size = 0, cx = 0, cy = 0, width = 0, height = 0;
  let lastRoom, lastPhase, open = false, intent = -1;
  let lift = 0, beats = carried?.beats || 0, time = 0, pointed = -Infinity, px = 0, py = 0;
  let cue, cueUntil = 0;
  const perch = new Vector3();
  const flight = new Vector3();
  const state = {};
  const resize = () => { dirty = true; };
  const observer = new ResizeObserver(resize);
  window.addEventListener("resize", resize, { signal });

  function attach(node) {
    if (node === anchor) return;
    observer.disconnect();
    if (anchor) delete anchor.dataset.live;
    anchor = node;
    details = node?.closest("details");
    if (node) {
      failed = false;
      observer.observe(node);
    } else if (!signal.aborted) {
      // A route swap replaces the ref during the same React commit. A real
      // dismissal should free the atlas even when the room is off screen.
      queueMicrotask(() => { if (!anchor) release(); });
    }
    if (actor) actor.mesh.visible = false;
    dirty = true;
    intent = -1;
    lift = 0;
    open = false;
    pointed = -Infinity;
  }

  function release() {
    controller?.abort();
    controller = actor = carried = lastRoom = undefined;
    if (anchor?.dataset.live) delete anchor.dataset.live;
  }

  async function load() {
    controller = new AbortController();
    const lifetime = controller.signal;
    try {
      const { addHeyuOverlay } = await import("../heyuView.js");
      if (lifetime.aborted) return;
      const candidate = await addHeyuOverlay(scene, renderer, lifetime);
      if (!lifetime.aborted) actor = candidate;
    } catch {
      // A missing optional atlas cannot take down the room or its links.
      if (!lifetime.aborted) failed = true;
    }
  }

  function gesture(motion, seconds) {
    cue = { motion };
    cueUntil = time + seconds;
  }

  // The same rig that passed through the door banks towards its button as
  // the camera pulls back. Express the landing in the cropped viewport.
  function land(dt, reveal) {
    if (!carried || !actor || !anchor) return;
    const { mesh } = actor;
    renderer.getViewport(frame);
    const focal = frame.w * camera.projectionMatrix.elements[5] * .5;
    const rect = anchor.getBoundingClientRect();
    const x = lerp(frame.z * carried.u, rect.left + rect.width * .5 - frame.x, reveal);
    const y = lerp(frame.w * carried.v, rect.top + rect.height * .5 - (canvas.clientHeight - frame.y - frame.w), reveal);
    const arc = Math.sin(reveal * Math.PI);
    mesh.position.set(x - frame.z * .5, frame.w * .5 - y + arc * frame.w * .152, -focal);
    mesh.position.multiplyScalar(2 / focal).applyMatrix4(camera.matrixWorld);
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(-.28 * arc - carried.bank * .49 * (1 - reveal));
    mesh.rotateY(carried.heading * .64 * (1 - reveal));
    mesh.rotateX(-carried.pitch * .32 * (1 - reveal));
    mesh.scale.setScalar(lerp(carried.size, rect.width, reveal) / focal);
    mesh.visible = true;
    beats += dt * 1.62;
    state.activity = "fly";
    state.beats = beats;
    state.airborne = 1 - reveal;
    state.flightBank = arc * .46;
    state.flightPitch = -.36;
    state.flightYaw = carried.heading * (1 - reveal);
    actor.pose(dt, state, .56 * arc, -.39);
  }

  function draw(dt, room, phase, reduced, moving, near, student) {
    carried = undefined;
    if (dirty && anchor) {
      const box = anchor.getBoundingClientRect();
      const viewport = canvas.getBoundingClientRect();
      width = viewport.width;
      height = viewport.height;
      size = box.width;
      cx = box.left + size * .5 - viewport.left;
      cy = box.top + box.height * .5 - viewport.top;
      dirty = false;
    }
    if (reduced || !anchor || !size || failed) {
      if (controller) release();
      return;
    }
    if (!actor) {
      if (!controller) void load();
      return;
    }

    actor.fit(size * 1.1);
    time += dt;
    const { mesh } = actor;
    const focused = intent >= 0 ? intent : near;
    if (room !== lastRoom) {
      gesture(ROOM_GESTURES[room], 3.6);
      lastRoom = room;
      lift = 0;
    } else if (phase !== lastPhase) {
      gesture(daylight[phase], 4.2);
    } else if (open !== details.open) {
      gesture(details.open ? "Greet" : "Nod", details.open ? 1.9 : .9);
    }
    lastPhase = phase;
    open = details.open;
    if (time >= cueUntil || moving || (focused >= 0 && !open)) cue = undefined;

    // A short arc out of the dock, then a hovering follow offset on the
    // student's left. The stationary button stays available throughout.
    const travel = moving && !open;
    lift = clamp(lift + (travel ? dt / .44 : -dt / .54), 0, 1);
    const amount = smootherstep(lift, 0, 1);
    beats += dt * (1.55 + .65 * (1 - amount));
    const bob = Math.sin(time * 2.3);
    const focal = height * camera.projectionMatrix.elements[5] * .5;
    const span = size * (1 + (open ? .09 : 0));
    perch.set(cx - width * .5, height * .5 - cy + bob * 2.1, -focal);
    if (amount > 0) {
      flight.copy(student.position);
      flight.x -= .9;
      flight.y = 1.94 + Math.cos(beats * Math.PI * 2) * .064;
      flight.applyMatrix4(camera.matrixWorldInverse);
      flight.multiplyScalar(-focal / Math.min(-1, flight.z));
      flight.x = Math.max(-width * .5 + size * .6, flight.x);
      perch.lerp(flight, amount);
      perch.y += 38 * Math.sin(amount * Math.PI);
    }
    mesh.position.copy(perch).multiplyScalar(2 / focal).applyMatrix4(camera.matrixWorld);
    mesh.scale.setScalar(lerp(span, Math.min(76, size), amount) * 2 / (actor.width * focal));
    mesh.quaternion.copy(camera.quaternion);
    mesh.rotateZ(.021 * bob - .16 * Math.sin(amount * Math.PI));
    mesh.visible = true;

    state.activity = amount > 0 ? "fly" : focused >= 0 && !open ? "point" : open ? "listen" : "idle";
    state.cue = cue;
    state.phase = phase;
    state.focus = focused;
    state.speaking = open;
    state.left = focused === 0;
    state.airborne = amount;
    state.beats = beats;
    state.flightBank = -.27 * amount;
    state.flightPitch = (travel ? .55 : -.35) * amount;
    state.flightYaw = amount * .4;
    const follow = time - pointed < 2.8;
    actor.pose(dt, state, amount > 0 ? .65 : focused >= 0 ? (focused - 1) * .8 : follow ? px : .25,
      amount > 0 ? -.45 : focused >= 0 ? .6 : follow ? py : .16);
    const mode = amount > 0 ? "flying" : cue?.motion || state.activity;
    if (anchor.dataset.live !== mode) anchor.dataset.live = mode;
  }

  function point(x, y) {
    px = Math.tanh((x - cx) / 285);
    py = Math.tanh((cy - y) / 245);
    pointed = time;
  }

  signal.addEventListener("abort", () => {
    attach(null);
    release();
  }, { once: true });
  return { attach, draw, land, point, resize, release, preview(index) { intent = index; } };
}
