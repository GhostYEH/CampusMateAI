import * as THREE from "three";
import { brass, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";
import { circle, rule, text } from "./lettering.js";
import { panel } from "./stationery.js";

function steam(parent, { animate, radial }, x, y, z) {
  const positions = new THREE.BufferAttribute(new Float32Array(18 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const plume = new THREE.Points(new THREE.BufferGeometry().setAttribute("position", positions),
    new THREE.PointsMaterial({ map: radial, size: .344, opacity: .132,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  plume.frustumCulled = false;
  plume.position.set(x, y, z);
  parent.add(plume);
  animate(plume, (_, t) => {
    for (let i = 0; i < positions.count; i++) {
      const a = (i / positions.count + t * .52) % 1;
      positions.setXYZ(i, .079 * Math.sin(6 * a - t * 2) + a * a * Math.sin(13 * i) * .232, a * .744, .056 * Math.cos(17 * i));
    }
    positions.needsUpdate = true;
  });
}

export function teaCup(parent, { post, ring }, x, y, z, scale = 1) {
  const cup = group(parent, x, y, z);
  cup.scale.setScalar(scale);
  post(cup, ivory, 0, .023, 0, .209, .035);
  post(cup, teal, 0, .041, 0, .179, .009);
  post(cup, ivory, 0, .149, 0, .145, .207, "taper").rotation.z = Math.PI;
  post(cup, brass, 0, .241, 0, .147, .012);
  post(cup, "#6d4124", 0, .255, 0, .13, .006);
  ring(cup, ivory, .141, .158, 0, .067).scale.z = .196;
}

function brewer(parent, kit, x, y, z) {
  const { ball, post, rod, ring } = kit;
  const pot = group(parent, x, y, z, -.204);
  post(pot, ink, 0, .057, 0, .345, .077);
  ball(pot, "#954c32", 0, .302, 0, .318, .253, .309);
  post(pot, brass, 0, .526, 0, .214, .051);
  post(pot, walnut, 0, .58, 0, .073, .079);
  const handle = ring(pot, walnut, 0, .449, 0, .297, "arc");
  handle.scale.set(.32, .436, .37);
  rod(pot, "#a95839", [-.186, .24, 0], [-.424, .302, 0], .084);
  rod(pot, "#a95839", [-.399, .295, 0], [-.543, .527, 0], .059);
  rod(pot, brass, [-.543, .527, 0], [-.568, .544, 0], .06);
  steam(pot, kit, -.565, .558, 0);
}

function teaBar(p, kit, furniture) {
  const { box, post, rod, plate } = kit;
  const back = group(p, 0, 0, -.788);
  for (const x of [-1.753, 1.753]) {
    box(back, walnut, x, 1.759, 0, .151, 3.493, .187);
    rod(back, wood, [x, 2.84, 0], [x, 3.484, .677], .049);
    box(back, brass, x, 1.368, .106, .051, 2.673, .017);
  }
  for (const y of [1.467, 2.409, 3.389]) {
    box(back, wood, 0, y, 0, 3.636, .107, .539);
    box(back, brass, 0, y, .276, 3.724, .021, .028);
  }
  for (const h of [1.52, 2.459]) {
    for (let i = 0; i < 3; i++) {
      const x = .599 + i * .395, r = i === 1 ? .169 : .154;
      const height = (i === 1 ? .626 : .483) * (h > 2 ? .916 : 1);
      post(back, [teal, "#863e31", "#a77a41"][i], x, h + height / 2, 0, r, height);
      post(back, brass, x, h + height, 0, r * 1.048, .057);
      post(back, walnut, x, h + height + .046, 0, .055, .066);
      box(back, ivory, x, h + height * .51, r, .151, .189, .013);
      box(back, wood, x, h + height * .51, r + .012, .073, .026, .008);
    }
  }
  const menu = group(back, -.621, 2.414, .279);
  box(menu, walnut, 0, 0, 0, 1.921, 1.916, .073);
  box(menu, "#223934", 0, 0, .04, 1.78, 1.793, .055);
  plate(menu, 0, 0, .073, 1.713, 1.718, (ctx, w) => {
    text(ctx, "树 下 茶 座", w / 2, 24, 16, "#ede4c7", "center");
    rule(ctx, "#c6ae72", 1.33, 12, 42, w - 12, 42);
    for (const [i, value] of ["茉莉花茶", "桂花乌龙", "陈皮红茶"].entries()) {
      text(ctx, value, 14, 68 + 31 * i, 12, "#dbcfae");
      rule(ctx, "#a89472", .61, 76, 68 + 31 * i, 109, 68 + 31 * i);
    }
    rule(ctx, "#a1c094", 1.87, 125, 144, 139, 115, 132, 91, 144, 69, 141, 54);
    for (let i = 0; i < 7; i++) {
      ctx.beginPath();
      ctx.ellipse(137 + (i % 2 ? 9 : -9), 63 + 11.1 * i, 11, 4.3, i % 2 ? -.73 : .61, 0, tau);
      ctx.fillStyle = i % 2 ? "#b0c58b" : "#93ad82";
      ctx.fill();
    }
  });
  // Lapped awning boards, exposed end grain and a thin drip rail.
  for (let i = 0; i < 12; i++) {
    const board = group(back, (i - 5.5) * .345, 3.633, .076);
    board.rotation.x = .174;
    box(board, i % 3 ? "#344d43" : "#385246", 0, 0, 0, .34, .117, 1.324);
    box(board, wood, 0, -.072, 0, .049, .071, 1.406);
  }
  box(back, brass, 0, 3.511, .749, 4.191, .061, .048);
  const counter = group(p, 0, 0, .469);
  box(counter, walnut, 0, .598, 0, 3.704, 1.152, 1.014);
  for (let i = -1; i <= 1; i++) panel(counter, kit, i * 1.181, .63, .534, 1.104, .866, "#355246");
  box(counter, oak, 0, 1.214, 0, 3.891, .177, 1.207);
  box(counter, brass, 0, 1.137, .603, 3.914, .027, .031);
  for (const x of [-1.541, 1.541]) rod(counter, brass, [x, .264, .477], [x, .264, .781], .024);
  rod(counter, brass, [-1.596, .264, .781], [1.596, .264, .781], .032);
  furniture.plant(counter, -1.492, 1.304, -.091, .687, true);
  box(counter, walnut, .193, 1.339, .057, 1.82, .062, .817);
  brewer(counter, kit, .53, 1.364, -.066);
  teaCup(counter, kit, -.392, 1.371, .124);
  teaCup(counter, kit, .099, 1.371, .217, .881);
  post(counter, teal, 1.529, 1.641, -.124, .174, .671);
  post(counter, brass, 1.529, 1.969, -.124, .191, .047);
}

function camera(p, kit) {
  const { box, rod, post, ring, plate } = kit;
  for (let i = 0; i < 3; i++) {
    const brace = group(p, 0, 0, 0, i * tau / 3 + .365);
    for (const x of [-.049, .049]) rod(brace, wood, [x, 1.662, .137], [x, .346, .667], .042);
    rod(brace, brass, [0, .486, .61], [0, .043, .797], .044);
    for (const y of [.428, 1.378]) box(brace, brass, 0, y, .81 - y * .401, .203, .082, .106);
  }
  const body = group(p, 0, 2.202, 0, -.19);
  box(body, walnut, 0, -.514, .028, 1.196, .116, 1.093);
  box(body, wood, 0, .023, -.367, 1.119, 1.034, .178);
  for (let i = 0; i < 9; i++) {
    box(body, i % 2 ? "#392e28" : "#1b2424", 0, .054, -.239 + i * .071, .989 - .026 * i, .89 - .023 * i, .073);
  }
  box(body, oak, 0, .021, .368, .869, .823, .118);
  for (const [r, depth, c] of [[.321, .432, brass], [.271, .514, ink], [.254, .59, brass], [.193, .654, "#182830"]]) {
    post(body, c, 0, .042, depth, r, .114).rotation.x = Math.PI / 2;
  }
  ring(body, "#8ba7ab", 0, .042, .716, .152);
  for (const s of [-1, 1]) {
    box(body, brass, .529 * s, -.124, .369, .079, .574, .092);
    post(body, ink, .55 * s, -.388, .385, .092, .069).rotation.x = Math.PI / 2;
  }
  const card = group(body, .117, -.99, .626);
  card.rotation.z = -.1;
  box(card, walnut, 0, 0, 0, .938, .713, .056);
  plate(card, 0, 0, .036, .864, .646, (ctx, w, h) => {
    ctx.fillStyle = "#ddd1b5";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#8d9179";
    ctx.fillRect(6, 6, w - 12, h - 21);
    circle(ctx, 31, 23, 12, "#455944");
    circle(ctx, 59, 27, 16, "#57614a");
    ctx.fillStyle = "#cdb88f";
    ctx.fillRect(34, 21, 21, 26);
    rule(ctx, "#493628", 5, 30, 22, 44, 11, 58, 22);
  });
  for (const x of [-.224, .274]) rod(body, brass, [x, -.556, .547], [x, -.761, .658], .012);
}

function scaleModel(p, kit) {
  const { box, post, ring, rod } = kit;
  const base = group(p, 0, 1.249, 0);
  for (const [i, color] of [walnut, wood, "#68755b"].entries()) {
    box(base, color, 0, .102 * i, 0, 2.25 - i * .071, .102, 1.283 - i * .067);
  }
  box(base, "#d6bd8e", 0, .526, -.021, 1.78, .566, .639);
  for (const s of [-1, 1]) box(base, teal, 0, .908, .158 * s, 1.785, .107, .467).rotation.x = s * .398;
  box(base, brass, 0, .769, .198, 1.802, .032, .366);
  for (const s of [-1, 1]) {
    const turret = group(base, s * .762, 0, .119);
    box(turret, ivory, 0, .686, 0, .396, .877, .576);
    post(turret, teal, 0, 1.342, 0, .356, .477, "cone");
    post(turret, brass, 0, 1.107, 0, .337, .039);
    post(turret, brass, 0, 1.603, 0, .022, .129);
    for (const h of [.485, .894]) {
      box(turret, ink, 0, h, .29, .159, .214, .028);
      box(turret, oak, 0, h, .322, .014, .217, .024);
      box(turret, ivory, 0, h + .048, .323, .192, .017, .016);
      box(turret, oak, 0, h - .109, .313, .237, .031, .044);
    }
  }
  for (let i = -2; i <= 2; i++) {
    box(base, wood, .217 * i, .454, .311, .125, .375, .064);
    ring(base, brass, .217 * i, .597, .351, .074, "arc");
  }
  for (const x of [-.519, -.299, .299, .519]) rod(base, ivory, [x, .25, .337], [x, .704, .337], .026);
  post(base, brass, 0, .964, .409, .204, .064).rotation.x = Math.PI / 2;
  post(base, ivory, 0, .964, .452, .169, .031).rotation.x = Math.PI / 2;
  for (const x of [-.11, .073]) rod(base, ink, [0, .964, .474], [x, 1.051, .474], .013);
}

export function terraceStations(kit, furniture) {
  return [
    p => camera(p, kit),
    p => teaBar(p, kit, furniture),
    p => { furniture.bench(p, 0, 0, 2.313, 1.202, 1.298); scaleModel(p, kit); },
  ];
}
