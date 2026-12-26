import * as THREE from "three";
import { readHeyu, sampleMotion } from "./heyuRig.js";
import { registerPortrait } from "./heyuFlight.js";

const base = "/assets/campus/heyu/";
async function loadAssets() {
  async function read(path) {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error("Campus guide asset unavailable");
    return response;
  }
  const { FileReferences: refs } = await (await read("Heyu.model3.json")).json();
  const [moc, image, clips] = await Promise.all([
    read(refs.Moc).then(r => r.arrayBuffer()),
    new THREE.ImageLoader().loadAsync(base + refs.Textures[0]),
    Promise.all(Object.entries(refs.Motions).map(async ([name, [entry]]) =>
      [name, await (await read(entry.File)).json()])),
  ]);
  return { moc, atlas: image, motions: Object.fromEntries(clips) };
}

// Moving between the campus, sandbox and footer remounts the portrait.
// Share the source files, keeping pose, texture and GPU resources per canvas.
let assets;
function guideAssets() {
  assets ??= loadAssets().catch(error => {
    assets = undefined;
    throw error;
  });
  return assets;
}

// Layer the authored gestures over idle motion. Follow the pointer first
// with the pupils, then with the head and finally with the loose tassel.
export function heyuAnimator(rig, motions) {
  const pose = { ...rig.defaults }, target = {};
  const rests = ["Stretch", "Read", "Listen", "Stargaze"];
  let nextRest, resting = false, rest = 0;
  let time = 0, blink = 3.2, gesture = "Greet", start = 0;
  let previous = "", previousPlace, previousCue, gazeX = 0, gazeY = 0, swing = 0;
  return function update(dt, state, px, py) {
    time += dt;
    const { activity, focus, cue } = state;
    if (activity !== previous || focus !== previousPlace || cue !== previousCue) {
      nextRest = time + 18 + Math.random() * 15;
      resting = false;
      if (cue) gesture = cue.motion;
      else if (activity === "fly" || activity === "dash") gesture = activity === "dash" ? "Dash" : "Fly";
      else if (activity === "greet" && previous !== "point") gesture = "Greet";
      else if (activity === "listen") gesture = "Listen";
      else if (activity === "point" || (activity === "idle" && ["fly", "dash"].includes(previous))) gesture = "Nod";
      else if (previous) gesture = null;
      previous = activity;
      previousPlace = focus;
      previousCue = cue;
      start = time;
    }
    if (activity === "idle" && !state.light && time >= nextRest) {
      const action = rests[rest++ % rests.length];
      gesture = state.phase === "night" && action === "Stretch" ? "Drowse" : action;
      start = time;
      resting = true;
      nextRest = time + 23 + Math.random() * 17;
    }
    Object.assign(target, rig.defaults);
    sampleMotion(motions.Idle, time, target);
    const clip = motions[gesture];
    const elapsed = time - start;
    // Loop continuously while travelling, but only three beats for a preview.
    const cycles = clip?.Meta.Loop ? (cue ? 3 : Infinity) : 1;
    const playing = clip && elapsed < cycles * clip.Meta.Duration;
    const flying = activity === "fly" && state.beats != null && !cue;
    if (playing) sampleMotion(clip, flying ? state.beats * clip.Meta.Duration : elapsed, target);
    // Keep spontaneous blinks and pointer tracking out of authored facial
    // poses. Otherwise reading eyes snap back to the pointer mid-page.
    const locked = playing && (cue || resting);
    if (time > blink && !locked && target.ParamEyeLOpen === 1 && target.ParamEyeROpen === 1) {
      const t = (time - blink) / .18;
      if (t >= 1) blink = time + 2.45 + Math.random() * 3.15;
      else target.ParamEyeLOpen = target.ParamEyeROpen = Math.abs(t * 2 - 1);
    }
    if (activity === "point") {
      target[state.left ? "ParamWingL" : "ParamWingR"] = .79;
      target.ParamBrowY = .65;
      target.ParamAngleZ += state.left ? -4 : 4;
    }
    if (!locked && state.speaking && elapsed < 1.7) {
      target.ParamMouthOpenY = .53 + .35 * Math.sin(14 * time) + .12 * Math.sin(29 * time);
    }
    const follow = 1 - Math.exp(-5.4 * dt);
    gazeX += (px - gazeX) * follow;
    gazeY += (py - gazeY) * follow;
    if (!locked) {
      target.ParamEyeBallX = px;
      target.ParamEyeBallY = py;
      target.ParamAngleX = 25 * gazeX;
      target.ParamAngleY += 17 * gazeY;
    }
    if (flying) {
      // The gaze leads the turn. Counter-rotate the head a little to keep
      // the eyes level, with the outside wing higher than the inside one.
      const { flightBank, flightPitch, flightYaw } = state;
      target.ParamAngleZ += flightBank * 11;
      target.ParamAngleY += flightPitch * 10;
      target.ParamAngleX = 12 * gazeX + flightYaw * 17;
      const spread = (target.ParamWingL - .5) * 1.34 + .54;
      target.ParamWingL = THREE.MathUtils.clamp(spread + flightBank * .16, 0, 1);
      target.ParamWingR = THREE.MathUtils.clamp(spread - flightBank * .16, 0, 1);
      target.ParamScarf += .24 * flightPitch;
    }
    swing += (target.ParamAngleZ / 12 - swing) * (1 - Math.exp(-4.6 * dt));
    target.ParamTassel += swing - target.ParamAngleZ / 12 + (gazeX - px) * .43;
    for (const id of Object.keys(pose)) {
      const speed = id.startsWith("ParamEye") ? 40 : flying && id.startsWith("ParamWing") ? 29 : 13;
      pose[id] += (target[id] - pose[id]) * (1 - Math.exp(-speed * dt));
    }
    rig.pose(pose);
  };
}

export function writeHeyuVertices(rig, position, state) {
  const amount = state.airborne || 0;
  const phase = (state.beats || 0) * 2 * Math.PI;
  const lift = -Math.cos(phase - .48);
  const sweep = Math.sin(phase - .48);
  for (let i = 0; i < position.count; i++) {
    const x = rig.positions[2 * i], y = rig.positions[2 * i + 1];
    const wing = rig.span[i] * amount;
    if (wing) {
      const tip = wing * wing;
      position.setXYZ(i, x + wing * (.28 + .06 * lift), y + tip * (.09 * lift - .085 * sweep),
        tip * (.16 * sweep - .1));
    } else {
      // The feet fold up slightly under the belly when the wings open.
      const tuck = amount * THREE.MathUtils.smoothstep(-y, .4, .83);
      // A shallow curved surface keeps the face and scarf at different
      // depths in three-quarter view. The dock uses the exact flat export.
      const depth = amount * .18 * Math.max(0, 1 - 2.2 * x * x - 1.65 * y * y);
      position.setXYZ(i, x, y + tuck * .12, depth - tuck * .18);
    }
  }
}

export async function mountHeyu(canvas, state, signal) {
  const { moc, motions, atlas } = await guideAssets();
  if (signal.aborted) return;
  const rig = readHeyu(moc);
  const image = new THREE.Texture(atlas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.needsUpdate = true;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  const camera = new THREE.OrthographicCamera(-rig.width / 2, rig.width / 2, rig.height / 2, -rig.height / 2, .01, 4);
  camera.position.z = 1;
  const scene = new THREE.Scene();
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(rig.positions.length / 2 * 3), 3);
  const color = new THREE.BufferAttribute(rig.colors, 4);
  geometry.setAttribute("position", position.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", color.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.BufferAttribute(rig.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(rig.indices, 1));
  // Meshes occupy a single atlas in back-to-front order. Draw all
  // layers in one pass, without depth testing between overlapping parts.
  const material = new THREE.MeshBasicMaterial({
    map: image, vertexColors: true, transparent: true, side: THREE.DoubleSide,
    depthWrite: false, toneMapped: false, forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const animate = heyuAnimator(rig, motions);
  function pose(dt, activity, px, py) {
    animate(dt, activity, px, py);
    writeHeyuVertices(rig, position, activity);
    position.needsUpdate = color.needsUpdate = true;
  }
  let flying = false;
  let frame, last, visible = false, x = 0, y = 0, pointed = 0;
  let originX = 0, originY = 0;
  function pointer(event) {
    if (!visible || flying || event.pointerType === "touch") return;
    x = Math.tanh((event.clientX - originX) / 330);
    y = Math.tanh((originY - event.clientY) / 260);
    pointed = performance.now();
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (last && now - last < (state.current.light ? 60 : 32)) return;
    const dt = last ? Math.min(.08, (now - last) / 1000) : 1 / 30;
    last = now;
    const follow = pointed && now - pointed < 3600;
    const px = follow ? x : state.current.focus ? (state.current.left ? -.72 : .72) : .18;
    const py = follow ? y : .12;
    pose(dt, state.current, px, py);
    renderer.render(scene, camera);
    if (!canvas.dataset.ready) canvas.dataset.ready = "true";
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = undefined;
    if (!flying && visible && !document.hidden && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  registerPortrait(canvas, mesh, pose, active => {
    flying = active;
    pointed = 0;
    if (!active && !signal.aborted) renderer.render(scene, camera);
    sync();
  }, signal);
  const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  function measure() {
    const rect = canvas.getBoundingClientRect();
    originX = rect.left + rect.width / 2;
    originY = rect.top + rect.height * .43;
    const size = Math.ceil(rect.width * Math.min(3, Math.max(2, window.devicePixelRatio)));
    if (size && size !== canvas.width) {
      renderer.setSize(size, size, false);
      last = undefined;
    }
  }
  const resize = new ResizeObserver(measure);
  watch.observe(canvas);
  resize.observe(canvas);
  window.addEventListener("resize", measure, { signal });
  window.addEventListener("pointermove", pointer, { passive: true, signal });
  document.addEventListener("visibilitychange", sync, { signal });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    resize.disconnect();
    geometry.dispose();
    material.dispose();
    image.dispose();
    renderer.dispose();
    delete canvas.dataset.ready;
  }, { once: true });
}
