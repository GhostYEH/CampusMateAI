import * as THREE from "three";

export const tau = Math.PI * 2;
export const brass = "#e9ad51";
export const gold = "#ffd684";
export const walnut = "#683e30";
export const wood = "#aa6740";
export const oak = "#d89655";
export const ink = "#243941";
export const ivory = "#fff1cb";
export const teal = "#216761";
export const binding = ["#c05b40", "#376583", "#e6ac48", "#2e8479", "#8d5364", "#f3d49c"];

export function group(parent, x = 0, y = 0, z = 0, yaw = 0) {
  const node = new THREE.Group();
  node.position.set(x, y, z);
  node.rotation.y = yaw;
  parent.add(node);
  return node;
}

// Build with local coordinates. Batch the stationary pieces under each
// moving ancestor so a bookcase with hundreds of spines costs one draw.
export function roomKit(root) {
  const solid = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const lit = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const geometries = {
    box: new THREE.BoxGeometry(),
    post: new THREE.CylinderGeometry(1, 1, 1, 16),
    taper: new THREE.CylinderGeometry(.68, 1, 1, 12),
    cone: new THREE.ConeGeometry(1, 1, 10),
    sphere: new THREE.SphereGeometry(1, 16, 10),
    leaf: new THREE.DodecahedronGeometry(1),
    gem: new THREE.OctahedronGeometry(1),
    ring: new THREE.TorusGeometry(1, .05, 6, 48),
    arc: new THREE.TorusGeometry(1, .062, 6, 32, Math.PI),
  };
  const parts = [];
  const movement = [];
  const moving = new Set([root]);
  let seed = 42341;
  const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;

  function piece(parent, shape, color, x, y, z, a, b, c, glow) {
    const node = group(parent, x, y, z);
    node.scale.set(a, b, c);
    parts.push({ node, geometry: geometries[shape], color, material: glow ? lit : solid });
    return node;
  }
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
  function animate(node, update) {
    movement.push(time => update(node, time));
    moving.add(node);
    return node;
  }
  function assemble() {
    root.updateMatrixWorld(true);
    const batches = new Map();
    const color = new THREE.Color();
    const inverse = new THREE.Matrix4();
    for (const part of parts) {
      let parent = part.node;
      while (!moving.has(parent)) parent = parent.parent;
      const key = [parent.id, part.geometry.id, part.material.id].join("/");
      if (!batches.has(key)) batches.set(key, { parent, items: [] });
      batches.get(key).items.push(part);
    }
    for (const { parent, items } of batches.values()) {
      inverse.copy(parent.matrixWorld).invert();
      const { geometry, material } = items[0];
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach(({ node, color: hex }, i) => {
        mesh.setMatrixAt(i, new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld));
        mesh.setColorAt(i, color.set(hex));
        if (!moving.has(node)) node.removeFromParent();
      });
      mesh.castShadow = mesh.receiveShadow = material === solid;
      parent.add(mesh);
    }
    parts.length = 0;
    return time => { for (const update of movement) update(time); };
  }
  return { random, box, post, ball, ring, rod, animate, assemble };
}

// Thin painted details on the easels and work surfaces. These surfaces are
// local, deterministic canvas textures, including when the app is offline.
export function painting(parent, x, y, z, width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = Math.round(canvas.width * height / width);
  draw(canvas.getContext("2d"), canvas.width, canvas.height);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(width, height), new THREE.MeshBasicMaterial({ map, transparent: true }));
  plane.position.set(x, y, z);
  parent.add(plane);
  return plane;
}

export function softLight(color, size, strength, additive = false) {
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
  const material = new THREE.MeshBasicMaterial({ color, map, transparent: true, opacity: strength, depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
}
