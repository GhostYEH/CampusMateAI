import * as THREE from "three";
import { brass, gold, group, ink, ivory, oak, teal, walnut, wood } from "./roomKit.js";

// Outdoor stations share an open balcony. The arch and trees sit behind
// the walkable area, keeping the path to each desk clear.
function balustrade(wall, kit, color) {
  const { box, post } = kit;
  for (let i = -25; i <= 25; i++) {
    const x = i * .46;
    const pillar = i % 5 === 0;
    box(wall, color, x, .59, 0, pillar ? .245 : .072, 1.18, pillar ? .245 : .072);
    if (pillar) {
      box(wall, oak, x, 1.27, 0, .34, .09, .34);
      post(wall, brass, x, 1.436, 0, .177, .25, "cone");
    }
  }
  for (const y of [.19, 1.14]) box(wall, color, 0, y, 0, 26, .13, .19);
  box(wall, gold, 0, 1.19, 0, 26, .024, .22);
}

function bower(parent, kit, side) {
  const { rod, ball, random, animate } = kit;
  const tree = group(parent, side * 4.86, 0, -.22);
  rod(tree, walnut, [0, -.2, 0], [.3 * side, 2.86, -.4], .38);
  rod(tree, wood, [.06 * side, .17, .27], [.34 * side, 2.75, -.14], .13);
  // The crowns lean towards the centre of the terrace and move as pairs.
  const crown = group(tree, .3 * side, 2.75, -.4);
  const colors = side > 0 ? ["#f79897", "#f7b1b1", "#ffcdc1", "#f99097"] : ["#5e953e", "#8bc14e", "#a9ca5b", "#bddd71"];
  for (let j = 0; j < 9; j++) {
    const x = side * (j * .95 - 4.18);
    const y = 3.2 + (1 - Math.abs(x) / 4.2) * .42 + random() * .75;
    const z = random() * 1.76 - .91;
    const fork = [x * .5, y * .57, z * .43];
    rod(crown, walnut, [0, 0, 0], fork, .16);
    rod(crown, wood, fork, [x, y, z], .108);
    for (let k = 0; k < 5; k++) {
      ball(crown, colors[(j + k) % 4], x + random() - .52, y + random() - .57, z + random() * .9, 1.24,
        .65 + random() * .45, 1.24, "leaf");
    }
  }
  animate(crown, (node,t) => { node.rotation.z = .015 * Math.sin(t * .79 + side); });
}

function bulbs(parent, kit) {
  const { ball, rod, post, animate } = kit;
  const point = i => [i * .48, 4.62 + .0098 * i * i, .35];
  const lights = group(parent, 0, .32, .23);
  for (let i = -14; i <= 14; i++) {
    if (i > -14) rod(lights, ink, point(i - 1), point(i), .023);
    const [x, y, z] = point(i);
    post(lights, brass, x, y - .081, z, .067, .157);
    ball(lights, i % 3 ? "#fff1b0" : "#ffba7b", x, y - .237, z, .109, .138, .109, "sphere", true);
  }
  animate(lights, (node, t) => { node.rotation.x = Math.sin(t * .71) * .028; });
}

function breeze(scene, kit) {
  // Update all the falling petals with one draw call. They spiral behind
  // the avatar, so they never intercept a pointer or obscure the desk.
  const petals = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.09), new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide,
  }), 46);
  const poses = [];
  const scratch = new THREE.Object3D();
  for (let i = 0; i < petals.count; i++) {
    petals.setColorAt(i, new THREE.Color(i % 3 ? "#ffb5ad" : "#ffefce"));
    poses.push([kit.random() * 14 - 7, kit.random() * 7, kit.random() * 5 - 4.5, .41 + kit.random() * .47]);
  }
  petals.frustumCulled = false;
  scene.add(petals);
  kit.animate(petals, (node,t) => {
    poses.forEach(([x,y,z,v], i) => {
      const phase = t * v + i;
      scratch.position.set(x + Math.sin(phase * 1.6) * .53, 6.8 - (y + t * v) % 7, z + Math.sin(phase) * .56);
      scratch.rotation.set(phase * 2, i * .14, phase * 1.74);
      scratch.scale.set(.57, 1, .32);
      scratch.updateMatrix();
      node.setMatrixAt(i, scratch.matrix);
    });
    node.instanceMatrix.needsUpdate = true;
  });
}

function hangingGarden(wall, kit, furniture) {
  const { box, post, ball, rod, animate, random } = kit;
  // Each rib turns through a quarter circle to meet the top of the glass roof.
  const pane = i => [Math.cos(i * Math.PI / 16) * 7.5, 2.71 + Math.sin(i * Math.PI / 16) * 5.3, 0];
  for (let i = 0; i <= 16; i++) {
    const [x, y] = pane(i);
    if (i) rod(wall, teal, pane(i - 1), pane(i), .148);
    if (i % 2 === 0 && i !== 8) {
      post(wall, teal, x, y * .5, 0, .057, y);
      for (const h of [1.19, 3.11, 4.86, y]) post(wall, brass, x, h, 0, .104, .127);
    }
    if (i % 2 === 1) {
      rod(wall, teal, [x, y, 0], [x, y + .26, 5], .062);
      rod(wall, "#4c8d77", [x, y, 0], [x, Math.max(1.2, y - 2.7), 0], .026);
    }
  }
  for (const y of [1.2, 3.11, 4.86]) box(wall, teal, 0, y, 0, 16, .071, .103);
  // A crest above the hourglass with fine fan-shaped glazing bars.
  for (let i = -3; i <= 3; i++) rod(wall, teal, [0, 4.88, .02], pane(8 + i), .039);
  ball(wall, brass, 0, 4.88, .1, .32, .32, .14, "gem");
  for (const side of [-1, 1]) {
    for (const x of [2.81, 4.73, 6.51]) {
      const y = x === 2.81 ? 4.98 : 4.56;
      const pot = group(wall, x * side, y + 1.86, .94);
      for (const dx of [-.31,.31]) rod(pot, walnut, [0, .9, 0], [dx, -1.66, 0], .018);
      furniture.plant(pot, 0, -1.85, 0, 1.09, true);
      animate(pot, (node,t) => { node.rotation.z = Math.cos(t + x * side) * .057; });
    }
    for (let j = 0; j < 8; j++) {
      const x = (2 + j * .51) * side;
      const length = 4 + Math.floor(random() * 10);
      const vine = group(wall, x, 7.8 - j * .207, .35);
      for (let k = 0; k < length; k++) {
        const leaf = ball(vine, k >= length - 2 ? "#aac88a" : k % 2 ? "#829d57" : "#386c49",
          Math.sin(k) * .081, -k * .198, .01, .13, .231, .11, "blade");
        leaf.rotation.z = Math.PI + (k % 2 ? .75 : -.74);
      }
      animate(vine, (node,t) => { node.rotation.z = Math.sin(t * .92 + x) * .069; });
    }
  }
}

function butterfly(scene, kit, side) {
  const { ball, animate } = kit;
  const body = group(scene);
  for (const dir of [-1,1]) {
    const wing = group(body);
    ball(wing, side < 0 ? "#e8a244" : "#96c4d8", .079 * dir, 0, 0, .093, .111, .029, "leaf");
    ball(wing, ivory, .056 * dir, -.066, 0, .062, .061, .024, "leaf");
    animate(wing, (node,t) => { node.rotation.y = dir * (.48 + .84 * Math.sin(t * 12)); });
  }
  animate(body, (node,t) => {
    node.position.set(side * (3.62 + Math.sin(t * .74) * .91), 2.57 + Math.cos(t * 1.2 + side) * .78,
      -1.54 + 1.74 * Math.cos(t * .54));
    node.rotation.z = .36 * Math.sin(t);
  });
}

export function gardenWall(scene, kit, furniture, greenhouse) {
  const wall = group(scene, 0, 0, -4.6);
  balustrade(wall, kit, greenhouse ? teal : wood);
  if (greenhouse) {
    hangingGarden(wall, kit, furniture);
    for (const side of [-1, 1]) butterfly(scene, kit, side);
  } else {
    for (const side of [-1,1]) bower(wall, kit, side);
    bulbs(wall, kit);
    breeze(scene, kit);
  }
}
