import { brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";
import { cabinet, panel, penCup } from "./stationery.js";
import { circle, rule, text } from "./lettering.js";

function envelope(ctx, w, h) {
  ctx.fillStyle = "#ede1c3";
  ctx.fillRect(0, 0, w, h);
  rule(ctx, "#97866b", .767, 0, h, w * .5, h * .311, w, h);
  ctx.fillStyle = "#ded3b9";
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w * .5, .647 * h);
  ctx.fill();
  rule(ctx, "#826d56", .781, 0, 0, w / 2, h * .65, w, 0);
  circle(ctx, w * .5, h * .582, h * .159, "#994434");
  circle(ctx, w * .5, h * .582, h * .11, "#c98150", .81);
}

function cubbies(back, { box, plate, random }) {
  box(back, walnut, 0, 2.511, -.184, 3.707, 2.219, .509);
  box(back, "#372a23", 0, 2.509, .074, 3.587, 2.097, .018);
  for (let i = 0; i <= 4; i++) {
    const y = 1.476 + i * .527;
    box(back, wood, 0, y, .157, 3.657, .067, .595);
    if (i === 4) break;
    for (let j = 0; j < 5; j++) {
      const x = (j - 2) * .721;
      box(back, oak, x, y + .088, .433, .698, .124, .049);
      box(back, brass, x, y + .092, .462, .286, .093, .014);
      box(back, ivory, x, y + .092, .477, .192, .061, .011);
      if (random() > .253) {
        const letter = group(back, x, y + .233, .332);
        letter.rotation.x = -.193;
        letter.rotation.z = (random() - .5) * .237;
        box(letter, "#d3c3a8", 0, 0, 0, .544, .345, .051);
        plate(letter, 0, 0, .029, .538, .343, envelope);
      }
    }
  }
  for (let i = 0; i <= 5; i++) {
    box(back, wood, (i - 2.5) * .721, 2.529, .184, .048, 2.214, .523);
  }
  box(back, walnut, 0, 3.656, -.062, 3.923, .163, 1.068);
  box(back, brass, 0, 3.57, .454, 3.798, .033, .049);
}

function scale(p, kit) {
  const { box, post, rod, plate, animate } = kit;
  box(p, ink, 0, .054, 0, .788, .111, .594);
  post(p, brass, 0, .485, -.094, .105, .822);
  post(p, teal, 0, .478, .057, .369, .285).rotation.x = Math.PI / 2;
  plate(p, 0, .478, .203, .644, .644, (ctx, w) => {
    ctx.translate(w / 2, w / 2);
    circle(ctx, 0, 0, w / 2, "#ddd3b4");
    text(ctx, "kg", 0, 12, 6, "#4f4338", "center");
    ctx.rotate(-2.38);
    for (let j = 0; j <= 30; j++) {
      rule(ctx, "#42332e", j % 5 ? .67 : 1.32, 0, -29, 0, j % 5 ? -26 : -21);
      ctx.rotate(4.76 / 30);
    }
  });
  const needle = group(p, 0, .471, .216);
  rod(needle, "#8b3827", [0, -.044, 0], [0, .232, 0], .013);
  animate(needle, (node, t) => { node.rotation.z = .717 + .047 * Math.sin(t * 3.654); });
  post(p, brass, 0, .473, .229, .045, .041).rotation.x = Math.PI / 2;
  box(p, brass, 0, .946, -.045, .932, .064, .629);
  box(p, "#b48355", .086, 1.124, -.083, .532, .292, .458);
  box(p, ivory, .086, 1.124, -.083, .038, .297, .462);
  box(p, ivory, .086, 1.124, -.083, .539, .039, .462);
}

function counter(p, kit, furniture) {
  const { box, plate } = kit;
  const back = group(p, 0, 0, -.623);
  cubbies(back, kit);
  const desk = group(p, 0, 0, .594);
  box(desk, walnut, 0, .554, 0, 3.864, 1.022, 1.137);
  for (let i = -2; i <= 2; i++) panel(desk, kit, .756 * i, .578, .568, .717, .799, "#633c32");
  box(desk, brass, 0, 1.063, 0, 3.967, .045, 1.218);
  box(desk, wood, 0, 1.149, 0, 4.047, .144, 1.327);
  scale(group(desk, -1.304, 1.223, .078), kit);
  furniture.lamp(desk, 1.412, 1.228, -.149);
  penCup(desk, kit, .834, 1.228, .074);
  for (let i = 0; i < 3; i++) {
    const pile = group(desk, -.343 + .391 * i, 1.258 + i * .031, .343 - .127 * i, i * .316 - .548);
    box(pile, ivory, 0, 0, 0, .598, .059, .388);
    plate(pile, 0, .034, 0, .589, .377, envelope).rotation.x = -Math.PI / 2;
  }
}

function telephone(p, kit, furniture) {
  const { post, rod, ring, plate } = kit;
  cabinet(p, kit, 1.577, 1.16, .934, 1, 2);
  const phone = group(p, 0, 1.166, 0, -.129);
  for (const [y, r, c] of [[.073, .466, walnut], [.137, .436, brass], [.231, .379, ink]]) {
    post(phone, c, 0, y, 0, r, .126);
  }
  post(phone, brass, 0, .756, -.129, .083, .953);
  for (const y of [.449, .988, 1.144]) post(phone, ink, 0, y, -.129, .147, .078);
  const dial = group(phone, 0, .396, .187);
  dial.rotation.x = -.758;
  post(dial, gold, 0, 0, 0, .303, .085).rotation.x = Math.PI / 2;
  ring(dial, ink, 0, 0, .047, .156);
  plate(dial, 0, 0, .051, .562, .562, (ctx, w) => {
    ctx.translate(w / 2, w / 2);
    circle(ctx, 0, 0, 12.31, "#efe3c5");
    for (let i = 0; i < 10; i++) {
      circle(ctx, 0, -21.565, 4.653, ink);
      text(ctx, String((i + 1) % 10), 0, -21.371, 5.772, ivory, "center");
      ctx.rotate(tau / 10);
    }
  });
  const horn = group(phone, 0, 1.277, -.098);
  horn.rotation.set(.978, -.498, .337);
  post(horn, brass, 0, 0, 0, .111, .314);
  post(horn, ink, 0, .212, 0, .276, .283, "taper").rotation.x = Math.PI;
  post(horn, brass, 0, .363, 0, .281, .029);
  post(horn, "#1a2428", 0, .385, 0, .248, .022);
  rod(phone, brass, [-.412, .967, -.13], [0, .967, -.133], .033);
  post(phone, ink, -.405, .811, -.131, .088, .338);
  post(phone, ink, -.405, .623, -.129, .146, .157, "taper");
  for (let j = 0; j < 15; j++) {
    const point = a => [-.547 * Math.sin(.132 + a * 2.691) - .168, .642 + .433 * Math.cos(a * Math.PI), -.13];
    rod(phone, walnut, point(j / 15), point((j + 1) / 15), .018);
  }
  furniture.book(p, .489, 1.168, .213, "#65402d", .212);
}

function stampingDesk(p, kit) {
  const { box, post, rod, plate, animate } = kit;
  cabinet(p, kit, 1.735, 1.236, 1.024, 2, 3);
  const press = group(p, -.157, 1.242, 0);
  box(press, ink, 0, .071, 0, .991, .118, .768);
  post(press, teal, 0, .488, -.283, .119, .854);
  box(press, teal, 0, .922, -.069, .273, .174, .674);
  post(press, brass, 0, .92, .171, .177, .344);
  const lever = group(press, 0, 1.104, .151);
  rod(lever, ink, [0, 0, 0], [.653, .169, 0], .031);
  rod(lever, wood, [.527, .136, 0], [.763, .198, 0], .077);
  const head = group(press, 0, 0, .172);
  post(head, brass, 0, .589, 0, .071, .596);
  post(head, walnut, 0, .281, 0, .187, .111);
  animate(lever, (node, t) => {
    const press = Math.pow(.5 + .5 * Math.cos(t * 1.7), 6);
    node.rotation.z = .667 - press * .934;
    head.position.y = .076 - .138 * press;
  }, head);
  box(press, ivory, 0, .15, .183, .819, .032, .466);
  plate(press, 0, .17, .183, .813, .462, envelope).rotation.x = -Math.PI / 2;
  box(p, walnut, .619, 1.31, -.076, .338, .125, .461);
  box(p, "#983a30", .619, 1.376, -.076, .263, .032, .351);
}

export function postStations(kit, furniture) {
  return [p => telephone(p, kit, furniture), p => counter(p, kit, furniture), p => stampingDesk(p, kit)];
}
