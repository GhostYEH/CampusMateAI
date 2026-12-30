import { brass, group, ink, ivory } from "./roomKit.js";

const enamel = "#be6d34";
const steel = "#7b8786";
const bearing = "#364143";

function link(parent, kit, length, thickness) {
  const { box, post, rod } = kit;
  box(parent, bearing, length * .5, 0, 0, length, thickness * .811, thickness);
  for (const s of [-1, 1]) {
    const z = s * thickness * .484;
    box(parent, enamel, length / 2, 0, z, length, thickness, .067);
    box(parent, "#8c4b29", length * .485, -.04, z + s * .034, length * .625, thickness * .141, .018);
    box(parent, "#e69a54", length * .45, .102, z + s * .034, length * .488, .021, .018);
    rod(parent, steel, [.164, thickness * .52, .114 * s], [length - .167, thickness * .52, .114 * s], .039);
    for (const x of [.328, length - .328]) {
      box(parent, bearing, x, thickness * .46, s * .109, .083, .179, .134);
      post(parent, ink, x, .02, z + s * .046, .028, .024).rotation.x = Math.PI / 2;
    }
  }
  // The cable stays anchored to both castings as the link turns.
  const y = thickness / 2 + .031;
  const cable = [[-.036, .126, -.156], [.066, y, -.17], [.18, y + .082, -.191],
    [length * .42, y + .147, -.196], [length * .796, y + .104, -.187],
    [length - .035, y, -.147], [length + .069, .084, -.078]];
  for (let i = 1; i < cable.length; i++) rod(parent, ink, cable[i - 1], cable[i], .037);
}

function joint(parent, kit, r) {
  const { post, box } = kit;
  for (const [color, radius, z, l] of [[bearing, 1, 0, 1.93], [enamel, .914, 1.022, .177],
    [ink, .704, 1.155, .136], [steel, .501, 1.27, .127], [bearing, .236, 1.34, .094]]) {
    post(parent, color, 0, 0, z * r, r * radius, r * l).rotation.x = Math.PI / 2;
  }
  for (let j = 0; j < 6; j++) {
    const fastener = group(parent, 0, 0, r * 1.251);
    fastener.rotation.z = Math.PI * j / 3;
    box(fastener, brass, .604 * r, 0, 0, .036, .036, .021);
  }
}

function ease(x) {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
}

// A planar two-link arm. Solve the elbow from the requested tool centre so
// the gripper stays vertical and the part only lifts after the jaws close.
export function manipulator(p, kit) {
  const { post, box, animate } = kit;
  for (const [y, width, depth, h, color] of [[.126, 3.75, 1.55, .19, ink], [.491, 3.517, 1.265, .626, bearing],
    [.787, 3.869, 1.626, .114, steel], [.891, 3.77, 1.562, .104, ink]]) {
    box(p, color, 0, y, 0, width, h, depth);
  }
  for (let i = -8; i <= 8; i++) {
    box(p, ink, .188 * i, .475, .639, .058, .367, .083);
    box(p, steel, .188 * i, .949, 0, .016, .018, 1.535);
  }
  for (const s of [-1, 1]) {
    box(p, enamel, 1.753 * s, .482, .643, .151, .549, .079);
    for (const y of [.292, .681]) post(p, steel, 1.753 * s, y, .692, .036, .027).rotation.x = Math.PI / 2;
  }
  const x = -.928, y = 1.551, a = 1.707, b = 1.58;
  for (const [r, h, level, color] of [[.664, .127, 1.009, steel], [.568, .136, 1.119, ink],
    [.521, .177, 1.246, enamel], [.443, .064, 1.378, bearing]]) {
    post(p, color, x, level, 0, r, h);
  }
  box(p, enamel, x, 1.479, 0, .632, .317, .593);
  const shoulder = group(p, x, y, 0);
  link(shoulder, kit, a, .449);
  joint(shoulder, kit, .369);
  const elbow = group(shoulder, a, 0, .043);
  link(elbow, kit, b, .358);
  joint(elbow, kit, .306);
  const wrist = group(elbow, b, 0, .054);
  joint(wrist, kit, .213);
  post(wrist, steel, 0, -.244, 0, .163, .186);
  box(wrist, bearing, 0, -.396, 0, .651, .136, .301);
  box(wrist, brass, 0, -.395, .156, .459, .027, .021);
  const jaws = [-1, 1].map(s => {
    const jaw = group(wrist);
    box(jaw, steel, 0, -.521, 0, .071, .206, .2);
    box(jaw, ink, -s * .046, -.629, 0, .081, .157, .179);
    return jaw;
  });
  const part = group(p, 0, 0, .097);
  box(part, "#a14c2d", 0, 0, 0, .384, .346, .379);
  for (const h of [-.132, .132]) box(part, brass, 0, h, 0, .393, .032, .393);
  post(part, ivory, 0, 0, .19, .113, .032).rotation.x = Math.PI / 2;
  post(part, ink, 0, 0, .209, .076, .024).rotation.x = Math.PI / 2;
  const start = .717, table = 1.126;
  animate(shoulder, (node, t) => {
    const phase = (t + 2.951) % 9;
    const grip = ease((phase - .786) / .433) - ease((phase - 7.394) / .481);
    const lift = ease((phase - 1.236) / 1.491) - ease((phase - 5.891) / 1.494);
    const shift = ease((phase - 2.534) / 1.306) - ease((phase - 4.693) / 1.303);
    const dx = start + .614 * shift - x;
    const dy = table + .629 + 1.052 * lift + .35 * (1 - ease(phase / .75) + ease((phase - 7.907) / 1.093)) - y;
    const angle = -Math.acos(Math.max(-1, Math.min(1, (dx * dx + dy * dy - a * a - b * b) / (2 * a * b))));
    const upper = Math.atan2(dy, dx) - Math.atan2(b * Math.sin(angle), a + b * Math.cos(angle));
    node.rotation.z = upper;
    elbow.rotation.z = angle;
    wrist.rotation.z = -upper - angle;
    jaws[0].position.x = -(.386 - grip * .109);
    jaws[1].position.x = -jaws[0].position.x;
    part.position.set(start + .614 * shift, table + 1.052 * lift, .097);
  }, elbow, wrist, ...jaws, part);
}
