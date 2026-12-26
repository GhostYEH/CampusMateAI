import * as THREE from "three";
import { canStand, GROVE, LAKES, ROADS } from "./academyMap.js";
import { bindPlantWind, fallenGeometry } from "./gardenWind.js";

const TAU = 2 * Math.PI;

// Use the widths of the two paved routes, including the inlaid border.
function onLawn(x, z) {
  if (!canStand([x, z])) return false;
  for (const [cx, cz, rx, rz] of LAKES) {
    if (((x - cx) / (rx + .58)) ** 2 + ((z - cz) / (rz + .58)) ** 2 < 1) return false;
  }
  return !ROADS.some((road, index) => {
    for (let i = 1; i < road.length; i++) {
      const [a, b] = road[i - 1];
      const dx = road[i][0] - a, dz = road[i][1] - b;
      const along = THREE.MathUtils.clamp(((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz), 0, 1);
      if ((x - a - dx * along) ** 2 + (z - b - dz * along) ** 2 < (index ? 1.83 : 2.52) ** 2) return true;
    }
    return false;
  });
}

export function meadowSites(random) {
  const tufts = [], flowers = [];
  function patch(x, z, size) {
    for (let i = 0; i < 15; i++) {
      const a = random() * TAU, r = Math.sqrt(random()) * size;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r * .75;
      if (!onLawn(px, pz)) continue;
      const scale = (.55 + .65 * random()) * (1 - .35 * r / size);
      tufts.push([px, pz, scale]);
      if (i < 3) flowers.push([px, pz, scale + .25]);
    }
  }
  for (const [x, z, , scale] of GROVE) {
    for (let i = 0; i < 11; i++) {
      const a = (i + random()) * TAU / 11;
      const r = .93 + scale * random() * 3.05;
      patch(x + Math.cos(a) * r, z + Math.sin(a) * r, .43 + random() * .76);
    }
  }
  for (const [x, z, rx, rz] of LAKES) {
    for (let i = 0; i < 17; i++) {
      const a = (i + random()) * TAU / 17;
      patch(x + Math.cos(a) * (rx + .92), z + Math.sin(a) * (rz + .96), .78);
    }
  }
  return { tufts, flowers };
}

function meadowGeometry(random, flower) {
  const positions = [], colors = [], indices = [];
  const color = new THREE.Color();
  function vertex(x, y, z, ink) {
    positions.push(x, y, z);
    color.setHex(ink).toArray(colors, colors.length);
  }
  // Tapered blades lean outwards along a bent spine. Dark bases anchor
  // the individual shoots even at noon when their shadows are shortest.
  for (let i = 0; i < (flower ? 1 : 7); i++) {
    const a = i * 2.4, x = Math.cos(a), z = Math.sin(a);
    const h = flower ? .23 : .095 + random() * .17;
    const r = flower ? .015 : .06 + random() * .15;
    const w = flower ? .009 : .014 + .017 * random();
    const start = positions.length / 3;
    for (const sign of [-1, 1]) vertex(-z * w * sign, 0, x * w * sign, 0x35613d);
    for (const sign of [-1, 1]) {
      vertex(x * r * .28 - z * w * sign * .63, h * .71, z * r * .28 + x * w * sign * .63, 0x6eaa48);
    }
    vertex(x * r, h, z * r, i % 2 ? 0xb5d957 : 0x96c657);
    for (const n of [0, 1, 2, 2, 1, 3, 2, 3, 4]) indices.push(start + n);
  }
  if (flower) {
    for (let i = 0; i < 6; i++) {
      const a = TAU * i / 6, x = Math.cos(a), z = Math.sin(a);
      const start = positions.length / 3;
      vertex(.015, .232, 0, 0xffad23);
      for (const sign of [-1, 1]) {
        vertex(.015 + x * .025 - sign * z * .016, .225, z * .025 + sign * x * .016, 0xffdc72);
      }
      for (const sign of [-1, 1]) {
        vertex(.015 + x * .075 - sign * z * .022, .24 + .018 * z, z * .075 + sign * x * .022, 0xfffcec);
      }
      vertex(.015 + x * .086, .249 + .018 * z, z * .086, 0xfff8ec);
      for (const n of [0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]) indices.push(start + n);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

export function addMeadow(scene, material, random, updates) {
  const { tufts, flowers } = meadowSites(random);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (const sites of [tufts, flowers]) {
    const flower = sites === flowers;
    const palette = flower ? [0xfffdf5, 0xffdf7b, 0xffeff4] : [0xc3e5d0, 0xfff7b5, 0x96d7b0];
    const mesh = new THREE.InstancedMesh(meadowGeometry(random, flower), material, sites.length);
    mesh.receiveShadow = true;
    sites.forEach(([x, z, scale], index) => {
      dummy.position.set(x, .002, z);
      dummy.rotation.y = random() * TAU;
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      mesh.setColorAt(index, tint.setHex(palette[index % 3]));
    });
    updates.push(bindPlantWind(mesh, "meadow"));
    scene.add(mesh);
  }

  // Older petals collect in small pockets just downwind of the canopy.
  // These remain on the ground even with motion disabled.
  for (const pink of [true, false]) {
    const sites = [];
    for (const [x, z, name, scale] of GROVE) {
      if (name !== (pink ? "blossom" : "elm")) continue;
      for (let i = 0; i < (pink ? 18 : 8); i++) {
        const a = random() * TAU, r = .85 + random() * scale * 3;
        const px = x + Math.cos(a) * r + .44, pz = z + Math.sin(a) * r + .14;
        for (let j = 0; j < 5; j++) {
          const tx = px + random() * .87 - .435, tz = pz + random() * .55 - .275;
          if (onLawn(tx, tz)) sites.push([tx, tz]);
        }
      }
    }
    const palette = pink ? [0xffb6c6, 0xffd7de, 0xf791aa] : [0xb0b94a, 0xd7b246, 0x89ab47];
    const mesh = new THREE.InstancedMesh(fallenGeometry(pink),
      new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), sites.length);
    mesh.receiveShadow = true;
    sites.forEach(([x, z], i) => {
      dummy.position.set(x, .016 + random() * .005, z);
      dummy.rotation.y = random() * TAU;
      dummy.scale.setScalar(.68 + random() * .52);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, tint.setHex(palette[i % 3]));
    });
    scene.add(mesh);
  }
}
