import { brass, gold, group, ink, ivory, oak, teal, walnut, wood } from "./roomKit.js";
import { circle, notebook, rule, text } from "./lettering.js";

// Low relief, panelled fronts and turned handles read in the side views as
// well as straight on. Keep their dimensions independent of cabinet width.
export function panel(parent, { box, rod }, x, y, z, w, h, color = wood, handle = false) {
  const inset = group(parent, x, y, z);
  box(inset, color, 0, 0, 0, w, h, .057);
  for (const s of [-1, 1]) {
    box(inset, walnut, s * (w / 2 - .035), 0, .034, .048, h - .02, .038);
    box(inset, walnut, 0, s * (h / 2 - .038), .034, w - .045, .046, .038);
  }
  if (handle) {
    rod(inset, brass, [-.126, 0, .102], [.126, 0, .102], .022);
    for (const sx of [-.116, .116]) rod(inset, gold, [sx, 0, .02], [sx, 0, .116], .023);
  }
  return inset;
}

export function cabinet(parent, kit, width = 1.82, h = 1.03, d = .84, columns = 2, rows = 2) {
  const { box } = kit;
  box(parent, walnut, 0, h / 2, 0, width - .08, h - .12, d - .08);
  for (const y of [.1, h - .06]) box(parent, wood, 0, y, 0, width, .12, d);
  box(parent, brass, 0, h - .127, d * .5 - .009, width - .05, .021, .018);
  const w = (width - .213) / columns, height = (h - .3) / rows;
  for (let i = 0; i < columns; i++) {
    for (let j = 0; j < rows; j++) {
      panel(parent, kit, (i + .5 - columns / 2) * w, .166 + (j + .5) * height,
        d * .5, w - .026, height - .016, wood, true);
    }
  }
}

export function openBook(parent, { box, plate }, x, y, z, scale = 1, yaw = 0) {
  const book = group(parent, x, y, z, yaw);
  book.scale.setScalar(scale);
  for (const side of [-1, 1]) {
    const wing = group(book, side * .324, .05, 0);
    wing.rotation.z = side * .088;
    box(wing, "#533830", 0, 0, 0, .652, .052, .865);
    box(wing, ivory, 0, .071, 0, .621, .121, .813);
    box(wing, "#c7ac89", 0, .082, .405, .601, .01, .012);
    const leaf = plate(wing, 0, .134, 0, .609, .783, (ctx, w, h) => {
      if (side === 1) ctx.translate(-w, 0);
      notebook(ctx, 2 * w, h);
    });
    leaf.rotation.x = -Math.PI / 2;
  }
  box(book, "#99503e", .015, .093, .349, .041, .03, .432);
  return book;
}

export function penCup(parent, { post, rod }, x, y, z) {
  const cup = group(parent, x, y, z);
  post(cup, ink, 0, .138, 0, .109, .269);
  post(cup, brass, 0, .272, 0, .113, .017);
  post(cup, "#1b1816", 0, .286, 0, .097, .012);
  for (let i = -2; i <= 2; i++) {
    const end = [i * .079, .553 + .057 * Math.cos(i * 3), .067 * Math.cos(i * 1.6)];
    rod(cup, i % 2 ? walnut : oak, [0, .044, 0], end, .015);
    rod(cup, gold, end, [end[0], end[1] + .044, end[2]], .014);
  }
}

export function paperRoll(parent, { post }, x, y, z, length = 1, radius = .093) {
  const roll = group(parent, x, y, z);
  for (const [color, r, l] of [[ivory, 1, length], ["#907351", .53, length + .009], [teal, 1.049, length * .109]]) {
    post(roll, color, 0, 0, 0, radius * r, l);
  }
  return roll;
}

export function fieldNotes(ctx, w, h, heading = "随 堂 笔 记") {
  ctx.fillStyle = "#e8dcc1";
  ctx.fillRect(0, 0, w, h);
  text(ctx, heading, w * .1, h * .14, .106 * w, "#683e33");
  rule(ctx, "#916e50", .71, w * .09, .239 * h, w * .91, .239 * h);
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 3 ? "#907d67" : "#aa917c";
    ctx.fillRect(.12 * w, (.33 + i * .068) * h, (.63 + .123 * Math.sin(i * 2.06)) * w, h * .013);
  }
  circle(ctx, .78 * w, .794 * h, .117 * w, "#a44935", .86);
  text(ctx, "阅", .78 * w, .794 * h, .101 * w, "#a44935", "center");
}

// Papers on the pinboard are prints, each with a raised fastening. The
// straight rails stay fixed to the easel even when the receipt strip lifts.
export function bulletin(parent, kit, x, y, z, scale = 1, notices = false) {
  const { box, post, plate, animate } = kit;
  const board = group(parent, x, y, z);
  board.scale.setScalar(scale);
  box(board, walnut, 0, 0, 0, 2.74, 1.89, .11);
  box(board, notices ? "#314a45" : "#956d4c", 0, 0, .064, 2.57, 1.72, .042);
  for (const sign of [-1, 1]) {
    box(board, wood, 0, sign * .907, .067, 2.804, .089, .11);
    box(board, brass, 0, sign * .852, .095, 2.611, .014, .018);
    box(board, wood, sign * 1.33, 0, .061, .085, 1.767, .117);
    box(board, walnut, sign * 1.12, -1.13, -.065, .101, 2.407, .163);
  }
  const sheets = notices
    ? [[-.824, .177, .646, 1.04, .041], [.029, .348, .85, .667, -.027], [.837, .286, .562, .83, -.082],
      [-.284, -.437, .571, .477, -.026], [.481, -.405, .785, .389, .075]]
    : [[-.784, .227, .684, .926, .08], [.029, .179, .696, 1.022, -.057], [.814, .226, .588, .737, .054],
      [-.87, -.538, .576, .392, -.078], [.709, -.481, .782, .51, -.04]];
  const titles = notices ? ["学 习 委 托", "课程安排", "作 业", "阅读", "提 交"] : ["任 务", "讲 义", "备 忘", "笔记", "练 习"];
  sheets.forEach(([sx, sy, w, h, angle], i) => {
    const paper = group(board, sx, sy, .106);
    paper.rotation.z = angle;
    box(paper, "#413328", .012, -.017, -.011, w + .01, h + .01, .015);
    plate(paper, 0, 0, .006, w, h, (ctx, w, h) => {
      if (i !== 1) return fieldNotes(ctx, w, h, titles[i]);
      ctx.fillStyle = "#d2dfd7";
      ctx.fillRect(0, 0, w, h);
      text(ctx, titles[i], 6, h * .178, 7.4);
      for (let n = 0; n <= 6; n++) {
        const dy = h * (.349 + .091 * n), dx = w * (.072 + .144 * n);
        rule(ctx, "#657a74", .54, .071 * w, dy, .936 * w, dy);
        rule(ctx, "#657a74", .54, dx, .349 * h, dx, .895 * h);
      }
      for (const [x, y] of [[1, 0], [3, 3], [4, 2], [0, 4]]) {
        ctx.fillStyle = "#9f5440";
        ctx.fillRect(w * (.089 + .144 * x), h * (.366 + .091 * y), w * .111, h * .047);
      }
    });
    post(paper, i % 2 ? brass : "#8e4435", .007, h / 2 - .036, .023, .023, .051).rotation.x = Math.PI / 2;
  });
  const slip = group(board, -.61, -.251, .152);
  box(slip, "#d8c69a", 0, -.177, 0, .255, .367, .011);
  for (let i = 0; i < 3; i++) box(slip, "#886951", -.01, -.103 - i * .054, .007, .165 - i * .022, .01, .006);
  animate(slip, (node, t) => { node.rotation.x = -.103 - .092 * Math.sin(t * 1.83); });
  return board;
}
