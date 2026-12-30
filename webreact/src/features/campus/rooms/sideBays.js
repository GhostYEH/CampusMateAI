import { FACADES, crest } from "../architecture.js";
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
  const { box, post, ball, ring } = kit;
  const stars = room.id === "lab";
  const { inset, frame, tile } = FACADES[room.building];
  for (const [y, h, c, w] of [[.11, .22, frame, 2], [.62, .924, inset, 1.74], [1, .15, brass, 1.94]]) {
    box(bay, c, 0, y, 0, w, h, .96);
  }
  for (let i = -3; i <= 3; i++) box(bay, ink, i * .182, .54, .499, .066, .455, .077);
  const slant = group(bay, 0, 1.21, 0);
  slant.rotation.x = -.357;
  box(slant, frame, 0, 0, 0, 2.07, .26, 1.17);
  box(slant, ink, 0, .141, 0, 1.893, .042, .993);
  if (stars) {
    for (const r of [.179, .382]) ring(slant, tile, -.326, .174, 0, r).rotation.x = Math.PI / 2;
    for (let i = 0; i < 4; i++) {
      const phi = side * .45 + i * 1.82;
      const r = i % 2 ? .382 : .179;
      ball(slant, gold, -.326 + r * Math.sin(phi), .182, r * Math.cos(phi), .049, .037, .049);
    }
    box(slant, tile, -.326, .186, 0, .049, .024, .903).rotation.y = side * .45;
  } else {
    for (const x of [-.677, -.378, -.074]) {
      box(slant, inset, x, .196, 0, .148, .089, .766);
      const z = Math.sin(x * 5.32 + side) * .264;
      post(slant, brass, x, .38, z, .039, .37);
      ball(slant, x < -.41 ? "#cc5946" : gold, x, .58, z, .118);
    }
  }
  for (let i = 0; i < 3; i++) {
    box(slant, i === 0 ? "#fff0b1" : "#6dd6d1", .528, .19, -.32 + i * .14, .568 - i * .092, .051, .063);
    post(slant, [tile, gold, "#e57656"][i], .284 + .23 * i, .221, .239, .082, .114);
  }
  if (stars) {
    const tower = group(bay, side * .6, 0, -1.305);
    for (const [r, y, h, c] of [[.472, .127, .245, frame], [.196, .899, 1.4, brass], [.376, 1.61, .129, inset]]) {
      post(tower, c, 0, y, 0, r, h);
    }
    ball(tower, "#6d9adc", 0, 1.96, 0, .347);
    ring(tower, gold, 0, 1.96, 0, .525).rotation.set(1.22, 0, -.57, "ZXY");
    ring(tower, brass, 0, 1.96, 0, .594).rotation.y = .634 * side;
  } else {
    const tank = group(bay, side * .67, 0, -1.14);
    post(tank, frame, 0, 1.15, 0, .437, 2.246);
    post(tank, tile, 0, 1.589, 0, .45, 1.086);
    for (const y of [.23, 1.02, 1.945, 2.164]) post(tank, brass, 0, y, 0, .481, .121);
    ball(tank, inset, 0, 2.247, 0, .431, .331, .431);
    box(tank, ivory, 0, 1.56, .446, .081, .578, .034);
  }
}

function teaTable(bay, kit, side) {
  const { post, ball, ring } = kit;
  for (const [r, y, h, c] of [[.591, .09, .137, walnut], [.114, .511, .917, wood], [.963, .932, .126, oak],
    [.979, .985, .045, brass], [.918, 1.024, .047, ivory]]) {
    post(bay, c, 0, y, 0, r, h);
  }
  for (const s of [-1, 1]) {
    post(bay, walnut, 0, .29, 1.13 * s, .243, .58);
    post(bay, s === side ? teal : "#bc5946", 0, .6, 1.13 * s, .492, .145);
    post(bay, teal, .46 * s, 1.07, s * .166, .219, .062);
    post(bay, ivory, .46 * s, 1.214, s * .166, .148, .231);
    post(bay, walnut, .46 * s, 1.332, s * .166, .116, .012);
    ring(bay, brass, .62 * s, 1.23, s * .166, .089);
  }
  ball(bay, "#bd5843", 0, 1.202, -.295, .276, .28, .273);
  post(bay, gold, 0, 1.448, -.295, .154, .091);
  ball(bay, brass, 0, 1.524, -.295, .068);
  post(bay, teal, 0, 1.075, .36, .283, .044);
  for (const i of [-1, 0, 1]) ball(bay, i === 0 ? "#e9947b" : oak, .127 * i, 1.162, .36 + Math.abs(i) * .086, .12, .09, .092);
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
  if (registrar || !mail) {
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
  const { frame, inset, tile } = FACADES[room.building];
  const couch = group(bay, .127 * side, 0, 0, -side * .51);
  for (const y of [.162, .54]) box(couch, frame, 0, y, 0, 1.977, .231, 1.117);
  box(couch, inset, 0, .716, 0, 1.887, .288, 1.106);
  box(couch, inset, 0, 1.18, -.387, 1.923, .892, .262).rotation.x = -.1;
  for (const s of [-1, 1]) {
    box(couch, frame, s * .906, .956, .077, .179, .398, 1.016);
    ball(couch, tile, s * .482, 1.03, -.125, .399, .411, .139).rotation.z = s * .259;
  }
  furniture.book(couch, .202, .873, .199, teal, .35);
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
      case "board":
      case "registrar":
      case "post": sortingDesk(bay, kit, furniture, room, side); break;
      case "lab":
      case "atelier":
      case "studio": controlDesk(bay, kit, room, side); break;
      case "commons": teaTable(bay, kit, side); break;
      case "greenhouse": plantingBed(bay, kit, furniture, side); break;
      case "clock":
        kit.box(bay, walnut, 0, .755, -.311, 1.754, 1.51, .516);
        furniture.gear(bay, -.336, 1.188, 0, .706, .42);
        furniture.gear(bay, .639, .636, 0, .419, -.702);
        crest(bay, kit, room.building, -.401, .364, .109, .246);
        break;
      default: windowSeat(bay, kit, furniture, room, side);
    }
  }
}
