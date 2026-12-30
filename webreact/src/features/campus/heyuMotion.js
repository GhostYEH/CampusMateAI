import { readHeyu, sampleMotion } from "./heyuRig.js";
import { unpackAsset } from "./packedAsset.js";

async function loadAtlas(url) {
  const atlas = new Image();
  atlas.decoding = "async";
  atlas.src = url;
  await atlas.decode();
  // Decode and flip once. Reusing the same straight-alpha pixels avoids
  // conversion on the render thread at take-off and on each new canvas.
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(atlas, { imageOrientation: "flipY", premultiplyAlpha: "none" });
    } catch { /* Some browsers only support the default bitmap options. */ }
  }
  return atlas;
}

const base = "/assets/campus/heyu/";
async function loadModel() {
  const packed = import.meta.campusGuide;
  if (packed?.moc && packed.motions && typeof DecompressionStream !== "undefined") {
    try {
      const [moc, clips] = await Promise.all([unpackAsset(packed.moc), unpackAsset(packed.motions)]);
      return { moc, motions: JSON.parse(new TextDecoder().decode(clips)) };
    } catch { /* Retry with the original files from the same model. */ }
  }
  async function read(path) {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error("Campus guide asset unavailable");
    return response;
  }
  const { FileReferences: refs } = await (await read("Heyu.model3.json")).json();
  const [moc, clips] = await Promise.all([
    read(refs.Moc).then(r => r.arrayBuffer()),
    Promise.all(Object.entries(refs.Motions).map(async ([name, [entry]]) =>
      [name, await (await read(entry.File)).json()])),
  ]);
  return { moc, motions: Object.fromEntries(clips), texture: refs.Textures[0] };
}

async function loadAssets() {
  const packed = import.meta.campusGuide;
  const image = packed && loadAtlas(base + packed.atlas);
  const [model, atlas] = await Promise.all([loadModel(), image]);
  return { ...model, atlas: atlas || await loadAtlas(base + model.texture) };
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
  const ids = Object.keys(pose);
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
      target.ParamWingL = Math.max(0, Math.min(1, spread + flightBank * .16));
      target.ParamWingR = Math.max(0, Math.min(1, spread - flightBank * .16));
      target.ParamScarf += .24 * flightPitch;
    }
    swing += (target.ParamAngleZ / 12 - swing) * (1 - Math.exp(-4.6 * dt));
    target.ParamTassel += swing - target.ParamAngleZ / 12 + (gazeX - px) * .43;
    const eyes = 1 - Math.exp(-40 * dt);
    const body = 1 - Math.exp(-13 * dt);
    const wings = flying ? 1 - Math.exp(-29 * dt) : body;
    for (const id of ids) {
      const follow = id.startsWith("ParamEye") ? eyes : id.startsWith("ParamWing") ? wings : body;
      pose[id] += (target[id] - pose[id]) * follow;
    }
    rig.pose(pose);
  };
}

export async function createHeyuPuppet(signal) {
  const { moc, motions, atlas } = await guideAssets();
  if (signal.aborted) return;
  const rig = readHeyu(moc);
  return { rig, atlas, animate: heyuAnimator(rig, motions) };
}
