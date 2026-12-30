import { FACADES, crest, bronze, gilt } from "../architecture.js";
import { brass, gold, group, ink, ivory, teal } from "./roomKit.js";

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
  const { ring, box } = kit;
  const { frame, inset } = FACADES[room.building];
  const spring = room.id === "clock" ? 4.52 : 4.25;
  for (const s of [-1, 1]) {
    column(wall, kit, room.building, s * 2.4, spring);
    const wing = group(wall, s * 3.66, 0, -.04);
    box(wing, frame, 0, 5.99, 0, 2.41, .19, .31);
    box(wing, brass, 0, 5.89, .05, 2.42, .052, .31);
    for (let i = -4; i <= 4; i++) box(wing, inset, i * .262, 6.34, 0, .088, .53, .147);
  }
  if (room.id === "board") {
    for (const s of [-1, 1]) {
      box(wall, frame, s * 1.93, spring + .42, 0, 1.36, .147, .191).rotation.z = .692 * s;
      box(wall, brass, s * 2.519, spring + .419, 0, .048, 1.406, .109);
    }
    for (const y of [spring + .74, spring + .946]) box(wall, frame, 0, y, 0, 5.32, .151, .32);
    box(wall, brass, 0, spring + .833, 0, 5.366, .029, .338);
    return;
  }
  ring(wall, frame, 0, spring, 0, 2.42, "arc").scale.set(2.41, 1.898, 2.64);
  ring(wall, brass, 0, spring, .112, 2.38, "arc").scale.set(2.4, 1.91, .91);
  ring(wall, inset, 0, spring, .047, 2.38, "arc").scale.set(2.24, 1.72, .7);
  if (room.id !== "clock") crest(wall, kit, room.building, 0, spring + 1.766, .229, .393);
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
  if (!bedroom) crest(wall, kit, room.building, 0, 5.332, .128, .437);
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
    box(wall, terrace ? teal : frame, i * step, roof + .368, -.026, step - .012, .105, 1.12).rotation.x = .366;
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
          .093 * side, -.231 * i, .036, .086, .174, .09, "blade").rotation.z = Math.PI + side * .866;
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
  if (!isOpen) crest(arch, kit, room.building, 0, 1.401, .19, .328);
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
    ring(arch, ink, 0, 0, .162, 6.32, "arc").scale.set(6.36, 5.89, 1.1);
    ring(arch, brass, 0, 0, .228, 6.32, "arc").scale.set(6.04, 5.53, .524);
    for (let i = -4; i <= 4; i++) {
      const x = Math.sin(i * .313), y = Math.cos(i * .313);
      rod(arch, inset, [x * 6.36, y * 5.89, 0], [x * 5.89, y * 5.91 - .68, -2.64], .091);
      box(arch, gold, x * 6.36, y * 5.89, .251, .056, .27, .047).rotation.z = -i * .313;
    }
    for (const s of [-1, 1]) {
      column(wall, kit, room.building, s * 6.36, 3.28);
      rod(wall, brass, [s * 6.36, 3.28, 0], [s * 5.78, 3.61, 2.29], .051);
    }
  } else {
    for (const s of [-1, 1]) {
      const truss = group(wall, 3.51 * s, 5.98, .248);
      truss.rotation.z = -.277 * s;
      box(truss, frame, 0, 0, 0, 7.36, .352, .43);
      box(truss, brass, 0, 0, .224, 7.36, .051, .035);
      for (let i = -3; i <= 3; i++) ball(truss, tile, i * .911, 0, .249, .069);
      if (room.id === "studio") continue;
      const meter = group(wall, 1.798 * s, 3.76, .676);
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
