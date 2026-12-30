import * as THREE from "three";
import { brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";
import { cabinet, fieldNotes, openBook, panel, paperRoll, penCup } from "./stationery.js";
import { circle, rule, text } from "./lettering.js";
import { bed } from "./bedding.js";

function certificate(ctx, w, h) {
  ctx.fillStyle = "#e4d9bc";
  ctx.fillRect(0, 0, w, h);
  for (const offset of [5, 8, 10]) {
    ctx.strokeStyle = "#9b7844";
    ctx.lineWidth = offset === 8 ? 1.29 : .52;
    ctx.strokeRect(offset, offset, w - offset * 2, h - offset * 2);
  }
  text(ctx, "学 业 档 案", .5 * w, .223 * h, .106 * w, "#5b4530", "center");
  rule(ctx, "#9a6439", .813, .224 * w, .323 * h, .776 * w, .323 * h);
  for (let i = 0; i < 6; i++) {
    const y = h * (.446 + i * .065);
    rule(ctx, "#796855", 1.12, .194 * w, y, w * (i === 5 ? .384 : .805), y);
  }
  for (const radius of [.092, .073]) circle(ctx, w * .714, .793 * h, radius * w, "#994136", .991);
  text(ctx, "教务", w * .714, .793 * h, .053 * w, "#85372e", "center");
}

// A relief map of the courtyard seen from the attic. It is drawn once on
// the framed print, without a second renderer or a copy of the garden.
function courtyard(ctx, w, h) {
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(.01, "#679296");
  sky.addColorStop(.675, "#ebcfa2");
  sky.addColorStop(1, "#b6b883");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
  circle(ctx, w * .691, h * .3, h * .168, "#f7e2ad");
  for (let i = 0; i < 12; i++) {
    const x = w * i / 11;
    circle(ctx, x, h * .936, .389 * h + .114 * h * Math.sin(i * 1.813), i % 2 ? "#5f8371" : "#456965");
  }
  const roof = "#264a4d";
  for (const s of [-1, 1]) {
    const x = w * (.439 + s * .16);
    ctx.fillStyle = "#ddba8e";
    ctx.fillRect(x - w * .047, h * .513, .094 * w, h * .41);
    ctx.beginPath();
    ctx.moveTo(x - .069 * w, .513 * h);
    ctx.lineTo(x, .214 * h);
    ctx.lineTo(x + .069 * w, .513 * h);
    ctx.fillStyle = roof;
    ctx.fill();
    for (const y of [.599, .739]) {
      ctx.fillStyle = "#764537";
      ctx.fillRect(x - 4, h * y, 8, h * .087);
    }
  }
  ctx.fillStyle = "#b98255";
  ctx.fillRect(.324 * w, .638 * h, w * .23, .29 * h);
  rule(ctx, roof, w * .025, .292 * w, .632 * h, .443 * w, .423 * h, .571 * w, .632 * h);
  circle(ctx, w * .436, h * .632, 8, "#efd79b");
  for (let i = 0; i < 22; i++) circle(ctx, i * w / 21, h, h * (.122 + .046 * Math.sin(i * 2)), "#375449");
}

function bedroom(p, kit, furniture) {
  const { box, post, plate } = kit;
  bed(p, kit);
  const bedside = group(p, 1.553, 0, -.439);
  cabinet(bedside, kit, .979, .861, .881, 1, 2);
  post(bedside, brass, .063, .94, -.113, .177, .099);
  post(bedside, brass, .063, 1.277, -.113, .039, .662);
  post(bedside, "#ebcd98", .063, 1.668, -.113, .333, .388, "taper");
  post(bedside, "#ffe8ad", .063, 1.474, -.113, .312, .027, "post", true);
  furniture.book(bedside, -.123, .869, .174, "#793d31", -.104);
  const frame = group(p, -.364, 2.907, -1.176);
  box(frame, walnut, 0, 0, 0, 2.32, 1.334, .112);
  box(frame, ivory, 0, 0, .071, 2.179, 1.184, .031);
  plate(frame, 0, 0, .092, 1.986, 1.026, courtyard);
  for (const s of [-1, 1]) box(frame, brass, 0, s * .641, .069, 2.322, .024, .012);
}

function writingDesk(p, kit, furniture) {
  const { box, plate } = kit;
  furniture.bench(p, 0, 0, 2.047, 1.072);
  const folders = group(p, -.129, 1.104, -.274);
  for (let i = 0; i < 4; i++) {
    const album = group(folders, -.658 + .121 * i, .283, .043);
    album.rotation.z = -.137;
    box(album, i % 2 ? "#364648" : "#9d7650", 0, 0, 0, .117, .561, .291);
    box(album, gold, 0, .108, .149, .089, .093, .011);
  }
  const frame = group(p, .214, 1.823, -.306);
  frame.rotation.x = -.122;
  box(frame, walnut, 0, 0, 0, 1.199, 1.518, .084);
  plate(frame, 0, 0, .047, 1.074, 1.389, certificate);
  openBook(p, kit, -.042, 1.075, .21, .744, -.08);
  penCup(p, kit, .739, 1.074, .213);
  box(p, wood, 0, .829, .101, 1.801, .284, .678);
  box(p, brass, 0, .832, .465, .316, .048, .038);
}

function radio(p, kit, furniture) {
  const { box, post, plate, rod, animate } = kit;
  cabinet(p, kit, 1.817, 1.037, .863, 2, 2);
  const cabinetRadio = group(p, 0, 1.658, -.047);
  box(cabinetRadio, walnut, 0, 0, 0, 1.639, 1.211, .631);
  box(cabinetRadio, wood, 0, 0, .322, 1.529, 1.104, .063);
  box(cabinetRadio, "#3e3931", -.241, -.024, .356, .887, .934, .054);
  for (let i = -5; i <= 5; i++) box(cabinetRadio, oak, -.242 + i * .073, -.023, .397, .026, .923, .022);
  box(cabinetRadio, brass, .459, .159, .361, .421, .531, .052);
  plate(cabinetRadio, .459, .158, .391, .369, .479, (ctx, w, h) => {
    ctx.fillStyle = "#cba768";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 11; i++) rule(ctx, "#63513b", .662, 4, 4 + i * 3.87, i % 2 ? 21 : 31, 4 + i * 3.87);
  });
  const needle = box(cabinetRadio, "#9b3228", .456, .126, .409, .364, .022, .021);
  animate(needle, (node, t) => { node.position.y = .114 + .061 * Math.sin(t * .59); });
  for (const x of [.333, .59]) {
    post(cabinetRadio, ink, x, -.253, .418, .117, .116).rotation.x = Math.PI / 2;
    post(cabinetRadio, gold, x, -.253, .49, .081, .036).rotation.x = Math.PI / 2;
  }
  rod(cabinetRadio, brass, [.456, .591, 0], [.81, 1.188, .02], .015);
  furniture.pile(p, -.341, 2.263, -.069, 2);
}

function recordsWindow(p, kit, furniture) {
  const { post, box, plate, ring, rod } = kit;
  const back = group(p, 0, 0, -.922);
  for (let i = -7; i <= 7; i++) {
    const h = .496 + .08 * Math.cos(i * 4.7);
    box(back, Math.abs(i) % 3 ? "#5b4336" : "#2a4144", .193 * i, 1.4 + h / 2, 0, .179, h, .372);
    box(back, ivory, .193 * i, 1.644, .191, .132, .163, .017);
  }
  box(back, wood, 0, 1.343, 0, 3.261, .121, .677);
  const counter = group(p, 0, 0, .457);
  box(counter, walnut, 0, .601, 0, 3.94, 1.143, 1.089);
  for (const i of [-1, 0, 1]) panel(counter, kit, i * 1.231, .591, .547, 1.154, .967, "#3a524f");
  box(counter, wood, 0, 1.222, 0, 4.139, .158, 1.304);
  box(counter, brass, 0, 1.233, .654, 4.139, .044, .022);
  const grating = group(counter, 0, 0, -.162);
  box(grating, walnut, 0, 3.491, 0, 3.918, .186, .338);
  box(grating, brass, 0, 3.386, .141, 3.863, .039, .087);
  for (const s of [-1, 1]) {
    for (const x of [.712, 1.833]) {
      post(grating, wood, s * x, 2.381, 0, .079, 2.214);
      for (const y of [1.392, 3.317]) post(grating, brass, s * x, y, 0, .113, .168);
    }
    for (let i = 1; i <= 5; i++) {
      post(grating, brass, (.716 + i * .183) * s, 2.383, 0, .022, 2.114);
    }
    for (const y of [1.446, 2.762, 3.213]) box(grating, brass, s * 1.273, y, 0, 1.076, .039, .084);
    for (let i = 0; i < 5; i++) box(grating, brass, s * (.914 + i * .179), 2.978, .034, .189, .189, .049).rotation.z = Math.PI / 4;
    const pane = new THREE.Mesh(kit.plane, new THREE.MeshPhongMaterial({
      color: "#9bc6bd", transparent: true, opacity: .294, depthWrite: false, shininess: 73,
    }));
    pane.scale.set(1.001, 1.997, 1);
    pane.position.set(s * 1.272, 2.383, -.041);
    grating.add(pane);
  }
  ring(grating, wood, 0, 2.426, 0, .709, "arc");
  ring(grating, brass, 0, 2.426, .041, .697, "arc");
  for (const x of [-.524, -.31, 0, .31, .524]) {
    const y = 2.426 + Math.sqrt(.7 ** 2 - x ** 2);
    rod(grating, brass, [x, y, 0], [x, 3.443, 0], .019);
  }
  plate(grating, 0, 3.327, .193, 1.279, .419, (ctx, w, h) => {
    ctx.fillStyle = "#35433b";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#daba75";
    ctx.lineWidth = 1.29;
    ctx.strokeRect(3, 3, w - 6, h - 6);
    text(ctx, "教 务 窗 口", w / 2, h / 2, 15, "#eddbb0", "center");
  });
  openBook(counter, kit, -.03, 1.321, .253, .832, -.044);
  penCup(counter, kit, .988, 1.308, .347);
  furniture.lamp(counter, -1.326, 1.306, .262);
  for (const i of [-1, 1]) {
    const roll = paperRoll(counter, kit, 1.443, 1.399, .256 + .107 * i, .692, .094);
    roll.rotation.z = Math.PI / 2;
  }
}

function studentCard(p, kit, furniture) {
  const { box, post, plate } = kit;
  cabinet(p, kit, 1.661, .984, .822, 2, 2);
  const desk = group(p, 0, 1.648, -.19);
  desk.rotation.x = -.131;
  box(desk, walnut, 0, 0, 0, 1.546, 1.312, .164);
  plate(desk, 0, 0, .089, 1.369, 1.152, (ctx, w, h) => {
    fieldNotes(ctx, w, h, "学 籍 卡");
    ctx.fillStyle = "#476067";
    ctx.fillRect(12, 36, 41, 56);
    circle(ctx, 33, 52, 10, "#c7b991");
    ctx.beginPath();
    ctx.ellipse(33, 87, 19, 21, 0, Math.PI, tau);
    ctx.fill();
  });
  for (const x of [-.51, .51]) post(desk, brass, x, .624, .045, .032, .146);
  furniture.pile(p, .314, .989, .201, 2);
  penCup(p, kit, -.567, .998, .189);
}

function reader(p, kit) {
  const { box, post, plate, rod, animate } = kit;
  cabinet(p, kit, 1.795, .977, .993, 2, 2);
  const terminal = group(p, 0, .984, -.137);
  post(terminal, ink, 0, .29, 0, .083, .551);
  post(terminal, teal, 0, .036, 0, .331, .064);
  box(terminal, "#33443e", 0, .917, 0, 1.663, 1.22, .583);
  box(terminal, brass, 0, .964, .292, 1.489, .934, .058);
  plate(terminal, 0, .964, .33, 1.396, .857, (ctx, w, h) => {
    ctx.fillStyle = "#18383a";
    ctx.fillRect(0, 0, w, h);
    text(ctx, "学 习 通", 12, 17, 13, "#c8d7b9");
    for (let i = 0; i < 4; i++) rule(ctx, "#a1ba9f", 1.78, 15, 36 + i * 10, w * (.706 - i * .075), 36 + i * 10);
    for (let i = 0; i < 3; i++) circle(ctx, w - 26, h - 26, 7 + i * 4, "#7fa697", 1.441);
  });
  const line = box(terminal, "#81b897", 0, .841, .351, 1.256, .014, .017, true);
  animate(line, (node, t) => { node.position.y = .955 + Math.sin(t * .917) * .361; });
  for (let i = 0; i < 3; i++) rod(terminal, ivory, [.469 + .106 * i, .406, .276], [.469 + .106 * i, .406, .331], .029);
  box(terminal, ink, 0, .117, .389, 1.171, .161, .381);
  box(terminal, brass, 0, .121, .589, .761, .049, .014);
  box(terminal, ivory, .101, .122, .654, .561, .018, .177);
}

export function registryStations(id, kit, furniture) {
  const setup = id === "quarters" ? [writingDesk, bedroom, radio] : [studentCard, recordsWindow, reader];
  return setup.map(build => p => build(p, kit, furniture));
}
