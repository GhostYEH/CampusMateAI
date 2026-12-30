import { clockFace } from "./lettering.js";
import { binding, brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";

export function furniture(kit) {
  const { box, post, ring, ball, rod, animate, random, plate } = kit;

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
      // Leave room for oversize volumes and atlases laid flat. A run of
      // matching bindings reads as one edition beside the individual books.
      const ledge = base + .05;
      const end = width / 2 - .12;
      const stack = random() < .47 ? (random() < .5 ? -1 : 1) : 0;
      if (stack) {
        pile(frame, stack * (end - .29), ledge, .075, random() < .52 ? 2 : 3);
        box(frame, brass, stack * (end - .63), ledge + .14, .047, .027, .28, .336);
      }
      let edge = -end + (stack < 0 ? .67 : 0);
      const stop = end - (stack > 0 ? .67 : 0);
      while (edge < stop - .093) {
        const edition = random() < .32;
        const copies = edition ? 2 + Math.floor(random() * 3) : 1;
        const w = .105 + random() * .105, height = .32 + random() * .18;
        const color = binding[Math.floor(random() * binding.length)];
        for (let j = 0; j < copies && edge < stop - .093; j++) {
          const thickness = Math.min(stop - edge, w);
          const center = edge + thickness / 2, front = .159 + random() * .086;
          box(frame, color, center, ledge + height / 2, front - .14, thickness, height, .28);
          box(frame, gold, center, ledge + .087, front, thickness * .85, .027, .012);
          if (edition || random() < .18) box(frame, ivory, center, ledge + height - .11, front, thickness * .6, .09, .012);
          edge += thickness + .009;
        }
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
        post(leg, wood, 0, (height - .101) / 2, 0, .085, height - .101);
        for (const y of [.1, height - .23]) post(leg, brass, 0, y, 0, .097, .057);
      }
    }
    return table;
  }

  function plant(p, x, y, z, scale = 1, flowers = false) {
    const pot = group(p, x, y, z);
    pot.scale.setScalar(scale);
    const clay = ["#885442", "#9a6442", "#97523b", "#754837"][Math.floor(random() * 4)];
    post(pot, clay, 0, .225, 0, .325, .43, "taper").rotation.z = Math.PI;
    post(pot, clay, 0, .408, 0, .356, .093);
    post(pot, "#c08963", 0, .362, 0, .336, .014);
    post(pot, "#3c3025", 0, .454, 0, .305, .015);
    const greens = ["#266552", "#73904a", "#557843", "#356448", "#729a65"];
    const angle = random() * tau;
    const fern = !flowers && random() < .61;
    for (let i = 0; i < (fern ? 9 : 16); i++) {
      const leaf = group(pot, 0, .447, 0, angle + i * 2.4);
      if (fern) {
        const length = 1.19 - i * .066;
        leaf.rotation.x = i * .124 + random() * .144;
        rod(leaf, "#456336", [0, 0, 0], [0, length, .16], .008);
        for (let j = 1; j <= 6; j++) {
          const t = j / 7;
          const reach = (.29 - .105 * t) * length;
          for (const s of [-1, 1]) {
            ball(leaf, greens[(i + j) % 5], reach * .36 * s, length * t, t * .16, .051, reach * .569, .088, "blade")
              .rotation.z = -.89 * s;
          }
        }
        continue;
      }
      const spread = .07 + i * .068 + random() * .22;
      const length = (.44 - i * .008) * (.86 + random() * .45);
      const blade = ball(leaf, greens[i % 5], 0, Math.cos(spread) * length,
        .045 + Math.sin(spread) * length, .071 + random() * .084, length, .32, "blade");
      blade.rotation.set(spread, random() * .5, random() * .37 - .18);
    }
    if (flowers) for (let i = 0; i < 3; i++) {
      const stem = group(pot, 0, .46, 0, angle + i * tau / 3);
      const height = .82 + random() * .34, reach = .16 + random() * .18;
      rod(stem, "#63703e", [0, 0, 0], [0, height, reach], .012);
      const bud = group(stem, 0, height, reach);
      for (let j = 0; j < 6; j++) {
        const petal = group(bud, 0, 0, 0, j * tau / 6);
        ball(petal, i === 2 ? "#c67961" : ivory, 0, .044, .054, .036, .086, .05, "blade").rotation.x = .665;
      }
      ball(bud, "#cf8f38", 0, .038, 0, .045, .043, .045, "leaf");
    }
    return pot;
  }

  function gear(p, x, y, z, r, speed) {
    const wheel = group(p, x, y, z);
    wheel.scale.setScalar(r);
    for (const radius of [.786, .887]) ring(wheel, brass, 0, 0, 0, radius);
    post(wheel, ink, 0, 0, .052, .166, .174).rotation.x = Math.PI / 2;
    post(wheel, gold, 0, 0, .128, .109, .051).rotation.x = Math.PI / 2;
    for (let j = 0; j < 24; j++) {
      const tooth = group(wheel);
      tooth.rotation.z = j * tau / 24;
      box(tooth, brass, 0, .9, 0, .12, .199, .123);
      if (!(j % 4)) {
        box(tooth, brass, 0, .46, 0, .086, .71, .096);
        box(tooth, gold, 0, .51, .046, .02, .594, .016);
      }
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
    plate(face, 0, 0, .175, 1.926, 1.926, clockFace);
    for (const [length, offset, period] of [[.49, .94, 43200], [.763, -1.05, 3600], [.887, -.5, 60]]) {
      const hand = group(face, 0, 0, .216 + length * .04);
      const second = period === 60;
      box(hand, second ? "#973624" : ink, 0, length * .42, 0, second ? .014 : .035, length * 1.16, .015);
      if (!second) {
        box(hand, ink, 0, length * .918, 0, .091, .091, .018).rotation.z = Math.PI / 4;
      }
      animate(hand, (node, t) => { node.rotation.z = offset - t * tau / period; });
    }
    ball(face, brass, 0, 0, .274, .058);
    if (pendulum) {
      const bob = group(face, 0, -.67, -.08);
      rod(bob, brass, [0, 0, 0], [0, -1.04, 0], .032);
      ball(bob, brass, 0, -1.04, 0, .21, .21, .12);
      animate(bob, (node, t) => { node.rotation.z = Math.sin(t * Math.PI) * .168; });
    }
  }

  function lamp(p, x, y, z) {
    const base = group(p, x, y, z);
    post(base, ink, 0, .048, 0, .218, .075, "taper");
    post(base, brass, 0, .088, 0, .146, .035);
    post(base, brass, 0, .324, 0, .035, .491);
    for (const side of [-1, 1]) {
      rod(base, brass, [.019 * side, .29, 0], [.271 * side, .519, 0], .019);
      post(base, brass, .271 * side, .635, 0, .017, .24);
    }
    const hood = group(base, 0, .743, 0);
    hood.scale.set(1.46, .88, .78);
    ball(hood, teal, 0, .025, 0, .24, .185, .276);
    box(hood, "#15443c", 0, -.041, 0, .444, .104, .43);
    box(hood, brass, 0, -.103, 0, .462, .021, .443);
    post(hood, "#fff0ba", 0, -.119, 0, .211, .018, "post", true);
    rod(base, brass, [.168, .66, .067], [.168, .406, .067], .008);
    ball(base, gold, .168, .401, .067, .021);
  }

  return { book, pile, shelf, bench, plant, clock, lamp, gear };
}
