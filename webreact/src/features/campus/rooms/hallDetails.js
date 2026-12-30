import { FACADES, crest, bronze, gilt } from "../architecture.js";
import { brass, gold, group, ink, ivory, teal } from "./roomKit.js";

// The entrance axis runs from z=7.35 to the central exhibit at z=-3.
// All fixed details stay outside the three interactive paths.
export function threshold(scene, mat, kit, room) {
  const { building } = room;
  const { box, post, ball, ring } = kit;
  const { frame, inset, tile } = FACADES[building];
  const round = ["lab", "innovation"].includes(building);
  const ribbon = group(scene, 0, .008, round ? 5.63 : 5.76);
  const length = round ? 3.92 : 3.56;
  if (building === "teaching" || building === "library" || building === "profile") {
    box(ribbon, frame, 0, 0, 0, 2.05, .013, length);
    box(ribbon, inset, 0, .008, 0, 1.94, .012, length);
    for (const s of [-1, 1]) {
      box(ribbon, gilt, s * .867, .016, 0, .031, .011, length);
      for (let i = -4; i <= 4; i++) {
        box(ribbon, tile, s * .763, .016, i * .396, .084, .01, .084).rotation.y = Math.PI / 4;
      }
    }
  } else {
    for (const s of [-1, 1]) {
      box(ribbon, frame, s * .979, 0, 0, .159, .012, length);
      box(ribbon, gilt, s * .979, .009, 0, .049, .008, length);
      for (const z of [-1.21, 0, 1.21]) {
        const accent = group(ribbon, .976 * s, .015, z, Math.PI / 4);
        box(accent, frame, 0, 0, 0, .37, .012, .37);
        box(accent, tile, 0, .008, 0, .28, .007, .28);
        box(accent, inset, 0, .016, 0, .165, .011, .165);
      }
    }
  }

  // Keep the academy compass in the teaching rooms. Elsewhere the brass
  // marquetry follows the actual door medallion (planet, key, flower, etc.).
  if (building === "teaching") return;
  post(mat, frame, 0, .026, 0, 1.16, .012);
  const emblem = crest(mat, kit, building, 0, .038, 0, .89);
  emblem.rotation.x = -Math.PI / 2;
  emblem.scale.z = .056;
  for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8;
    const star = group(mat, 0, .033, 0, a);
    ball(star, tile, 0, 0, 1.061, .046, .007, .079, "gem");
  }
  if (building === "lab") {
    for (const a of [-.49, .49]) {
      const orbit = group(mat, 0, .014, 0, a);
      const ellipse = ring(orbit, tile, 0, 0, 0, 1.57);
      ellipse.scale.set(2.62, 1.52, .12);
      ellipse.rotation.x = Math.PI / 2;
      for (const side of [-1, 1]) post(orbit, gold, 2.59 * side, .004, 0, .104, .009);
    }
  } else if (building === "innovation") {
    for (let i = 0; i < 24; i++) {
      const tooth = group(mat, 0, .015, 0, i * Math.PI / 12);
      box(tooth, i % 3 ? tile : gold, 0, 0, 2.58, .088, .009, i % 3 ? .15 : .29);
    }
  }
}

function column(wall, kit, building, x, h) {
  const { box, post } = kit;
  const { frame, inset } = FACADES[building];
  const pier = group(wall, x, 0, 0);
  post(pier, frame, 0, h / 2, 0, .184, h);
  box(pier, inset, 0, h / 2, .162, .178, h - .36, .085);
  box(pier, gilt, 0, h / 2, .214, .034, h - .45, .026);
  for (const y of [.19, 1.14, h - .24, h]) {
    post(pier, bronze, 0, y, 0, .234, .139);
    post(pier, gold, 0, y + .065, 0, .268, .064);
  }
}

function academyArch(wall, kit, room) {
  const { ring, post, box, ball } = kit;
  const { frame, inset, tile } = FACADES[room.building];
  const spring = room.id === "clock" ? 4.52 : 4.25;
  for (const s of [-1, 1]) {
    column(wall, kit, room.building, s * 2.4, spring);
    const wing = group(wall, s * 3.66, 0, -.04);
    box(wing, frame, 0, 5.99, 0, 2.41, .19, .31);
    box(wing, gold, 0, 5.89, .05, 2.42, .052, .31);
    for (let i = -2; i <= 2; i++) {
      const x = i * .455;
      box(wing, inset, x, 6.51, 0, .415, .81, .164);
      ball(wing, gold, x, 6.52, .123, .127, .244, .065, "gem");
    }
  }
  ring(wall, frame, 0, spring, 0, 2.42, "arc").scale.set(2.41, 1.898, 2.64);
  ring(wall, gold, 0, spring, .112, 2.38, "arc").scale.set(2.4, 1.91, .95);
  for (let i = -5; i <= 5; i++) {
    const a = i * .27;
    const stone = group(wall, 2.43 * Math.sin(a), spring + 1.902 * Math.cos(a), .038);
    stone.rotation.z = -.91 * a;
    box(stone, tile, 0, .11, 0, .26, .267, .262);
    post(stone, gilt, 0, .12, .16, .071, .089).rotation.x = Math.PI / 2;
  }
  crest(wall, kit, room.building, 0, spring + 1.766, .229, .476);
}

function atticFrame(wall, kit, room) {
  const { box, ball, rod } = kit;
  const { frame, inset } = FACADES.profile;
  const bedroom = room.id === "quarters";
  for (const s of [-1, 1]) {
    const truss = group(wall, s * 2.91, 5.73, .03);
    truss.rotation.z = -.442 * s;
    box(truss, frame, 0, 0, 0, 6.53, .22, .36);
    box(truss, gold, 0, -.113, .158, 6.56, .038, .066);
    column(wall, kit, room.building, s * 4.88, 4.834);
    const catchPoint = group(wall, s * 2.399, 2.09, .064);
    box(catchPoint, frame, 0, 0, 0, .246, 4.18, .262);
    box(catchPoint, inset, 0, 0, .116, .195, 3.71, .082);
    for (const y of [-1.1, 1.42]) {
      ball(catchPoint, gilt, 0, y, .178, .127, .178, .077, "gem");
    }
    if (!bedroom) {
      rod(wall, brass, [s * 1.59, 6.33, .174], [s * .62, 5.111, .174], .028);
    }
  }
  if (!bedroom) crest(wall, kit, room.building, 0, 4.99, .128, .708);
  else for (const s of [-1, 1]) crest(wall, kit, room.building, s * 2.4, 4.42, .148, .283);
}

function guild(wall, kit, room) {
  const { post, box, ball, rod, animate } = kit;
  const { frame, inset } = FACADES.community;
  const terrace = room.id === "commons";
  const x = terrace ? 4.67 : 2.38;
  const roof = terrace ? 5.41 : 5.94;
  for (const s of [-1, 1]) {
    column(wall, kit, room.building, s * x, roof);
    const eave = group(wall, s * x, roof, 0);
    rod(eave, frame, [0, -1.22, 0], [-1.08 * s, -.09, 0], .102);
    rod(eave, gold, [0, -.986, .058], [-.856 * s, -.088, .058], .039);
    const lantern = group(eave, -s * .36, -.74, .21);
    post(lantern, gilt, 0, -.21, 0, .023, .422);
    ball(lantern, inset, 0, -.732, 0, .252, .38, .251);
    for (const y of [-.406, -1.059]) post(lantern, brass, 0, y, 0, .201, .084);
    for (const y of [-.63, -.79]) post(lantern, gold, 0, y, 0, .242, .032);
    ball(lantern, gold, 0, -1.238, 0, .074, .158, .065, "gem");
    animate(lantern, (node, t) => { node.rotation.z = .065 * Math.sin(t * 1.28 + s); });
  }
  box(wall, frame, 0, roof, 0, 2 * x + .91, .23, .31);
  box(wall, gold, 0, roof + .1, .18, 2 * x + .99, .042, .119);
  for (let i = -7; i <= 7; i++) {
    const step = (x + .45) / 7.5;
    box(wall, i % 2 ? teal : ivory, i * step, roof + .368, -.026, step + .001, .105, 1.12).rotation.x = .366;
  }
  crest(wall, kit, room.building, 0, roof - .089, .311, terrace ? .39 : .52);
}

function glasshouse(wall, kit, room) {
  const { box, ring, ball, post } = kit;
  const { frame, inset, tile } = FACADES.study;
  const isOpen = room.id === "greenhouse";
  const span = isOpen ? 6.81 : 4.84;
  for (const s of [-1, 1]) {
    const pier = group(wall, span * s, 0, 0);
    column(pier, kit, room.building, 0, 4.49);
    box(pier, frame, 0, 4.614, -1.18, .146, .162, 2.52);
    for (const x of [0, .29, .56]) {
      const tendril = group(pier, -s * x, 4.51 + x, .162);
      const n = x ? 5 : 8;
      post(tendril, inset, 0, -.112 * n, 0, .027, .226 * n);
      for (let i = 0; i < n; i++) {
        const side = i % 2 ? -1 : 1;
        ball(tendril, i === n - 1 ? "#ffa191" : i % 3 ? "#6ca846" : tile,
          .09 * side, -.231 * i, .036, .104, .207, .065, "leaf").rotation.z = side * .77;
      }
    }
  }
  const arch = group(wall, 0, isOpen ? 3.33 : 3.41, 0);
  ring(arch, frame, 0, 0, 0, span, "arc").scale.set(span, 3.24, 3.48);
  ring(arch, gold, 0, 0, .143, span, "arc").scale.set(span, 3.23, 1.48);
  if (!isOpen) {
    box(arch, inset, 0, 1.26, -.12, 4.73, .132, .27);
    box(arch, brass, 0, 1.29, .051, 4.77, .048, .074);
  }
  crest(arch, kit, room.building, 0, isOpen ? 1.573 : 1.401, .19, isOpen ? .373 : .476);
}

function instrumentBay(wall, kit, room) {
  const { box, ball, rod, post, ring } = kit;
  const dome = room.building === "lab";
  const { frame, inset, tile } = FACADES[room.building];
  if (dome) {
    // A second meridian sits forward of the declination scale. The ribs are
    // foreshortened through the door and spread out on the interior camera.
    const arch = group(wall, 0, 1.64, 2.28);
    ring(arch, frame, 0, 0, 0, 6.36, "arc").scale.set(6.36, 5.89, 3.23);
    ring(arch, gilt, 0, 0, .162, 6.32, "arc").scale.set(6.36, 5.89, 1.1);
    for (let i = -4; i <= 4; i++) {
      const x = Math.sin(i * .313), y = Math.cos(i * .313);
      rod(arch, inset, [x * 6.36, y * 5.89, 0], [x * 5.89, y * 5.91 - .68, -2.64], .091);
      ball(arch, tile, x * 6.36, y * 5.89, .248, .13, .186, .112, "gem");
    }
    for (const s of [-1, 1]) {
      column(wall, kit, room.building, s * 6.36, 3.28);
      crest(wall, kit, room.building, s * 5.61, 3.21, .47, .42);
    }
  } else {
    for (const s of [-1, 1]) {
      const truss = group(wall, 3.51 * s, 5.98, .248);
      truss.rotation.z = -.277 * s;
      box(truss, frame, 0, 0, 0, 7.36, .352, .43);
      box(truss, brass, 0, 0, .224, 7.36, .051, .035);
      for (let i = -3; i <= 3; i++) ball(truss, tile, i * .911, 0, .249, .069);
      const meter = group(wall, 2.44 * s, 3.82, .188);
      for (const [c, r, z] of [[bronze, .36, 0], [gold, .319, .081], [ivory, .285, .128]]) {
        post(meter, c, 0, 0, z, r, .087).rotation.x = Math.PI / 2;
      }
      const needle = group(meter, 0, -.078, .19);
      box(needle, "#c64c38", 0, .091, 0, .039, .266, .042);
      ball(needle, ink, 0, 0, .028, .064);
      kit.animate(needle, (node, t) => { node.rotation.z = s * .45 + .44 * Math.sin(t * 1.4 + s); });
    }
    crest(wall, kit, room.building, 0, 5.836, .561, .48);
  }
}

export function hallArchitecture(scene, kit, room) {
  const wall = group(scene, 0, 0, -3.86);
  switch (room.building) {
    case "teaching":
    case "library": return academyArch(wall, kit, room);
    case "study": return glasshouse(wall, kit, room);
    case "community": return guild(wall, kit, room);
    case "profile": return atticFrame(wall, kit, room);
    default: return instrumentBay(wall, kit, room);
  }
}
