import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY, CENTER, GROVE, LAKES, LAMPS, ROADS } from "./academyMap.js";
import { applyPlantShader, bindPennants, bindPlantVisibility, bindPlantWind, createLeafFall } from "./gardenWind.js";
import { addMeadow } from "./gardenFloor.js";
import { addKoi, floatLotuses } from "./gardenPond.js";

const BASE = "/assets/campus/";
const TAU = 2 * Math.PI;
const LEAVES = ["elm", "spruce", "blossom", "shrub", "verge_rose", "meadow", "far_elm", "far_spruce"];
const FLOWERS = ["verge_blue", "verge_coral", "verge_gold", "verge_rose"];
const MODELS = new Set([
  ...ACADEMY.map(p => p.model), ...LEAVES, ...FLOWERS,
  "lamp", "lotus", "rushes", "coping", "rail_garden", "verge_bench", "rock", "balloon", "explorer_pack", "char-student-01",
]);

const SOUTH_LAMPS = [-1, 1].flatMap(side => [[side * 2.64, 26.2], [side * 2.64, 31.2]]);
const ALL_LAMPS = [...LAMPS, ...SOUTH_LAMPS];
const DOOR_LIGHTS = [
  [-10, 26, 1.32], [21.2, 11, 1.08], [-19.6, 11, 1.0],
  [-14.5, -2.5, 1.0], [15.2, -2.5, 1.0], [0, -6.5, .92], [8.5, 22.8, 1.0],
];
const LIGHT_ANCHORS = [
  ...ALL_LAMPS.map(([x, z]) => [x, z]),
  ...DOOR_LIGHTS.map(([x, z]) => [x, z]),
];

// Session caches so returning to /home skips re-fetching 20 GLBs, SVG decoding,
// and re-baking the deterministic 3072x3072 terrain canvas.
const glbBufferCache = new Map();
let spraysImagePromise = null;
let cachedTerrainCanvas = null;

// Continuous 24-hour lighting keyframes (progress 0 = 06:00, 0.28 = 12:43, 0.50 = 18:00, 0.74 = 23:46).
const LIGHT_KEYS = [
  {
    p: 0.00, horizon: 0xf6be98, zenith: 0x5478b8, cloud: 0xffddba, sunHalo: 0xffa657,
    sunPos: [34, 14, 16], sunColor: 0xff9f50, sunInt: 2.15,
    skyLight: 0xffd7b8, groundLight: 0x6b677a, hemiInt: 1.08,
    fillColor: 0x8eaee6, fillInt: 0.34, exposure: 1.04, fogNear: 26, fogFar: 80,
    night: 0.45, stars: 0.18, pondTint: 0x8e86a4, pondGlint: 0xffc17d,
  },
  {
    p: 0.03, horizon: 0xffd5a8, zenith: 0x629ad8, cloud: 0xffecd0, sunHalo: 0xffb86c,
    sunPos: [32, 18, 18], sunColor: 0xffb262, sunInt: 2.55,
    skyLight: 0xffe4c6, groundLight: 0x868d94, hemiInt: 1.28,
    fillColor: 0x94c2f0, fillInt: 0.36, exposure: 1.05, fogNear: 28, fogFar: 86,
    night: 0.20, stars: 0.0, pondTint: 0xaab4ca, pondGlint: 0xffd18a,
  },
  {
    p: 0.12, horizon: 0xcbeaff, zenith: 0x46a2e8, cloud: 0xfffef5, sunHalo: 0xfff2cc,
    sunPos: [20, 29, 22], sunColor: 0xffebc4, sunInt: 2.58,
    skyLight: 0xe6f8ff, groundLight: 0xaac2c8, hemiInt: 1.48,
    fillColor: 0x96cdfa, fillInt: 0.36, exposure: 1.05, fogNear: 34, fogFar: 94,
    night: 0.0, stars: 0.0, pondTint: 0xdcffff, pondGlint: 0xffffff,
  },
  {
    p: 0.28, horizon: 0xbfe8fe, zenith: 0x40a2eb, cloud: 0xfffef6, sunHalo: 0xfff8de,
    sunPos: [-18, 36, 22], sunColor: 0xfff3d8, sunInt: 2.55,
    skyLight: 0xecfaff, groundLight: 0xb2cacf, hemiInt: 1.56,
    fillColor: 0x9cd2ff, fillInt: 0.38, exposure: 1.05, fogNear: 35, fogFar: 96,
    night: 0.0, stars: 0.0, pondTint: 0xe6ffff, pondGlint: 0xffffff,
  },
  {
    p: 0.44, horizon: 0xfad4b0, zenith: 0x588cc9, cloud: 0xffe6c4, sunHalo: 0xffbe73,
    sunPos: [-29, 22, 20], sunColor: 0xffba6a, sunInt: 2.55,
    skyLight: 0xffe2c6, groundLight: 0x8f8a96, hemiInt: 1.28,
    fillColor: 0x93aee2, fillInt: 0.36, exposure: 1.05, fogNear: 28, fogFar: 84,
    night: 0.16, stars: 0.0, pondTint: 0xb3b4c6, pondGlint: 0xffca82,
  },
  {
    p: 0.50, horizon: 0xee9e98, zenith: 0x4b5696, cloud: 0xffc3ae, sunHalo: 0xff8c4a,
    sunPos: [-34, 14, 18], sunColor: 0xff803c, sunInt: 2.65,
    skyLight: 0xd6a8d8, groundLight: 0x5d4f6a, hemiInt: 0.98,
    fillColor: 0x8288cf, fillInt: 0.36, exposure: 1.04, fogNear: 25, fogFar: 78,
    night: 0.68, stars: 0.14, pondTint: 0x7c7ca2, pondGlint: 0xffa666,
  },
  {
    p: 0.58, horizon: 0x243b68, zenith: 0x0a183c, cloud: 0x384e76, sunHalo: 0x6588cc,
    sunPos: [18, 28, 20], sunColor: 0x88a8ff, sunInt: 0.92,
    skyLight: 0x3e65a4, groundLight: 0x1e2d48, hemiInt: 0.64,
    fillColor: 0x4c72bd, fillInt: 0.28, exposure: 1.04, fogNear: 23, fogFar: 76,
    night: 0.96, stars: 0.86, pondTint: 0x375d90, pondGlint: 0xb8d4ff,
  },
  {
    p: 0.74, horizon: 0x192d54, zenith: 0x050e28, cloud: 0x263c62, sunHalo: 0x587ec4,
    sunPos: [16, 34, 18], sunColor: 0x82a6ff, sunInt: 0.98,
    skyLight: 0x3962a6, groundLight: 0x182744, hemiInt: 0.60,
    fillColor: 0x446cb8, fillInt: 0.28, exposure: 1.04, fogNear: 23, fogFar: 74,
    night: 1.0, stars: 1.0, pondTint: 0x2c528c, pondGlint: 0xc2dbff,
  },
  {
    p: 0.92, horizon: 0x2c406a, zenith: 0x0c1b40, cloud: 0x45587c, sunHalo: 0x7892cc,
    sunPos: [24, 24, 18], sunColor: 0x92aaf0, sunInt: 0.90,
    skyLight: 0x4f70a6, groundLight: 0x273452, hemiInt: 0.68,
    fillColor: 0x5b7cbe, fillInt: 0.30, exposure: 1.04, fogNear: 24, fogFar: 76,
    night: 0.90, stars: 0.72, pondTint: 0x3f6090, pondGlint: 0xc0d8ff,
  },
];

// Use a stable seed so paths, planting and shade stay put between visits.
function randomSource() {
  let state = 1314;
  return () => {
    state = Math.imul(state, 1664525) + 1013904223 | 0;
    return (state >>> 0) / 4294967296;
  };
}

function makeRadialBrush(size, stops) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d");
  const half = size / 2;
  const g = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (const [offset, color] of stops) g.addColorStop(offset, color);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}

function freezeStatic(object) {
  object.updateMatrix();
  object.matrixAutoUpdate = false;
  return object;
}

// A six-metre repeat keeps the stonework sharp at walking distance without
// allocating a high-resolution texture for the whole 96-metre landscape.
function paving(random) {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 1024;
  const ctx = tile.getContext("2d");
  ctx.fillStyle = "#998d79";
  ctx.fillRect(0, 0, 1024, 1024);
  for (let row = 0; row < 8; row++) {
    for (let col = 0; col < 4; col++) {
      const x = col * 256;
      const y = row * 128;
      const cut = (row + col) % 2 ? 14 : 0;
      const slab = ctx.createLinearGradient(x, y, x, y + 127);
      slab.addColorStop(0, "#fff6db");
      slab.addColorStop(.05, ["#ebddc1", "#e3d3b2", "#eee1c9", "#e8d6b7"][Math.floor(random() * 4)]);
      slab.addColorStop(.97, ["#e2cfaa", "#daccaf", "#e9dabe"][Math.floor(random() * 3)]);
      slab.addColorStop(1, "#bbab8f");
      ctx.fillStyle = slab;
      ctx.beginPath();
      ctx.moveTo(x + 1 + cut, y + 1);
      ctx.lineTo(x + 241 + cut, y + 1);
      ctx.lineTo(x + 255, y + 15 - cut);
      ctx.lineTo(x + 255, y + 127 - cut);
      ctx.lineTo(x + 255 - cut, y + 127);
      ctx.lineTo(x + 15 - cut, y + 127);
      ctx.lineTo(x + 1, y + 113 + cut);
      ctx.lineTo(x + 1, y + 1 + cut);
      ctx.fill();
    }
  }
  ctx.fillStyle = "#366662";
  ctx.strokeStyle = "#f5c675";
  ctx.lineWidth = 3;
  for (let y = 0; y <= 8; y++) {
    for (let x = 0; x <= 4; x++) {
      if ((y + x) % 2 === 0) continue;
      ctx.save();
      ctx.translate(x * 256, y * 128);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-10, -10, 20, 20);
      ctx.strokeRect(-9, -9, 18, 18);
      ctx.restore();
    }
  }
  for (const color of ["#79573e16", "#fffce030"]) {
    ctx.fillStyle = color;
    for (let i = 0; i < 16000; i++) ctx.fillRect(random() * 1024, random() * 1024, 1 + random() * 5, 1.6);
  }
  const texture = new THREE.CanvasTexture(tile);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function compassRoses() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 768;
  const ctx = canvas.getContext("2d");
  ctx.translate(384, 384);
  ctx.scale(152, 152);
  function disc(r, color) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  disc(2.55, "#936e3c");
  disc(2.46, "#f4ce7b");
  disc(2.4, "#154c4d");
  disc(2.04, "#c38e41");
  disc(1.98, "#fff0ce");
  disc(1.72, "#be9055");
  disc(1.69, "#f4dfb3");
  for (let i = 0; i < 72; i++) {
    ctx.fillStyle = i % 3 ? "#e2be74" : "#ffdf8e";
    ctx.fillRect(-.023, -2.34, .046, i % 3 ? .096 : .226);
    ctx.rotate(TAU / 72);
  }
  for (let i = 0; i < 8; i++) {
    for (const side of [-1, 1]) {
      ctx.fillStyle = side === 1 ? "#17615b" : "#e5a448";
      ctx.strokeStyle = "#0f4849";
      ctx.lineWidth = .032;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * .39, -.64);
      ctx.lineTo(0, i % 2 ? -1.54 : -2.2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.rotate(TAU / 8);
  }
  disc(.34, "#123f44");
  disc(.27, "#ffd17c");
  disc(.16, "#328081");
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.InstancedMesh(new THREE.CircleGeometry(2.5, 96), new THREE.MeshLambertMaterial({ map }), 2);
  for (const [i, z] of [3, 19].entries()) {
    mesh.setMatrixAt(i, new THREE.Matrix4().makeRotationX(-Math.PI / 2).setPosition(0, .014, z));
  }
  mesh.receiveShadow = true;
  return freezeStatic(mesh);
}

function buildTerrainCanvas(random, flowerBeds) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 3072;
  const ctx = canvas.getContext("2d");
  ctx.scale(32, 32);
  ctx.translate(48, 39);
  ctx.fillStyle = "#8abe53";
  ctx.fillRect(-48, -39, 96, 96);

  // Stamp pre-rendered soft radial sprites instead of allocating 2,600 gradients.
  const darkPatch = makeRadialBrush(64, [[0, "#396d4066"], [1, "#75bd5400"]]);
  const lightPatch = makeRadialBrush(64, [[0, "#cce75b88"], [1, "#75bd5400"]]);
  for (let i = 0; i < 2600; i++) {
    const x = random() * 96 - 48;
    const z = random() * 96 - 39;
    const radius = .5 + random() * 5;
    ctx.drawImage(i % 2 ? darkPatch : lightPatch, x - radius, z - radius, radius * 2, radius * 2);
  }

  // Batch grass blades in two fillStyle passes to avoid 68,000 CSS color parses.
  ctx.fillStyle = "#32623629";
  for (let i = 0; i < 34000; i++) {
    ctx.fillRect(random() * 70 - 35, random() * 70 - 25, .045, .085);
  }
  ctx.fillStyle = "#faff9f33";
  for (let i = 0; i < 34000; i++) {
    ctx.fillRect(random() * 70 - 35, random() * 70 - 25, .045, .085);
  }

  // The alpha channel masks the tiled areas. Shadows can still be stamped on top.
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [edge, ink] of [[.54, "#76694c"], [.46, "#f8ebcb"], [.29, "#245855"], [.16, "#efc073"], [.08, "#226663"], [0, "#fff"]]) {
    if (!edge) ctx.globalCompositeOperation = "destination-out";
    ctx.strokeStyle = ink;
    ROADS.forEach((road, i) => {
      ctx.beginPath();
      ctx.lineWidth = (i ? 2.75 : 4.1) + edge;
      road.forEach(([x, z]) => ctx.lineTo(x, z));
      ctx.stroke();
    });
  }
  ctx.globalCompositeOperation = "source-over";
  for (const [x, z, rx, rz] of LAKES) {
    ctx.beginPath();
    ctx.ellipse(x, z, rx, rz, 0, 0, TAU);
    ctx.lineWidth = .79;
    ctx.strokeStyle = "#28533255";
    ctx.stroke();
    ctx.lineWidth = .58;
    ctx.strokeStyle = "#18373588";
    ctx.stroke();
  }

  // Bake soft ground ambient-occlusion contact shadows for trees, lamps, benches, and buildings.
  const shadowBrush = makeRadialBrush(64, [[0, "#134535a8"], [0.55, "#163d2f44"], [1, "#25481c00"]]);
  for (const [x, z] of [...GROVE, ...ALL_LAMPS]) {
    ctx.drawImage(shadowBrush, x - 1.38, z - 1.38, 2.76, 2.76);
  }
  for (const [x, z, size] of flowerBeds) {
    ctx.drawImage(shadowBrush, x - size, z - size, 2 * size, 2 * size);
  }
  const buildingAO = makeRadialBrush(96, [[0, "#102d2880"], [0.58, "#12302946"], [1, "#12302900"]]);
  for (const p of ACADEMY) {
    ctx.save();
    ctx.translate(p.x, p.z);
    ctx.rotate(-p.angle);
    if (p.id === "teaching") {
      // Leave the central archway clear while grounding both flanking gate towers.
      for (const side of [-1, 1]) {
        ctx.drawImage(buildingAO, side * 5.2 - 5.4, -3.4, 10.8, 6.8);
      }
    } else {
      const rx = p.halfWidth * 1.18;
      const rz = Math.max(p.depth * 1.15, 3.6);
      ctx.drawImage(buildingAO, -rx, -rz, rx * 2, rz * 2);
    }
    ctx.restore();
  }
  ctx.drawImage(buildingAO, -7.2, -19.5 - 5.4, 14.4, 10.8);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 8.3, 16.08);
    ctx.rotate(-side * .14);
    ctx.drawImage(shadowBrush, -1.75, -.82, 3.5, 1.64);
    ctx.restore();
  }
  return canvas;
}

function terrain(flowerBeds) {
  if (!cachedTerrainCanvas) cachedTerrainCanvas = buildTerrainCanvas(randomSource(), flowerBeds);
  const texture = new THREE.CanvasTexture(cachedTerrainCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const stone = paving(randomSource());
  const material = new THREE.MeshLambertMaterial({ map: texture });
  material.addEventListener("dispose", () => stone.dispose());
  material.onBeforeCompile = shader => {
    shader.uniforms.paving = { value: stone };
    shader.uniforms.ponds = { value: LAKES.map(lake => new THREE.Vector4(...lake)) };
    shader.vertexShader = "varying vec2 lawnXZ;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nlawnXZ = (modelMatrix * vec4(position, 1.)).xz;");
    shader.fragmentShader = `uniform sampler2D paving; varying vec2 lawnXZ; uniform vec4 ponds[${LAKES.length}];\n` + shader.fragmentShader.replace(
      "#include <map_fragment>", `
        for (int i = 0; i < ${LAKES.length}; i++) {
          vec2 p = (lawnXZ - ponds[i].xy) / ponds[i].zw;
          if (dot(p, p) < .96) discard;
        }
        #include <map_fragment>
        vec3 slabs = texture2D(paving, vMapUv * 16.0).rgb;
        diffuseColor.rgb = mix(slabs, diffuseColor.rgb, diffuseColor.a);
      `);
  };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.z = 9;
  mesh.receiveShadow = true;
  return freezeStatic(mesh);
}

function pond(x, z, rx, rz, shared) {
  const side = x < 0 ? -1 : 1;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: shared.clock,
      uTint: { value: new THREE.Color(0xe6ffff) },
      uSky: { value: new THREE.Color(0xbfe8fe) },
      uZenith: { value: new THREE.Color(0x40a2eb) },
      uGlint: { value: new THREE.Color(0xffffff) },
      uSunDir: shared.sunDir,
      uSunColor: shared.sunColor,
      uNight: shared.night,
      uLampA: { value: new THREE.Vector3(side * 2.64, 2.57, 5.85) },
      uLampB: { value: new THREE.Vector3(side * 2.64, 2.57, 14.7) },
      uLampC: { value: new THREE.Vector3(side * 12.5, 2.57, 3.52) },
      uRise: { value: new THREE.Vector3() },
    },
    vertexShader: `
      varying vec2 vCoord;
      varying vec3 vWorldPos;
      void main() {
        vCoord = position.xy;
        vec4 wp = modelMatrix * vec4(position, 1.);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: `
      uniform float uTime, uNight;
      uniform vec3 uTint, uSky, uZenith, uGlint, uSunDir, uSunColor;
      uniform vec3 uLampA, uLampB, uLampC, uRise;
      varying vec2 vCoord;
      varying vec3 vWorldPos;

      float lampReflect(vec3 lampPos, vec3 viewDir, vec2 waveN) {
        vec3 toLamp = lampPos - vWorldPos;
        float dist = length(toLamp);
        vec3 L = toLamp / max(dist, .001);
        vec3 N = normalize(vec3(waveN.x * .16, 1., waveN.y * .16));
        vec3 H = normalize(L + viewDir);
        float spec = pow(max(dot(N, H), 0.), 64.);
        float nearGlow = exp(-dist * .48) * .30;
        return (spec * 1.35 + nearGlow) * exp(-dist * .16);
      }

      void main() {
        float r = length(vCoord);
        vec2 p = vWorldPos.xz * vec2(1.6, 20.);
        float swell = sin(p.x * 1.3 + p.y * .21 - uTime * .7);
        float phase = p.y + 1.9 * sin(p.x - uTime * .68 + p.y * .084) + .6 * swell + uTime * 1.4;
        float ripple = sin(phase);
        float waveB = cos(vCoord.x * 21. - uTime * .9 + vCoord.y * 22. + swell);
        float waveC = sin(p.x * 6.1 + p.y * .49 + uTime * 1.2 + ripple);
        vec2 waveN = vec2(cos(phase) * .39 + waveB * .35 + waveC * .27, ripple * .61 - waveB * .3 + waveC * .22);
        vec2 delta = vWorldPos.xz - uRise.xy;
        float d = length(delta);
        float front = d - .58 * uRise.z;
        float rings = exp(-18. * front * front) * sin(34. * front + .38 * ripple)
          * smoothstep(.0, .28, uRise.z) * (1. - smoothstep(.4, 2.3, uRise.z));
        waveN += .7 * rings * delta / max(.001, d);

        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 N = normalize(vec3(waveN.x * .085, 1., waveN.y * .085));
        float fresnel = pow(1. - clamp(dot(N, V), 0., 1.), 3.4);

        // Translucent shallow turquoise edge -> deeper sapphire center with subtle caustics.
        float caustic = smoothstep(.65, .98, sin(p.x * 4. + swell + uTime) * cos(p.y * .29 + waveB - uTime * .85));
        vec3 deep = vec3(.008, .19, .38);
        vec3 shallow = vec3(.078, .52, .48);
        vec3 base = mix(deep, shallow, smoothstep(.18, 1., r)) * uTint;
        base += vec3(.10, .20, .18) * caustic * (1. - uNight * .85) * (1. - r * .35) * .30;

        // Sky reflection modulated by Fresnel angle while preserving rich water depth.
        vec3 R = reflect(-V, N);
        vec3 skyRefl = mix(uSky, uZenith, smoothstep(.02, .55, max(R.y, 0.)));
        float reflMix = clamp(.12 + .30 * fresnel, 0., .44) * (1. - r * .32);
        vec3 water = mix(base, skyRefl * .72, reflMix);

        // Directional sun/moon specular sparkle + delicate wave glint.
        vec3 H = normalize(uSunDir + V);
        float sunSpec = pow(max(dot(N, H), 0.), 84.) * (1. - .30 * uNight);
        float gleam = smoothstep(.83, .99, ripple * sin(p.x * 3. + .54 * uTime + p.y * .31 + waveB));
        water += .009 * ripple * uTint + (.26 * gleam * (.62 + .38 * waveC) + .72 * sunSpec) * uGlint;

        // Localized shimmering amber reflections from nearby lakeside streetlamps at dusk/night.
        if (uNight > .02) {
          float warmRefl = lampReflect(uLampA, V, waveN)
            + lampReflect(uLampB, V, waveN)
            + lampReflect(uLampC, V, waveN);
          water += vec3(1., .54, .14) * warmRefl * uNight * .78;
        }

        // Soft overhanging-bank contact shade + crisp shore ripple highlight.
        water *= mix(1., .42, smoothstep(.83, .99, r));
        float wash = r + .013 * swell + .007 * ripple + .009 * sin(1.6 * uTime);
        water += .25 * (1. - smoothstep(.0, .011, abs(wash - .945))) * uTint;

        // Glints, the bank and grazing angles reveal less of the fish below.
        water += (.22 * max(0., rings) - .06 * max(0., -rings)) * uGlint;
        float film = .29 + .33 * fresnel + .36 * gleam + .34 * sunSpec + .2 * uNight + .22 * abs(rings);
        gl_FragColor = vec4(water, mix(min(1., film), 1., smoothstep(.78, .97, r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 80), material);
  lake.position.set(x, .022, z);
  lake.rotation.x = -Math.PI / 2;
  lake.scale.set(rx, rz, 1);
  // A submerged bowl closes the hole in the lawn, even at low angles.
  const bed = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 12, 0, TAU, Math.PI / 2, Math.PI / 2),
    new THREE.MeshLambertMaterial({ color: 0x106d8d, side: THREE.BackSide }));
  bed.rotation.x = Math.PI / 2;
  bed.scale.set(1.01, .82, 1.01);
  bed.position.z = -.022;
  lake.add(freezeStatic(bed));
  return freezeStatic(lake);
}

function skyDome(shared) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: new THREE.Color() },
      zenith: { value: new THREE.Color() },
      cloud: { value: new THREE.Color() },
      sunHalo: { value: new THREE.Color() },
      sunDir: shared.sunDir,
      stars: { value: 0 },
      uNight: shared.night,
      uTime: shared.clock,
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*position, 1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 horizon, zenith, cloud, sunHalo, sunDir;
      uniform float stars, uNight, uTime;
      float hash(vec2 p) {
        vec3 p3 = fract(p.xyx * vec3(.1031,.1030,.0973));
        p3 += dot(p3,p3.yzx+33.33);
        return fract((p3.x+p3.y)*p3.z);
      }
      float noise(vec2 p) {
        vec2 grid = floor(p);
        vec2 t = smoothstep(0.,1.,fract(p));
        return mix(mix(hash(grid), hash(grid+vec2(1,0)), t.x),
                   mix(hash(grid+vec2(0,1)), hash(grid+1.), t.x), t.y);
      }
      float fbm(vec2 p) {
        return .56 * noise(p) + .27 * noise(2.6 * p) + .12 * noise(6.1 * p) + .05 * noise(13. * p);
      }
      float starLayer(vec2 uv, float threshold, float size) {
        vec2 g = floor(uv);
        vec2 f = fract(uv);
        float h = hash(g);
        if (h < threshold) return 0.;
        vec2 offset = vec2(.2 + .6 * hash(g + 17.3), .2 + .6 * hash(g + 43.7));
        float dist = length(f - offset);
        float twinkle = .68 + .32 * sin(uTime * (1.8 + 2.4 * h) + h * 62.8);
        return smoothstep(size, size * .15, dist) * twinkle;
      }
      void main() {
        vec3 d = normalize(direction);
        vec2 p = d.xz * 1.85 / max(d.y + .14, .05) + vec2(uTime * .013, 0.);
        float n = fbm(p);
        vec3 sky = mix(horizon, zenith, smoothstep(-.055, .28, d.y));

        // Atmospheric horizon Mie scattering + crisp glowing sun/moon disc.
        float sunCos = max(dot(d, sunDir), 0.);
        float horizBand = exp(-max(d.y, 0.) * 6.5);
        float wideScatter = pow(sunCos, 4.5) * smoothstep(-.08, .28, d.y) * (.44 + .28 * horizBand) * (1. - .55 * stars);
        float tightGlow = pow(sunCos, 48.) * smoothstep(-.02, .20, d.y) * (.55 - .18 * stars);
        float orb = smoothstep(.9965, .9992, sunCos) * smoothstep(.02, .12, d.y);
        vec3 orbTint = mix(sunHalo * 1.25, vec3(.92, .96, 1.), stars);
        sky += sunHalo * wideScatter + orbTint * (tightGlow * .42 + orb * .88);

        // Directional sunlit cloud shading: silver/golden rims facing the sun, softer cool undersides.
        float cover = smoothstep(-.04, .06, d.y) * smoothstep(.49, .70, n);
        vec2 sunStep = sunDir.xz * .26;
        float nSun = fbm(p + sunStep);
        float cloudLit = clamp(.55 + (n - nSun) * 2.2 + pow(sunCos, 5.) * .42, .15, 1.35);
        vec3 cloudBase = mix(mix(zenith, cloud, .72), cloud, clamp(cloudLit, 0., 1.));
        cloudBase += sunHalo * pow(sunCos, 6.) * .26 * (1. - .7 * stars) * (1. - cover * .35);

        if (stars > .005 && d.y > .02) {
          vec2 sp = vec2(atan(d.x, d.z) * 26., asin(clamp(d.y, -1., 1.)) * 52.);
          float s = starLayer(sp, .925, .18) + .7 * starLayer(sp * 1.9 + 11.4, .945, .15);
          sky += vec3(.90, .95, 1.) * s * 1.28 * stars * smoothstep(.03, .20, d.y) * (1. - .72 * cover);
        }

        // Preserve exact horizon match near d.y <= 0 so distance fog blends seamlessly.
        vec3 finalSky = mix(sky, cloudBase, (.72 - .24 * stars) * cover);
        finalSky = mix(horizon, finalSky, smoothstep(-.06, .04, d.y));
        gl_FragColor = vec4(finalSky, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), material);
  dome.frustumCulled = false;
  // Opaque surfaces can reject covered pixels before the cloud shader runs.
  dome.renderOrder = 1;
  return freezeStatic(dome);
}

function gardenMaterial(sprays, shared) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, alphaToCoverage: true });
  material.customProgramCacheKey = () => "campus-garden-foliage";
  // The original garden atlas uses negative U for trunks and solid interiors.
  material.onBeforeCompile = shader => {
    shader.uniforms.sprays = { value: sprays };
    applyPlantShader(shader, shared.clock);
    shader.uniforms.uWalker = shared.walker;
    shader.uniforms.uSunDir = shared.sunDir;
    shader.uniforms.uSunColor = shared.sunColor;
    shader.uniforms.uNight = shared.night;
    shader.vertexShader = "varying vec3 vLeafWorldPos; varying vec3 vPlant; uniform vec3 uWalker;\n" + shader.vertexShader.replace(
      "#include <project_vertex>", `
      vPlant = position;
      // Grass bends away from a passing foot while each root stays planted.
      if (uv.x < -2.5) {
        vec2 away = instanceMatrix[3].xz - uWalker.xz;
        float press = 1. - smoothstep(.08, .83, dot(away, away));
        vec3 push = vec3(away.x, -.43, away.y) * press * max(0., position.y);
        transformed += push * mat3(instanceMatrix);
      }
      #include <project_vertex>
      vec4 leafWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        leafWp = instanceMatrix * leafWp;
      #endif
      vLeafWorldPos = (modelMatrix * leafWp).xyz;
    `);
    shader.fragmentShader = "varying vec2 leafUV; varying vec3 vLeafWorldPos; varying vec3 vPlant; uniform sampler2D sprays; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uNight; uniform vec3 uWalker;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `
      #include <color_fragment>
      // Ease out only foliage in the sight line to the student or right
      // against the lens. Keep the original canopy in the shadow pass.
      vec3 sight = cameraPosition - uWalker;
      vec3 delta = vLeafWorldPos - uWalker;
      float along = dot(delta, sight) / dot(sight, sight);
      float side = length(delta - sight * along);
      float clearRadius = mix(.79, 1.14, clamp(along, 0., 1.));
      float coverage = mix(1., smoothstep(clearRadius, clearRadius + .72, side), smoothstep(0., .04, along));
      // Continue down to the feet where a low hedge can overlap the legs
      // without intersecting the camera-to-chest ray.
      vec3 legs = vec3(delta.x, max(0., delta.y), delta.z);
      coverage = min(coverage, smoothstep(.28, .92, dot(legs, legs)));
      coverage *= smoothstep(1.35, 2.75, distance(cameraPosition, vLeafWorldPos));
      if (coverage < .06) discard;
      if(leafUV.x >= -.1) {
        vec4 ink = texture2D(sprays, leafUV);
        if(ink.a < .22) discard;
        diffuseColor.a = smoothstep(.22, .64, ink.a);
        diffuseColor.rgb *= ink.rgb * 1.28 / max(ink.a, .58);
      } else if (leafUV.x > -1.1 && leafUV.x < -.9) {
        // Sample grooves in tree space so the grain cannot slide as the trunk bends.
        float grain = dot(vPlant.xz, vec2(37., 27.)) + .94 * sin(vPlant.y * 3.7 + vPlant.z * 8.);
        float ridge = sin(grain) + .55 * sin(grain * 2.23 + vPlant.y * 1.8);
        float nearFade = 1. - smoothstep(.55, 2.65, fwidth(grain));
        float moss = (1. - smoothstep(.04, .67, vPlant.y + .08 * ridge)) * .43;
        diffuseColor.rgb *= 1. + .16 * nearFade * ridge;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.106, .174, .046), moss);
      }
      diffuseColor.a *= coverage;
    `).replace(
      "#include <opaque_fragment>", `
      if(leafUV.x >= -.1) {
        vec3 leafView = normalize(cameraPosition - vLeafWorldPos);
        float sss = pow(max(dot(leafView, -uSunDir), 0.), 3.5) * .22 + .04 * smoothstep(1.4, 5.5, vLeafWorldPos.y);
        outgoingLight += diffuseColor.rgb * uSunColor * (sss + .06) * (1. - .78 * uNight);
      } else if (leafUV.x < -2.5) {
        outgoingLight += vec3(.076, .115, .023) * (1. - .95 * uNight);
      }
      #include <opaque_fragment>
    `);
  };
  return material;
}

// Custom alpha-cutout depth material so trees cast dappled leafy shadows instead of solid quads.
function foliageDepthMaterial(sprays, clock) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.customProgramCacheKey = () => "campus-garden-foliage-depth";
  depth.onBeforeCompile = shader => {
    shader.uniforms.sprays = { value: sprays };
    applyPlantShader(shader, clock);
    shader.fragmentShader = "varying vec2 leafUV; uniform sampler2D sprays;\n" + shader.fragmentShader.replace(
      "#include <alphatest_fragment>", `
      #include <alphatest_fragment>
      if (leafUV.x >= -.1 && texture2D(sprays, leafUV).a < .425) discard;
    `);
  };
  return depth;
}

function plantGarden(scene, models, foliage, foliageDepth, paint, random, windUpdates, plantBatches) {
  const groups = new Map();
  const flowerBeds = [];
  const dummy = new THREE.Object3D();
  function add(name, x, z, scale = 1, rotation = 0, y = 0) {
    if (name === "shrub" || FLOWERS.includes(name)) flowerBeds.push([x, z, 1.25 * scale]);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, rotation, 0);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    let list = groups.get(name);
    if (!list) {
      list = [];
      groups.set(name, list);
    }
    list.push(dummy.matrix.clone());
  }
  for (const [x, z, key, scale] of GROVE) add(key, x, z, scale, random() * TAU);
  for (const [x, z] of ALL_LAMPS) add("lamp", x, z, .83);
  for (const [x, z] of LAKES) {
    add("coping", x, z);
    const side = Math.sign(x);
    for (const [dx, dz, size] of [[2.7, 2.65, .74], [4.32, 1.04, .5], [-2.1, -3.05, .52], [-3.2, 2.3, .42]]) {
      add("rushes", x + side * dx, z + dz, size, side * .6);
    }
  }
  for (const [x, z] of GROVE) {
    for (let i = 0; i < 7; i++) {
      const a = i * TAU / 7;
      add("meadow", x + Math.cos(a) * .95, z + Math.sin(a) * .9, .48 + .36 * random(), a);
    }
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 30; i++) {
      const a = i * TAU / 30;
      const x = 34 + random() * 10;
      const z = 33 + random() * 8;
      // Only the outermost belt uses the low-poly silhouettes, well beyond the walkable area.
      add(i % 3 ? "far_elm" : "far_spruce", Math.cos(a) * x, 8 + Math.sin(a) * z, .58 + random() * .6, a);
      if (i < 18) add(i % 4 ? "elm" : "blossom", side * (24 + random() * 7), i * 3 - 15, .9 + random() * .65, i);
    }
    for (let i = 0; i < 13; i++) {
      const x = (3 + 2.4 * i) * side;
      add(i % 3 ? "spruce" : "elm", x, -18 - random() * 6, .48 + random() * .63, random() * TAU);
    }
    // Southern forest backdrop & avenue framing so rotating south has full depth.
    for (let i = 0; i < 12; i++) {
      const x = (4.1 + 2.25 * i) * side;
      const z = 32.2 + random() * 6.5;
      add(i % 4 === 1 ? "blossom" : i % 3 ? "elm" : "spruce", x, z, .64 + random() * .56, random() * TAU);
    }
    for (const [x, z, key, s] of [
      [19.8, 28.4, "elm", .78], [23.6, 26.8, "blossom", .76], [26.2, 31.2, "spruce", .84],
      [15.4, 31.4, "elm", .66], [3.9, 35.8, "elm", .74], [1.4, 38.6, "spruce", .82],
    ]) {
      add(key, side * x, z, s, random() * TAU);
    }
    for (let i = 0; i < 4; i++) {
      const z = 26.6 + i * 1.9;
      add(FLOWERS[(i + 1) % 4], side * (3.15 + .16 * random()), z, .82 + .2 * random(), Math.PI / 2);
      if (i % 2 === 0) add("shrub", side * 3.85, z, .58);
    }
    for (const [x, z] of [[5.2, 29.4], [15.8, 28.8], [18.4, 24.4]]) {
      add("shrub", side * x, z, .66 + random() * .24);
      add(FLOWERS[Math.floor(random() * 4)], side * x, z - .6, 1.05, side * .25);
    }
    for (let i = 0; i < 19; i++) {
      const x = side * (2.97 + .2 * random());
      const z = -5.4 + 1.6 * i;
      if (z > 1 && z < 5 || z > 17 && z < 21) continue;
      add(FLOWERS[i % 4], x, z, .8 + .24 * random(), Math.PI / 2);
      if (i % 3 === 1) add("shrub", x + .58 * side, z, .53);
    }
    for (const [x, z] of [[7, 4.65], [10.8, 4.57], [13.6, 3.57], [14.1, 6.9], [12.2, 12.55], [7.2, 13.4], [5.3, 14.1], [9, 15.1], [11, 15.1], [15, 20]]) {
      add("shrub", side * x, z, .62 + random() * .28);
      add(FLOWERS[Math.floor(random() * 3)], side * x, z + .65, 1.1, side * .28);
    }
    for (let j = 0; j < 3; j++) {
      add("rail_garden", side * 3.43, 7.1 + 1.96 * j, 1, Math.PI / 2);
      add("lotus", side * (5.4 + random()), 7.6 + j * 1.33, .86, random() * TAU, .027);
      add("lotus", side * (10 + random() * 1.6), 6.7 + j * 1.7, .93, random() * TAU, .027);
      add("rock", side * (10.8 + j * .72), 11.97 - j * .24, .4 + random() * .32, j * .2);
    }
    add("verge_bench", side * 8.3, 16.08, 1.23, side * .14);
  }
  const fallRandom = randomSource();
  for (const [name, matrices] of groups) {
    const original = models[name].scene.children[0];
    const plant = LEAVES.includes(name) || FLOWERS.includes(name) || name === "rushes";
    const instances = new THREE.InstancedMesh(original.geometry, plant ? foliage : paint, matrices.length);
    matrices.forEach((matrix, i) => instances.setMatrixAt(i, matrix));
    instances.castShadow = plant ? ["blossom", "elm", "spruce", "rushes"].includes(name) : name !== "lotus";
    instances.receiveShadow = !LEAVES.includes(name);
    if (name === "lotus") windUpdates.push(floatLotuses(instances));
    if (plant) {
      plantBatches.push({
        wind: bindPlantWind(instances, name),
        cull: bindPlantVisibility(instances, matrices),
      });
      if (instances.castShadow) instances.customDepthMaterial = foliageDepth;
      if (name === "blossom" || name === "elm") windUpdates.push(createLeafFall(scene, instances, name, fallRandom));
    }
    scene.add(freezeStatic(instances));
  }

  scene.add(terrain(flowerBeds));
  addMeadow(scene, foliage, randomSource(), windUpdates);
  // Keep the two hot-air balloons independent so they can gently bob in the sky.
  const balloonProto = models.balloon.scene.children[0];
  return [
    { x: -15, y: 9.0, z: -31, scale: .54, phase: 0 },
    { x: 21, y: 9.7, z: -31, scale: .41, phase: 2.2 },
  ].map(spec => {
    const mesh = new THREE.Mesh(balloonProto.geometry, paint);
    mesh.position.set(spec.x, spec.y, spec.z);
    mesh.rotation.y = .23;
    mesh.scale.setScalar(spec.scale);
    scene.add(mesh);
    return { mesh, baseY: spec.y, phase: spec.phase };
  });
}

function addHills(scene) {
  // Continuous ridges with cool valleys and lighter crests behind the tree line.
  const geometry = new THREE.PlaneGeometry(1, 1, 240, 16);
  const position = geometry.attributes.position;
  const tones = new Float32Array(position.count * 3);
  const valley = new THREE.Color(0x225550);
  const peak = new THREE.Color(0x87af86);
  const color = new THREE.Color();
  for (let i = 0; i < position.count; i++) {
    const a = (position.getX(i) + .5) * TAU;
    const t = .5 - position.getY(i);
    const radius = 40 + 34 * t;
    const ridge = 9 + 2.6 * Math.sin(7 * a + 3 * t) + 1.4 * Math.sin(14 * a - 7 * t)
      + .82 * Math.sin(24 * a + 1) + .45 * Math.cos(51 * a);
    const height = (ridge + 4.5 * t) * Math.sin(t * Math.PI) - 2;
    position.setXYZ(i, radius * Math.sin(a), height, CENTER[1] + radius * Math.cos(a));
    color.lerpColors(valley, peak, Math.max(0, height) / 18).toArray(tones, i * 3);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(tones, 3));
  geometry.computeVertexNormals();
  scene.add(freezeStatic(new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true }))));
}

function lampLights(scene) {
  const glowCanvas = makeRadialBrush(128, [
    [0, "#ffd47a"],
    [.32, "#ff97387a"],
    [.66, "#ff7b2426"],
    [1, "#ff7b2400"],
  ]);
  const map = new THREE.CanvasTexture(glowCanvas);
  const poolMaterial = new THREE.MeshBasicMaterial({
    map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const spots = [
    ...ALL_LAMPS.map(([x, z]) => [x, z, .98]),
    ...DOOR_LIGHTS,
  ];
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(8.4, 8.4), poolMaterial, spots.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.x = -Math.PI / 2;
  spots.forEach(([x, z, scale], i) => {
    dummy.position.set(x, .036, z);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
  });
  scene.add(freezeStatic(pools));

  // Crossed soft volumetric halos centered directly on each glowing lantern glass (y = 2.57m).
  const haloCanvas = makeRadialBrush(96, [
    [0, "#ffe496c4"],
    [.24, "#ffaa3c74"],
    [.58, "#ff822020"],
    [1, "#ff721800"],
  ]);
  const haloMap = new THREE.CanvasTexture(haloCanvas);
  const haloMaterial = new THREE.MeshBasicMaterial({
    map: haloMap, transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
  const halos = new THREE.InstancedMesh(new THREE.PlaneGeometry(1.78, 1.78), haloMaterial, ALL_LAMPS.length * 2);
  ALL_LAMPS.forEach(([x, z], i) => {
    for (let k = 0; k < 2; k++) {
      dummy.position.set(x, 2.57, z);
      dummy.rotation.set(0, k * Math.PI / 2 + Math.PI / 4, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      halos.setMatrixAt(i * 2 + k, dummy.matrix);
    }
  });
  halos.visible = false;
  scene.add(freezeStatic(halos));

  return { pools, poolMaterial, halos, haloMaterial };
}

// GPU-animated atmospheric particles: warm twinkling fireflies at dusk/night,
// and delicate drifting sun-motes in golden daylight — zero per-frame CPU uploads.
function createAtmosphereParticles(scene, random, shared) {
  const count = 88;
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const kinds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const pondCluster = i < 40;
    const side = i % 2 ? 1 : -1;
    positions[i * 3] = pondCluster ? side * (4.5 + random() * 9.5) : (random() * 38 - 19);
    positions[i * 3 + 1] = .75 + random() * 2.5;
    positions[i * 3 + 2] = pondCluster ? (4.5 + random() * 11) : (-5 + random() * 30);
    phases[i] = random() * TAU;
    kinds[i] = i < 64 ? 1.0 : 0.0; // 1 = night firefly, 0 = daytime golden mote
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aKind", new THREE.BufferAttribute(kinds, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: shared.clock,
      uNight: shared.night,
      uSunColor: shared.sunColor,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
    },
    vertexShader: `
      attribute float aPhase;
      attribute float aKind;
      uniform float uTime, uNight, uPixelRatio;
      varying float vAlpha;
      varying float vKind;
      void main() {
        vec3 p = position;
        p.x += sin(uTime * .52 + aPhase) * .72;
        p.y += sin(uTime * 1.08 + aPhase * 1.7) * .32;
        p.z += cos(uTime * .46 + aPhase) * .68;
        vec4 mv = modelViewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mv;

        float blink = .48 + .52 * sin(uTime * (1.7 + .6 * fract(aPhase)) + aPhase * 3.1);
        float nightAlpha = smoothstep(.18, .65, uNight) * .80 * blink;
        // Delicate golden motes appear softly around dawn/dusk golden hour without cluttering noon.
        float goldenHour = smoothstep(.02, .22, uNight) * (1. - smoothstep(.55, .82, uNight));
        float dayAlpha = goldenHour * .26 * (.6 + .4 * sin(uTime * .9 + aPhase));
        vAlpha = mix(dayAlpha, nightAlpha, aKind);
        vKind = aKind;
        float baseSize = mix(7.5, 14.5, aKind);
        gl_PointSize = clamp(baseSize * uPixelRatio * (18. / max(-mv.z, 1.)), 2., 24.);
      }`,
    fragmentShader: `
      uniform vec3 uSunColor;
      varying float vAlpha;
      varying float vKind;
      void main() {
        if (vAlpha < .01) discard;
        float d = length(gl_PointCoord - .5) * 2.;
        if (d > 1.) discard;
        float glow = exp(-d * d * 4.2);
        vec3 firefly = mix(vec3(1., .64, .18), vec3(1., .95, .64), glow);
        vec3 mote = mix(uSunColor, vec3(1., .98, .9), .45);
        gl_FragColor = vec4(mix(mote, firefly, vKind), glow * vAlpha);
      }`,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(freezeStatic(points));
  return { points, material };
}

function sampleLight(progress) {
  const p = ((progress % 1) + 1) % 1;
  let i = LIGHT_KEYS.length - 1;
  while (i > 0 && LIGHT_KEYS[i].p > p) i--;
  const a = LIGHT_KEYS[i];
  const b = LIGHT_KEYS[(i + 1) % LIGHT_KEYS.length];
  const span = (b.p > a.p ? b.p : b.p + 1) - a.p;
  const dist = p >= a.p ? p - a.p : p + 1 - a.p;
  return [a, b, span > 0 ? dist / span : 0];
}

function fetchGlbBuffer(key) {
  let pending = glbBufferCache.get(key);
  if (!pending) {
    pending = fetch(BASE + key + ".glb").then(res => {
      if (!res.ok) throw new Error(`Failed to load ${key}.glb (${res.status})`);
      return res.arrayBuffer();
    }).catch(err => {
      glbBufferCache.delete(key);
      throw err;
    });
    glbBufferCache.set(key, pending);
  }
  return pending;
}

function loadSpraysImage() {
  if (!spraysImagePromise) {
    spraysImagePromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = err => {
        spraysImagePromise = null;
        reject(err);
      };
      img.src = BASE + "leaf_sprays.svg";
    });
  }
  return spraysImagePromise;
}

async function loadModels(signal) {
  const loader = new GLTFLoader();
  const entries = await Promise.all([...MODELS].map(async key => {
    const buffer = await fetchGlbBuffer(key);
    signal?.throwIfAborted();
    return [key, await loader.parseAsync(buffer, BASE)];
  }));
  return Object.fromEntries(entries);
}

export async function buildGarden(signal) {
  // Pending downloads are shared with the next visit. Parsing and building
  // detached scenes, however, just competes with the new route.
  const [models, spraysImage] = await Promise.all([loadModels(signal), loadSpraysImage()]);
  signal?.throwIfAborted();
  const sprays = new THREE.Texture(spraysImage);
  sprays.flipY = false;
  sprays.colorSpace = THREE.SRGBColorSpace;
  sprays.anisotropy = 4;
  sprays.needsUpdate = true;

  const scene = new THREE.Scene();
  const clock = { value: 0 };
  const night = { value: 0 };
  const sunDir = { value: new THREE.Vector3(-18, 36, 22).normalize() };
  const sunColor = { value: new THREE.Color(0xfff5e0) };
  const skyColor = { value: new THREE.Color(0xbfe8fe) };
  const walker = { value: new THREE.Vector3() };
  const shared = { clock, night, sunDir, sunColor, skyColor, walker };
  const random = randomSource();

  const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  paint.customProgramCacheKey = () => "campus-garden-paint";
  // The supplied meshes use a small vertex palette for lamps, glazing, and brass trim.
  paint.onBeforeCompile = shader => {
    shader.uniforms.night = night;
    shader.uniforms.uSunDir = sunDir;
    shader.uniforms.uSunColor = sunColor;
    shader.uniforms.uSkyColor = skyColor;
    shader.vertexShader = "varying float glow; varying float vPane; varying float vBrass; varying vec3 vWorldPos; varying vec3 vWorldNormal;\n" + shader.vertexShader.replace(
      "#include <color_vertex>", `
        #include <color_vertex>
        // The opaque architectural meshes store baked ambient occlusion in
        // COLOR_0.a. Keep the original RGB for the window and lantern palette.
        #ifdef USE_COLOR_ALPHA
          vColor.rgb *= mix(.19, 1., color.a);
        #endif
        vec3 c = floor(color.rgb * 255. + .5);
        bool windowPane = c == vec3(26,83,87) || c == vec3(57,186,194) ||
          c == vec3(10,48,69) || c == vec3(20,106,154) ||
          c == vec3(3,19,38) || c == vec3(6,41,83) || c == vec3(10,60,72) ||
          c == vec3(40,125,134) || c == vec3(19,58,61);
        vPane = windowPane ? 1.0 : 0.0;
        vBrass = (c == vec3(255,198,68) || c == vec3(242,118,15)) ? 1.0 : 0.0;
        glow = c == vec3(255,188,68) ? 1.85 : windowPane ? .62 + .0030 * c.b : 0.;
      `).replace(
      "#include <project_vertex>", `
        #include <project_vertex>
        vec4 paintWp = vec4(transformed, 1.0);
        vec3 paintWn = objectNormal;
        #ifdef USE_INSTANCING
          paintWp = instanceMatrix * paintWp;
          paintWn = mat3(instanceMatrix) * paintWn;
        #endif
        vWorldPos = (modelMatrix * paintWp).xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * paintWn);
      `);
    shader.fragmentShader = "uniform float night; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform vec3 uSkyColor; varying float glow; varying float vPane; varying float vBrass; varying vec3 vWorldPos; varying vec3 vWorldNormal;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        float cozyGrad = 1.0 + .16 * sin(vWorldPos.x * .9 + vWorldPos.z * .7) - .06 * clamp(vWorldPos.y * .15, 0., 1.);
        totalEmissiveRadiance += night * vec3(1., .42, .07) * glow * mix(1.0, cozyGrad, vPane);
      `).replace(
      "#include <aomap_fragment>", `
        #include <aomap_fragment>
        // Soft ground-contact ambient occlusion lifts architectural readability.
        float groundAO = mix(.82, 1.0, smoothstep(0.0, 1.35, vWorldPos.y));
        reflectedLight.indirectDiffuse *= groundAO;
      `).replace(
      "#include <opaque_fragment>", `
        vec3 N = normalize(vWorldNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = normalize(cameraPosition - vWorldPos);
        float ndv = clamp(dot(N, V), 0., 1.);
        float fresnel = pow(1. - ndv, 3.0);
        vec3 H = normalize(uSunDir + V);
        // Subtle sky glazing sheen on windows during daylight + warm specular glint on brass crests.
        if (vPane > .5) {
          float glassSpec = pow(max(dot(N, H), 0.), 36.) * .42;
          vec3 R = reflect(-V, N);
          float sky = smoothstep(-.32, .23, R.y + .08 * sin(R.x * 19. + R.z * 12.));
          outgoingLight += (uSkyColor * (.056 + .19 * sky + .25 * fresnel) + uSunColor * glassSpec) * (1. - .94 * night);
        } else if (vBrass > .5) {
          float brassSpec = pow(max(dot(N, H), 0.), 25.) * .68 * (1. - .55 * night);
          outgoingLight += uSunColor * (brassSpec + .06 * fresnel) + night * vec3(.09, .048, .012);
        }
        // Soft sun-facing architectural rim highlight.
        float rim = fresnel * smoothstep(-.1, .85, dot(N, uSunDir)) * (.16 - .06 * night);
        outgoingLight += uSunColor * rim;
        #include <opaque_fragment>
      `);
  };

  const foliage = gardenMaterial(sprays, shared);
  const foliageDepth = foliageDepthMaterial(sprays, clock);
  const lakes = LAKES.map(lake => pond(...lake, shared));
  const windUpdates = [addKoi(scene, clock, lakes)];
  const dome = skyDome(shared);
  scene.add(compassRoses(), ...lakes, dome);
  const plantBatches = [];
  const balloons = plantGarden(scene, models, foliage, foliageDepth, paint, random, windUpdates, plantBatches);
  addHills(scene);
  const lamps = lampLights(scene);
  const particles = createAtmosphereParticles(scene, random, shared);

  let conservatoryGlass = null;
  const buildings = ACADEMY.map(p => {
    const model = models[p.model].scene;
    model.position.set(p.x, 0, p.z);
    model.rotation.y = p.angle;
    model.scale.setScalar(p.scale);
    model.userData.place = p;
    model.traverse(node => {
      if (!node.isMesh) return;
      node.material = paint;
      node.castShadow = node.receiveShadow = true;
      if (node.name === "Patina") windUpdates.push(bindPennants(node, p));
      if (node.name === "Panes") {
        conservatoryGlass = new THREE.MeshPhongMaterial({
          color: 0xa7f4fb, emissive: 0xffa43b, emissiveIntensity: 0, shininess: 96, specular: 0xe6fbff,
          transparent: true, opacity: .36, side: THREE.DoubleSide, depthWrite: false,
        });
        node.material = conservatoryGlass;
      }
    });
    scene.add(model);
    return model;
  });
  const school = models.scriptorium.scene.clone();
  school.position.set(0, 0, -19.5);
  school.scale.setScalar(1);
  school.rotation.y = 0;
  school.userData.place = ACADEMY[0];
  scene.add(school);
  buildings.push(school);

  const orrery = buildings[2].getObjectByName("Orrery");
  const clockHands = [buildings[6], school]
    .map(b => ({ hour: b.getObjectByName("Hour"), minute: b.getObjectByName("Minute") }))
    .filter(pair => pair.hour && pair.minute);

  const character = models["char-student-01"];
  const student = character.scene;
  student.traverse(node => {
    if (!node.isMesh) return;
    node.receiveShadow = true;
    // Soft moonlit edge on the animated silhouette, independent of nearby lamps.
    node.material.onBeforeCompile = shader => {
      shader.uniforms.night = night;
      shader.fragmentShader = "uniform float night;\n" + shader.fragmentShader.replace(
        "#include <opaque_fragment>", `
          float rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.7);
          outgoingLight += night * (diffuseColor.rgb * .115 + vec3(.09, .154, .27) * rim);
          #include <opaque_fragment>
        `);
    };
  });
  const bag = models.explorer_pack.scene;
  bag.children[0].material = paint;
  student.getObjectByName("UpperChest")?.add(bag);
  student.scale.multiplyScalar(1.16);
  student.rotation.y = Math.PI;
  scene.add(student);
  const mixer = new THREE.AnimationMixer(student);
  const actions = Object.fromEntries(character.animations.filter(clip => ["idle", "walk", "run"].includes(clip.name))
    .map(clip => [clip.name, mixer.clipAction(clip)]));
  actions.idle.play();

  const ambient = new THREE.HemisphereLight(0xfff9eb, 0xc9dadf, 2.02);
  const sun = new THREE.DirectionalLight(0xfff5e0, 2.72);
  sun.target.position.set(CENTER[0], 0, CENTER[1]);
  sun.position.set(-18, 36, CENTER[1] + 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 108 });
  sun.shadow.bias = -.0003;
  sun.shadow.normalBias = .042;
  sun.shadow.radius = 2.6;

  // Opposite-side cool sky/twilight fill light (no shadow map) for crisp architectural relief.
  const fillLight = new THREE.DirectionalLight(0xa6d8ff, 0.52);
  fillLight.target.position.set(CENTER[0], 0, CENTER[1]);
  fillLight.position.set(18, 22, CENTER[1] - 18);

  // Two non-shadow warm point lights for dusk/night: one on the central compass plaza
  // and one that smoothly follows the lamp/doorway nearest to the student.
  const plazaLamp = new THREE.PointLight(0xff9a3c, 0, 17, 1.85);
  plazaLamp.position.set(0, 3.1, 3);
  plazaLamp.visible = false;
  const nearLamp = new THREE.PointLight(0xff9636, 0, 13.5, 1.85);
  nearLamp.position.set(2.64, 2.65, 14.7);
  nearLamp.visible = false;

  scene.add(ambient, sun, sun.target, fillLight, fillLight.target, plazaLamp, nearLamp);
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0xd9f2fa, 35, 96);

  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const lerpColor = (target, hexA, hexB, t) => target.lerpColors(cA.set(hexA), cB.set(hexB), t);
  const lerpNum = (a, b, t) => a + (b - a) * t;
  let currentExposure = 1.05;

  function setLight(progress) {
    const [a, b, t] = sampleLight(progress);
    const nightVal = lerpNum(a.night, b.night, t);
    const starsVal = lerpNum(a.stars, b.stars, t);
    night.value = nightVal;
    currentExposure = lerpNum(a.exposure, b.exposure, t);

    const lampOn = nightVal > .02;
    lamps.pools.visible = lampOn;
    lamps.poolMaterial.opacity = .62 * nightVal;
    lamps.halos.visible = nightVal > .04;
    lamps.haloMaterial.opacity = .52 * Math.max(0, (nightVal - .04) / .96);
    plazaLamp.visible = nearLamp.visible = lampOn;
    plazaLamp.intensity = 3.8 * nightVal;
    nearLamp.intensity = 3.2 * nightVal;

    if (conservatoryGlass) {
      conservatoryGlass.emissiveIntensity = .52 * nightVal;
      conservatoryGlass.opacity = .36 + .16 * nightVal;
    }

    const sx = lerpNum(a.sunPos[0], b.sunPos[0], t);
    const sy = lerpNum(a.sunPos[1], b.sunPos[1], t);
    const sz = lerpNum(a.sunPos[2], b.sunPos[2], t);
    sun.position.set(CENTER[0] + sx, sy, CENTER[1] + sz);
    lerpColor(sun.color, a.sunColor, b.sunColor, t);
    sun.intensity = lerpNum(a.sunInt, b.sunInt, t);
    sunDir.value.set(sx, sy, sz).normalize();
    sunColor.value.copy(sun.color);

    fillLight.position.set(CENTER[0] - sx * .72, Math.max(12, sy * .62), CENTER[1] - sz * .72);
    lerpColor(fillLight.color, a.fillColor, b.fillColor, t);
    fillLight.intensity = lerpNum(a.fillInt, b.fillInt, t);

    lerpColor(ambient.color, a.skyLight, b.skyLight, t);
    lerpColor(ambient.groundColor, a.groundLight, b.groundLight, t);
    ambient.intensity = lerpNum(a.hemiInt, b.hemiInt, t);

    const colors = dome.material.uniforms;
    lerpColor(colors.horizon.value, a.horizon, b.horizon, t);
    lerpColor(colors.zenith.value, a.zenith, b.zenith, t);
    lerpColor(colors.cloud.value, a.cloud, b.cloud, t);
    lerpColor(colors.sunHalo.value, a.sunHalo, b.sunHalo, t);
    colors.stars.value = starsVal;
    skyColor.value.copy(colors.horizon.value);

    scene.background.copy(colors.horizon.value);
    scene.fog.color.copy(colors.horizon.value);
    scene.fog.near = lerpNum(a.fogNear, b.fogNear, t);
    scene.fog.far = lerpNum(a.fogFar, b.fogFar, t);

    for (const lake of lakes) {
      lerpColor(lake.material.uniforms.uTint.value, a.pondTint, b.pondTint, t);
      lake.material.uniforms.uSky.value.copy(colors.horizon.value);
      lake.material.uniforms.uZenith.value.copy(colors.zenith.value);
      lerpColor(lake.material.uniforms.uGlint.value, a.pondGlint, b.pondGlint, t);
    }

    // Sync clock tower hands to campus time (progress 0 = 06:00).
    const hours = (6 + (((progress % 1) + 1) % 1) * 24) % 24;
    const hourAngle = -.938 - (hours % 12) / 12 * TAU;
    const minuteAngle = 1.080 - (hours % 1) * TAU;
    for (const hands of clockHands) {
      hands.hour.rotation.z = hourAngle;
      hands.minute.rotation.z = minuteAngle;
    }
    return currentExposure;
  }

  let windPaused = false;
  const frustum = new THREE.Frustum();
  const viewProjection = new THREE.Matrix4();
  const previousView = new THREE.Matrix4();
  function updateAmbient(time, reducedMotion, playerPos, camera) {
    if (playerPos) walker.value.set(playerPos[0], 1.08, playerPos[1]);
    viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const moved = !viewProjection.equals(previousView);
    if (moved) {
      previousView.copy(viewProjection);
      frustum.setFromProjectionMatrix(viewProjection);
    }
    for (const batch of plantBatches) {
      const reordered = moved && batch.cull(frustum);
      // Wind attributes follow the new instance order even while paused.
      if (reordered || !windPaused || !reducedMotion) batch.wind(time);
    }
    // Sample once on pause to hide loose petals, then keep the GPU buffers still.
    if (!windPaused || !reducedMotion) {
      for (const update of windUpdates) update(time, reducedMotion, playerPos);
      windPaused = reducedMotion;
    }
    if (!reducedMotion) {
      if (orrery) orrery.rotation.y = time * .32;
      for (const balloon of balloons) {
        balloon.mesh.position.y = balloon.baseY + Math.sin(time * .65 + balloon.phase) * .45;
        balloon.mesh.rotation.y = .23 + Math.sin(time * .35 + balloon.phase) * .12;
      }
    }
    if (nearLamp.visible && playerPos) {
      let bestDist = Infinity;
      let bx = 2.64;
      let bz = 14.7;
      for (const [lx, lz] of LIGHT_ANCHORS) {
        const d = (lx - playerPos[0]) ** 2 + (lz - playerPos[1]) ** 2;
        if (d < bestDist) {
          bestDist = d;
          bx = lx;
          bz = lz;
        }
      }
      const dx = (bx - nearLamp.position.x) * .15;
      const dz = (bz - nearLamp.position.z) * .15;
      nearLamp.position.x += dx;
      nearLamp.position.z += dz;
      return moved || Math.abs(dx) > 1e-6 || Math.abs(dz) > 1e-6;
    }
    return moved;
  }

  function setPixelRatio(ratio) {
    particles.material.uniforms.uPixelRatio.value = ratio;
  }

  function dispose() {
    mixer.stopAllAction();
    sprays.dispose();
    foliageDepth.dispose();
    sun.shadow.dispose();
    const resources = new Set();
    scene.traverse(node => {
      if (node.isInstancedMesh) node.dispose();
      if (node.isSkinnedMesh) node.skeleton.dispose();
      if (!node.isMesh && !node.isLine && !node.isPoints) return;
      resources.add(node.geometry);
      resources.add(node.material);
      if (node.material.map) resources.add(node.material.map);
    });
    resources.forEach(resource => resource.dispose());
  }
  return {
    scene, student, buildings, sun, night, clock, mixer, actions,
    setLight, updateAmbient, setPixelRatio, dispose,
    get exposure() { return currentExposure; },
  };
}
