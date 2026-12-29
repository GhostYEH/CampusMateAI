import { binding, brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";

export function furniture(kit) {
  const { box, post, ring, ball, rod, animate, random } = kit;

  function book(p, x, y, z, color, yaw = 0) {
    const b = group(p, x, y, z, yaw);
    box(b, ivory, 0, .062, 0, .48, .085, .34);
    for (const h of [.01, .115]) box(b, color, 0, h, 0, .51, .024, .37);
    box(b, color, -.247, .06, 0, .032, .1, .37);
    box(b, gold, 0, .128, 0, .2, .008, .077);
    return b;
  }
  function pile(p, x, y, z, count = 3) {
    for (let i = 0; i < count; i++) book(p, x, y + i * .129, z, binding[i % binding.length], random() * .52 - .26);
  }
  function shelf(p, x, z, width = 1.7, levels = 4, yaw = 0) {
    const frame = group(p, x, 0, z, yaw);
    const h = levels * .62 + .24;
    box(frame, "#492f2b", 0, h / 2, -.2, width, h, .12);
    for (const side of [-1, 1]) box(frame, wood, (width / 2 - .04) * side, h / 2, 0, .11, h, .62);
    for (let i = 0; i <= levels; i++) {
      const base = .18 + i * .62;
      box(frame, i === levels ? oak : wood, 0, base, 0, width + .08, .1, .61);
      box(frame, brass, 0, base + .025, .31, width + .08, .022, .02);
      if (i === levels) break;
      let edge = -width / 2 + .12;
      while (edge < width / 2 - .26) {
        const w = .085 + random() * .095, height = .32 + random() * .18;
        const center = edge + w / 2, front = .15 + random() * .10;
        const color = binding[Math.floor(random() * binding.length)];
        box(frame, color, center, base + .05 + height / 2, front - .14, w, height, .28);
        box(frame, gold, center, base + .14, front, w * .85, .027, .012);
        if (random() < .4) box(frame, ivory, center, base + height - .06, front, w * .6, .09, .012);
        edge += w + .01;
      }
    }
    box(frame, walnut, 0, .08, 0, width + .1, .16, .64);
    return frame;
  }

  function bench(p, x, z, width, height = .96, depth = 1) {
    const table = group(p, x, 0, z);
    box(table, walnut, 0, height - .14, 0, width - .12, .14, depth - .1);
    box(table, oak, 0, height - .06, 0, width, .12, depth);
    box(table, brass, 0, height - .13, depth / 2 - .03, width - .08, .03, .026);
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const leg = group(table, side * (width / 2 - .17), 0, end * (depth / 2 - .14));
        post(leg, wood, 0, height / 2, 0, .1, height);
        for (const y of [.1, height - .23]) post(leg, brass, 0, y, 0, .12, .067);
      }
    }
    return table;
  }

  function plant(p, x, y, z, scale = 1, flowers = false) {
    const pot = group(p, x, y, z);
    pot.scale.setScalar(scale);
    post(pot, "#c66b4c", 0, .22, 0, .33, .43, "taper").rotation.z = Math.PI;
    post(pot, "#e89561", 0, .414, 0, .357, .11);
    post(pot, gold, 0, .332, 0, .31, .029);
    post(pot, walnut, 0, .47, 0, .31, .024);
    for (let i = 0; i < 10; i++) {
      const leaf = group(pot, 0, .48, 0, i * 2.4);
      const spread = .45 + i * .095, length = .4 - i * .016;
      const stem = ball(leaf, ["#287965", "#97b54d", "#53a65c", "#399877"][i % 4], 0,
        Math.cos(spread) * length, Math.sin(spread) * length, .112, length * 1.36, .061, "leaf");
      stem.rotation.x = spread;
      if (flowers && i % 3 === 0) {
        const bud = group(leaf, 0, length * 2, .22);
        for (let j = 0; j < 5; j++) {
          const a = j * tau / 5;
          ball(bud, i % 2 ? "#f37769" : gold, Math.sin(a) * .095, Math.cos(a) * .095, 0, .084, .084, .07, "leaf");
        }
        ball(bud, ivory, 0, 0, .05, .07);
      }
    }
    return pot;
  }

  function gear(p, x, y, z, r, speed) {
    const wheel = group(p, x, y, z);
    wheel.scale.setScalar(r);
    ring(wheel, brass, 0, 0, 0, .88);
    ring(wheel, oak, 0, 0, 0, .78);
    ball(wheel, gold, 0, 0, 0, .239, .239, .12);
    for (let j = 0; j < 12; j++) {
      const tooth = group(wheel);
      tooth.rotation.z = j * tau / 12;
      box(tooth, brass, 0, .93, 0, .23, .237, .139);
      if (j % 2) box(tooth, wood, 0, .487, 0, .115, .554, .121);
    }
    animate(wheel, (node, t) => { node.rotation.z = speed * t; });
  }

  function clock(p, x, y, z, radius = 1, pendulum = false) {
    const face = group(p, x, y, z);
    face.scale.setScalar(radius);
    for (const [depth, color, r] of [[0, walnut, 1.1], [.06, brass, 1.04], [.12, ivory, .963]]) {
      post(face, color, 0, 0, depth, r, .1).rotation.x = Math.PI / 2;
    }
    ring(face, gold, 0, 0, .17, 1);
    for (let i = 0; i < 12; i++) {
      const tick = group(face);
      tick.rotation.z = i * tau / 12;
      box(tick, i % 3 ? wood : ink, 0, .795, .18, .051, i % 3 ? .09 : .176, .023);
    }
    for (const [length, speed] of [[.48, .08], [.696, .96]]) {
      const hand = group(face);
      box(hand, ink, 0, length / 2, .214, .06, length, .031);
      animate(hand, (node, t) => { node.rotation.z = length * 10 - t * speed; });
    }
    ball(face, brass, 0, 0, .26, .09);
    if (pendulum) {
      const bob = group(face, 0, -.67, -.08);
      rod(bob, brass, [0, 0, 0], [0, -1.04, 0], .032);
      ball(bob, brass, 0, -1.04, 0, .21, .21, .12);
      animate(bob, (node, t) => { node.rotation.z = Math.sin(t * 2.7) * .23; });
    }
  }

  function lamp(p, x, y, z) {
    const base = group(p, x, y, z);
    post(base, teal, 0, .065, 0, .21, .12, "taper");
    post(base, brass, 0, .43, 0, .033, .8);
    post(base, teal, 0, .8, 0, .31, .3, "taper");
    post(base, gold, 0, .64, 0, .314, .036);
    ball(base, "#fff1b0", 0, .627, 0, .19, .112, .19, "sphere", true);
    ball(base, brass, 0, .99, 0, .061);
  }

  function messageBoard(p, x, y, z, scale, rows = 2) {
    const board = group(p, x, y, z);
    board.scale.setScalar(scale);
    box(board, walnut, 0, 0, 0, 2.74, 1.91, .15);
    box(board, "#bc824f", 0, 0, .074, 2.51, 1.69, .038);
    for (const side of [-1, 1]) {
      box(board, oak, 0, side * .893, .09, 2.81, .12, .13);
      box(board, wood, side * 1.12, -1.12, -.022, .133, 2.4, .14);
    }
    for (let i = 0; i < rows * 3; i++) {
      const note = group(board, (i % 3 - 1) * .78, .69 - Math.floor(i / 3) * .72, .122);
      note.rotation.z = random() * .3 - .15;
      box(note, [ivory, "#ffe68b", "#c6e5d1"][i % 3], 0, -.31, 0, .57, .646, .036);
      ball(note, i % 2 ? teal : "#b54d38", 0, -.04, .046, .044);
      for (let j = 0; j < 4; j++) box(note, j ? "#cdac82" : wood, -.03, -.182 - j * .105, .022, j % 2 ? .3 : .4, .03, .015);
      if (i === 1 || i === 5) animate(note, (node, t) => { node.rotation.x = -.1 - Math.sin(t * 2.3 + i) * .09; });
    }
  }

  return { book, pile, shelf, bench, plant, clock, lamp, messageBoard, gear };
}
