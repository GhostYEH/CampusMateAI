import * as THREE from "three";
import { FACADES } from "../architecture.js";
import { floorPlans } from "./floorPlans.js";
import { tau } from "./roomKit.js";

const pitch = 96;
const boards = {
  commons: ["#915e40", "#86553a", "#a57551", "#936346"],
  studio: ["#aa8055", "#95734e", "#9d7b58"],
  quarters: ["#77503e", "#885b42", "#91664c", "#815a44"],
  archive: ["#68453b", "#765043", "#815b4c"],
};
const tiles = {
  lab: ["#293646", "#303c4b", "#334150"],
  atelier: ["#505d5d", "#4e5657", "#475354"],
  greenhouse: ["#a66750", "#b48064", "#ac745d", "#b47c60"],
  post: ["#9a8870", "#a08e75", "#b0a088"],
  registrar: ["#b8a88e", "#a69984", "#b3a48e"],
};
const rugs = {
  // width, length, weave, border, centre x/z and direction of the pile
  lecture: [3.86, 4.89, "#284e4a", "#a5875b", 0, .56, 0],
  board: [2.34, 9.18, "#633731", "#bd9862", -.15, 2.81, -.048],
  archive: [5.2, 3.72, "#324a43", "#b09162", -.78, 1.56, .091],
  quarters: [4.18, 3.04, "#774740", "#c0a17b", .82, .98, -.091],
  studio: [3.89, 2.94, "#334751", "#9d937b", -.82, -.35, -.225],
};

function rect(ctx, w, h, color, width) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(-w / 2, -h / 2, w, h);
}

function marquetry(ctx, random, id) {
  const tile = tiles[id];
  const palette = tile || boards[id] || ["#906343", "#a0704d", "#8f6246", "#986947"];
  const h = tile ? id === "greenhouse" ? .6 : .88 : id === "commons" ? .25 : .331;
  const w = tile ? id === "atelier" ? 1.76 : h : id === "archive" ? 1.25 : 2.49;
  ctx.fillStyle = tile ? "#5e564a" : "#38291e";
  ctx.fillRect(-8, -5, 16, 14);
  for (let row = 0; row * h < 14; row++) {
    const z = row * h - 5;
    const offset = tile ? .5 : random();
    for (let x = -Math.ceil(8 / w) * w - offset * w; x < 8; x += w) {
      ctx.fillStyle = palette[Math.floor(random() * palette.length)];
      ctx.fillRect(x, z, w - .012, h - .012);
      ctx.fillStyle = "rgba(255,238,195,0.26)";
      ctx.fillRect(x + .012, z + .006, w - .031, .009);
      if (tile) continue;
      for (let i = 0; i < 16; i++) {
        const y = z + random() * (h - .064) + .025;
        const start = x + random() * w * .65;
        ctx.beginPath();
        ctx.moveTo(start, y);
        ctx.quadraticCurveTo(start + .18, y + random() * .045, start + random() * (x + w - start), y);
        ctx.lineWidth = .005 + random() * .022;
        ctx.strokeStyle = i % 3 ? "rgba(62,30,18,.15)" : "rgba(255,230,175,.12)";
        ctx.stroke();
      }
    }
  }
  if (id === "greenhouse" || id === "registrar") {
    ctx.fillStyle = id === "greenhouse" ? "#76523b" : "#57483a";
    for (let z = -5; z < 9; z += h) for (let x = -Math.ceil(8 / w) * w - .5 * w; x < 8; x += w) {
      ctx.save();
      ctx.translate(x, z);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-.069, -.069, .138, .138);
      ctx.restore();
    }
  }
}

function carpet(ctx, room, random) {
  const { id } = room;
  const [w, h, field, yarn, cx, cz, angle] = rugs[id];
  const x = w / 2, y = h / 2;
  ctx.save();
  ctx.translate(cx, cz);
  ctx.rotate(angle);
  ctx.fillStyle = "rgba(27,14,14,.39)";
  ctx.fillRect(-x - .03, -y, w + .07, h + .067);
  ctx.fillStyle = field;
  ctx.fillRect(-x, -y, w, h);
  for (let i = -y; i < y; i += .029) {
    ctx.fillStyle = i % .056 > .022 ? "rgba(250,215,185,.047)" : "rgba(0,0,0,.05)";
    ctx.fillRect(-x, i, w, .012);
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = "rgba(255,232,203,.064)";
    ctx.fillRect(random() * (w - .16) - x, random() * h - y, random() * .16, .019);
  }
  const broad = id === "archive" || id === "quarters";
  rect(ctx, w - .069, h - .069, yarn, .018);
  rect(ctx, w - .24, h - .24, yarn, .032);
  rect(ctx, w - .66, h - .66, yarn, .024);
  rect(ctx, w - .74, h - .74, yarn, .009);
  for (const side of [-1, 1]) {
    ctx.fillStyle = yarn;
    for (let i = -x; i < x; i += .04) ctx.fillRect(i, side < 0 ? -y - .081 : y, .023, .074 + random() * .024);
    for (const horizontal of [true, false]) {
      const across = horizontal ? x : y;
      const along = horizontal ? y : x;
      const n = Math.round((across - .22) / (broad ? .135 : .215));
      for (let i = -n; i < n; i++) {
        const u = (across - .22) * i / n, v = side * (along - .222);
        ctx.save();
        ctx.translate(horizontal ? u : v, horizontal ? v : u);
        ctx.rotate(Math.PI / 4);
        const d = i % 2 ? .035 : .055;
        ctx.fillStyle = i % 2 ? "#b78d62" : yarn;
        if (broad) ctx.fillRect(-d, -d, d * 2, d * 2);
        else rect(ctx, d * 2, d * 2, yarn, .013);
        ctx.restore();
      }
    }
  }
  if (broad) {
    for (let row = -4; row <= 4; row++) {
      for (let col = -4; col <= 4; col++) {
        if (Math.abs(row * .48) > y - .56 || Math.abs(col * .48) > x - .54) continue;
        ctx.save();
        ctx.translate(col * .48, row * .48);
        ctx.rotate(Math.PI / 4);
        rect(ctx, .29, .29, "rgba(224,189,141,.14)", .018);
        rect(ctx, .108, .108, "rgba(224,189,141,.21)", .034);
        ctx.restore();
      }
    }
  }
  ctx.restore();
}

function scale(ctx, id, centre) {
  const sky = id === "lab";
  ctx.save();
  ctx.translate(centre.x, sky ? .16 : .44);
  for (const radius of [2.69, 2.76, 3.08, 3.14]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.lineWidth = radius === 3.14 ? .037 : .018;
    ctx.strokeStyle = "#c6a167";
    ctx.stroke();
  }
  ctx.fillStyle = "#d8b67e";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = ".19px Georgia, serif";
  const divisions = sky ? 180 : 120;
  const hours = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  for (let i = 0; i < divisions; i++) {
    const major = i % (divisions / 12) === 0;
    ctx.fillRect(-.008, -3.08, .016, major ? .29 : i % 5 ? .082 : .158);
    if (major) ctx.fillText(sky ? String(i * 2) + "°" : hours[i / 10], 0, -2.48);
    ctx.rotate(tau / divisions);
  }
  ctx.restore();
}

// Bake the grout, fine fibres and diffuse occlusion once per visit. The
// single receiver has no coplanar seams and still gets real sun shadows.
function paving(room, random) {
  const canvas = document.createElement("canvas");
  canvas.width = 16 * pitch;
  canvas.height = 14 * pitch;
  const ctx = canvas.getContext("2d");
  ctx.setTransform(pitch, 0, 0, pitch, 8 * pitch, 5 * pitch);
  marquetry(ctx, random, room.id);
  const { frame, tile } = FACADES[room.building];
  const { id } = room;
  const plan = floorPlans[id];
  if (id === "lecture" || id === "registrar") {
    for (const sign of [-1, 1]) {
      ctx.fillStyle = frame;
      ctx.fillRect(sign * 1.06, 4.1, .052, 3.5);
      ctx.fillStyle = tile;
      ctx.fillRect(sign * .964, 4.1, .019, 3.5);
    }
  }
  if (rugs[id]) carpet(ctx, room, random);
  if (id === "clock" || id === "lab") scale(ctx, id, plan.stations[1]);
  if (id === "registrar") {
    ctx.save();
    ctx.translate(0, .85);
    for (const d of [0, .13]) rect(ctx, 4.5 - d, 5.5 - d, frame, d ? .033 : .064);
    ctx.restore();
  }
  if (id === "atelier") {
    // A painted safety apron follows the robot's actual working angle.
    const arm = plan.stations[1];
    ctx.save();
    ctx.translate(arm.x, arm.z);
    ctx.rotate(-arm.yaw);
    for (let i = -10; i <= 10; i++) {
      ctx.fillStyle = i % 2 ? "#b99a59" : "#323938";
      ctx.save();
      ctx.translate(i * .22, 1.36);
      ctx.transform(1, 0, -.56, 1, 0, 0);
      ctx.fillRect(-.112, -.107, .224, .214);
      ctx.restore();
    }
    ctx.restore();
  }
  if (id === "post") {
    // A brass line in the tile marks the queue in front of the counter.
    ctx.fillStyle = frame;
    for (let i = 0; i < 3; i++) ctx.fillRect(-.83, -.64 + i * 1.37, 1.66, .045);
  }
  function shadow(x, z, w, h, alpha, yaw = 0, offset = 0) {
    ctx.save();
    ctx.translate(x, z);
    ctx.rotate(-yaw);
    ctx.translate(0, offset);
    ctx.scale(w, h);
    const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    gradient.addColorStop(0, "rgba(22,13,13," + alpha + ")");
    gradient.addColorStop(.5, "rgba(20,16,18," + alpha * .6 + ")");
    gradient.addColorStop(1, "rgba(15,11,14,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }
  shadow(0, -3.85, 12, 2.34, .61);
  for (const { x, z, width, depth, yaw, offset } of plan.stations) {
    shadow(x, z, width * .74 + .16, depth * .82 + .22, .56, yaw, offset);
  }
  for (const { x, z, yaw, kind } of plan.bays) {
    const seating = kind === "benches" || kind === "exam";
    shadow(x, z, seating ? 1.98 : 1.53, seating ? 2.64 : 1.31, .49, yaw);
  }
  for (const s of [-1, 1]) {
    shadow(6.94 * s, -1.43, 2.94, 7.3, .39);
  }
  // Encode sunlight in the otherwise unused alpha channel of the opaque
  // floor. Its strength follows the same phase transition as the lamps.
  if (id !== "lab") {
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.transform(1, 0, -.56, 1, 0, 0);
    const light = ctx.createLinearGradient(0, -3, 0, 4);
    light.addColorStop(0, "rgba(0,0,0,.08)");
    light.addColorStop(.36, "rgba(0,0,0,.65)");
    light.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = light;
    for (const side of [-1, 1]) {
      const start = (side < 0 ? -4.36 : 2.38);
      for (let i = 0; i < 4; i++) {
        for (let j = 0; j < 3; j++) ctx.fillRect(start + i * .57, j * 2.29 - 2.91, .515, 2.16);
      }
    }
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  return map;
}

export function installFloor(scene, room, { random, plane }) {
  const material = new THREE.MeshStandardMaterial({ map: paving(room, random), roughness: .83 });
  const sun = { value: 1 };
  material.onBeforeCompile = shader => {
    shader.uniforms.sunlight = sun;
    shader.fragmentShader = "uniform float sunlight;\n" + shader.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        diffuseColor.rgb *= vec3(0.86) + vec3(0.84, 0.78, 0.63) * (1.0 - diffuseColor.a) * sunlight;
        diffuseColor.a = 1.0;`);
  };
  material.map.repeat.set(2, 1.5);
  material.map.offset.set(-.5, -.5);
  const floor = new THREE.Mesh(plane, material);
  floor.scale.set(32, 21, 1);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, .033, 5.5);
  floor.receiveShadow = true;
  floor.renderOrder = 1;
  scene.add(floor);
  return sun;
}
