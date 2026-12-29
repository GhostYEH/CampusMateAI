import { binding, brass, gold, group, ink, ivory, oak, tau, teal, walnut, wood } from "./roomKit.js";

export function campusWall(scene, kit, furniture, room) {
  const { box, ball, ring, rod, animate, random } = kit;
  const { shelf, plant } = furniture;
  const { cloth } = room;
  const library = room.id === "archive";
  const trim = ["post","registrar"].includes(room.id) ? "#3a4e4c" : walnut;
  const plaster = {
    board: "#e8ae69", quarters: "#e9ad9f", post: "#d68761", clock: "#d9b27d", registrar: "#9abbb8", archive: "#e6c499",
  }[room.id] || "#f6d7a0";
  const wall = group(scene, 0, 0, -4.55);
  box(wall, trim, 0, 12.12, 0, 31, 10.2, .46);
  for (const y of [7.1, 7.33]) box(wall, wood, 0, y, .16, 31, .21, .64);
  box(wall, plaster, 0, 4.5, 0, 4.84, 9, .34);
  if (room.id === "quarters") attic(wall, kit);
  if (room.id === "board") garland(wall, kit, 5.86);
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
    for (const x of [-.9, .74]) plant(win, x, 1.13, .25, .57 + random() * .38, true);
    if (room.id === "quarters") curtains(win, kit, cloth);
    if (room.id === "clock") clockwork(win, kit, furniture, side);
    if (room.id === "post") mailRail(wall, kit, side);
    if (library) ladder(wall, kit, side);
    for (const x of [5.93, 8.23, 10.53]) {
      const sideBay = group(wall, x * side, 0, .72, -side * .15);
      if (room.id === "registrar" || room.id === "post") cabinets(sideBay, kit, room.id === "post");
      else if (room.id === "clock") {
        for (const y of [2.42, 4.59]) furniture.gear(sideBay, 0, y, 0, 1.09, y < 3 ? .24 : -.24);
        shelf(sideBay, 0, 0, 2.11, 2);
      } else if (room.id === "board") {
        furniture.messageBoard(sideBay, 0, 3.23, 0, .792, 3);
        shelf(sideBay, 0, .06, 2.11, 2);
      } else {
        shelf(sideBay, 0, 0, 2.23, library ? 8 : 5);
        plant(sideBay, 0, library ? 5.23 : 3.34, 0, .94, true);
      }
    }
    if (["quarters","clock","board","post"].includes(room.id)) continue;
    for (const x of [1.92, 5.23]) {
      const pennant = group(wall, side * x, 5.81, .43);
      const length = x < 2 ? 1.23 : 1.9;
      box(pennant, cloth, 0, -length / 2, 0, .61, length, .07);
      box(pennant, cloth, 0, -length, 0, .431, .431, .072).rotation.z = Math.PI / 4;
      box(pennant, brass, 0, 0, 0, .81, .06, .087);
      box(pennant, gold, 0, -.6, .059, .223, .223, .03).rotation.z = Math.PI / 4;
      animate(pennant, (node, t) => { node.rotation.x = -.106 + Math.sin(t * 1.4 + x + side) * .089; });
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

function garland(wall, kit, height) {
  const { box, ball, rod, animate } = kit;
  for (let i = -10; i <= 10; i++) {
    const y = height - .91 + i * i * .009;
    if (i > -10) rod(wall, walnut, [(i - 1) * .55, y + (1 - 2 * i) * .009, .51], [i * .55, y, .51], .021);
    const flag = group(wall, i * .55, y, .51);
    const color = binding[(i + 10) % binding.length];
    box(flag, color, 0, -.15, 0, .412, .28, .04);
    box(flag, color, 0, -.29, 0, .29, .29, .043).rotation.z = Math.PI * .25;
    ball(flag, ivory, 0, -.16, .035, .074, .074, .017, "gem");
    animate(flag, (node,t) => { node.rotation.x = -.21 + Math.sin(i * 1.25 + t * 2.4) * .19; });
  }
}

function attic(wall, kit) {
  const { box, ball, rod, ring, animate } = kit;
  for (const side of [-1,1]) {
    const roof = group(wall, side * 3.42, 6.61, .63);
    roof.rotation.z = -.422 * side;
    box(roof, walnut, 0, 0, 0, 7.63, .48, 1.85);
    box(roof, oak, 0, -.186, .9, 7.63, .13, .135);
    for (let i = 0; i < 7; i++) {
      const strand = group(roof, (i - 3) * .95, -.25, .87);
      const len = .24 + (i % 2) * .476;
      rod(strand, wood, [0, 0, 0], [0,-len,0], .015);
      ball(strand, gold, 0, -len, 0, .159, .244, .084, "gem", true);
      ball(strand, "#fff7c5", 0, -len, 0, .239, .093, .081, "gem", true);
      animate(strand, (node,t) => { node.rotation.z = .422 * side + Math.sin(1.1 * t + i) * .134; });
    }
  }
  ring(wall, oak, 0, 5.37, .24, .532);
  ball(wall, "#7c4554", 0, 5.37, .264, .54,.54,.064);
  ball(wall, "#ffcf75", 0, 5.37, .33, .417,.417,.071, "sphere", true);
  ball(wall, "#7c4554", .144, 5.454, .42, .355,.348,.075);
}

function curtains(win, kit, cloth) {
  const { ball, rod, animate } = kit;
  rod(win, brass, [-1.43,5.34,.58], [1.43,5.34,.58], .068);
  for (const side of [-1,1]) {
    const silk = group(win, side * .89, 5.3, .59);
    for (let i = -1; i <= 1; i++) {
      const x = i * .172;
      ball(silk, i ? cloth : "#d98297", x, -1.31, 0, .27, 1.6, .15).rotation.z = .169 * side;
      ball(silk, i ? cloth : "#d98297", x + side * .198, -3.35, 0, .211, .96, .16).rotation.z = -.12 * side;
    }
    ball(silk, brass, .21 * side, -2.72, 0, .381, .098, .19);
    animate(silk, (node,t) => { node.rotation.x = -.059 + Math.sin(t * .974 + side) * .046; });
  }
}

function clockwork(win, kit, furniture, side) {
  const { box, ring, ball, rod, animate } = kit;
  const aperture = group(win, 0, 3.76, .44);
  ring(aperture, walnut, 0, 0, 0, 1.309);
  ring(aperture, brass, 0, 0, .03, 1.197);
  for (let i = 0; i < 12; i++) {
    const spoke = group(aperture);
    spoke.rotation.z = i * tau / 12;
    box(spoke, i % 3 ? oak : walnut, 0, 1.06, .037, .09, .23, .094);
    ball(spoke, i % 2 ? gold : "#7cd0c1", 0, .81, .061, .126, .204, .067, "gem");
  }
  furniture.gear(aperture, 0, 0, .136, .631, side * .233);
  for (const x of [-1.41,1.41]) {
    const rope = group(win, x, 5.87, .58);
    const length = x > 0 ? 2.47 : 3.17;
    rod(rope, oak, [0,0,0], [0,-length,0], .034);
    kit.post(rope, brass, 0, -length, 0, .22, .414, "taper");
    ball(rope, walnut, 0, -length - .194, 0, .093);
    animate(rope, (node,t) => { node.position.y = 5.84 + Math.sin(t * 1.13 + side) * x * .34; });
  }
}

function cabinets(bay, kit, post) {
  const { box } = kit;
  const rows = post ? 6 : 8;
  box(bay, post ? walnut : ink, 0, 2.52, 0, 2.19, 5.04, .54);
  const h = 4.63 / rows;
  for (let i = 0; i < rows; i++) {
    for (let j = -1; j <= 1; j++) {
      const y = .22 + (i + .5) * h;
      const drawer = group(bay, .684 * j, y, .315 + ((i + j * 3) % 7 === 3 ? .16 : 0));
      box(drawer, post ? "#b94b38" : i % 2 ? teal : "#2e716b", 0, 0, 0, .645, h - .04, .205);
      box(drawer, brass, 0, .055, .11, .38, .154, .033);
      box(drawer, ivory, 0, .055, .13, .297, .098, .015);
      box(drawer, walnut, 0, -.122, .11, .222, .042, .094);
      if (post) box(drawer, ink, 0, h * .32, .11, .501, .071, .022);
    }
  }
  box(bay, oak, 0, 5.05, .18, 2.27, .168, .94);
}

function mailRail(wall, kit, side) {
  const { box, rod, ball, animate } = kit;
  const sign = group(wall, side * 1.66, 5.89, .41);
  for (const x of [-.441,.441]) rod(sign, brass, [x,0,0], [x,-.771,0], .024);
  box(sign, teal, 0, -1.13, 0, 1.35, .876, .135);
  box(sign, ivory, 0, -1.13, .087, 1.07, .657, .038);
  for (const dx of [-.504,.504]) rod(sign, oak, [dx,-.865,.126], [0,-1.26,.126], .02);
  ball(sign, "#ca4e37", 0,-1.22,.136,.1,.1,.05);
  animate(sign, (node,t) => { node.rotation.x = -.093 + Math.sin(t * 1.36 + side) * .079; });
}

function ladder(wall, kit, side) {
  const { box, rod } = kit;
  const ladder = group(wall, side * 5.219, .062, 2.09, -side * .145);
  ladder.rotation.x = -.202;
  for (const x of [-.431,.431]) box(ladder, oak, x, 2.69, 0, .089, 5.38, .123);
  for (let j = 1; j <= 11; j++) rod(ladder, wood, [-.435,j * .421,0], [.435,j * .421,0], .06);
}
