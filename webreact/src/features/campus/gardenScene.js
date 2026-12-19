import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ACADEMY, GROVE, LAKES, LAMPS, ROADS } from "./academyMap.js";

const BASE = "/assets/campus/";
const TAU = 2 * Math.PI;
const LEAVES = ["elm", "spruce", "blossom", "shrub", "verge_rose"];
const FLOWERS = ["verge_blue", "verge_coral", "verge_gold", "verge_rose"];
const MODELS = new Set([
  ...ACADEMY.map(p => p.model), ...LEAVES, ...FLOWERS,
  "lamp", "lotus", "rail_garden", "verge_bench", "rock", "balloon", "explorer_pack", "char-student-01",
]);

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
  for (const [x, z] of [...GROVE, ...LAMPS]) {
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
    uniforms: { uTime: clock, uLight: { value: new THREE.Color(0xffffff) } },
    vertexShader: `
      varying vec2 vCoord;
      void main() {
        vCoord = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uLight;
      varying vec2 vCoord;
      void main() {
        float r = length(vCoord);
        vec2 p = vCoord * vec2(7., 115.);
        float ripple = sin(p.y + 2.*sin(p.x - uTime*.68 + p.y*.084) + uTime*1.4);
        float gleam = smoothstep(.85, .99, ripple * sin(p.x * 3. + .54 * uTime + p.y *.31));
        vec3 water = mix(vec3(.016,.35,.51), vec3(.17,.66,.6), smoothstep(.2,1.,r));
        water += .012*ripple + .49*gleam + .13*smoothstep(.966,.995,r+.016*ripple);
        gl_FragColor = vec4(water*uLight,1.);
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
      horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() },
      cloud: { value: new THREE.Color() }, uTime: clock,
    },
    vertexShader: `
      varying vec3 direction;
      void main() {
        direction = position;
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix)*position, 1.);
      }`,
    fragmentShader: `
      varying vec3 direction;
      uniform vec3 horizon, zenith, cloud;
      uniform float uTime;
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
      void main() {
        vec3 d = normalize(direction);
        vec2 p = d.xz * 1.85 / max(d.y+.14,.05) + vec2(uTime*.013,0.);
        float n = .56*noise(p)+.27*noise(2.6*p)+.12*noise(6.1*p)+.05*noise(13.*p);
        vec3 sky = mix(horizon, zenith, smoothstep(-.055,.24,d.y));
        float cover = smoothstep(-.04,.05,d.y) * smoothstep(.49,.7,n);
        gl_FragColor = vec4(mix(sky,cloud,.74*cover),1.);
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
  for (const [x, z] of LAMPS) add("lamp", x, z, .83);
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
    add("balloon", side < 0 ? -15 : 21, -31, side < 0 ? .54 : .41, .23, side < 0 ? 9 : 9.7);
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
}

function addHills(scene, random) {
  const hills = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ color: 0x78a76a }), 38,
  );
  const hill = new THREE.Object3D();
  for (let i = 0; i < hills.count; i++) {
    const a = i * TAU / hills.count;
    hill.position.set(Math.sin(a) * 52, -5, Math.cos(a) * 52 + 9);
    hill.scale.set(13, 9 + random() * 6, 12);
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
  light.addColorStop(0, "#ffdf91");
  light.addColorStop(.35, "#ffad4a78");
  light.addColorStop(1, "#ffae5100");
  context.fillStyle = light;
  context.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(canvas);
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(6, 6), material, LAMPS.length);
  const matrix = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
  LAMPS.forEach(([x, z], i) => pools.setMatrixAt(i, matrix.setPosition(x, .036, z)));
  scene.add(pools);
  return material;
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
          c == vec3(3,19,38) || c == vec3(6,41,83) || c == vec3(10,60,72);
        glow = c == vec3(255,188,68) ? 1.45 : windowPane ? .48 + .0026*c.b : 0.;
      `);
    shader.fragmentShader = "uniform float night; varying float glow;\n" + shader.fragmentShader.replace(
      "#include <emissivemap_fragment>", `
        #include <emissivemap_fragment>
        totalEmissiveRadiance += night * vec3(1.,.49,.105) * glow;
      `);
  };
  const foliage = gardenMaterial(sprays, clock);
  const lakes = LAKES.map(lake => pond(...lake, clock));
  const dome = skyDome(clock);
  scene.add(terrain(random), ...lakes, dome);
  plantGarden(scene, models, foliage, paint, random);
  addHills(scene, random);
  const lightPools = lampLight(scene);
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
      if (node.name === "Panes") node.material = new THREE.MeshPhongMaterial({
        color: 0xa7f4fb, transparent: true, opacity: .38, side: THREE.DoubleSide, depthWrite: false,
      });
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
  sun.position.set(-21, 34, 23);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -33, right: 33, top: 30, bottom: -30, near: 1, far: 92 });
  sun.shadow.bias = -.00035;
  sun.shadow.normalBias = .048;
  scene.add(ambient, sun);
  scene.background = new THREE.Color();
  scene.fog = new THREE.Fog(0xd9f2fa, 24, 78);
  function setLight(phase) {
    const [sky, skyLight, sunlight, strength, fill] = {
      day: [0xbfe8fe, 0xf2ffff, 0xfff0da, 2.3, 1.95],
      dawn: [0xffdebb, 0xffecd7, 0xffb572, 2.5, 1.62],
      dusk: [0xf2bcae, 0xe8c3ee, 0xff914d, 2.6, 1.28],
      night: [0x29456e, 0x6e9ddb, 0x9eaaff, 1.15, .98],
    }[phase];
    night.value = phase === "night" ? 1 : phase === "dusk" ? .42 : 0;
    lightPools.visible = night.value > 0;
    lightPools.opacity = .58 * night.value;
    const colors = dome.material.uniforms;
    colors.horizon.value.set(sky);
    colors.zenith.value.set(phase === "night" ? 0x071537 : phase === "day" ? 0x52afeb : 0x739bd3);
    colors.cloud.value.set(phase === "night" ? 0x435d88 : 0xfffdf2);
    scene.background.set(sky);
    scene.fog.color.set(sky);
    sun.color.set(sunlight);
    sun.intensity = strength;
    ambient.color.set(skyLight);
    ambient.intensity = fill;
    ambient.groundColor.set(phase === "night" ? 0x585e8c : 0xc9dadf);
    for (const lake of lakes) lake.material.uniforms.uLight.value.set(skyLight).multiplyScalar(fill / 2);
  }
  function dispose() {
    mixer.stopAllAction();
    sprays.dispose();
    sun.shadow.dispose();
    const resources = new Set();
    scene.traverse(node => {
      if (node.isInstancedMesh) node.dispose();
      if (node.isSkinnedMesh) node.skeleton.dispose();
      if (!node.isMesh && !node.isLine) return;
      resources.add(node.geometry);
      resources.add(node.material);
      if (node.material.map) resources.add(node.material.map);
    });
    resources.forEach(resource => resource.dispose());
  }
  return { scene, student, buildings, clock, mixer, actions, setLight, dispose };
}
