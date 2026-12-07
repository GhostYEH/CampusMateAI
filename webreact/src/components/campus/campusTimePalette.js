import * as THREE from "three";

/**
 * Keyframed campus atmosphere.
 *
 * One full loop is a day: dawn → noon → golden hour → dusk → night → dawn.
 * Colors are authored in sRGB and sampled into linear THREE.Color values for
 * the sky shader and lights.
 */

const KEYS = [
  {
    at: 0,
    top: "#87a3c6",
    horizon: "#ffcaa0",
    sun: "#ffc794",
    key: "#ffc18c",
    ambient: "#ffe4ca",
    hemiSky: "#d7e5f5",
    hemiGround: "#b8a382",
    fill: "#e7eeff",
    keyIntensity: 1.3,
    ambientIntensity: 0.52,
    hemiIntensity: 0.76,
    fillIntensity: 0.24,
    sunStrength: 0.72,
    night: 0.14,
    exposure: 1.04,
    sunPos: [-22, 6, 18],
  },
  {
    at: 0.12,
    top: "#9dc6e6",
    horizon: "#e7f0f3",
    sun: "#fff0cd",
    key: "#ffe7c4",
    ambient: "#fff3e1",
    hemiSky: "#ddf0ff",
    hemiGround: "#cbbd99",
    fill: "#e8f1ff",
    keyIntensity: 1.38,
    ambientIntensity: 0.36,
    hemiIntensity: 0.54,
    fillIntensity: 0.24,
    sunStrength: 0.92,
    night: 0.01,
    exposure: 0.84,
    sunPos: [-13, 20, 14],
  },
  {
    at: 0.3,
    top: "#9fc8e6",
    horizon: "#d9e9f2",
    sun: "#fff9ea",
    key: "#fff5df",
    ambient: "#fff9ef",
    hemiSky: "#e6f4ff",
    hemiGround: "#d5c8a8",
    fill: "#eaf3ff",
    keyIntensity: 1.46,
    ambientIntensity: 0.38,
    hemiIntensity: 0.56,
    fillIntensity: 0.26,
    sunStrength: 0.96,
    night: 0,
    exposure: 0.84,
    sunPos: [9, 24, 14],
  },
  {
    at: 0.44,
    top: "#a8bed8",
    horizon: "#f8dcb4",
    sun: "#ffd296",
    key: "#ffd3a5",
    ambient: "#ffe9cf",
    hemiSky: "#d9e6f3",
    hemiGround: "#c9ad83",
    fill: "#e8efff",
    keyIntensity: 1.28,
    ambientIntensity: 0.34,
    hemiIntensity: 0.5,
    fillIntensity: 0.22,
    sunStrength: 1.02,
    night: 0.06,
    exposure: 0.85,
    sunPos: [16, 15, 14],
  },
  {
    at: 0.53,
    top: "#6f84ae",
    horizon: "#ffa277",
    sun: "#ff9d62",
    key: "#ffa46b",
    ambient: "#ffc9a3",
    hemiSky: "#b1c2dd",
    hemiGround: "#8d725a",
    fill: "#d7e4ff",
    keyIntensity: 1.35,
    ambientIntensity: 0.46,
    hemiIntensity: 0.62,
    fillIntensity: 0.2,
    sunStrength: 0.78,
    night: 0.45,
    exposure: 1.02,
    sunPos: [24, 5, 16],
  },
  {
    at: 0.62,
    top: "#27334f",
    horizon: "#586b89",
    sun: "#ffb27a",
    key: "#c4d4ff",
    ambient: "#8fa5c9",
    hemiSky: "#7185a8",
    hemiGround: "#4f473d",
    fill: "#aabfff",
    keyIntensity: 0.62,
    ambientIntensity: 0.33,
    hemiIntensity: 0.46,
    fillIntensity: 0.15,
    sunStrength: 0,
    night: 1,
    exposure: 1.02,
    sunPos: [-10, 20, -12],
  },
  {
    at: 0.78,
    top: "#1d2842",
    horizon: "#445774",
    sun: "#ffb27a",
    key: "#b7c9f6",
    ambient: "#7a90b5",
    hemiSky: "#64789a",
    hemiGround: "#443d35",
    fill: "#9fb4e8",
    keyIntensity: 0.5,
    ambientIntensity: 0.29,
    hemiIntensity: 0.41,
    fillIntensity: 0.13,
    sunStrength: 0,
    night: 1,
    exposure: 1.0,
    sunPos: [-6, 18, -14],
  },
  {
    at: 0.93,
    top: "#5f7398",
    horizon: "#c49a94",
    sun: "#ffcf9f",
    key: "#d8c8e0",
    ambient: "#b3a9b8",
    hemiSky: "#9bacc8",
    hemiGround: "#7b6b5d",
    fill: "#c3d1f2",
    keyIntensity: 0.8,
    ambientIntensity: 0.36,
    hemiIntensity: 0.5,
    fillIntensity: 0.18,
    sunStrength: 0.15,
    night: 0.55,
    exposure: 1,
    sunPos: [-20, 3, 18],
  },
];

const COLORS = KEYS.map((key) => ({
  top: new THREE.Color(key.top),
  horizon: new THREE.Color(key.horizon),
  sun: new THREE.Color(key.sun),
  key: new THREE.Color(key.key),
  ambient: new THREE.Color(key.ambient),
  hemiSky: new THREE.Color(key.hemiSky),
  hemiGround: new THREE.Color(key.hemiGround),
  fill: new THREE.Color(key.fill),
  sunPos: new THREE.Vector3(...key.sunPos),
}));

const SAMPLE = {
  top: new THREE.Color(),
  horizon: new THREE.Color(),
  sun: new THREE.Color(),
  key: new THREE.Color(),
  ambient: new THREE.Color(),
  hemiSky: new THREE.Color(),
  hemiGround: new THREE.Color(),
  fill: new THREE.Color(),
  sunPosition: new THREE.Vector3(),
  keyIntensity: 0,
  ambientIntensity: 0,
  hemiIntensity: 0,
  fillIntensity: 0,
  sunStrength: 0,
  night: 0,
  exposure: 1,
};

export const MOON_DIRECTION = Object.freeze(new THREE.Vector3(-0.46, 0.66, -0.6).normalize());

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function segmentFor(progress) {
  if (progress >= KEYS[KEYS.length - 1].at) {
    return { from: KEYS[KEYS.length - 1], to: { ...KEYS[0], at: 1 }, progress: (progress - KEYS[KEYS.length - 1].at) / (1 - KEYS[KEYS.length - 1].at) };
  }
  for (let index = 0; index < KEYS.length - 1; index += 1) {
    if (progress >= KEYS[index].at && progress < KEYS[index + 1].at) {
      const span = KEYS[index + 1].at - KEYS[index].at;
      return { from: KEYS[index], to: KEYS[index + 1], progress: (progress - KEYS[index].at) / span };
    }
  }
  return { from: KEYS[0], to: KEYS[1], progress: 0 };
}

export function sampleCampusTime(progress) {
  const normalized = ((Number(progress) || 0) % 1 + 1) % 1;
  const { from, to, progress: raw } = segmentFor(normalized);
  const t = smoothstep(raw);
  const fromIndex = KEYS.indexOf(from);
  const toIndex = KEYS.indexOf(to);
  const fromColors = COLORS[fromIndex === -1 ? 0 : fromIndex];
  const toColors = COLORS[toIndex === -1 ? 0 : toIndex];

  SAMPLE.top.lerpColors(fromColors.top, toColors.top, t);
  SAMPLE.horizon.lerpColors(fromColors.horizon, toColors.horizon, t);
  SAMPLE.sun.lerpColors(fromColors.sun, toColors.sun, t);
  SAMPLE.key.lerpColors(fromColors.key, toColors.key, t);
  SAMPLE.ambient.lerpColors(fromColors.ambient, toColors.ambient, t);
  SAMPLE.hemiSky.lerpColors(fromColors.hemiSky, toColors.hemiSky, t);
  SAMPLE.hemiGround.lerpColors(fromColors.hemiGround, toColors.hemiGround, t);
  SAMPLE.fill.lerpColors(fromColors.fill, toColors.fill, t);
  SAMPLE.sunPosition.lerpVectors(fromColors.sunPos, toColors.sunPos, t);
  SAMPLE.keyIntensity = THREE.MathUtils.lerp(from.keyIntensity, to.keyIntensity, t);
  SAMPLE.ambientIntensity = THREE.MathUtils.lerp(from.ambientIntensity, to.ambientIntensity, t);
  SAMPLE.hemiIntensity = THREE.MathUtils.lerp(from.hemiIntensity, to.hemiIntensity, t);
  SAMPLE.fillIntensity = THREE.MathUtils.lerp(from.fillIntensity, to.fillIntensity, t);
  SAMPLE.sunStrength = THREE.MathUtils.lerp(from.sunStrength, to.sunStrength, t);
  SAMPLE.night = THREE.MathUtils.lerp(from.night, to.night, t);
  SAMPLE.exposure = THREE.MathUtils.lerp(from.exposure, to.exposure, t);
  return SAMPLE;
}
