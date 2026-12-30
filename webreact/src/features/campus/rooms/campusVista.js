import { brass, gold, group, ivory, teal, walnut } from "./roomKit.js";

// Three depth planes beyond the real window openings. Keep these silhouettes
// in the room's ordinary primitive batches so walking inside never needs the
// garden's model downloads, terrain texture or second shadow map.
export function campusVista(scene, kit, clouds, room) {
  const { box, ball, post } = kit;
  const slate = "#2c6776";
  const stone = "#f9d9a5";
  const grove = group(scene, 0, 0, -7.8);
  const court = group(scene, 0, 0, -10.43);
  const groveView = room.building === "study" || room.building === "community";
  for (let i = -7; i <= 7; i++) {
    const z = -11.82 + .49 * Math.cos(i * 1.83);
    const y = .7 + .85 * Math.sin(i * 3.37);
    ball(scene, i % 2 ? "#84bca8" : "#73aca4", i * 2.14, -.96, z, 3.16, 2.89 + y, 1.29, "leaf");
    ball(grove, i % 2 ? "#75ab60" : "#9fbc6c", i * 1.8, -.25, .432, 1.52, .986, 1.06, "leaf");
  }
  for (let i = -5; i <= 5; i++) {
    const x = i * 2.33 + .644;
    const y = 1.01 + .96 * Math.sin(i * 2.01) + (groveView && !(i % 2) ? .83 : 0);
    const tree = group(grove, x, y, .45 * Math.sin(i * 4.9));
    const blossom = (i + 1) % 3 === 0;
    post(tree, walnut, 0, -1.23, 0, .113, 2.37);
    for (const s of [-1, 0, 1]) {
      const color = blossom ? (s === 0 ? "#ffd2c4" : "#ec9198") : (s === 0 ? "#b6d964" : "#6faa45");
      ball(tree, color, s * .611, s === 0 ? .553 : 0, s * .189, .923, s === 0 ? 1 : .795, .82, "leaf");
    }
  }

  // The copper-roofed towers and gold finials echo the main gate. The two
  // wings have different views across the quad, towards the dome or belfry.
  for (const side of [-1, 1]) {
    const x = side * (groveView ? 6.89 : 5.08);
    const tower = group(court, x, 0, 0);
    const h = side < 0 ? 3.282 : 3.648;
    const blue = side > 0 ? slate : teal;
    box(tower, stone, 0, 1.355, 0, 1.724, 3.8, 1.586);
    for (const y of [1.79, 2.846, 3.172]) box(tower, ivory, 0, y, 0, 1.894, .152, 1.788);
    for (const dx of [-.41, .41]) {
      box(tower, blue, dx, 2.269, .81, .383, .754, .093);
      ball(tower, blue, dx, 2.644, .813, .193, .185, .069);
      box(tower, gold, dx, 2.383, .884, .039, .833, .031);
    }
    if (side < 0) {
      ball(tower, blue, 0, h, 0, 1.072, 1.086, 1.072);
      post(tower, brass, 0, 3.34, 0, 1.094, .096);
    } else {
      post(tower, blue, 0, h + .433, 0, 1.465, 1.74, "cone");
      post(tower, teal, 0, h - .369, 0, 1.484, .162);
    }
    post(tower, brass, 0, h + 1.116, 0, .045, .924);
    ball(tower, gold, 0, h + 1.594, 0, .101);
    box(tower, "#c95649", .321, h + 1.394, 0, .621, .238, .069);
  }
  if (groveView) {
    const balloon = group(clouds, -2.728, 4.152, -9.92);
    ball(balloon, "#e16347", 0, 0, 0, .427, .536, .427, "leaf");
    ball(balloon, ivory, 0, 0, 0, .258, .545, .451, "leaf");
    post(balloon, brass, 0, -.478, 0, .114, .327);
    box(balloon, walnut, 0, -.678, 0, .22, .175, .198);
  }
}
