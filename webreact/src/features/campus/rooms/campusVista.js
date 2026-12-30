import * as THREE from "three";
import { brass, gold, group, ivory, tau, teal, walnut } from "./roomKit.js";

// Each crown is made of overlapping sprays facing in different directions.
// The tiny alpha mask is local to the room. Entering from a direct link
// never has to fetch the garden or its landscape textures.
function canopy(scene, { animate, random, plane }, terrace) {
  const mask = document.createElement("canvas");
  mask.width = mask.height = 256;
  const ctx = mask.getContext("2d");
  for (let i = 0; i < 380; i++) {
    const angle = i * 2.4;
    const r = Math.sqrt(random()) * 106;
    const x = Math.sin(angle) * r, y = Math.cos(angle) * r;
    const shade = Math.round(174 + random() * 56 - .23 * y);
    ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
    ctx.beginPath();
    ctx.ellipse(128 + x, 128 + y, 5.4 + random() * 4, 11 + random() * 8, angle, 0, tau);
    ctx.fill();
  }
  const map = new THREE.CanvasTexture(mask);
  map.colorSpace = THREE.SRGBColorSpace;
  const leaf = new THREE.MeshLambertMaterial({ map, alphaTest: .41, alphaToCoverage: true });
  const count = 36;
  // Eleven distant trees and, on the terrace alone, ten closer forks.
  // Fill one instanced mesh so the foreground can share the cutout map.
  const grove = new THREE.InstancedMesh(plane, leaf, (terrace ? 21 : 11) * count);
  grove.count = 0;
  const spray = new THREE.Object3D();
  const color = new THREE.Color();
  scene.add(grove);
  animate(grove, (node, t) => { node.rotation.z = Math.sin(.72 * t) * .004; });
  return function crown(x, y, z, blossom, spread = 1) {
    const palette = blossom ? ["#db8e85", "#f1b5ae", "#ffd1bd", "#ffe3ca"]
      : ["#376449", "#548459", "#98ae61", "#b4ca82"];
    for (let j = 0; j < count; j++) {
      const a = j * 2.4, h = random() * 2 - 1;
      const size = Math.sqrt(1 - h * h) * (.8 + random() * .56);
      spray.position.set(x + size * Math.sin(a) * spread, y + h * .963, z + size * Math.cos(a) * .812);
      spray.rotation.set(-.42 + random() * .83, random() - .5, a);
      spray.scale.set(.99 + random() * .803, .946 + random() * .812, 1);
      spray.updateMatrix();
      const index = grove.count++;
      grove.setMatrixAt(index, spray.matrix);
      grove.setColorAt(index, color.set(palette[Math.floor(1.46 + 1.42 * h + random())]));
    }
  };
}

export function campusVista(scene, kit, clouds, room) {
  const { box, ball, post, rod } = kit;
  const crown = canopy(scene, kit, room.id === "commons");
  const slate = "#2c6776";
  const stone = "#dbcaa9";
  const grove = group(scene, 0, 0, -7.8);
  const court = group(scene, 0, 0, -10.43);
  const groveView = room.building === "study" || room.building === "community";
  for (let i = -7; i <= 7; i++) {
    const z = -11.82 + .49 * Math.cos(i * 1.83);
    const y = .7 + .85 * Math.sin(i * 3.37);
    ball(scene, i % 2 ? "#92b7ae" : "#80aaa6", i * 2.14, -.96, z, 3.16, 2.89 + y, 1.29);
    ball(grove, i % 2 ? "#799254" : "#8aa762", i * 1.8, -.44, .432, 1.52, .92, 1.06);
  }
  for (let i = -5; i <= 5; i++) {
    const x = i * 2.33 + .644;
    const y = 1.01 + .96 * Math.sin(i * 2.01) + (groveView && !(i % 2) ? .83 : 0);
    const tree = group(grove, x, y, .45 * Math.sin(i * 4.9));
    const blossom = (i + 1) % 3 === 0;
    post(tree, walnut, 0, -1.23, 0, .113, 2.37);
    const z = grove.position.z + tree.position.z;
    for (const s of [-1, 1]) rod(tree, walnut, [0, -1.42, 0], [s * .76, .14, .016], .043);
    crown(x, y + (i === 0 ? -.726 : .157), z, blossom);
  }

  // The copper-roofed towers and gold finials echo the main gate. The two
  // wings have different views across the quad, towards the dome or belfry.
  for (const side of [-1, 1]) {
    const x = side * (groveView ? 7.6 : 5.47);
    const tower = group(court, x, 0, 0);
    tower.scale.setScalar(.89);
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
    ball(balloon, "#e16347", 0, 0, 0, .427, .536, .427);
    ball(balloon, ivory, 0, 0, 0, .258, .545, .451);
    post(balloon, brass, 0, -.478, 0, .114, .327);
    box(balloon, walnut, 0, -.678, 0, .22, .175, .198);
  }
  return crown;
}
