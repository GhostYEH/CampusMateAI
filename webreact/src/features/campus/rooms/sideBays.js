import { teaCup } from "./teaTerrace.js";
import { cabinet, openBook, penCup } from "./stationery.js";
import { blueprint, circle, rule } from "./lettering.js";
import { brass, gold, group, ink, ivory, oak, teal, walnut, wood } from "./roomKit.js";

function theatre(bay, kit, furniture, side) {
  const { box, post } = kit;
  for (const i of [0, 1, 2]) {
    const y = i * .183;
    const row = group(bay, 0, y, 1.28 * (i - 1));
    box(row, wood, 0, -y / 2, 0, 2.61, y + .12, 1.29);
    box(row, walnut, 0, .43, -.22, 2.38, .687, .096);
    box(row, oak, 0, .794, -.21, 2.55, .109, .583);
    box(row, brass, 0, .764, .081, 2.58, .021, .047);
    for (const x of [-.626, .626]) {
      box(row, teal, x, .468, .379, .844, .138, .491);
      box(row, "#18504e", x, .726, .608, .882, .635, .112).rotation.x = .089;
      for (const dx of [-.334, .334]) post(row, walnut, x + dx, .233, .318, .051, .466);
      if (i % 2 === Number(x < 0)) furniture.book(row, x, .853, -.21, i ? "#9c3a35" : teal, .13 * side);
    }
  }
}

function controlDesk(bay, kit, room, side) {
  const { box, post, plate, rod } = kit;
  const mechanical = room.id === "atelier";
  const color = mechanical ? "#41554f" : "#243849";
  box(bay, ink, 0, .617, 0, 1.892, 1.159, .826);
  for (let i = -3; i <= 3; i++) box(bay, color, i * .228, .562, .421, .134, .646, .053);
  for (const y of [.113, .991]) box(bay, brass, 0, y, 0, 1.951, .047, .963);
  const console = group(bay, 0, 1.217, 0);
  console.rotation.x = .327;
  box(console, color, 0, 0, 0, 2.07, .228, 1.17);
  box(console, ink, 0, .127, 0, 1.889, .037, 1.004);
  const dial = plate(console, -.231, .151, 0, 1.167, .912, (ctx, w, h) => {
    ctx.translate(w / 2, h / 2);
    const line = mechanical ? "#ceb085" : "#8fa6b2";
    for (const r of [16, 26, 38]) circle(ctx, 0, 0, r, line, .876);
    for (let i = 0; i < 36; i++) {
      rule(ctx, line, 1.031, 0, -38, 0, i % 3 ? -35 : -29);
      ctx.rotate(Math.PI / 18);
    }
  });
  dial.rotation.x = -Math.PI / 2;
  const needle = group(console, -.231, .168, 0, side * .877);
  box(needle, gold, 0, 0, -.154, .018, .017, .428);
  post(needle, brass, 0, .024, 0, .067, .046);
  for (let i = 0; i < 3; i++) {
    box(console, ivory, .633, .173, .282 * (i - 1), .263, .037, .117);
    box(console, brass, .633, .187, .282 * (i - 1), .067, .046, .121);
  }
  if (mechanical) {
    for (const x of [-.78, .791]) {
      rod(bay, brass, [x, 1.42, -.469], [x, 1.86, -.61], .029);
      rod(bay, ink, [x, 1.764, -.58], [x, 1.869, -.61], .069);
    }
  }
}

function studyDesk(bay, kit, furniture, id, side) {
  if (side < 0) {
    cabinet(bay, kit, 1.98, 1.051, 1, 2, 2);
    furniture.pile(bay, -.567, 1.063, .029, 3);
    penCup(bay, kit, .67, 1.064, -.243);
    if (id === "studio") {
      kit.plate(bay, .229, 1.072, .087, .864, .642, blueprint).rotation.x = -Math.PI / 2;
    } else openBook(bay, kit, .206, 1.061, .101, .737, -.093);
  } else {
    furniture.bench(bay, 0, 0, 1.948, .98);
    furniture.lamp(bay, .567, .985, -.122);
    openBook(bay, kit, -.244, .981, .09, .85, .107);
  }
}

function teaTable(bay, kit, side) {
  const { post } = kit;
  for (const [r, y, h, c] of [[.591, .09, .137, walnut], [.114, .511, .917, wood], [.963, .932, .126, oak],
    [.979, .985, .045, brass], [.918, 1.024, .047, ivory]]) {
    post(bay, c, 0, y, 0, r, h);
  }
  for (const s of [-1, 1]) {
    post(bay, walnut, 0, .29, 1.13 * s, .243, .58);
    post(bay, s === side ? "#374f43" : "#905141", 0, .6, 1.13 * s, .435, .117);
    teaCup(bay, kit, .475 * s, 1.052, s * .166);
  }
  post(bay, teal, 0, 1.075, .14, .277, .041);
  for (const i of [-1, 0, 1]) post(bay, i === 0 ? "#b87b46" : oak, .094 * i, 1.139 + i * .018, .127 + Math.abs(i) * .063, .109, .048);
}

function sortingDesk(bay, kit, furniture, room, side) {
  const { box, ball, post } = kit;
  const mail = room.id === "post", registrar = room.id === "registrar";
  furniture.bench(bay, 0, 0, 2.014, .892, 1.112);
  const cabinet = group(bay, .295 * side, .892, -.168);
  box(cabinet, walnut, 0, .486, 0, 1.196, .973, .61);
  for (let i = 0; i < 3; i++) {
    for (const s of [-1, 1]) {
      const tray = group(cabinet, .279 * s, .178 + i * .298, .32);
      box(tray, mail ? "#af5041" : registrar ? teal : wood, 0, 0, 0, .519, .266, .13);
      box(tray, ivory, 0, .04, .069, .321, .122, .021);
      ball(tray, gold, 0, -.041, .097, .067, .029, .042);
    }
  }
  if (registrar) {
    for (let i = 0; i < 4; i++) {
      const x = (i % 2) * .246 - .123;
      const y = .138 + Math.floor(i / 2) * .225;
      post(cabinet, ivory, x, .984 + y, 0, .121, .72).rotation.x = Math.PI / 2;
      post(cabinet, brass, x, .984 + y, .174, .127, .078).rotation.x = Math.PI / 2;
    }
  } else {
    box(cabinet, "#d5905d", 0, 1.213, 0, .632, .473, .495);
    box(cabinet, gold, 0, 1.213, 0, .083, .492, .511);
    box(cabinet, gold, 0, 1.213, 0, .643, .069, .509);
  }
  furniture.pile(bay, -.639 * side, .892, .143, 3);
}

function windowSeat(bay, kit, furniture, room, side) {
  const { box, ball, post } = kit;
  const frame = walnut, inset = room.id === "quarters" ? "#70413a" : "#345047";
  const couch = group(bay, .127 * side, 0, 0, -side * .51);
  for (const y of [.162, .54]) box(couch, frame, 0, y, 0, 1.977, .231, 1.117);
  box(couch, inset, 0, .716, 0, 1.887, .288, 1.106);
  box(couch, inset, 0, 1.18, -.387, 1.923, .892, .262).rotation.x = -.1;
  for (const s of [-1, 1]) {
    box(couch, frame, s * .906, .956, .077, .179, .398, 1.016);
    box(couch, brass, s * .909, 1.15, .078, .181, .034, 1.007);
  }
  const cushion = group(couch, side * .47, 1.093, -.063, -.169 * side);
  cushion.rotation.set(-.268, -.145 * side, .153 * side);
  box(cushion, "#b69c74", 0, 0, 0, .602, .579, .174);
  for (const x of [-.206, -.14, .14, .206]) box(cushion, ivory, x, 0, .089, .029, .573, .01);
  furniture.book(couch, -side * .266, .873, .169, "#654034", .356);
  const light = group(bay, side * .692, 0, -1.26);
  post(light, frame, 0, .08, 0, .318, .154);
  post(light, brass, 0, 1.008, 0, .059, 1.956);
  post(light, ivory, 0, 2.117, 0, .488, .613, "taper");
  post(light, brass, 0, 1.835, 0, .497, .082);
  ball(light, gold, 0, 2.486, 0, .101);
}

function plantingBed(bay, kit, furniture, side) {
  const { box, post } = kit;
  box(bay, teal, 0, .264, 0, 1.797, .482, 1.365);
  box(bay, gold, 0, .499, 0, 1.878, .117, 1.468);
  box(bay, walnut, 0, .547, 0, 1.756, .112, 1.336);
  for (const x of [-.67, 0, .67]) {
    post(bay, brass, x, .312, .68, .053, .431);
    furniture.plant(bay, x, .569, x === 0 ? .306 : -.065, x === 0 ? .74 : 1.227 + x * side * .414, true);
  }
}

export function sideBays(scene, kit, furniture, room) {
  for (const side of [-1, 1]) {
    const bay = group(scene, side * 4.81, 0, 3.391, -side * .263);
    switch (room.id) {
      case "lecture": theatre(bay, kit, furniture, side); break;
      case "registrar":
      case "post": sortingDesk(bay, kit, furniture, room, side); break;
      case "lab":
      case "atelier": controlDesk(bay, kit, room, side); break;
      case "board":
      case "studio": studyDesk(bay, kit, furniture, room.id, side); break;
      case "commons": teaTable(bay, kit, side); break;
      case "greenhouse": plantingBed(bay, kit, furniture, side); break;
      case "clock": theatre(bay, kit, furniture, -side); break;
      default: windowSeat(bay, kit, furniture, room, side);
    }
  }
}
