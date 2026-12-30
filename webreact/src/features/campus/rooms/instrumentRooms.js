import { cabinet, paperRoll } from "./stationery.js";
import { circle, diagramGrid, rule, text } from "./lettering.js";
import { brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";

const steel = "#446173";
const copper = "#c3754b";

function instrumentBase(wall, kit) {
  const { box, ball } = kit;
  box(wall, ink, 0, 1.08, 0, 31, 2.16, .38);
  for (let i = -9; i <= 9; i++) {
    box(wall, steel, i * 1.12, 1, .194, 1.087, 1.81, .102);
    box(wall, ink, i * 1.12, 1, .243, .94, 1.56, .042);
    for (const y of [.195,1.789]) ball(wall, brass, i * 1.12 + .491, y, .25, .046);
  }
  for (const y of [.13, 1.933, 2.174]) box(wall, brass, 0, y, .188, 31, .083, .27);
  box(wall, walnut, 0, 2.069, .18, 31, .19, .55);
}

function starMap(wall, kit) {
  const { rod, ball, ring, animate, random } = kit;
  const heavens = group(wall, 0, 4.5, -3);
  for (let i = 0; i < 615; i++) {
    const x = random() * 27 - 13.5;
    const y = random() * 12 - 4;
    const size = .009 + random() ** 4 * .047;
    ball(heavens, i % 5 ? "#cbe0ff" : gold, x, y, -1.1, size, size, size, "gem", true);
  }
  for (const side of [-1, 1]) {
    const line = side === 1
      ? [[1.43, .52], [2.48, .063], [3.07, .319], [3.742, -.118], [4.67, .416]]
      : [[1.31, .52], [2.07, .96], [2.92, .69], [3.71, .75], [3.929, .12], [4.84, .372], [4.83, 1.09], [3.71, .75]];
    let previous;
    for (const [x,y] of line) {
      const star = [x * side, y + side * .359, 0];
      if (previous) rod(heavens, "#6e87ab", previous, star, .007, true);
      ball(heavens, gold, ...star, .051, .051, .051, "gem", true);
      previous = star;
    }
  }
  animate(heavens, (node, t) => { node.rotation.z = .14 * Math.sin(t * .09); });
  const comet = group(wall);
  ball(comet, "#ffffff", 0, 0, 0, .079, .076, .06, "gem", true);
  ball(comet, "#a9d7ff", .62, 0, 0, .66, .028, .026, "gem", true);
  comet.rotation.z = .39;
  animate(comet, (node,t) => {
    const u = (t / 10.6 + .91) % 1;
    node.position.set(6 - 57 * u, 8.07 - 24 * u, -1.29);
    node.visible = u < .26;
  });

  // A split dome, with the declination arc and brass degree markings
  // mounted in front of the sky. Leave the middle open for the orrery.
  const hoop = group(wall, 0, .96, .04);
  ring(hoop, steel, 0, 0, 0, 5.93, "arc");
  ring(hoop, brass, 0, 0, .093, 5.76, "arc").scale.z = .54;
  ring(hoop, ink, 0, 0, .15, 5.61, "arc");
  for (let i = 0; i <= 64; i++) {
    const tick = group(hoop);
    tick.rotation.z = i * Math.PI / 64;
    const len = i % 4 ? .104 : .322;
    kit.box(tick, gold, 5.296 - len / 2, 0, .19, len, .032, .076);
    if (i % 8 === 0) kit.box(tick, brass, 5.54, 0, .328, .282, .033, .066);
  }
  for (let i = -3; i <= 3; i++) {
    const x = Math.sin(i * .34) * 6.1, y = Math.cos(i * .34) * 6.1;
    rod(hoop, steel, [x, y, 0], [x * 1.55, y * 1.6, 1.49], .12);
  }
}

export function observatory(scene, kit, furniture) {
  const wall = group(scene, 0, 0, -4.63);
  instrumentBase(wall, kit);
  starMap(wall, kit);
  for (const side of [-1,1]) {
    for (const x of [5.6,7.84]) {
      const support = group(wall, x * side, 0, .33);
      kit.post(support, ink, 0, 2.16, 0, .253, 4.32);
      for (const y of [.18, 1.78, 2.17, 4.04]) kit.post(support, brass, 0, y, 0, .302, .159);
      furniture.lamp(support, 0, 4.3, 0);
    }
    if (side < 0) {
      furniture.pile(wall, -3.856, 2.23, .217);
      furniture.pile(wall, -3.234, 2.23, .236, 2);
    } else for (const x of [3.44, 4.04]) {
      kit.post(wall, steel, x, 2.495, .166, .108, .511);
      kit.post(wall, brass, x, 2.732, .166, .113, .061);
    }
  }
}

function ventilator(wall, kit, speed) {
  const { ball, post, box, ring, animate } = kit;
  post(wall, ink, 0, 0, 0, 1.522, .22).rotation.x = Math.PI / 2;
  post(wall, "#71aeb5", 0, 0, .125, 1.324, .12).rotation.x = Math.PI / 2;
  ring(wall, brass, 0, 0, .239, 1.42);
  ring(wall, ink, 0, 0, .23, 1.26);
  const fan = group(wall, 0, 0, .36);
  for (let i = 0; i < 8; i++) {
    const blade = group(fan);
    blade.rotation.z = i * tau / 8;
    ball(blade, teal, .67, 0, 0, .55, .22, .052, "leaf").rotation.x = .47;
    box(blade, brass, .97, 0, .051, .175, .043, .033);
  }
  animate(fan, (node,t) => { node.rotation.z = t * speed; });
  ball(wall, copper, 0, 0, .35, .343, .343, .126);
  ball(wall, gold, 0, 0, .46, .174, .174, .087);
  for (const x of [-.89,-.46,0,.46,.89]) {
    const half = Math.sqrt(1.29 * 1.29 - x * x);
    box(wall, ink, x, 0, .59, .046, half * 2, .041);
  }
}

export function machineShop(scene, kit) {
  const { box, post, rod, ball } = kit;
  const wall = group(scene, 0, 0, -4.59);
  instrumentBase(wall, kit);
  box(wall, "#566c6b", 0, 9.9, -.28, 31, 16, .4);
  for (let i = -8; i <= 8; i++) {
    box(wall, steel, i * 1.89, 5.18, -.06, .17, 6.16, .34);
    for (const y of [2.67,5.82,6.32]) ball(wall, brass, i * 1.89, y, .14, .071);
  }
  for (const y of [5.96, 6.22, 8.24]) box(wall, ink, 0, y, 0, 31, .237, .35);
  for (const side of [-1,1]) {
    const bay = group(wall, 3.86 * side, 3.98, .18);
    ventilator(bay, kit, .69 * side);
    for (const i of [0,1]) {
      const x = (1.58 + i * .433) * side, y = 5.26 + i * .397;
      const color = i ? brass : copper;
      post(wall, color, x, y * .5, .35, .136, y);
      rod(wall, color, [x,y,.35], [0,y,.35], .131);
      ball(wall, color, x, y, .35, .212);
      for (const h of [1.64,2.92,4.74]) post(wall, ink, x, h, .35, .174, .187);
    }
    for (const x of [5.77,7.86]) {
      post(wall, copper, x * side, 3.7, .067, .22, 7.4);
      for (const y of [2.16,4.12,6.1]) post(wall, brass, x * side, y, .067, .29, .21);
    }
    const panel = group(wall, side * 5.97, 0, .641);
    for (const y of [.866, 2.469, 4.075]) {
      box(panel, ink, 0, y, 0, 1.576, 1.482, .419);
      for (let i = -4; i < 5; i++) box(panel, steel, 0, y + i * .122, .241, 1.293, .061, .082);
    }
  }
  for (const y of [4.594, 4.918]) {
    box(wall, ink, 0, y, .091, 2.368, .133, .315);
    box(wall, "#fdeacd", 0, y - .023, .253, 2.207, .054, .161, true);
  }
  box(wall, oak, 0, 7.46, .091, 31, .155, .147);
}

export function draftingStudio(scene, kit, { lamp }) {
  const { box, plate } = kit;
  const wall = group(scene, 0, 0, -4.598);
  box(wall, walnut, 0, .836, 0, 28, 1.671, .393);
  box(wall, wood, 0, 1.692, 0, 28, .127, .782);
  box(wall, "#ad997b", 0, 10.293, 0, 30, 8.28, .351);
  for (const s of [-1, 1]) {
    box(wall, "#ae9470", 9.6 * s, 3.821, 0, 10.267, 5.176, .305);
    for (const x of [2.123, 4.464]) {
      box(wall, wood, x * s, 3.931, .196, .176, 4.844, .38);
      box(wall, brass, x * s, 3.842, .408, .029, 4.022, .039);
    }
  }
  for (let i = -6; i <= 6; i++) box(wall, walnut, .741 * i, 3.824, .069, .059, 4.732, .083);
  for (const y of [2.797, 3.92, 4.978, 5.947]) box(wall, walnut, 0, y, .079, 9.013, .072, .143);
  for (const y of [6.093, 6.427]) box(wall, walnut, 0, y, .037, 24.4, .163, .354);

  for (const side of [-1, 1]) {
    const prop = group(wall, side * 5.657, 0, .705, -.107 * side);
    cabinet(prop, kit, 2.041, 1.436, 1.073, 2, 3);
    const easel = group(prop, 0, 2.816, -.34);
    easel.rotation.x = -.057;
    box(easel, walnut, 0, 0, 0, 2.052, 2.341, .111);
    box(easel, ivory, 0, 0, .064, 1.957, 2.234, .045);
    plate(easel, 0, 0, .112, 1.86, 2.038, (ctx, w, h) => {
      diagramGrid(ctx, w, h, "#b2b7b0", 11);
      text(ctx, side > 0 ? "立 面" : "剖 面", 16, 17, 12);
      for (const r of [31, 36, 69]) circle(ctx, 93, 107, r, "#445260", 1.41);
      for (const y of [51, 107, 164]) rule(ctx, "#506071", .7, 12, y, w - 12, y);
      rule(ctx, "#a95132", 1.041, 93, 24, 93, 193);
    });
    if (side === -1) lamp(prop, .633, 1.442, .22);
    else for (let i = 0; i < 4; i++) paperRoll(prop, kit, -.362 + i * .236, 2.089, .238, 1.319, .089);
  }
}
