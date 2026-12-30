import { brass, gold, group, oak, tau, teal, walnut, wood } from "./roomKit.js";
import { circle, diagramGrid, rule, text } from "./lettering.js";
import { cabinet, openBook, paperRoll, penCup } from "./stationery.js";
import { hourglass } from "./hourglass.js";
import { folio } from "./folio.js";

function specimen(ctx, w, h) {
  ctx.fillStyle = "#ded4ae";
  ctx.fillRect(0, 0, w, h);
  text(ctx, "植 物 志", w / 2, 13, 9, "#384737", "center");
  for (let i = 0; i < 2; i++) {
    ctx.strokeStyle = "#887957";
    ctx.lineWidth = i ? .47 : 1.27;
    ctx.strokeRect(3 + i * 2, 3 + i * 2, w - 6 - 4 * i, h - 6 - 4 * i);
  }
  rule(ctx, "#486044", 1.471, .454 * w, .858 * h, .483 * w, .619 * h, .427 * w, .47 * h, .539 * w, .265 * h);
  for (let i = 0; i < 9; i++) {
    ctx.save();
    ctx.translate(w * (.462 + .029 * Math.cos(i)), h * (.741 - i * .056));
    ctx.rotate(i % 2 ? .904 : -.98);
    const r = (1.432 - .093 * i) * w * .116;
    ctx.beginPath();
    ctx.ellipse(0, -r, .338 * r, r, 0, 0, tau);
    ctx.fillStyle = i % 2 ? "#677749" : "#395b4b";
    ctx.fill();
    rule(ctx, "#c6bf80", .71, 0, 0, 0, -1.975 * r);
    for (let k = 0; k < 4; k++) {
      const y = -.5 * r - k * .331 * r;
      rule(ctx, "#acb581", .38, -.29 * r, y - 3.4, 0, y, .29 * r, y - 3.4);
    }
    ctx.restore();
  }
  circle(ctx, w * .783, .834 * h, w * .078, "#995336", 1.274);
  rule(ctx, "#695b46", .737, 16, h * .898, w - 16, h * .898);
}

function weekly(ctx, w, h) {
  ctx.fillStyle = "#ede4cc";
  ctx.fillRect(0, 0, w, h);
  text(ctx, "本 周 计 划", 14, 21, 12, "#43564a");
  rule(ctx, "#85674a", 1.041, 12, 33, w - 12, 33);
  for (let i = 0; i < 7; i++) {
    const y = 45 + i * 12;
    text(ctx, "一二三四五六日"[i], 16, y, 6.3);
    rule(ctx, "#8d8e72", .66, 28, y + 4, w - 12, y + 4);
    ctx.fillStyle = ["#97734c", "#425b4b", "#a15743"][i % 3];
    ctx.fillRect(31 + 26 * (i % 3), y - 3.742, 22 + i % 5 * 3.38, 5.44);
  }
}

function calendar(p, kit, furniture) {
  const { box, plate, post } = kit;
  cabinet(p, kit, 1.837, 1.007, .819, 2, 2);
  const easel = group(p, 0, 1.882, -.091);
  easel.rotation.x = -.188;
  box(easel, walnut, 0, 0, 0, 1.603, 1.729, .122);
  box(easel, "#6d7959", 0, 0, .067, 1.5, 1.599, .039);
  plate(easel, 0, 0, .092, 1.297, 1.412, weekly);
  for (const x of [-.423, .423]) {
    box(easel, brass, x, .707, .121, .161, .11, .044);
    post(easel, gold, x, .769, .134, .04, .096);
  }
  furniture.plant(p, -.537, 1.008, .299, .527);
  penCup(p, kit, .607, 1.011, .251);
}

function herbarium(p, kit, furniture) {
  const { box, plate, rod, ring } = kit;
  furniture.bench(p, 0, 0, 1.962, .976);
  const stand = group(p, 0, 1.851, -.106);
  stand.rotation.x = -.224;
  box(stand, walnut, 0, 0, 0, 1.278, 1.721, .143);
  plate(stand, 0, 0, .08, 1.166, 1.606, specimen);
  for (const side of [-1, 1]) rod(p, wood, [side * .421, .981, -.381], [side * .421, 2.104, -.253], .044);
  const lens = group(stand, -.334, -.163, .331);
  ring(lens, brass, 0, 0, 0, .245);
  rod(lens, walnut, [-.155, -.181, 0], [-.417, -.514, 0], .044);
  rod(stand, brass, [-.752, -.687, .334], [-.752, -.843, .163], .032);
  furniture.pile(p, .387, .979, .204, 3);
  paperRoll(p, kit, -.394, 1.071, .292, .752).rotation.z = Math.PI / 2;
}

function libraryDesk(p, kit, furniture) {
  const { box, post, rod } = kit;
  for (const s of [-1, 1]) furniture.shelf(p, s * .963, -.772, 1.874, 5);
  const counter = group(p, 0, 0, .553);
  cabinet(counter, kit, 3.759, .934, 1.436, 4, 2);
  box(counter, wood, 0, 1.131, -.017, 1.763, .414, .474);
  folio(p, kit);
  furniture.lamp(counter, 1.495, .943, .152);
  furniture.pile(counter, -1.451, .948, .181, 4);
  for (const s of [-1, 1]) {
    post(counter, brass, s * 1.172, 1.23, .084, .032, .617);
    rod(counter, walnut, [s * 1.172, 1.336, .023], [s * 1.172, 1.623, -.269], .041);
  }
}

function stopwatch(p, kit, furniture) {
  const { box, rod, ring, post } = kit;
  cabinet(p, kit, 1.61, 1.098, .878, 2, 2);
  const timer = group(p, -.034, 1.972, .061);
  timer.rotation.x = -.17;
  furniture.clock(timer, 0, 0, 0, .669);
  ring(timer, brass, 0, .927, 0, .153);
  post(timer, brass, 0, .749, 0, .083, .121);
  for (const s of [-1, 1]) {
    box(timer, wood, .59 * s, -.661, -.186, .099, .483, .313);
    rod(timer, brass, [.483 * s, .387, -.063], [.61 * s, .56, -.063], .06);
  }
  furniture.book(p, .153, 1.101, .289, teal, -.112);
}

function ledger(p, kit, furniture) {
  const { box, post, plate } = kit;
  furniture.bench(p, 0, 0, 1.912, .96);
  const frame = group(p, 0, 1.746, -.141);
  frame.rotation.x = -.185;
  box(frame, walnut, 0, 0, 0, 1.787, 1.56, .126);
  plate(frame, 0, .246, .069, 1.623, .918, (ctx, w, h) => {
    ctx.fillStyle = "#253f40";
    ctx.fillRect(0, 0, w, h);
    diagramGrid(ctx, w, h, "#637569", 8);
    const line = [];
    for (let i = 0; i < 8; i++) {
      const y = h - 29 - Math.sin(i * 1.233) * 16 - i * 5.846;
      ctx.fillStyle = "#53907e";
      ctx.fillRect(i * 19 + 9, y, 12, h - y - 9);
      line.push(i * 19 + 15, y - 7);
    }
    rule(ctx, "#e8c18d", 1.57, ...line);
  });
  for (let j = 0; j < 9; j++) {
    const x = (j - 4) * .183;
    post(frame, brass, x, -.475, .092, .015, .461);
    for (let i = 0; i < 4; i++) {
      const y = -.673 + .064 * i + (i > j % 4 ? .156 : 0);
      post(frame, i % 2 ? oak : wood, x, y, .098, .071, .05);
    }
  }
  openBook(p, kit, -.146, .964, .229, .731, -.081);
  penCup(p, kit, .681, .964, .103);
}

export function studyStations(id, kit, furniture) {
  const setup = id === "archive" ? [stopwatch, libraryDesk, ledger] : [calendar, hourglass, herbarium];
  return setup.map(build => p => build(p, kit, furniture));
}
