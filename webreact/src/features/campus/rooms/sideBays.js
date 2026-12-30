import { floorPlans } from "./floorPlans.js";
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

function studyDesk(bay, kit, furniture, kind) {
  if (kind !== "writing") {
    cabinet(bay, kit, 1.98, 1.051, 1, 2, 2);
    furniture.pile(bay, -.567, 1.063, .029, 3);
    penCup(bay, kit, .67, 1.064, -.243);
    if (kind === "charts") {
      kit.plate(bay, .229, 1.072, .087, .864, .642, blueprint).rotation.x = -Math.PI / 2;
    } else openBook(bay, kit, .206, 1.061, .101, .737, -.093);
  } else {
    furniture.bench(bay, 0, 0, 1.948, .98);
    furniture.lamp(bay, .567, .985, -.122);
    openBook(bay, kit, -.244, .981, .09, .85, .107);
  }
}

function teaTable(bay, kit, side) {
  const { post, box } = kit;
  for (const [r, y, h, c] of [[.591, .09, .137, walnut], [.114, .511, .917, wood], [.963, .932, .126, oak],
    [.979, .985, .045, brass], [.918, 1.024, .047, ivory]]) {
    post(bay, c, 0, y, 0, r, h);
  }
  for (const s of [-1, 1]) {
    const stool = group(bay, s === side ? .255 : -.119, 0, s * (s === side ? 1.3 : 1.04));
    post(stool, walnut, 0, .29, 0, .243, .58);
    post(stool, s === side ? "#374f43" : "#905141", 0, .6, 0, .435, .117);
  }
  if (side < 0) {
    teaCup(bay, kit, .504, 1.048, .048);
    // A folded campus paper with a masthead and two narrow columns.
    const paper = group(bay, -.238, 1.065, -.07, -.308);
    box(paper, "#e1cfac", 0, 0, 0, .66, .032, .916);
    box(paper, ink, 0, .018, -.31, .533, .005, .089);
    box(paper, "#937558", -.143, .018, -.071, .25, .005, .255);
    for (const x of [-.143, .143]) {
      for (let j = x < 0 ? 5 : 0; j < 10; j++) {
        box(paper, "#9b8e77", x, .018, j * .063 - .192, j % 4 ? .228 : .167, .005, .017);
      }
    }
  } else {
    teaCup(group(bay, -.43, 0, -.295, 2.98), kit, 0, 1.048, 0);
    teaCup(bay, kit, .498, 1.048, .169);
    post(bay, teal, -.055, 1.07, .148, .277, .041);
    for (let i = 0; i < 3; i++) post(bay, i === 1 ? "#b87b46" : oak, -.072 + i * .033, 1.115 + i * .048, .148, .13, .048);
  }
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
  const couch = group(bay, .127 * side);
  for (const y of [.162, .54]) box(couch, frame, 0, y, 0, 1.977, .231, 1.117);
  box(couch, inset, 0, .716, 0, 1.887, .288, 1.106);
  box(couch, inset, 0, 1.18, -.387, 1.923, .892, .262).rotation.x = -.1;
  for (const s of [-1, 1]) {
    box(couch, frame, s * .906, .956, .077, .179, .398, 1.016);
    box(couch, brass, s * .909, 1.15, .078, .181, .034, 1.007);
  }
  const pillow = kit.cushion(couch, "#cbb18b", side * .47, 1.151, -.052, .343, .295, .151);
  pillow.rotation.set(-.268, -.145 * side, .153 * side);
  if (room.id === "quarters") {
    kit.cushion(couch, "#456b61", .116, 1.056, .06, .218, .192, .134).rotation.set(-.33, -.17, -.215);
  }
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

// Separate exam desks face the tower. A pulled-out seat keeps its gap
// behind the desk while the writing surface stays square to the clock.
function examDesks(bay, kit, furniture, side) {
  const { box, post } = kit;
  for (let row = 0; row < 2; row++) {
    const desk = group(bay, 0, 0, row * 2.05 - .97);
    furniture.bench(desk, 0, 0, 1.68, .93, .93);
    const slack = row === 0 && side < 0;
    const chair = group(desk, slack ? -.14 : .04, 0, slack ? .91 : .62, slack ? -.23 : 0);
    box(chair, wood, 0, .5, 0, .79, .12, .68);
    for (const sign of [-1, 1]) {
      post(chair, walnut, .317 * sign, .25, -.24, .042, .5);
      post(chair, walnut, .317 * sign, .55, .274, .043, 1.08);
    }
    box(chair, oak, 0, 1, .273, .79, .28, .096);
    const paper = group(desk, -.08, .942, 0, slack ? .12 : .015);
    box(paper, ivory, 0, 0, 0, .49, .011, .68);
    for (let i = 0; i < 6; i++) box(paper, "#a79d86", 0, .007, i * .085 - .216, i ? .387 : .26, .003, .012);
    box(desk, ink, .36, .953, .02, .032, .033, .43).rotation.y = -.12;
  }
}

function trolley(bay, kit, furniture, kind) {
  const { box, post, rod } = kit;
  const steel = kind === "parts" ? "#456060" : walnut;
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const x = side * .755, z = end * .362;
      post(bay, ink, x, .171, z, .133, .081).rotation.x = Math.PI / 2;
      post(bay, brass, x, .171, z, .056, .095).rotation.x = Math.PI / 2;
      post(bay, steel, x, .71, z, .038, end > 0 ? .943 : 1.11);
    }
  }
  rod(bay, brass, [-.755, 1.247, -.362], [.755, 1.247, -.362], .045);
  for (const y of [.339, .913]) {
    box(bay, steel, 0, y, 0, 1.637, .111, .827);
    box(bay, brass, 0, y + .042, .414, 1.64, .023, .024);
    for (const x of [-.47, .12, .531]) {
      if (kind === "parcels") {
        const h = x < 0 ? .38 : .263;
        const parcel = group(bay, x, y + .058 + h / 2, x * .17, x * .16);
        const w = x < 0 ? .569 : .359;
        box(parcel, x < 0 ? "#aa6e45" : "#c89d70", 0, 0, 0, w, h, .522);
        box(parcel, ivory, 0, 0, 0, .026, h + .012, .536);
        box(parcel, ivory, 0, 0, .095, w + .012, h + .012, .021);
        box(parcel, "#e2cea9", w * .244, .024, .264, w * .329, .114, .009);
      } else if (kind === "parts") {
        const reel = group(bay, x, y + .212, 0);
        post(reel, "#af663d", 0, 0, 0, .146, .222);
        for (const h of [-.126, .126]) post(reel, ink, 0, h, 0, .188, .046);
        post(reel, brass, 0, .151, 0, .084, .047);
      } else if (x !== .12) furniture.pile(bay, x * .82, y + .058, x * .16, x < 0 ? 3 : 2);
    }
  }
}

export function sideBays(scene, kit, furniture, room) {
  for (const { kind, x, z, yaw } of floorPlans[room.id].bays) {
    const bay = group(scene, x, 0, z, yaw);
    const side = Math.sign(x);
    switch (kind) {
      case "benches": theatre(bay, kit, furniture, side); break;
      case "exam": examDesks(bay, kit, furniture, side); break;
      case "sorting": sortingDesk(bay, kit, furniture, room, side); break;
      case "console": controlDesk(bay, kit, room, side); break;
      case "charts":
      case "dispatch":
      case "writing": studyDesk(bay, kit, furniture, kind); break;
      case "tea": teaTable(bay, kit, side); break;
      case "planter": plantingBed(bay, kit, furniture, side); break;
      case "armchair": windowSeat(bay, kit, furniture, room, side); break;
      case "pots":
        furniture.plant(bay, -.36, 0, -.27, 1.39);
        furniture.plant(bay, .39, 0, .12, .81, true);
        break;
      case "cart":
      case "parcels":
      case "parts": trolley(bay, kit, furniture, kind); break;
      default: throw new Error(`Unknown furnishing: ${kind}`);
    }
  }
}
