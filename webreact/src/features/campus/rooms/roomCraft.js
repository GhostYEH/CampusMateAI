import { painting, gold, group, ivory, walnut } from "./roomKit.js";

const CRAFT = {
  lecture: ["CALCULUS / 01", "field notes", "#245b63", "#f7df9d"],
  board: ["WEEKLY BOARD", "three things to finish", "#7b352f", "#ffe2a3"],
  clock: ["TOWER LOG", "mechanism · 07:35", "#55354c", "#f4c56e"],
  commons: ["TEA TABLE", "leave a little room", "#6b4634", "#ffd99b"],
  post: ["MAIL ROUTE", "sort · seal · send", "#8e3c32", "#ffe8b3"],
  lab: ["ORBITAL NOTES", "observe before naming", "#293c76", "#b9e9ef"],
  atelier: ["MATERIAL STUDY", "prototype / 04", "#1e566c", "#b9f0df"],
  studio: ["QUIET DRAFT", "one useful question", "#394979", "#d7d9ff"],
  greenhouse: ["GROWING INDEX", "light · water · patience", "#356b49", "#d5ef9d"],
  archive: ["CARD CATALOG", "shelf B · drawer 6", "#40634a", "#ffe6a8"],
  quarters: ["NIGHT ROUTINE", "read · rest · begin", "#713e5d", "#f5c7d2"],
  registrar: ["STUDENT RECORD", "verified by hand", "#32637a", "#c8f2ed"],
};

function panel(parent, kit, room, x, y, z, width, height) {
  const { box } = kit;
  const [title, subtitle, paper, accent] = CRAFT[room.id] || CRAFT.archive;
  const frame = group(parent, x, y, z);
  box(frame, walnut, 0, 0, -.025, width + .16, height + .16, .12);
  box(frame, "#d89655", 0, 0, .035, width + .07, height + .07, .06);
  painting(frame, 0, 0, .075, width, height, (ctx, w, h) => {
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(2, w / 280);
    ctx.strokeRect(w * .055, h * .08, w * .89, h * .84);
    ctx.font = "700 " + Math.round(h * .105) + "px Georgia, serif";
    ctx.fillStyle = accent;
    ctx.fillText(title, w * .1, h * .23);
    ctx.font = Math.round(h * .064) + "px Georgia, serif";
    ctx.fillStyle = "#fff8e0";
    ctx.fillText(subtitle, w * .1, h * .34);
    ctx.strokeStyle = accent;
    ctx.lineWidth = Math.max(1, w / 460);
    for (let i = 0; i < 4; i++) {
      const yy = h * (.49 + i * .1);
      ctx.beginPath();
      ctx.moveTo(w * .11, yy);
      ctx.lineTo(w * (.58 + (i % 2) * .22), yy);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(w * .78, h * .69, h * .13, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w * .78, h * .69);
    ctx.lineTo(w * .86, h * .62);
    ctx.moveTo(w * .78, h * .69);
    ctx.lineTo(w * .72, h * .78);
    ctx.stroke();
  });
  return frame;
}

function pinboard(parent, kit, furniture, room, x, y, z, scale = 1) {
  const { box, ball } = kit;
  const board = group(parent, x, y, z);
  board.scale.setScalar(scale);
  box(board, walnut, 0, 0, 0, 2.18, 1.48, .12);
  box(board, room.id === "lab" ? "#273967" : "#9a5e43", 0, 0, .075, 2.02, 1.32, .04);
  for (let i = 0; i < 5; i++) {
    const note = group(board, (i % 3 - 1) * .59, .38 - Math.floor(i / 3) * .57, .11);
    note.rotation.z = (i % 2 ? -.06 : .08) * (i + 1);
    box(note, i % 3 ? ivory : "#f4ce7b", 0, 0, 0, .43, .37, .025);
    ball(note, i % 2 ? "#216761" : "#c94f3b", 0, .13, .027, .035);
    box(note, gold, 0, -.06, .028, .27, .018, .01);
  }
  if (room.id === "archive" || room.id === "board") furniture.pile(board, .65, -.49, .1, 2);
  return board;
}

export function craftRoom(scene, kit, furniture, room) {
  const { box, post, ball, ring, animate } = kit;
  const { plant, gear, book } = furniture;
  panel(scene, kit, room, room.id === "profile" ? -2.06 : .04, 4.48, -3.7, 2.45, 1.52);
  switch (room.id) {
    case "lecture":
      pinboard(scene, kit, furniture, room, -3.35, 3.12, -3.67, .82);
      book(scene, -2.95, .18, -1.92, "#376583", -.12);
      break;
    case "board":
      pinboard(scene, kit, furniture, room, -3.34, 3.06, -3.67, .94);
      plant(scene, 3.15, .18, -2.3, .62, true);
      break;
    case "clock":
      gear(scene, -3.25, 2.13, -3.57, .56, -.7);
      gear(scene, 3.12, 2.74, -3.58, .38, .9);
      break;
    case "commons":
      plant(scene, -3.2, .18, -2.52, .78, true);
      plant(scene, 3.1, .18, -2.35, .56, false);
      break;
    case "post":
      pinboard(scene, kit, furniture, room, 3.2, 3.06, -3.67, .8);
      box(scene, "#c34c35", -3.18, 1.1, -2.48, .42, 1.48, .42);
      box(scene, gold, -3.18, 1.1, -2.7, .12, 1.12, .04);
      break;
    case "lab": {
      const chart = group(scene, -3.08, 2.18, -3.56);
      ring(chart, "#b9e9ef", 0, 0, .04, .64);
      ring(chart, gold, 0, 0, .08, .34);
      ball(chart, "#70c8df", .38, .04, .1, .09, .09, .09, "sphere", true);
      animate(chart, (node, t) => { node.rotation.z = t * .18; });
      break;
    }
    case "atelier":
    case "studio":
      for (const [x, c] of [[-3.14, "#d56c47"], [-2.82, "#6fc4bf"], [-2.5, "#e4b65f"]]) {
        post(scene, c, x, .6, -2.32, .12, .72);
        ball(scene, c, x, 1.27, -2.32, .18);
      }
      break;
    case "greenhouse":
      plant(scene, -3.1, .18, -2.42, .7, true);
      plant(scene, 3.05, .18, -2.27, .64, true);
      break;
    case "archive":
      for (let i = 0; i < 3; i++) book(scene, -3.18 + i * .38, .24, -2.28, ["#c05b40", "#376583", "#e6ac48"][i], i * .08);
      break;
    case "quarters":
      box(scene, "#8d5364", -3.05, .92, -2.42, 1.24, .08, .8);
      ball(scene, "#f3d49c", -3.05, 1.1, -2.42, .24, .11, .24, "sphere", true);
      break;
    case "registrar":
      pinboard(scene, kit, furniture, room, -3.18, 3.05, -3.67, .82);
      break;
    default:
      break;
  }
}

