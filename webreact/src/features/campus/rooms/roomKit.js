import * as THREE from "three";
import { interleaveAttributes } from "three/addons/utils/BufferGeometryUtils.js";
import { blade, cushionGeometry, finishSurfaces, joineryBox, shapeEdges, surfaceSample } from "./joinery.js";

export const tau = Math.PI * 2;
export const brass = "#b5894c";
export const gold = "#e3c080";
export const walnut = "#4d3129";
export const wood = "#89563b";
export const oak = "#b88658";
export const ink = "#1f3339";
export const ivory = "#efe3c6";
export const teal = "#255650";
export const binding = ["#773f37", "#334b5b", "#b1824d", "#345950", "#53363c", "#c9b58e"];

export function group(parent, x = 0, y = 0, z = 0, yaw = 0) {
  const node = new THREE.Group();
  node.position.set(x, y, z);
  node.rotation.y = yaw;
  parent.add(node);
  return node;
}

// Keep one set of primitive buffers and shaders per renderer. Only instance
// data, lights, paintings and animated state belong to a particular room.
export function roomResources() {
  // Closed solids have no visible interior. Keep both shadow faces, and
  // retain double-sided colour on the open ends of the half-circle arches.
  const map = surfaceSample();
  const solid = new THREE.MeshStandardMaterial({
    map, shadowSide: THREE.DoubleSide, roughness: .76, metalness: .045,
  });
  solid.onBeforeCompile = shader => finishSurfaces(shader, brass, gold);
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = shapeEdges;
  const open = new THREE.MeshStandardMaterial({
    side: THREE.DoubleSide, roughness: .58, metalness: .04,
  });
  const lit = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const geometries = {
    box: joineryBox(),
    post: new THREE.CylinderGeometry(1, 1, 1, 36),
    taper: new THREE.CylinderGeometry(.68, 1, 1, 32),
    cone: new THREE.ConeGeometry(1, 1, 32),
    sphere: new THREE.SphereGeometry(1, 20, 12),
    blade: blade(),
    leaf: new THREE.IcosahedronGeometry(1, 1),
    gem: new THREE.OctahedronGeometry(1),
    ring: new THREE.TorusGeometry(1, .029, 8, 72),
    arc: new THREE.TorusGeometry(1, .062, 10, 64, Math.PI),
  };
  // For the fixed primitives the GPU always fetches the same vertex data
  // together. Interleave it once. Animated matrices keep their own stream.
  for (const geometry of Object.values(geometries)) packAttributes(geometry);
  // All unbent planes share a single four-vertex receiver. Point sprites,
  // contact shadows and the two pendant halos use the same radial mask.
  const plane = new THREE.PlaneGeometry();
  packAttributes(plane);
  const radial = lightMask();
  const shared = new Set([map, plane, radial, solid, depth, open, lit, ...Object.values(geometries)]);
  return { solid, depth, open, lit, geometries, plane, radial, shared };
}

function packAttributes(geometry) {
  const fields = Object.keys(geometry.attributes);
  const packed = interleaveAttributes(Object.values(geometry.attributes));
  fields.forEach((name, index) => geometry.setAttribute(name, packed[index]));
}

export function roomKit(root, resources = roomResources()) {
  const { solid, depth, open, lit, geometries } = resources;
  const parts = [];
  const movement = [];
  const moving = new Set([root]);
  let seed = 42341;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function piece(parent, shape, color, x, y, z, a, b, c, glow) {
    const node = group(parent, x, y, z);
    node.scale.set(a, b, c);
    parts.push({ node, geometry: geometries[shape], color, material: glow ? lit : shape === "arc" || shape === "blade" ? open : solid });
    return node;
  }
  // Only the library and the bedroom need cloth. Bake the sofa and bed
  // cushions into one batch there, and release it with the room.
  let cloth;
  function cushion(parent, color, x, y, z, a, b, c) {
    if (!cloth) {
      const geometry = cushionGeometry();
      cloth = { geometry, material: new THREE.MeshStandardMaterial({ roughness: .94 }) };
    }
    const node = group(parent, x, y, z);
    node.scale.set(a, b, c);
    parts.push({ ...cloth, node, color });
    return node;
  }
  const { box, post, ball, ring, rod } = solidShapes(piece);
  // A shared update (e.g. an articulated arm) may move several pivots.
  // Never bake their relative rotations into the parent instance batch.
  function animate(node, update, ...pivots) {
    movement.push(time => update(node, time));
    moving.add(node);
    for (const pivot of pivots) moving.add(pivot);
    return node;
  }
  function assemble(bindPrints) {
    // The atlas and the instance batches both need the same snapshot of
    // the construction tree. Walk its transforms just once before pruning.
    root.updateMatrixWorld(true);
    bindPrints?.();
    const batches = new Map();
    const dynamic = [];
    const color = new THREE.Color();
    const inverse = new THREE.Matrix4();
    const scratch = new THREE.Matrix4();
    const relative = new THREE.Matrix4();

    for (const part of parts) {
      let parent = part.node;
      while (!moving.has(parent)) parent = parent.parent;
      const key = part.geometry.id + "/" + part.material.id;
      if (!batches.has(key)) batches.set(key, new Map());
      const byParent = batches.get(key);
      if (!byParent.has(parent)) byParent.set(parent, []);
      byParent.get(parent).push(part);
    }

    function createBatch(parent, { geometry, material }, count) {
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.castShadow = mesh.receiveShadow = material !== lit;
      if (geometry === geometries.box && mesh.castShadow) mesh.customDepthMaterial = depth;
      parent.add(mesh);
      return mesh;
    }

    for (const byParent of batches.values()) {
      // Large rigid groups (such as the star field) only need one uniform
      // change. Combine small moving groups when they repeat, e.g. pennants,
      // clockwork and hanging plants. Their colours never need re-uploading.
      const small = new Set();
      for (const [parent, items] of byParent) {
        if (parent !== root && items.length <= 64) small.add(parent);
      }
      const groups = [];
      let count = 0;
      for (const [parent, items] of byParent) {
        inverse.copy(parent.matrixWorld).invert();
        if (small.size >= 2 && small.has(parent)) {
          const parts = items.map(part => ({
            local: new THREE.Matrix4().multiplyMatrices(inverse, part.node.matrixWorld),
            color: new THREE.Color(part.color),
          }));
          groups.push({ parent, parts, first: -1 });
          count += parts.length;
          continue;
        }
        if (parent === root && items[0].geometry === geometries.box) {
          items.sort((a, b) => a.node.renderOrder - b.node.renderOrder);
        }
        const mesh = createBatch(parent, items[0], items.length);
        items.forEach(({ node, color: hex }, i) => {
          mesh.setMatrixAt(i, scratch.multiplyMatrices(inverse, node.matrixWorld));
          mesh.setColorAt(i, color.set(hex));
        });
      }
      if (count) {
        const mesh = createBatch(root, byParent.get(groups[0].parent)[0], count);
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        dynamic.push({ mesh, groups });
      }
    }
    parts.length = 0;

    // Remove the empty construction hierarchy after baking local matrices.
    // A moving group must keep updating its whole subtree, including props
    // that are positioned relative to other animated groups.
    function finish(node, movingParent = false) {
      // Interleave the print sheet, cloth, lenses and page surfaces after
      // shaping. Particle streams and dynamic instance matrices stay separate.
      if (node.isMesh && !node.geometry.attributes.position.isInterleavedBufferAttribute) {
        packAttributes(node.geometry);
      }
      const active = movingParent || (node !== root && moving.has(node));
      for (let i = node.children.length - 1; i >= 0; i--) finish(node.children[i], active);
      if (node.isGroup && !node.children.length && !moving.has(node)) node.removeFromParent();
      else if (!active && node !== root) node.matrixAutoUpdate = false;
    }
    finish(root);
    function visible(node) {
      while (node !== root) {
        if (!node.visible) return false;
        node = node.parent;
      }
      return true;
    }
    function syncBatches() {
      if (!dynamic.length) return;
      root.updateMatrixWorld();
      inverse.copy(root.matrixWorld).invert();
      for (const { mesh, groups } of dynamic) {
        let count = 0;
        for (const group of groups) {
          if (!visible(group.parent)) { group.first = -1; continue; }
          relative.multiplyMatrices(inverse, group.parent.matrixWorld);
          const recolor = group.first !== count;
          group.first = count;
          for (const part of group.parts) {
            mesh.setMatrixAt(count, scratch.multiplyMatrices(relative, part.local));
            if (recolor) mesh.setColorAt(count, part.color);
            count++;
          }
          if (recolor) mesh.instanceColor.needsUpdate = true;
        }
        mesh.count = count;
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
    syncBatches();
    return time => {
      for (const update of movement) update(time);
      syncBatches();
    };
  }
  return { random, box, post, ball, ring, rod, cushion, animate, assemble, plane: resources.plane, radial: resources.radial };
}

// The outdoor masonry baker consumes the same dimensions as the instanced room kit.
export function solidShapes(piece) {
  const box = (p, color, x, y, z, width, height, depth, light) =>
    piece(p, "box", color, x, y, z, width, height, depth, light);
  const post = (p, color, x, y, z, radius, height, shape = "post", light) =>
    piece(p, shape, color, x, y, z, radius, height, radius, light);
  const ball = (p, color, x, y, z, a, b = a, c = a, shape = "sphere", light) =>
    piece(p, shape, color, x, y, z, a, b, c, light);
  const ring = (p, color, x, y, z, radius, shape = "ring", light) =>
    piece(p, shape, color, x, y, z, radius, radius, radius, light);
  function rod(p, color, from, to, r = .025, light) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
    const mid = a.clone().lerp(b, .5);
    const part = post(p, color, mid.x, mid.y, mid.z, r, a.distanceTo(b), "post", light);
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.sub(a).normalize());
    return part;
  }
  return { box, post, ball, ring, rod };
}

function lightMask() {
  const side = 48;
  const data = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const x = (i % side + .5) / side * 2 - 1;
    const y = (Math.floor(i / side) + .5) / side * 2 - 1;
    data.set([255, 255, 255, Math.round(255 * Math.max(0, 1 - x * x - y * y) ** 2)], i * 4);
  }
  const map = new THREE.DataTexture(data, side, side);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function softLight({ plane, radial }, color, size, strength, additive = false) {
  const material = new THREE.MeshBasicMaterial({ color, map: radial, transparent: true, opacity: strength, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  const mesh = new THREE.Mesh(plane, material);
  mesh.scale.set(size, size, 1);
  return mesh;
}
