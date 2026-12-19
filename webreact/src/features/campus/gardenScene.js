import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY, CENTER, GROVE, LAKES, LAMPS, ROADS } from "./academyMap.js";

const BASE = "/assets/campus/";
const TAU = 2 * Math.PI;
const LEAVES = ["elm", "spruce", "blossom", "shrub", "verge_rose"];
const FLOWERS = ["verge_blue", "verge_coral", "verge_gold", "verge_rose"];
const MODELS = new Set([
  ...ACADEMY.map(p => p.model), ...LEAVES, ...FLOWERS,
  "lamp", "lotus", "rail_garden", "verge_bench", "rock", "balloon", "explorer_pack", "char-student-01",
]);

const SOUTH_LAMPS = [-1, 1].flatMap(side => [[side * 2.64, 26.2], [side * 2.64, 31.2]]);
const ALL_LAMPS = [...LAMPS, ...SOUTH_LAMPS];

// Continuous 24-hour lighting keyframes (progress 0 = 06:00, 0.28 = 12:43, 0.50 = 18:00, 0.74 = 23:46).
const LIGHT_KEYS = [
  {
    p: 0.00, horizon: 0xf6be98, zenith: 0x5678b5, cloud: 0xffddba, sunHalo: 0xffa657,
    sunPos: [34, 14, 16], sunColor: 0xff9f54, sunInt: 1.85,
    skyLight: 0xffd9bd, groundLight: 0x747082, hemiInt: 1.24,
    night: 0.45, stars: 0.18, pondTint: 0x8e86a4, pondGlint: 0xffc17d,
  },
  {
    p: 0.03, horizon: 0xffd5a8, zenith: 0x679cd8, cloud: 0xffecd0, sunHalo: 0xffb86c,
    sunPos: [32, 18, 18], sunColor: 0xffb266, sunInt: 2.38,
    skyLight: 0xffe6cc, groundLight: 0x90969d, hemiInt: 1.48,
    night: 0.20, stars: 0.0, pondTint: 0xaab4ca, pondGlint: 0xffd18a,
  },
  {
    p: 0.12, horizon: 0xcbeaff, zenith: 0x4ca6e8, cloud: 0xfffef5, sunHalo: 0xfff2cc,
    sunPos: [20, 29, 22], sunColor: 0xffe9c6, sunInt: 2.40,
    skyLight: 0xeefbff, groundLight: 0xbccfd6, hemiInt: 1.80,
    night: 0.0, stars: 0.0, pondTint: 0xdcffff, pondGlint: 0xffffff,
  },
  {
    p: 0.28, horizon: 0xbfe8fe, zenith: 0x44a6eb, cloud: 0xfffef6, sunHalo: 0xfff8de,
    sunPos: [-18, 36, 22], sunColor: 0xfff3dc, sunInt: 2.35,
    skyLight: 0xf4ffff, groundLight: 0xc5d8dc, hemiInt: 1.95,
    night: 0.0, stars: 0.0, pondTint: 0xe6ffff, pondGlint: 0xffffff,
  },
  {
    p: 0.44, horizon: 0xfad4b0, zenith: 0x5d90cc, cloud: 0xffe6c4, sunHalo: 0xffbe73,
    sunPos: [-29, 22, 20], sunColor: 0xffbb70, sunInt: 2.32,
    skyLight: 0xffe6cf, groundLight: 0x9d97a2, hemiInt: 1.48,
    night: 0.16, stars: 0.0, pondTint: 0xb3b4c6, pondGlint: 0xffca82,
  },
  {
    p: 0.50, horizon: 0xee9e98, zenith: 0x515b98, cloud: 0xffc3ae, sunHalo: 0xff8c4a,
    sunPos: [-34, 14, 18], sunColor: 0xff8544, sunInt: 2.45,
    skyLight: 0xdcb2dc, groundLight: 0x6b5c78, hemiInt: 1.08,
    night: 0.68, stars: 0.14, pondTint: 0x7c7ca2, pondGlint: 0xffa666,
  },
  {
    p: 0.58, horizon: 0x243b68, zenith: 0x0a183c, cloud: 0x384e76, sunHalo: 0x5f7fc2,
    sunPos: [18, 28, 20], sunColor: 0x8eaeff, sunInt: 0.82,
    skyLight: 0x466eae, groundLight: 0x253552, hemiInt: 0.68,
    night: 0.96, stars: 0.86, pondTint: 0x3f6596, pondGlint: 0xb8d4ff,
  },
  {
    p: 0.74, horizon: 0x192d54, zenith: 0x050e28, cloud: 0x263c62, sunHalo: 0x5073b8,
    sunPos: [16, 34, 18], sunColor: 0x88acff, sunInt: 0.88,
    skyLight: 0x426db2, groundLight: 0x1f304f, hemiInt: 0.64,
    night: 1.0, stars: 1.0, pondTint: 0x355a90, pondGlint: 0xc2dbff,
  },
  {
    p: 0.92, horizon: 0x2c406a, zenith: 0x0c1b40, cloud: 0x45587c, sunHalo: 0x7892cc,
    sunPos: [24, 24, 18], sunColor: 0x97aef0, sunInt: 0.82,
    skyLight: 0x5879b0, groundLight: 0x2f3c5a, hemiInt: 0.74,
    night: 0.90, stars: 0.72, pondTint: 0x496896, pondGlint: 0xc0d8ff,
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

function paving(ground, random) {
  const tile = document.createElement("canvas");
  tile.width = 256;
  tile.height = 256;
  const ctx = tile.getContext("2d");
  ctx.fillStyle = "#b6a882";
  ctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 8; row++) {
    for (let col = -1; col < 4; col++) {
      const x = col * 64 + (row % 2) * 32;
      const y = row * 32;
      ctx.fillStyle = "#fff5d0";
      ctx.fillRect(x, y, 63, 31);
      ctx.fillStyle = ["#e4d3ae", "#f2e5c5", "#eadabb", "#ebddbe"][Math.floor(random() * 4)];
      ctx.fillRect(x + 1, y + 2, 62, 29);
    }
  }
  const pattern = ground.createPattern(tile, "repeat");
  pattern.setTransform(new DOMMatrix().scale(1 / 44));
  return pattern;
}

function drawCompass(ctx, x, z) {
  ctx.save();
  ctx.translate(x, z);
  for (const [r, color] of [[2.48, "#a59161"], [2.39, "#225b59"], [2.14, "#e9b762"], [2.06, "#fff1c8"]]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
  }
  for (let i = 0; i < 8; i++) {
    for (const side of [-1, 1]) {
      ctx.fillStyle = side === 1 ? "#17615b" : "#dfaa48";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(side * .39, -.64);
      ctx.lineTo(0, i % 2 ? -1.5 : -2.27);
      ctx.fill();
    }
    ctx.rotate(TAU / 8);
  }
  ctx.restore();
}

// Bake the tiled paths and contact shadows once into a single ground texture.
function terrain(random) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 3072;
  const ctx = canvas.getContext("2d");
  ctx.scale(32, 32);
  ctx.translate(48, 39);
  ctx.fillStyle = "#8abe53";
  ctx.fillRect(-48, -39, 96, 96);
  for (let i = 0; i < 2600; i++) {
    const x = random() * 96 - 48;
    const z = random() * 96 - 39;
    const radius = .5 + random() * 5;
    const color = ctx.createRadialGradient(x, z, 0, x, z, radius);
    color.addColorStop(0, i % 2 ? "#396d4066" : "#cce75b88");
    color.addColorStop(1, "#75bd5400");
    ctx.fillStyle = color;
    ctx.fillRect(x - radius, z - radius, radius * 2, radius * 2);
  }
  for (let i = 0; i < 68000; i++) {
    ctx.fillStyle = i % 2 ? "#32623629" : "#faff9f33";
    ctx.fillRect(random() * 70 - 35, random() * 70 - 25, .045, .085);
  }
  const tiles = paving(ctx, random);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const [edge, ink] of [[.46, "#b7a478"], [.38, "#fbefcb"], [.23, "#226663"], [.12, "#efc073"], [.06, "#226663"], [0, tiles]]) {
    ctx.strokeStyle = ink;
    ROADS.forEach((road, i) => {
      ctx.beginPath();
      ctx.lineWidth = (i ? 2.75 : 4.1) + edge;
      road.forEach(([x, z]) => ctx.lineTo(x, z));
      ctx.stroke();
    });
  }
  for (const [x, z] of [[0, 3], [0, 19]]) drawCompass(ctx, x, z);
  for (const [x, z, rx, rz] of LAKES) {
    ctx.beginPath();
    ctx.ellipse(x, z, rx, rz, 0, 0, TAU);
    ctx.lineWidth = .38;
    ctx.strokeStyle = "#a0bf67";
    ctx.stroke();
    ctx.lineWidth = .15;
    ctx.strokeStyle = "#f5dba9";
    ctx.stroke();
  }
  for (const [x, z] of [...GROVE, ...ALL_LAMPS]) {
    const shadow = ctx.createRadialGradient(x, z, 0, x, z, 1.35);
    shadow.addColorStop(0, "#134535ab");
    shadow.addColorStop(1, "#25481c00");
    ctx.fillStyle = shadow;
    ctx.fillRect(x - 1.35, z - 1.35, 2.7, 2.7);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(96, 96), new THREE.MeshLambertMaterial({ map: texture }));
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.z = 9;
  mesh.receiveShadow = true;
  return mesh;
}

function pond(x, z, rx, rz, clock) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: clock,
      uTint: { value: new THREE.Color(0xe6ffff) },
      uSky: { value: new THREE.Color(0xbfe8fe) },
      uGlint: { value: new THREE.Color(0xffffff) },
    },
    vertexShader: `
      varying vec2 vCoord;
      void main() {
        vCoord = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTint, uSky, uGlint;
      varying vec2 vCoord;
      void main() {
        float r = length(vCoord);
        vec2 p = vCoord * vec2(7., 115.);
        float ripple = sin(p.y + 2.*sin(p.x - uTime*.68 + p.y*.084) + uTime*1.4);
        float gleam = smoothstep(.85, .99, ripple * sin(p.x * 3. + .54 * uTime + p.y * .31));
        vec3 base = mix(vec3(.02, .32, .49), vec3(.14, .62, .59), smoothstep(.18, 1., r));
        vec3 water = mix(base * uTint, uSky * .62, .22 * (1. - r * .55));
        water += .012 * ripple * uTint + .44 * gleam * uGlint + .11 * smoothstep(.966, .995, r + .016 * ripple) * uTint;
        gl_FragColor = vec4(water, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const lake = new THREE.Mesh(new THREE.CircleGeometry(1, 80), material);
  lake.position.set(x, .022, z);
  lake.rotation.x = -Math.PI / 2;
  lake.scale.set(rx, rz, 1);
  return lake;
}

function skyDome(clock) {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: {
      horizon: { value: new THREE.Color() },
      zenith: { value: new THREE.Color() },
      cloud: { value: new THREE.Color() },
      sunHalo: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3(0, 1, 0) },
      stars: { value: 0 },
      uTime: clock,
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
      uniform float stars, uTime;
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
        vec2 p = d.xz * 1.85 / max(d.y+.14,.05) + vec2(uTime*.013,0.);
        float n = .56*noise(p)+.27*noise(2.6*p)+.12*noise(6.1*p)+.05*noise(13.*p);
        vec3 sky = mix(horizon, zenith, smoothstep(-.055,.26,d.y));
        float sunGlow = pow(max(dot(d, sunDir), 0.), 6.) * smoothstep(-.08, .28, d.y) * (1. - .6 * stars);
        sky += sunHalo * sunGlow * .42;
        float cover = smoothstep(-.04,.05,d.y) * smoothstep(.49,.7,n);
        if (stars > .005 && d.y > .02) {
          vec2 sp = vec2(atan(d.x, d.z) * 26., asin(clamp(d.y, -1., 1.)) * 52.);
          float s = starLayer(sp, .925, .18) + .7 * starLayer(sp * 1.9 + 11.4, .945, .15);
          sky += vec3(.90, .95, 1.) * s * 1.25 * stars * smoothstep(.03, .20, d.y) * (1. - .72 * cover);
        }
        gl_FragColor = vec4(mix(sky, cloud, (.72 - .24 * stars) * cover), 1.);
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), material);
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}

function gardenMaterial(sprays, clock) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // The original garden atlas uses negative U for trunks and solid interiors.
  material.onBeforeCompile = shader => {
    shader.uniforms.sprays = { value: sprays };
    shader.uniforms.gardenTime = clock;
    shader.vertexShader = "varying vec2 leafUV; uniform float gardenTime;\n" + shader.vertexShader.replace(
      "#include <begin_vertex>", `
      #include <begin_vertex>
      leafUV = uv;
      transformed.x += smoothstep(.6,8.,position.y) * .095 * sin(gardenTime*1.6 + position.z*.4);
    `);
    shader.fragmentShader = "varying vec2 leafUV; uniform sampler2D sprays;\n" + shader.fragmentShader.replace(
      "#include <color_fragment>", `
      #include <color_fragment>
      if(leafUV.x >= -.1) {
        vec4 ink = texture2D(sprays, leafUV);
        if(ink.a < .425) discard;
        diffuseColor.rgb *= ink.rgb*1.32;
      }
    `);
  };
  return material;
}

function plantGarden(scene, models, foliage, paint, random) {
  const groups = new Map();
  function add(name, x, z, scale = 1, rotation = 0, y = 0) {
    const object = new THREE.Object3D();
    object.position.set(x, y, z);
    object.rotation.y = rotation;
    object.scale.setScalar(scale);
    object.updateMatrix();
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(object.matrix);
  }
  for (const [x, z, key, scale] of GROVE) add(key, x, z, scale, random() * TAU);
  for (const [x, z] of ALL_LAMPS) add("lamp", x, z, .83);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 30; i++) {
      const a = i * TAU / 30;
      const x = 34 + random() * 10;
      const z = 33 + random() * 8;
      add(i % 3 ? "elm" : "spruce", Math.cos(a) * x, 8 + Math.sin(a) * z, .62 + random() * .76, a);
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
      add("lotus", side * (5.4 + random()), 7.6 + j * 1.33, .69, random() * TAU, .04);
      add("lotus", side * (10 + random() * 1.6), 6.7 + j * 1.7, .72, random() * TAU, .04);
      add("rock", side * (10.8 + j * .72), 11.97 - j * .24, .4 + random() * .32, j * .2);
    }
    add("verge_bench", side * 8.3, 16.08, 1.23, side * .14);
  }
  for (const [name, matrices] of groups) {
    const original = models[name].scene.children[0];
    const leafy = LEAVES.includes(name);
    const instances = new THREE.InstancedMesh(original.geometry, leafy ? foliage : paint, matrices.length);
    matrices.forEach((matrix, i) => instances.setMatrixAt(i, matrix));
    instances.castShadow = !leafy && name !== "lotus" || ["blossom", "elm", "spruce"].includes(name);
    instances.receiveShadow = !leafy;
    scene.add(instances);
  }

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

function addHills(scene, random) {
  const hills = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0x78a76a }), 42,
  );
  const hill = new THREE.Object3D();
  for (let i = 0; i < hills.count; i++) {
    const a = i * TAU / hills.count;
    hill.position.set(Math.sin(a) * 51, -4.5, Math.cos(a) * 51 + 9);
    hill.scale.set(14, 9.5 + random() * 6, 13);
    hill.updateMatrix();
    hills.setMatrixAt(i, hill.matrix);
  }
  scene.add(hills);
}

function lampLight(scene) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d");
  const light = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  light.addColorStop(0, "#ffc25c");
  light.addColorStop(.34, "#ff913478");
  light.addColorStop(.68, "#ff7b2424");
  light.addColorStop(1, "#ff7b2400");
  context.fillStyle = light;
  context.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const spots = [
    ...ALL_LAMPS.map(([x, z]) => [x, z, .96]),
    [-10, 26, 1.32], [21.2, 11, 1.08], [-19.6, 11, 1.0],
    [-14.5, -2.5, 1.0], [15.2, -2.5, 1.0], [0, -6.5, .92], [8.5, 22.8, 1.0],
  ];
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(8.2, 8.2), material, spots.length);
  const dummy = new THREE.Object3D();
  dummy.rotation.x = -Math.PI / 2;
  spots.forEach(([x, z, scale], i) => {
    dummy.position.set(x, .036, z);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    pools.setMatrixAt(i, dummy.matrix);
  });
  scene.add(pools);
  return material;
}

function createFireflies(scene, random) {
  const count = 64;
  const base = new Float32Array(count * 3);
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const pondCluster = i < 36;
    const side = i % 2 ? 1 : -1;
    const x = pondCluster ? side * (4.5 + random() * 9.5) : (random() * 38 - 19);
    const z = pondCluster ? (4.5 + random() * 11) : (-5 + random() * 30);
    const y = .75 + random() * 2.1;
    base[i * 3] = positions[i * 3] = x;
    base[i * 3 + 1] = positions[i * 3 + 1] = y;
    base[i * 3 + 2] = positions[i * 3 + 2] = z;
    phases[i] = random() * TAU;
  }
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "#ffea8a");
  grad.addColorStop(.38, "#ffae3d88");
  grad.addColorStop(1, "#ff982400");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    size: .36, map: new THREE.CanvasTexture(canvas), transparent: true, opacity: 0,
    depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  scene.add(points);
  return { points, base, positions, phases, material };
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

async function loadModels() {
  const loader = new GLTFLoader();
  const entries = await Promise.all([...MODELS].map(async key => [key, await loader.loadAsync(BASE + key + ".glb")]));
  return Object.fromEntries(entries);
}

export async function buildGarden() {
  const [models, sprays] = await Promise.all([loadModels(), new THREE.TextureLoader().loadAsync(BASE + "leaf_sprays.svg")]);
  sprays.flipY = false;
  sprays.colorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const clock = { value: 0 };
  const random = randomSource();
  const paint = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  // The supplied meshes use a small vertex palette for lamps and glazing.
  const night = { value: 0 };
  paint.onBeforeCompile = shader => {
    shader.uniforms.night = night;
    shader.vertexShader = "varying float glow;\n" + shader.vertexShader.replace(
      "#include <color_vertex>", `
        #include <color_vertex>
        vec3 c = floor(color.rgb * 255. + .5);
        bool windowPane = c == vec3(26,83,87) || c == vec3(57,186,194) ||
          c == vec3(10,48,69) || c == vec3(20,106,154) ||
          c == vec3(3,19,38) || c == vec3(6,41,83) || c == vec3(10,60,72) ||
          c == vec3(40,125,134) || c == vec3(19,58,61);
        glow = c == vec3(255,188,68) ? 1.65 : windowPane ? .56 + .0028*c.b : 0.;
      `);
    shader.fragmentShader = "uniform float night; varying float glow;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += night * vec3(1.,.50,.11) * glow;
      `);
  };
  const foliage = gardenMaterial(sprays, clock);
  const lakes = LAKES.map(lake => pond(...lake, clock));
  const dome = skyDome(clock);
  scene.add(terrain(random), ...lakes, dome);
  const balloons = plantGarden(scene, models, foliage, paint, random);
  addHills(scene, random);
  const lightPools = lampLight(scene);
  const fireflies = createFireflies(scene, random);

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
      if (node.name === "Panes") {
        conservatoryGlass = new THREE.MeshPhongMaterial({
          color: 0xa7f4fb, emissive: 0xffa43b, emissiveIntensity: 0, shininess: 80,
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

  const ambient = new THREE.HemisphereLight(0xfff9eb, 0xc9dadf, 2.05);
  const sun = new THREE.DirectionalLight(0xfff3d7, 2.05);
  sun.target.position.set(CENTER[0], 0, CENTER[1]);
  sun.position.set(-18, 36, CENTER[1] + 22);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 108 });
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .048;
  scene.add(ambient, sun, sun.target);
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0xd9f2fa, 26, 82);

  const cA = new THREE.Color();
  const cB = new THREE.Color();
  const lerpColor = (target, hexA, hexB, t) => target.lerpColors(cA.set(hexA), cB.set(hexB), t);
  const lerpNum = (a, b, t) => a + (b - a) * t;

  function setLight(progress) {
    const [a, b, t] = sampleLight(progress);
    const nightVal = lerpNum(a.night, b.night, t);
    const starsVal = lerpNum(a.stars, b.stars, t);
    night.value = nightVal;
    lightPools.visible = nightVal > .01;
    lightPools.opacity = .64 * nightVal;
    if (conservatoryGlass) {
      conservatoryGlass.emissiveIntensity = .44 * nightVal;
      conservatoryGlass.opacity = .36 + .14 * nightVal;
    }

    const sx = lerpNum(a.sunPos[0], b.sunPos[0], t);
    const sy = lerpNum(a.sunPos[1], b.sunPos[1], t);
    const sz = lerpNum(a.sunPos[2], b.sunPos[2], t);
    sun.position.set(CENTER[0] + sx, sy, CENTER[1] + sz);
    lerpColor(sun.color, a.sunColor, b.sunColor, t);
    sun.intensity = lerpNum(a.sunInt, b.sunInt, t);

    lerpColor(ambient.color, a.skyLight, b.skyLight, t);
    lerpColor(ambient.groundColor, a.groundLight, b.groundLight, t);
    ambient.intensity = lerpNum(a.hemiInt, b.hemiInt, t);

    const colors = dome.material.uniforms;
    lerpColor(colors.horizon.value, a.horizon, b.horizon, t);
    lerpColor(colors.zenith.value, a.zenith, b.zenith, t);
    lerpColor(colors.cloud.value, a.cloud, b.cloud, t);
    lerpColor(colors.sunHalo.value, a.sunHalo, b.sunHalo, t);
    colors.sunDir.value.set(sx, sy, sz).normalize();
    colors.stars.value = starsVal;

    scene.background.copy(colors.horizon.value);
    scene.fog.color.copy(colors.horizon.value);

    for (const lake of lakes) {
      lerpColor(lake.material.uniforms.uTint.value, a.pondTint, b.pondTint, t);
      lake.material.uniforms.uSky.value.copy(colors.horizon.value);
      lerpColor(lake.material.uniforms.uGlint.value, a.pondGlint, b.pondGlint, t);
    }

    const fireflyAlpha = nightVal > .18 ? .68 * nightVal : 0;
    fireflies.material.opacity = fireflyAlpha;
    fireflies.points.visible = fireflyAlpha > .01;

    // Sync clock tower hands to campus time (progress 0 = 06:00).
    const hours = (6 + (((progress % 1) + 1) % 1) * 24) % 24;
    const hourAngle = -.938 - (hours % 12) / 12 * TAU;
    const minuteAngle = 1.080 - (hours % 1) * TAU;
    for (const hands of clockHands) {
      hands.hour.rotation.z = hourAngle;
      hands.minute.rotation.z = minuteAngle;
    }
  }

  function updateAmbient(time, reducedMotion) {
    if (reducedMotion) return;
    if (orrery) orrery.rotation.y = time * .32;
    for (const balloon of balloons) {
      balloon.mesh.position.y = balloon.baseY + Math.sin(time * .65 + balloon.phase) * .45;
      balloon.mesh.rotation.y = .23 + Math.sin(time * .35 + balloon.phase) * .12;
    }
    const pos = fireflies.positions;
    const base = fireflies.base;
    const phases = fireflies.phases;
    for (let i = 0; i < phases.length; i++) {
      const ph = phases[i];
      pos[i * 3] = base[i * 3] + Math.sin(time * .55 + ph) * .72;
      pos[i * 3 + 1] = base[i * 3 + 1] + Math.sin(time * 1.15 + ph * 1.7) * .32;
      pos[i * 3 + 2] = base[i * 3 + 2] + Math.cos(time * .48 + ph) * .68;
    }
    fireflies.points.geometry.attributes.position.needsUpdate = true;
  }

  function dispose() {
    mixer.stopAllAction();
    sprays.dispose();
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
  return { scene, student, buildings, sun, night, clock, mixer, actions, setLight, updateAmbient, dispose };
}
