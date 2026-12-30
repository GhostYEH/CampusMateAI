import { tau } from "./roomKit.js";

const soot = "#27353a";
const chalk = "#e6e2c7";

export function text(ctx, value, x, y, size, color = soot, align = "left", family = 'Georgia, "Songti SC", SimSun, serif') {
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.font = size + "px " + family;
  ctx.fillText(value, x, y);
}

export function rule(ctx, color, width, ...points) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
  ctx.stroke();
}

export function circle(ctx, x, y, r, color, width = 0, start = 0, end = tau) {
  ctx.beginPath();
  ctx.arc(x, y, r, start, end);
  if (width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}

export function diagramGrid(ctx, w, h, color = "#95b6be", grid = 10) {
  ctx.beginPath();
  for (let i = grid; i < w; i += grid) { ctx.moveTo(i, 0); ctx.lineTo(i, h); }
  for (let i = grid; i < h; i += grid) { ctx.moveTo(0, i); ctx.lineTo(w, i); }
  ctx.strokeStyle = color;
  ctx.lineWidth = .36;
  ctx.stroke();
}

// The polylines on the left trace a page in a bound folio. The right page
// is an annotated drawing with space at its centre for the binding.
export function notebook(ctx, w, h) {
  for (let page = 0; page < 2; page++) {
    const x = w * (.04 + .5 * page);
    ctx.fillStyle = "#72614c";
    ctx.fillRect(x, .1 * h, .29 * w, .042 * h);
    for (let i = 0; i < 11; i++) {
      const width = (.38 - (i % 5 === 4 ? .19 : .033 * Math.sin(i * 2))) * w;
      ctx.fillStyle = i % 3 ? "#97846e" : "#80796b";
      ctx.fillRect(x, (.22 + .061 * i) * h, page && i < 7 ? .12 * w : width, .012 * h);
    }
  }
  circle(ctx, .81 * w, h * .43, w * .098, "#665946", .74);
  rule(ctx, "#925344", .67, .693 * w, .31 * h, .92 * w, .57 * h, .92 * w, .31 * h, .693 * w, .31 * h);
}

export function lesson(ctx, w, h) {
  const ink = "#d1e6df";
  diagramGrid(ctx, w, h, "rgba(196,229,207,.18)", 13);
  ctx.lineCap = "round";
  text(ctx, "圆与三角函数", 19, 22, 14, chalk);
  rule(ctx, chalk, .89, 18, 35, 107, 34);
  for (const [i, line] of ["x = cos θ", "y = sin θ", "x² + y² = 1"].entries()) {
    text(ctx, line, 23, 57 + 23 * i, 16, i === 2 ? "#f2c779" : ink);
  }
  const r = Math.min(h * .346, w * .194), x = w * .717, y = h * .515;
  const px = x + r * .6, py = y - r * .8;
  circle(ctx, x, y, r, ink, 1.13);
  rule(ctx, ink, .81, x - r - 12, y, x + r + 14, y);
  rule(ctx, ink, .81, x, y + r + 11, x, y - r - 12);
  rule(ctx, chalk, 1.51, x, y, px, py, px, y, x, y);
  rule(ctx, chalk, .88, px - 6, y, px - 6, y - 6, px, y - 6);
  circle(ctx, x, y, 19, "#efc887", 1.17, -.9273, 0);
  circle(ctx, px, py, 2.31, "#ffda8b");
  text(ctx, "θ", x + 22, y - 12, 13, "#f3d489");
  text(ctx, "P (x, y)", px + 5, py - 7, 10, ink);
  text(ctx, "O", x - 12, y + 11, 10, ink);
  const sine = [];
  for (let i = 0; i <= 84; i++) sine.push(18 + 1.42 * i, h - 35 - Math.sin(i * tau / 65) * 15);
  rule(ctx, "#b5cfbf", 1.35, ...sine);
  rule(ctx, chalk, .56, 15, h - 35, 141, h - 35);
}

export function blueprint(ctx, w, h) {
  const color = "#d9e4cd";
  ctx.fillStyle = "#23455b";
  ctx.fillRect(0, 0, w, h);
  diagramGrid(ctx, w, h, "#436378", 9);
  ctx.strokeStyle = "#a7bed1";
  ctx.lineWidth = 1.05;
  ctx.strokeRect(4, 4, w - 8, h - 8);
  ctx.save();
  ctx.translate(.34 * w, .5 * h);
  const r = Math.min(.175 * w, .32 * h);
  for (const k of [1, .88, .43, .24]) circle(ctx, 0, 0, r * k, color, .94);
  for (let i = 0; i < 8; i++) {
    circle(ctx, 0, -r * .67, .13 * r, color, .78);
    ctx.rotate(tau / 8);
  }
  for (let i = 0; i < 2; i++) {
    rule(ctx, "#8db9ca", .69, -r * 1.28, 0, r * 1.28, 0);
    ctx.rotate(Math.PI / 2);
  }
  ctx.restore();
  rule(ctx, color, .81, w * .62, h * .34, w * .71, h * .34, w * .71, h * .22, w * .79, h * .22,
    w * .79, h * .29, w * .894, h * .29, w * .894, h * .59, w * .79, h * .59,
    w * .79, h * .67, w * .71, h * .67, w * .71, h * .54, w * .62, h * .54, w * .62, h * .34);
  for (const x of [.71, .79]) rule(ctx, color, .62, w * x, h * .22, w * x, h * .67);
  rule(ctx, "#89aabd", .72, .57 * w, .44 * h, .947 * w, .44 * h);
  text(ctx, "Ø 48", w * .34, h * .914, h * .067, color, "center");
  text(ctx, "轴  承  座   /   1∶2", w * .58, h * .831, h * .062, color);
  rule(ctx, color, .95, .57 * w, .76 * h, w - 4, .76 * h);
}

export function clockFace(ctx, w) {
  const r = w / 2;
  const numerals = ["XII", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  ctx.translate(r, r);
  ctx.scale(r / 100, r / 100);
  circle(ctx, 0, 0, 99, "#e4d8b9");
  for (const k of [96, 87, 61, 58]) circle(ctx, 0, 0, k, "#574339", .86);
  for (let i = 0; i < 60; i++) {
    const hour = !(i % 5);
    rule(ctx, soot, hour ? 2.1 : .88, 0, -96, 0, hour ? -87 : -91.4);
    if (hour) text(ctx, numerals[i / 5], 0, -74, 17, "#392925", "center");
    ctx.rotate(tau / 60);
  }
  circle(ctx, 0, 0, 49, "#9c7a50", 1.5);
  circle(ctx, 0, 0, 44, "#a68565", .61);
  for (let i = 0; i < 12; i++) {
    rule(ctx, "#a68565", .89, -3, -27, 0, -44, 3, -27);
    ctx.rotate(tau / 12);
  }
}
