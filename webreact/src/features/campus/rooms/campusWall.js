import { cabinet, panel } from "./stationery.js";
import { circle, diagramGrid, rule, text } from "./lettering.js";
import { brass, gold, group, ink, ivory, oak, walnut, wood } from "./roomKit.js";

export function campusWall(scene, kit, furniture, room) {
  const { box, ball, ring, rod } = kit;
  const { plant } = furniture;
  const { cloth } = room;
  const library = room.id === "archive";
  const trim = ["post","registrar"].includes(room.id) ? "#3a4e4c" : walnut;
  const plaster = {
    board: "#c1ab84", quarters: "#ceb596", post: "#b29572", clock: "#9c805d", registrar: "#93a099", archive: "#bfab8a",
  }[room.id] || "#ccbd9d";
  const wall = group(scene, 0, 0, -4.55);
  box(wall, trim, 0, 12.12, 0, 31, 10.2, .46);
  for (const y of [7.1, 7.33]) box(wall, wood, 0, y, .16, 31, .21, .64);
  box(wall, plaster, 0, 4.5, 0, 4.84, 9, .34);
  if (room.id === "quarters") attic(wall, kit);
  for (const side of [-1, 1]) {
    const win = group(wall, side * 3.62, 0, 0);
    box(wall, plaster, 9.78 * side, 4.5, 0, 10, 9, .34);
    for (const x of [-1.21, 1.21]) {
      box(win, trim, x, 3.7, .21, .21, 7.4, .46);
      box(win, oak, x, 3.4, .45, .088, 6.8, .045);
      for (const y of [.19, 1.01, 4.48, 6.64]) box(win, brass, x, y, .21, .281, .121, .55);
    }
    for (const y of [1.06, 2.37, 3.55, 4.73, 6.74]) box(win, trim, 0, y, .14, 2.44, .08, .25);
    for (const x of [-.38, .38]) box(win, trim, x, 2.9, .15, .06, 3.68, .12);
    ring(win, oak, 0, 4.72, .22, 1.163, "arc");
    for (let i = 1; i < 6; i++) rod(win, trim, [0, 4.72, .16],
      [Math.cos(i * Math.PI / 6) * 1.16, 4.72 + Math.sin(i * Math.PI / 6) * 1.16, .16], .035);
    ball(win, brass, 0, 4.72, .25, .185, .185, .06, "gem");
    box(win, plaster, 0, 7.53, 0, 2.4, 3.1, .32);
    box(win, oak, 0, 1.07, .23, 2.65, .13, .73);
    if (room.id !== "clock" && room.id !== "post") plant(win, side * .748, 1.13, .26, .69, side > 0);
    if (room.id === "quarters") curtains(win, kit, cloth);
    if (room.id === "clock") counterweights(win, kit, side);
    if (library && side === -1) ladder(wall, kit, side);
    for (const x of [5.93, 8.23, 10.53]) {
      const sideBay = group(wall, x * side, 0, .72, -side * .15);
      wing(sideBay, kit, furniture, room.id, side, x);
    }
  }
  box(wall, trim, 0, .5, .08, 26, 1, .36);
  for (let i = -24; i <= 24; i++) box(wall, wood, i * .48, .5, .27, .425, .96, .053);
  for (const y of [.15, .965, 5.95, 6.23]) box(wall, trim, 0, y, .216, 25, .159, .53);
  box(wall, gold, 0, 6.05, .315, 25, .055, .4);
  for (let i = -7; i <= 7; i++) {
    const x = i * 1.55;
    box(wall, trim, x, 7.8, .19, .166, 3, .4);
    rod(wall, wood, [x, 6.22, .23], [x + 1.55, 7.93, .23], .088);
  }
}

function wing(bay, kit, furniture, id, side, x) {
  const { box, post, plate } = kit;
  const inner = x === 5.93;
  const { shelf, plant, gear } = furniture;
  if (id === "post" || id === "registrar") {
    const mail = id === "post";
    // Keep the open sorting slots on the side of the receiving counter.
    const receiving = mail ? 1 : -1;
    if (side === receiving && inner) return sortingShelves(bay, kit, mail);
    return cabinets(bay, kit, mail, side, x);
  }
  if (id === "archive") {
    // Step down towards the outer walls. A shorter run on the right
    // leaves a place to display a folio without blocking the window.
    if (x === 10.53 || (inner && side === 1)) {
      shelf(bay, 0, 0, 2.23, inner ? 5 : 6);
      displayMap(bay, kit, inner);
    } else shelf(bay, 0, 0, 2.23, 9);
    return;
  }
  if (id === "clock") {
    box(bay, walnut, 0, 2.541, -.157, 2.284, 5.082, .424);
    box(bay, ink, 0, 2.504, .071, 2.009, 4.668, .039);
    for (const dx of [-.934, .934]) {
      post(bay, brass, dx, 2.48, .245, .046, 4.79);
      for (const h of [.28, 1.934, 4.681]) post(bay, gold, dx, h, .248, .091, .074);
    }
    if (inner) {
      box(bay, wood, 0, .639, .166, 2.069, .869, .193);
      gear(bay, -.162 * side, 3.28, .352, .828, side * .127);
      gear(bay, .261 * side, 2.103, .353, .513, -side * .207);
      for (const y of [1.3, 4.423]) box(bay, wood, 0, y, .289, 2.239, .136, .426);
    } else {
      for (const dx of [-.56, -.16, .257, .576]) {
        post(bay, brass, dx, 2.78 + side * dx, .185, .124, 3.62 - Math.abs(dx));
      }
    }
    return;
  }
  if (id === "quarters") {
    if (side < 0 && inner) {
      shelf(bay, 0, 0, 2.187, 4);
      plant(bay, .416, 2.73, .034, .778);
    } else {
      box(bay, walnut, 0, 1.93, 0, 2.227, 3.86, .732);
      for (const s of [-1, 1]) {
        panel(bay, kit, s * .521, 2.189, .373, .994, 3.054, "#76503b");
        box(bay, brass, s * .129, 2.063, .471, .054, .461, .087);
      }
      panel(bay, kit, 0, .367, .374, 2.083, .411, wood, true);
      box(bay, wood, 0, 3.864, 0, 2.236, .161, .856);
    }
    return;
  }
  if (inner && (id === "board" || side < 0)) {
    cabinet(bay, kit, 2.224, 1.342, .765, id === "board" ? 3 : 2, 3);
    const board = group(bay, 0, 3.457, -.39);
    box(board, walnut, 0, 0, 0, 2.066, 2.64, .107);
    box(board, ivory, 0, 0, .048, 1.957, 2.521, .048);
    plate(board, 0, 0, .084, 1.788, 2.294, (ctx, w, h) => {
      diagramGrid(ctx, w, h, "#c2b597", 12);
      if (id === "board") {
        text(ctx, side < 0 ? "日 程" : "任 务 栏", 13, 24, 14);
        rule(ctx, "#76573d", 1.11, 11, 39, w - 11, 39);
        for (let i = 0; i < 6; i++) {
          text(ctx, "0" + (i + 1), 17, 61 + i * 27, 9);
          for (let j = 0; j < 4; j++) {
            ctx.fillStyle = ["#4e7669", "#a5654a", "#caae73"][(i + j) % 3];
            if ((i + j) % 4) ctx.fillRect(41 + j * 29, 55 + i * 27, 22, 12);
          }
        }
      } else {
        text(ctx, "几何图解", 15, 21, 13);
        const color = "#4c5951";
        for (const r of [61, 43, 28]) circle(ctx, 90, 119, r, color, 1.31);
        rule(ctx, "#8f513e", 1.52, 29, 119, 90, 58, 151, 119, 90, 180, 29, 119);
        rule(ctx, color, .82, 90, 43, 90, 194);
        rule(ctx, color, .82, 15, 119, 163, 119);
      }
    });
    if (side === -1) plant(bay, -.606, 1.351, .091, .979);
  } else shelf(bay, 0, 0, 2.23, id === "board" ? 3 : 6);
}

function attic(wall, kit) {
  const { box, rod } = kit;
  for (const side of [-1, 1]) {
    const roof = group(wall, side * 3.42, 6.61, .63);
    roof.rotation.z = -.422 * side;
    box(roof, walnut, 0, 0, 0, 7.63, .48, 1.85);
    box(roof, oak, 0, -.186, .9, 7.63, .13, .135);
    for (let j = 0; j < 10; j++) box(roof, wood, (j - 4.5) * .735, -.318, .136, .176, .291, 1.687);
    rod(wall, walnut, [side * 4.72, 4.01, .42], [side * 3.23, 6.24, .48], .107);
  }
}

function curtains(win, kit, cloth) {
  const { ball, rod, animate } = kit;
  rod(win, brass, [-1.43,5.34,.58], [1.43,5.34,.58], .068);
  for (const side of [-1,1]) {
    const silk = group(win, side * .89, 5.3, .59);
    for (let i = -1; i <= 1; i++) {
      const x = i * .172;
      ball(silk, i ? cloth : "#83574e", x, -1.31, 0, .27, 1.6, .15).rotation.z = .169 * side;
      ball(silk, i ? cloth : "#83574e", x + side * .198, -3.35, 0, .211, .96, .16).rotation.z = -.12 * side;
    }
    ball(silk, brass, .21 * side, -2.72, 0, .381, .098, .19);
    animate(silk, (node,t) => { node.rotation.x = -.059 + Math.sin(t * .974 + side) * .046; });
  }
}

function counterweights(win, kit, side) {
  const { rod, post, animate } = kit;
  for (const x of [-.887, .847]) {
    const rope = group(win, x, 5.95, .61);
    const length = x > 0 ? 2.72 : 3.41;
    rod(rope, walnut, [0, .347, 0], [0, -length, 0], .019);
    post(rope, brass, 0, -length, 0, .122, .524);
    for (const end of [-.219, .219]) post(rope, gold, 0, -length + end, 0, .134, .044);
    animate(rope, (node, t) => { node.position.y = 5.879 + Math.sin(t * .667 + side) * x * .121; });
  }
}

function displayMap(bay, { box, plate }, inner) {
  const mount = group(bay, 0, inner ? 4.48 : 4.86, -.152);
  mount.rotation.x = -.072;
  box(mount, walnut, 0, 0, 0, 2.06, 1.91, .121);
  box(mount, ivory, 0, 0, .069, 1.94, 1.79, .034);
  plate(mount, 0, 0, .094, 1.803, 1.652, (ctx, w, h) => {
    diagramGrid(ctx, w, h, "#cbb797", 11);
    text(ctx, inner ? "河 湾 学 苑" : "阅 览 索 引", 11, 16, 12);
    rule(ctx, "#90633e", .8, 10, 29, w - 10, 29);
    if (inner) {
      rule(ctx, "#6e9893", 11, 3, 118, 58, 88, 93, 91, 149, 48, w, 42);
      rule(ctx, "#946140", 2, 10, 55, 57, 52, 78, 113, 115, 124, 171, 118);
      for (const [x, y, width, height] of [[25,66,22,12], [68,45,36,18], [95,101,24,10], [128,86,32,20], [41,121,33,16]]) {
        ctx.fillStyle = "#945e40";
        ctx.fillRect(x, y, width, height);
      }
      circle(ctx, 154, 137, 14, "#665942", 1.2);
      rule(ctx, "#665942", 1.2, 154, 118, 154, 155);
      rule(ctx, "#665942", 1.2, 136, 137, 172, 137);
    } else {
      for (let i = 0; i < 4; i++) {
        const y = 48 + i * 30;
        text(ctx, String.fromCharCode(65 + i), 16, y, 14, "#8f4b36");
        rule(ctx, "#866b48", 1.3, 38, y, w - 27 - i * 12, y);
      }
    }
  });
}

function sortingShelves(bay, { box, plate }, mail) {
  const trim = mail ? "#7a4230" : "#405854";
  const base = mail ? .27 : 1.19;
  const rows = mail ? 5 : 3, step = mail ? .634 : .73;
  const top = base + step * rows;
  box(bay, ink, 0, top / 2, -.236, 2.18, top, .115);
  box(bay, trim, 0, base / 2, .054, 2.18, base, .62);
  for (const x of [-1.04, 0, 1.04]) box(bay, trim, x, (base + top) / 2, .06, .105, top - base, .69);
  for (let row = 0; row <= rows; row++) {
    const y = base + row * step;
    box(bay, trim, 0, y, .04, 2.225, .072, .708);
    box(bay, brass, 0, y, .402, 2.194, .024, .025);
    if (row === rows) break;
    for (const s of [-1, 1]) {
      if (mail && s < 0 && row === 2) continue;
      const packet = group(bay, s * .52, y + .037, .12 + s * row * .018, (s + row % 2) * .079);
      if (mail) {
        for (let i = 0; i <= (row + s * 3 + 4) % 4; i++) {
          box(packet, i % 2 ? "#c8a06c" : ivory, i * .027 * s, .057 + i * .113, 0, .674, .111, .499);
        }
      } else {
        box(packet, s > 0 ? "#b28554" : "#d7ba8d", 0, .235, 0, .79, .47, .489);
        box(packet, oak, 0, .476, 0, .822, .098, .511);
        box(packet, brass, 0, .238, .25, .387, .205, .026);
        box(packet, ivory, 0, .238, .27, .309, .134, .017);
      }
    }
  }
  const sign = group(bay, 0, top + .697, -.3);
  box(sign, trim, 0, 0, 0, 1.94, .532, .161);
  plate(sign, 0, 0, .091, 1.84, .458, (ctx, w, h) => {
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.24;
    ctx.strokeRect(2, 2, w - 4, h - 4);
    text(ctx, mail ? "待 分 拣" : "卷 宗 库", w / 2, h / 2, 21, ivory, "center");
  });
}

function cabinets(bay, kit, post, side, x) {
  const { box } = kit;
  const rows = post ? 6 : 8;
  box(bay, post ? walnut : ink, 0, 2.52, 0, 2.19, 5.04, .54);
  const h = 4.63 / rows;
  for (let i = 0; i < rows; i++) {
    for (let j = -1; j <= 1; j++) {
      const y = .22 + (i + .5) * h;
      const pulled = i < rows - 2 && (i * 3 + j + Math.round(x * 7) + side) % 13 === 0;
      const drawer = group(bay, .684 * j, y, pulled ? .457 : .315);
      if (pulled) box(drawer, walnut, 0, 0, -.189, .598, h - .071, .182);
      box(drawer, post ? (i % 3 ? "#844839" : "#753c32") : i % 2 ? "#394c46" : "#435a55", 0, 0, 0, .645, h - .04, .205);
      box(drawer, brass, 0, .055, .11, .38, .154, .033);
      box(drawer, ivory, 0, .055, .13, .297, .098, .015);
      box(drawer, walnut, 0, -.122, .11, .222, .042, .094);
      if (post) box(drawer, ink, 0, h * .32, .11, .501, .071, .022);
    }
  }
  box(bay, oak, 0, 5.05, .18, 2.27, .168, .94);
}

function ladder(wall, kit, side) {
  const { box, rod } = kit;
  const ladder = group(wall, side * 5.219, .062, 2.09, -side * .145);
  ladder.rotation.x = -.202;
  for (const x of [-.431,.431]) box(ladder, oak, x, 2.69, 0, .089, 5.38, .123);
  for (let j = 1; j <= 11; j++) rod(ladder, wood, [-.435,j * .421,0], [.435,j * .421,0], .06);
}
