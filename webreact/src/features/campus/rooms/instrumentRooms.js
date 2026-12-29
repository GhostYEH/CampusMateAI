import { brass, gold, group, ink, ivory, oak, tau, teal, walnut } from "./roomKit.js";

const steel = "#446173";
const copper = "#c3754b";

function instrumentBase(wall, kit) {
  const { box, ball } = kit;
  box(wall, ink, 0, 1.08, 0, 31, 2.16, .38);
  for (let i = -12; i <= 12; i++) {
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
  for (let i = 0; i < 360; i++) {
    const x = random() * 42 - 21;
    const y = random() * 31 - 15;
    const size = .012 + random() ** 4 * .067;
    ball(heavens, i % 5 ? "#cbe0ff" : gold, x, y, -1.1, size, size, size, "gem", true);
    if (size > .064) ball(heavens, ivory, x, y, -1.1, .028, size * 2.7, size, "gem", true);
  }
  for (const side of [-1, 1]) {
    const line = [[1.38, .28], [2.31, .79], [3.24, .38], [3.78, 1.81], [4.88, 1.68], [5.79,.1], [4.42,-.77]];
    let previous;
    for (const [x,y] of line) {
      const star = [x * side, y + side * .91, 0];
      if (previous) rod(heavens, "#7e95d8", previous, star, .017, true);
      ball(heavens, gold, ...star, .089, .089, .089, "gem", true);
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
    if (i % 8 === 0) ball(tick, ivory, 5.6, 0, .531, .118, .118, .091, "gem", true);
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
    for (let i = 1; i <= 3; i++) furniture.pile(wall, side * (2.31 + i * .63), 2.23, .24, i + 1);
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

export function machineShop(scene, kit, furniture, robot) {
  const { box, post, rod, ball } = kit;
  const wall = group(scene, 0, 0, -4.59);
  instrumentBase(wall, kit);
  box(wall, robot ? "#367377" : "#385470", 0, 9.9, -.28, 31, 16, .4);
  for (let i = -8; i <= 8; i++) {
    box(wall, steel, i * 1.89, 5.18, -.06, .17, 6.16, .34);
    for (const y of [2.67,5.82,6.32]) ball(wall, brass, i * 1.89, y, .14, .071);
  }
  for (const y of [5.96, 6.22, 8.24]) box(wall, ink, 0, y, 0, 31, .237, .35);
  for (const side of [-1,1]) {
    const bay = group(wall, 3.86 * side, 3.98, .18);
    ventilator(bay, kit, (robot ? .69 : .25) * side);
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
    furniture.gear(wall, side * 4.92, 2.286, .658, .83, side * .41);
    furniture.gear(wall, side * 3.72, 1.74, .65, .54, side * -.62);
    furniture.gear(wall, side * 6.91, 4.23, .44, 1, -.37);
  }
  for (let i = -3; i <= 3; i++) box(wall, i === 0 ? "#fff8aa" : "#88f9e5", i * .362, 4.87, .052, .237, .089, .44, true);
  box(wall, oak, 0, 7.46, .091, 31, .155, .147);
}
