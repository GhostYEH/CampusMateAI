import { brass, gold, group, ink, ivory, oak, walnut, wood } from "./roomKit.js";
import { bulletin, cabinet, fieldNotes, openBook, panel, paperRoll, penCup } from "./stationery.js";
import { lesson, text } from "./lettering.js";

export function academyStations(kit, furniture) {
  const { box, post, rod, plate, animate } = kit;
  const { bench, lamp, pile, clock, gear, plant } = furniture;

  function blackboard(p) {
    const board = group(p, 0, 2.758, -.55);
    box(board, walnut, 0, 0, 0, 4.09, 2.351, .164);
    box(board, "#233936", 0, 0, .08, 3.95, 2.192, .045);
    for (const s of [-1, 1]) {
      box(board, wood, 0, s * 1.146, .095, 4.19, .122, .157);
      box(board, brass, 0, s * 1.077, .111, 3.954, .027, .042);
      box(board, wood, s * 2.009, 0, .117, .109, 2.19, .149);
      box(board, brass, s * 1.935, 0, .108, .023, 2.181, .044);
      box(board, ink, s * 1.74, -1.831, -.051, .068, 1.47, .097);
    }
    plate(board, 0, 0, .112, 3.855, 2.136, lesson);
    box(board, oak, 0, -1.17, .144, 4.16, .078, .362);
    box(board, walnut, 1.35, -1.085, .232, .413, .081, .15);
    box(board, "#b6a583", 1.35, -1.123, .232, .409, .036, .144);
    for (const [i, color] of [ivory, "#e6b566", "#a2b9c3"].entries()) {
      rod(board, color, [-1.75 + i * .19, -1.105, .242], [-1.6 + i * .198, -1.105, .249], .016);
    }
    const desk = group(p, 0, 0, .531);
    box(desk, walnut, 0, .554, 0, 3.16, 1.062, 1.019);
    box(desk, wood, 0, 1.083, 0, 3.389, .118, 1.192);
    box(desk, brass, 0, 1.011, .515, 3.255, .031, .07);
    box(desk, wood, 0, .116, 0, 3.269, .169, 1.15);
    for (const i of [-1, 0, 1]) {
      panel(desk, kit, i * 1.021, .591, .534, .996, .732, "#5d392b");
    }
    lamp(desk, -1.196, 1.146, -.119);
    openBook(desk, kit, -.06, 1.158, .059, 1.02, .092);
    penCup(desk, kit, .82, 1.156, -.298);
    pile(desk, 1.187, 1.143, .107);
  }

  function homework(p) {
    cabinet(p, kit, 1.876, .789, .779, 2, 1);
    bulletin(p, kit, 0, 1.943, -.084, .686);
    pile(p, -.453, .79, .124, 2);
    penCup(p, kit, .587, .79, .214);
  }

  function schedule(p) {
    const housing = group(p, 0, 0, -.12);
    cabinet(housing, kit, 1.25, .709, .756, 1, 1);
    box(housing, walnut, 0, 1.504, -.065, 1.054, 1.638, .521);
    panel(housing, kit, 0, 1.279, .206, .748, 1.062, "#2c3834");
    for (const s of [-1, 1]) {
      post(housing, wood, .484 * s, 1.483, .224, .071, 1.62);
      for (const h of [.753, 1.794]) post(housing, brass, .484 * s, h, .224, .09, .047);
    }
    clock(housing, 0, 2.117, .33, .719, true);
    for (const x of [-.146, .146]) {
      post(housing, brass, x, 1.383, .253, .009, .619);
      post(housing, gold, x, 1.071, .256, .043, .239);
    }
  }

  function assignments(p) {
    bulletin(p, kit, 0, 2.568, -.381, 1.445, true);
    cabinet(p, kit, 3.732, .976, .937, 4, 2);
    for (let i = 0; i < 3; i++) {
      const roll = paperRoll(p, kit, 1.12, 1.058 + (i === 2 ? .142 : 0), .008 + (i - 1) * .154, .923, .082);
      roll.rotation.z = Math.PI / 2;
    }
    plant(p, -1.45, .979, .099, .726);
    openBook(p, kit, -.302, .98, .096, .759, -.123);
  }

  function files(p) {
    cabinet(p, kit, 1.754, 1.382, .746, 2, 3);
    for (let i = 0; i < 8; i++) {
      const folder = group(p, -.719 + i * .179, 1.377, .036);
      const h = .717 + .026 * Math.cos(i);
      box(folder, i < 4 ? "#354c46" : "#6b4335", 0, h / 2, 0, .163, h, .466);
      box(folder, ivory, 0, h * .691, .238, .124, .176, .013);
      box(folder, brass, 0, .095, .241, .163, .03, .013);
      post(folder, ink, 0, .192, .245, .028, .013).rotation.x = Math.PI / 2;
    }
    for (const x of [-.82, .82]) box(p, walnut, x, 1.803, 0, .077, .827, .66);
    box(p, wood, 0, 2.239, 0, 1.781, .094, .704);
    pile(p, -.364, 2.289, 0, 2);
    plant(p, .448, 2.289, 0, .433);
  }

  function mailSlot(p) {
    cabinet(p, kit, 1.438, .938, .844, 1, 1);
    box(p, "#6e3028", 0, 1.614, 0, 1.279, 1.471, .755);
    panel(p, kit, 0, 1.434, .383, 1.18, .782, "#85382d");
    plate(p, 0, 1.462, .42, .749, .366, (ctx, w, h) => {
      ctx.fillStyle = "#dbc399";
      ctx.fillRect(0, 0, w, h);
      text(ctx, "收  件", w / 2, h / 2, 14, ink, "center");
    });
    box(p, brass, 0, 2.09, .415, 1.112, .306, .093);
    box(p, "#1d211e", 0, 2.094, .476, .921, .134, .054);
    box(p, brass, 0, 2.197, .527, 1.114, .046, .151).rotation.x = .187;
    box(p, walnut, 0, 2.364, 0, 1.397, .123, .939);
    box(p, wood, 0, 2.45, 0, 1.285, .082, .805);
    const letter = group(p, .102, 2.069, .519);
    box(letter, ivory, 0, -.022, .083, .523, .022, .214);
    animate(letter, (node, t) => { node.rotation.x = .149 + .064 * Math.sin(t * 2.14); });
  }

  function bellTower(p) {
    const face = group(p, 0, 0, -.428);
    box(face, walnut, 0, 1.901, -.227, 3.387, 3.802, .721);
    box(face, "#223236", 0, 1.531, .181, 2.76, 2.59, .052);
    for (const s of [-1, 1]) {
      for (const x of [1.38, 1.62]) {
        post(face, wood, s * x, 1.828, .289, .103, 3.337);
        for (const y of [.274, 3.5]) post(face, brass, s * x, y, .289, .137, .076);
      }
      gear(face, s * .842, .899, .297, .491, s * .187);
      gear(face, s * .634, 1.626, .301, .302, -s * .31);
      for (const x of [.447, 1.19]) {
        post(face, brass, s * x, 1.186, .434, .008, 1.486);
        post(face, gold, s * x, .56, .438, .057, .366);
      }
    }
    for (const [y, width] of [[.146, 3.92], [.323, 3.673], [3.656, 3.602], [3.853, 3.893]]) {
      box(face, wood, 0, y, 0, width, .194, 1.083);
      box(face, brass, 0, y + .083, .541, width, .038, .029);
    }
    clock(face, 0, 2.864, .666, 1.327, true);
  }

  function reading(p) {
    bench(p, 0, 0, 1.919, .99);
    const stand = group(p, 0, 1.282, -.079);
    stand.rotation.x = .376;
    box(stand, walnut, 0, 0, 0, 1.542, .057, .987);
    box(stand, wood, 0, .073, .472, 1.548, .111, .058);
    openBook(stand, kit, 0, .036, .016, 1.091);
    for (const s of [-1, 1]) box(p, oak, s * .544, 1.174, -.232, .083, .362, .092);
    lamp(p, -.716, .996, -.328);
    pile(p, .136, .035, .049, 5);
  }

  function examRegister(p) {
    cabinet(p, kit, 1.74, .927, .848, 2, 2);
    for (let i = 0; i < 3; i++) {
      const page = group(p, (i - 1) * .48, 1.59, -.11);
      page.rotation.x = -.154;
      box(page, walnut, 0, 0, 0, .517, 1.413, .08);
      for (let j = 0; j < 3; j++) {
        const y = j * .382 - .361;
        plate(page, 0, y, .048, .372, .357, (ctx, w, h) => fieldNotes(ctx, w, h, "考 务"));
        box(page, wood, 0, y - .138, .091, .463, .107, .101);
      }
    }
    penCup(p, kit, .716, .938, .044);
  }

  return {
    lecture: [homework, blackboard, schedule],
    board: [files, assignments, mailSlot],
    clock: [examRegister, bellTower, reading],
  };
}
