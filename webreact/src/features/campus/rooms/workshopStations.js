import { brass, group, ink, ivory, oak, teal, walnut, wood } from "./roomKit.js";
import { cabinet, fieldNotes, openBook, paperRoll, penCup } from "./stationery.js";
import { blueprint, diagramGrid, rule } from "./lettering.js";
import { manipulator } from "./manipulator.js";

const steel = "#7e8987";

export function workshopStations(kit, furniture) {
  const { post, box, rod, ring, plate, animate } = kit;
  const { bench, pile } = furniture;

  function testBench(p) {
    const frame = group(p, 0, 0, -.098);
    box(frame, "#2e4043", 0, .546, 0, 1.893, 1.037, .983);
    for (let i = 0; i < 3; i++) {
      box(frame, "#576562", 0, .266 + .297 * i, .494, 1.741, .248, .062);
      box(frame, steel, 0, .339 + .297 * i, .539, 1.483, .045, .054);
    }
    box(frame, walnut, 0, 1.092, 0, 2.069, .126, 1.096);
    const meter = group(frame, 0, 1.754, -.031);
    meter.rotation.x = -.118;
    box(meter, "#716e5d", 0, 0, 0, 1.651, 1.112, .786);
    box(meter, ink, -.261, 0, .397, .983, .866, .047);
    for (const s of [-1, 1]) box(meter, steel, .773 * s, 0, .429, .048, 1.094, .067);
    plate(meter, -.263, 0, .432, .908, .769, (ctx, w, h) => {
      ctx.fillStyle = "#122f2a";
      ctx.fillRect(0, 0, w, h);
      diagramGrid(ctx, w, h, "#58917b", 7.6);
      const wave = [];
      for (let i = 0; i <= 100; i++) wave.push(w * i / 100, h * .5 + Math.sin(i * .189) * 19);
      rule(ctx, "#b3f1a8", 1.62, ...wave);
    });
    for (let i = 0; i < 3; i++) {
      for (const x of [.348, .596]) {
        const y = .316 - .29 * i;
        post(meter, ink, x, y, .449, .102, .127).rotation.x = Math.PI / 2;
        box(meter, ivory, x, y, .519, .014, .126, .018).rotation.z = x * (i - 1) * 1.8;
      }
    }
    box(meter, "#99c790", .462, -.427, .409, .312, .044, .038, true);
    for (const s of [-1, 1]) {
      const lead = group(frame, .841 * s, 1.678, .132);
      rod(lead, "#b16b41", [0, .115, .01], [.115 * s, -.194, .215], .023);
      rod(lead, "#b16b41", [.115 * s, -.194, .215], [.127 * s, -.499, .267], .021);
    }
  }

  function microscope(p) {
    bench(p, 0, 0, 1.933, 1.041);
    const scope = group(p, .099, 1.05, -.012, -.429);
    box(scope, ink, 0, .064, .019, .852, .102, .733);
    post(scope, steel, 0, .171, .012, .198, .108);
    post(scope, ivory, 0, .249, .013, .168, .049);
    rod(scope, ink, [.312, .137, -.273], [.282, 1.216, -.244], .107);
    rod(scope, ink, [.286, 1.23, -.247], [-.044, 1.23, .013], .11);
    box(scope, steel, 0, .568, .042, .726, .086, .557);
    box(scope, "#8aada3", -.123, .624, .046, .299, .02, .176);
    for (const z of [.309, -.309]) post(scope, brass, .276, .759, z, .144, .123).rotation.x = Math.PI / 2;
    const tube = group(scope, -.087, .832, .041);
    tube.rotation.z = -.115;
    for (const [r, y, h, c] of [[.086, 0, .202, ink], [.19, .131, .114, steel],
      [.128, .389, .469, brass], [.074, .739, .302, ink], [.099, .895, .084, brass]]) {
      post(tube, c, 0, y, 0, r, h);
    }
    post(tube, "#386570", 0, .944, 0, .067, .026);
    openBook(p, kit, -.586, 1.05, .203, .499, -.257);
    penCup(p, kit, .696, 1.051, -.184);
  }

  function draftingTable(p) {
    for (const side of [-1, 1]) {
      const trestle = group(p, 1.277 * side, 0, 0);
      for (const z of [-.601, .601]) {
        box(trestle, wood, 0, .862, z / 2, .154, 1.788, .179).rotation.x = -.364 * Math.sign(z);
        box(trestle, walnut, 0, .119, z, .211, .15, .265);
      }
      box(trestle, oak, 0, .722, -.472, .077, 1.139, .119).rotation.x = -.291;
      box(trestle, wood, 0, 1.894, -.621, .12, 1.949, .127);
      post(trestle, brass, 0, 1.789, .102, .132, .123).rotation.x = Math.PI / 2;
    }
    for (const y of [.396, 1.572]) box(p, walnut, 0, y, -.249, 2.596, .163, .127);
    const board = group(p, 0, 2.29, .158);
    board.rotation.x = -.541;
    box(board, walnut, 0, 0, 0, 3.844, 2.29, .133);
    box(board, oak, 0, 0, .068, 3.772, 2.19, .053);
    box(board, walnut, 0, -1.109, .17, 3.88, .058, .364);
    box(board, brass, 0, -1.067, .347, 3.88, .043, .041);
    plate(board, -.099, .017, .103, 3.318, 1.906, blueprint);
    for (const x of [-1.412, -.648, .715, 1.369]) box(board, steel, x, .981, .135, .121, .213, .045);
    for (const side of [-1, 1]) box(board, steel, side * 1.817, 0, .154, .038, 2.169, .033);
    const carriage = group(board, 0, 0, .19);
    box(carriage, "#cdaa72", 0, 0, 0, 3.762, .118, .043);
    box(carriage, ink, 0, .041, .023, 3.731, .011, .012);
    for (const x of [-1.815, 1.815]) box(carriage, ink, x, 0, .013, .113, .224, .063);
    post(carriage, brass, 1.206, 0, .06, .116, .094).rotation.x = Math.PI / 2;
    animate(carriage, (node, t) => { node.position.y = -.736 + Math.sin(.68 * t) * .153; });
    for (let i = 0; i < 3; i++) {
      const pencil = group(board, -.773 + .607 * i, -1.038, .183);
      rod(pencil, i ? ink : "#b45c34", [-.205, 0, 0], [.194, 0, 0], .021);
      rod(pencil, ivory, [.194, 0, 0], [.253, 0, 0], .014);
    }
    const reach = group(p, -1.83, 1.751, -.729);
    rod(reach, ink, [0, 0, 0], [-.145, 1.089, -.202], .046);
    rod(reach, brass, [-.145, 1.089, -.202], [.471, 1.912, .592], .038);
    post(reach, teal, .48, 1.862, .593, .283, .221, "taper");
    post(reach, "#fff0bf", .48, 1.75, .593, .264, .029, "post", true);
  }

  function typewriter(p) {
    bench(p, 0, 0, 1.838, 1);
    const body = group(p, 0, 1.036, .061);
    box(body, walnut, 0, .08, 0, 1.486, .134, .826);
    box(body, teal, 0, .253, -.135, 1.322, .393, .591);
    box(body, ink, 0, .239, .181, 1.249, .057, .548).rotation.x = .309;
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 10; j++) post(body, ivory, (j - 4.5) * .108 + i * .021,
        .346 - i * .047, .069 + i * .137, .042, .062);
    }
    box(body, brass, 0, .214, .428, .736, .052, .089);
    post(body, ink, 0, .552, -.159, .11, 1.644).rotation.z = Math.PI / 2;
    for (const side of [-1, 1]) {
      ring(body, brass, side * .442, .478, .043, .149).rotation.x = Math.PI / 2;
      post(body, brass, side * .787, .553, -.159, .13, .062).rotation.z = Math.PI / 2;
    }
    const page = group(body, 0, .929, -.257);
    page.rotation.x = -.142;
    box(page, ivory, 0, 0, 0, .908, .75, .022);
    plate(page, 0, 0, .017, .888, .737, (ctx, w, h) => fieldNotes(ctx, w, h, "研 习 记 录"));
    penCup(p, kit, -.756, 1.013, .23);
  }

  function outbox(p) {
    cabinet(p, kit, 1.64, 1.134, .832, 2, 2);
    const rack = group(p, -.147, 1.133, -.073);
    for (const s of [-1, 1]) box(rack, walnut, s * .555, .479, 0, .087, .966, .684);
    for (let i = 0; i <= 3; i++) {
      box(rack, wood, 0, i * .322, 0, 1.187, .061, .701);
      if (i !== 3) {
        box(rack, ivory, -.037, .097 + i * .322, .056, .864, .122, .565);
        box(rack, brass, 0, .073 + i * .322, .38, .331, .085, .037);
      }
    }
    for (let i = 0; i < 3; i++) {
      const roll = paperRoll(p, kit, .603, 1.662, -.286 + .193 * i, 1.161 + i * .103, .089);
      roll.rotation.z = -.046 * i;
    }
    pile(p, -.346, 2.133, .053, 2);
  }

  return { atelier: [testBench, p => manipulator(p, kit), microscope],
    studio: [typewriter, draftingTable, outbox] };
}
