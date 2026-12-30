import * as THREE from "three";
import { brass, gold, group, ink, ivory, tau, walnut, wood } from "./roomKit.js";
import { circle, rule, text } from "./lettering.js";
import { openBook, paperRoll } from "./stationery.js";

const paths = [
  [[0, 0], [24, 23], [51, 9], [72, 36], [96, 11]],
  [[0, 8], [38, 12], [63, 33], [97, 36], [139, 50], [125, 87], [83, 71], [97, 36]],
  [[3, 5], [48, 13], [42, 47], [22, 52], [11, 89], [55, 93], [42, 47]],
  [[0, 57], [37, 16], [82, 0], [102, 64], [45, 74], [37, 16]],
];

function starChart(random) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  const tint = ctx.createLinearGradient(0, 0, 0, canvas.height);
  tint.addColorStop(0, "#193243");
  tint.addColorStop(.53, "#214860");
  tint.addColorStop(1, "#0b152b");
  ctx.fillStyle = tint;
  ctx.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 24; i++) {
    const x = i / 24 * 1024;
    rule(ctx, "#668587", i % 2 ? .7 : 1.37, x, 0, x, 512);
    text(ctx, String(i), x + 10, 241, 13, "#dac593");
    if (i < 12) {
      const y = i / 12 * 512;
      rule(ctx, "#668587", i % 2 ? .7 : 1.37, 0, y, 1024, y);
    }
  }
  for (let i = 0; i < 1480; i++) {
    circle(ctx, random() * 1024, random() * 512, .27 + random() ** 4 * 1.21, "#d6dfd7");
  }
  for (const offset of [-6, 6]) {
    const coords = [];
    for (let i = 0; i <= 256; i++) coords.push(i * 4, 256 + Math.sin(tau * i / 256) * 71 + offset);
    rule(ctx, "#c7a66b", 1.7, ...coords);
  }
  for (let i = 0; i < 12; i++) {
    ctx.save();
    ctx.translate(59 + (i % 6) * 166, (i < 6 ? 107 : 306) + random() * 37);
    ctx.rotate(.61 * Math.sin(i * 5.4));
    const path = paths[i % paths.length];
    rule(ctx, "#dcce9c", 1.58, ...path.flat());
    for (const [x, y] of path) circle(ctx, x, y, 2.46 + random() * 2.74, "#ffedb7");
    ctx.restore();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function celestialGlobe(parent, kit) {
  const { post, ring, rod, box, animate, random } = kit;
  const base = group(parent, 0, 0, .213);
  for (const [r, y, h, color] of [[1.17, .105, .153, walnut], [1.12, .197, .045, brass], [.984, .252, .084, wood],
    [.57, .382, .193, walnut], [.461, .509, .071, brass], [.29, .661, .279, wood], [.343, .842, .091, brass]]) {
    post(base, color, 0, y, 0, r, h);
  }
  post(base, brass, 0, .962, 0, .159, .277);
  post(base, gold, 0, 1.079, 0, .217, .064);
  const centre = 2.536;
  for (const s of [-1, 1]) {
    rod(base, brass, [s * .529, .317, 0], [s * 1.591, 1.438, 0], .063);
    rod(base, gold, [s * .775, .291, 0], [s * 1.594, 1.166, 0], .019);
    post(base, brass, s * 1.591, 1.787, 0, .062, 1.454);
    for (const h of [1.157, 1.426, 2.472]) post(base, gold, s * 1.591, h, 0, .111, .068);
  }
  const globe = group(base, 0, centre, 0);
  for (const r of [1.502, 1.619]) {
    ring(globe, brass, 0, 0, 0, r).rotation.x = Math.PI / 2;
  }
  for (let j = 0; j < 96; j++) {
    const mark = group(globe, 0, 0, 0, tau * j / 96);
    box(mark, j % 4 ? brass : gold, 0, .009, 1.543, j % 4 ? .019 : .037, .035, j % 4 ? .141 : .208);
  }
  const meridian = group(globe);
  meridian.rotation.z = -.409;
  ring(meridian, brass, 0, 0, 0, 1.441);
  ring(meridian, gold, 0, 0, 0, 1.366);
  for (let j = 0; j < 72; j++) {
    const mark = group(meridian);
    mark.rotation.z = tau * j / 72;
    box(mark, gold, 0, 1.402, .026, .022, j % 3 ? .092 : .144, .029);
  }
  post(meridian, gold, 0, 0, 0, .042, 3.365);
  for (const y of [-1.29, 1.29]) post(meridian, brass, 0, y, 0, .118, .174);
  const map = starChart(random);
  const globeMaterial = new THREE.MeshStandardMaterial({
    map, roughness: .49, metalness: .085, emissiveMap: map, emissive: 0x85969b, emissiveIntensity: .63,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1.202, 72, 48), globeMaterial);
  sky.receiveShadow = true;
  sky.castShadow = true;
  meridian.add(sky);
  animate(sky, (node, t) => { node.rotation.y = .11 + t * .068; });
  const ecliptic = group(meridian);
  ecliptic.rotation.z = .661;
  ring(ecliptic, gold, 0, 0, 0, 1.254).rotation.x = Math.PI / 2;
}

function astrolabe(p, kit, furniture) {
  const { box, rod, post, plate, animate } = kit;
  furniture.bench(p, 0, 0, 1.961, .976);
  const frame = group(p, 0, 1.904, -.217);
  frame.rotation.x = -.223;
  for (const s of [-1, 1]) {
    box(frame, wood, .737 * s, -.384, -.14, .089, 1.261, .153);
    rod(frame, brass, [s * .762, -.781, -.127], [s * .846, .214, -.064], .023);
  }
  for (const [r, color, z] of [[.885, walnut, 0], [.828, brass, .055], [.79, ink, .112]]) {
    post(frame, color, 0, 0, z, r, .081).rotation.x = Math.PI / 2;
  }
  plate(frame, 0, 0, .157, 1.539, 1.539, (ctx, w) => {
    ctx.translate(w / 2, w / 2);
    for (const r of [9, 27, 45, 62, 72]) circle(ctx, 0, 0, r, "#ceb579", .88);
    for (let i = 0; i < 72; i++) {
      rule(ctx, "#dec691", .86, 0, -72, 0, i % 3 ? -68 : -62);
      if (!(i % 6)) {
        rule(ctx, "#c7ac72", .52, 0, -62, 0, -10);
        text(ctx, String(i * 5), 0, -54, 5.2, "#ffe7aa", "center");
      }
      ctx.rotate(tau / 72);
    }
    for (let i = 0; i < 3; i++) circle(ctx, -21 + i * 21, 13, 37, "#a6b7ae", .8);
  });
  const needle = group(frame, 0, 0, .182);
  box(needle, gold, 0, 0, 0, 1.287, .031, .029);
  for (const x of [-.582, .582]) box(needle, brass, x, 0, .044, .041, .101, .112);
  post(frame, brass, 0, 0, .193, .083, .132).rotation.x = Math.PI / 2;
  animate(needle, (node, t) => { node.rotation.z = .43 + .207 * Math.sin(t * .55); });
  openBook(p, kit, -.253, .98, .239, .62, -.129);
  paperRoll(p, kit, .56, 1.061, .092, .71, .077).rotation.x = Math.PI / 2;
}

export function telescope(p, { post, rod, ring, animate }) {
  for (let i = 0; i < 3; i++) {
    const leg = group(p, 0, 0, 0, i * tau / 3 + .44);
    for (const x of [-.063, .063]) rod(leg, wood, [x, 1.632, .15], [x, .183, .747], .038);
    rod(leg, brass, [0, .617, .564], [0, .038, .809], .038);
    rod(leg, ink, [0, .768, .074], [0, .746, .547], .018);
    for (const y of [.297, .798, 1.463]) {
      const z = .821 - y * .417;
      rod(leg, brass, [-.108, y, z], [.108, y, z], .051);
    }
  }
  post(p, walnut, 0, .764, 0, .267, .055);
  for (const [y, r, h, color] of [[1.637, .273, .13, brass], [1.751, .137, .186, ink], [1.856, .172, .079, gold]]) {
    post(p, color, 0, y, 0, r, h);
  }
  const mount = group(p, 0, 2.046, 0, .597);
  for (const s of [-1, 1]) {
    rod(mount, brass, [0, -.235, s * .071], [0, 0, s * .281], .04);
    post(mount, brass, 0, 0, s * .257, .136, .131).rotation.x = Math.PI / 2;
    post(mount, ink, 0, 0, s * .337, .079, .026).rotation.x = Math.PI / 2;
  }
  const tube = group(mount);
  for (const [x, r, h, c] of [[-.277, .186, 1.233, ink], [-.781, .232, .408, brass],
    [-1.025, .25, .104, ink], [-1.08, .22, .017, "#3e7b83"], [.445, .166, .372, brass],
    [.767, .096, .384, "#544638"], [.99, .108, .153, ink], [1.058, .112, .036, brass]]) {
    post(tube, c, x, 0, 0, r, h).rotation.z = Math.PI / 2;
  }
  for (const x of [-.513, -.444, .109, .231]) post(tube, gold, x, 0, 0, .195, .036).rotation.z = Math.PI / 2;
  ring(tube, gold, -1.092, 0, 0, .214).rotation.y = Math.PI / 2;
  rod(tube, ivory, [-1.092, .127, .043], [-1.092, .066, .131], .013);
  rod(tube, brass, [.288, .262, 0], [.756, .262, 0], .053);
  for (const x of [.378, .521]) post(tube, walnut, x, .191, 0, .025, .121);
  animate(tube, (node, t) => { node.rotation.z = -.54 - .123 * Math.sin(t * .461); });
}

export function astronomy(kit, furniture) {
  return [p => astrolabe(p, kit, furniture), p => celestialGlobe(p, kit), p => telescope(p, kit)];
}
