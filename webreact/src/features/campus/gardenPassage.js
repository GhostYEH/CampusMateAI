import * as THREE from "three";
import { campusPhaseFor } from "./campusClock.js";
import { COURT_SECONDS, DOOR_SECONDS } from "./academyMotion.js";
import { FACADES } from "./architecture.js";
import { movingDoors } from "./portico.js";
import { transferRoom } from "./rooms/roomArrival.js";
import { preloadCampusRoom } from "./rooms/roomPreload.js";
import { roomFor, ROOMS } from "./rooms/rooms.js";

const { smoothstep, smootherstep } = THREE.MathUtils;
const SILL = 7.35;
const OPEN = .415;

const doorwayId = place => place.id === "teaching" ? "court" : place.id;

function destination(place) {
  if (place.id === "library") return { ...ROOMS.archive, building: "library", cloth: FACADES.library.inset };
  return roomFor(place.route.split(/[?#]/, 1)[0]);
}

// The outer and inner cameras follow one dolly track in two coordinate systems.
// Distance is signed, positive on the garden side of the doorway.
export function passagePose(place, time) {
  const id = doorwayId(place);
  const { depth, sill } = FACADES[id];
  const court = id === "court" ? COURT_SECONDS : 0;
  const seconds = time * (court + DOOR_SECONDS);
  const progress = THREE.MathUtils.clamp((seconds - court) / DOOR_SECONDS, 0, 1);
  const through = court ? smoothstep(seconds, 0, court + .68) : 1;
  const arcade = (.45 - place.depth + depth) * (1 - through);
  const rise = smootherstep(progress, .8, 1);
  const step = smoothstep(progress, .548, .931);
  const align = smootherstep(seconds, 0, DOOR_SECONDS * OPEN);
  const travel = smootherstep(progress, .34, .9);
  const distance = 5.72 - 6.19 * travel + 1.58 * rise;
  return {
    depth: depth - arcade, sill, align, distance, progress, through,
    entered: step > .018,
    eye: 2.13 - .12 * travel + 2.02 * rise,
    tilt: -.048 - .22 * rise,
    stride: .45 - (SILL - 2.15 + .45) * step,
  };
}

function aperture(place) {
  const { half, height, depth, sill } = FACADES[doorwayId(place)];
  const mask = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, height - sill),
    new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true }));
  mask.renderOrder = -10000;
  mask.rotation.y = place.angle;
  mask.position.set(place.x + depth * place.sin, (height + sill) / 2, place.z + depth * place.cos);
  mask.visible = false;
  return mask;
}

export function createPassage(renderer, garden) {
  let pending, transferred = false;
  function close() {
    if (!pending) return;
    const { controller, mask, visit, stone, doors } = pending;
    pending = undefined;
    controller.abort();
    if (mask) {
      stone?.geometry.setDrawRange(0, Infinity);
      mask.removeFromParent();
      mask.geometry.dispose();
      mask.material.dispose();
    }
    if (doors) {
      doors.removeFromParent();
      for (const panel of doors.children) panel.geometry.dispose();
    }
    if (!transferred) visit?.stage.dispose();
    renderer.shadowMap.needsUpdate = true;
  }

  async function prepareVisit(trip, room) {
    const { place, controller: { signal } } = trip;
    const { prepareRoom } = await preloadCampusRoom();
    signal.throwIfAborted();
    const visit = await prepareRoom(room, signal);
    if (signal.aborted) return visit.stage.dispose();
    trip.visit = visit;
    const model = trip.id === "court" ? garden.buildings.at(-1) : garden.buildings.find(b => b.userData.place.id === place.id);
    trip.stone = model.getObjectByName("Stone");
    if (!trip.stone) throw new Error("Missing entrance mesh");
    trip.mask = aperture(place);
    garden.scene.add(trip.mask);
    const { scene, camera, actions, marker } = visit.stage;
    // Include the destination ring in the first real draw. On some drivers
    // compiling a hidden mesh alone still defers linking until it is drawn.
    marker.visible = true;
    marker.position.set(0, .078, 2.15);
    trip.doors = movingDoors(trip.id, trip.stone.material);
    trip.doors.position.copy(trip.mask.position);
    trip.doors.position.y = FACADES[trip.id].sill;
    trip.doors.rotation.y = place.angle;
    garden.scene.add(trip.doors);
    actions.idle.stop();
    actions.walk.play();
    camera.position.set(0, 2, SILL + 6);
    const tone = renderer.toneMapping;
    try {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.compile(scene, camera);
    } finally {
      renderer.toneMapping = tone;
    }
    trip.loading = false;
  }

  function prepare(place, reduced) {
    if (reduced || !place || place.route === "/classroom/world") {
      close();
      return;
    }
    if (pending?.place === place) {
      if (pending.loading && pending.timeout < performance.now()) failed(pending);
      return pending.failed ? undefined : pending;
    }
    close();
    const room = destination(place);
    if (!room) return;
    const trip = { place, id: doorwayId(place), controller: new AbortController(), loading: true };
    pending = trip;
    trip.timeout = performance.now() + 5000;
    prepareVisit(trip, room).catch(() => failed(trip));
    return trip;
  }

  function failed(trip) {
    // The route and accessible map remain available without the preview.
    if (pending !== trip) return;
    close();
    pending = { place: trip.place, failed: true, controller: trip.controller };
  }

  function animate(trip, pose, progress, dt, daylight, outsideCamera) {
    const { visit, doors } = trip;
    const { camera, student, shadow, mixer, actions } = visit.stage;
    const { eye, tilt, distance, stride } = pose;
    if (camera.aspect !== outsideCamera.aspect || camera.fov !== outsideCamera.fov) {
      camera.aspect = outsideCamera.aspect;
      camera.fov = outsideCamera.fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set(0, eye, SILL + distance);
    camera.rotation.x = tilt;
    const swing = smootherstep(progress, OPEN, .694) * 1.63;
    doors.children[0].rotation.y = swing;
    doors.children[1].rotation.y = -swing;
    const phase = campusPhaseFor(daylight).id;
    if (phase !== visit.phase) {
      visit.phase = phase;
      visit.chamber.daylight(phase);
    }
    visit.elapsed = (visit.elapsed || 0) + dt;
    visit.chamber.animate(visit.elapsed);
    visit.stage.marker.material.opacity = .85 * smoothstep(progress, .56, .94);
    const turn = smootherstep(progress, .835, 1);
    student.scale.setScalar(1.16 * (1 - .24 * smoothstep(progress, .59, .93)));
    student.position.set(0, .066, SILL + stride);
    shadow.position.set(0, .069, SILL + stride);
    student.visible = shadow.visible = pose.entered;
    student.rotation.y = Math.PI + (Math.PI - .36) * turn;
    if (progress < .69) actions.walk.time = garden.actions.walk.time - dt;
    if (progress >= .87 && !trip.rest) {
      trip.rest = true;
      actions.walk.fadeOut(.17);
      actions.idle.reset().fadeIn(.17).play();
    }
    mixer.update(dt);
  }

  const buffer = new THREE.Vector2();
  const corner = new THREE.Vector3();
  function clipToDoor(camera, id) {
    const { half, height, sill } = FACADES[id];
    renderer.getSize(buffer);
    camera.updateMatrixWorld();
    corner.set(half, height - sill, SILL).project(camera);
    const top = Math.ceil((corner.y + 1) * buffer.y / 2) + 2;
    let span = corner.x;
    corner.set(half, 0, SILL).project(camera);
    span = Math.max(span, corner.x);
    const bottom = Math.max(0, Math.floor((corner.y + 1) * buffer.y / 2) - 2);
    const left = Math.max(0, Math.floor((1 - span) * buffer.x / 2) - 2);
    renderer.setScissor(left, bottom, buffer.x - 2 * left, Math.min(top, buffer.y) - bottom);
    renderer.setScissorTest(true);
  }

  // Draw the interior first. An invisible depth-writing rectangle protects
  // its pixels from the old facade, but allows the approaching student and
  // the frame in front of the opening to occlude it normally. No extra
  // framebuffer or second WebGL context is required.
  function render(pose, dt, daylight, camera, flight) {
    if (!pose || pose.progress < OPEN || !pending?.visit) return false;
    const { progress } = pose;
    const { mask, visit, stone, place } = pending;
    const { scene } = garden;
    const tone = renderer.toneMapping;
    const refresh = renderer.shadowMap.needsUpdate;
    const background = scene.background;
    const inside = pose.distance <= .18 || progress >= .8;
    try {
      animate(pending, pose, progress, dt, daylight, camera);
      renderer.toneMapping = THREE.NoToneMapping;
      // Only shade what can be seen through the opening. Render the first
      // shadow pass at its own size, regardless of the aperture dimensions.
      const clipped = !inside && pending.lit;
      if (inside) {
        visit.stage.camera.updateMatrixWorld();
        flight.flyInside(visit.stage.scene, visit.stage.camera, camera);
      } else if (clipped) clipToDoor(visit.stage.camera, pending.id);
      renderer.shadowMap.needsUpdate = !pending.lit;
      renderer.render(visit.stage.scene, visit.stage.camera);
      pending.lit = true;
      if (!inside) {
        if (clipped) renderer.setScissorTest(false);
        mask.visible = pending.doors.visible = true;
        stone.geometry.setDrawRange(0, stone.userData.masonryCount);
        renderer.toneMapping = tone;
        renderer.shadowMap.needsUpdate = refresh;
        renderer.autoClear = false;
        renderer.clearDepth();
        scene.background = null;
        renderer.render(scene, camera);
      }
    } finally {
      if (inside) flight.returnOutside();
      if (renderer.getScissorTest()) renderer.setScissorTest(false);
      renderer.autoClear = true;
      renderer.toneMapping = tone;
      scene.background = background;
      mask.visible = pending.doors.visible = false;
    }
    if (progress === 1) {
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.toneMappingExposure = 1;
      const carried = pending.id === "library" ? undefined : flight.handOver(visit.stage.scene, renderer);
      transferRoom({ ...visit, renderer, route: place.route, carried });
      transferred = true;
    }
    return true;
  }
  return { prepare, render, close, get transferred() { return transferred; },
    get place() { return pending?.failed ? undefined : pending?.place; } };
}
