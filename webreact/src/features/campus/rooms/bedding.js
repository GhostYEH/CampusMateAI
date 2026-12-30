import * as THREE from "three";
import { brass, group, ivory, walnut, wood } from "./roomKit.js";

function pillow(x, z, twist, color) {
  // A shallow seam runs around the shared perimeter of the two fabric
  // panels. Tuck the corners in instead of stretching a sphere over them.
  const geometry = new THREE.SphereGeometry(1, 48, 24);
  const pos = geometry.attributes.position;
  const rounded = v => Math.sign(v) * Math.pow(Math.abs(v), .526);
  for (let i = 0; i < pos.count; i++) {
    const u = rounded(pos.getX(i)), v = rounded(pos.getY(i)), w = rounded(pos.getZ(i));
    const pinch = Math.pow(Math.abs(u), 5) * Math.pow(Math.abs(v), 3);
    const tension = Math.sin(22 * u + 2 * v) * Math.pow(Math.abs(v), 5);
    pos.setXYZ(i, u * .492, v * .357, w * (.204 - .039 * pinch) + .026 * tension);
  }
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: .94 }));
  mesh.position.set(x, 1.173, z);
  mesh.rotation.set(-.614, twist, -.066 + twist);
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

function blanket() {
  // The cloth crosses the mattress and curves over three sides. Its
  // contrasting hem follows the surface rather than floating above it.
  const geometry = new THREE.PlaneGeometry(1, 1, 80, 56);
  const { position, uv } = geometry.attributes;
  const colors = new Float32Array(position.count * 3);
  const wool = new THREE.Color("#49665e");
  const stripe = new THREE.Color("#ae936c"), thread = new THREE.Color("#ded6bc");
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i) * 2 - 1;
    const v = 1 - uv.getY(i);
    const edge = Math.max(0, (Math.abs(u) - .825) * 5.71);
    const foot = Math.max(0, (v - .715) * 3.509);
    const drape = Math.min(1, Math.hypot(edge, foot));
    const fold = Math.sin(23 * u - v * 4) * .023 + Math.cos(9 * u + v * 7) * .029;
    const x = 1.398 * u + Math.sign(u) * (.093 * Math.sin(edge * Math.PI) + fold * edge);
    const y = .934 + fold * (1.11 - drape) - .494 * drape ** 1.22 + .026 * Math.sin(51 * u) * foot;
    const z = -.448 + 1.923 * v + Math.sin(6 * u) * .036 + .09 * Math.sin(foot * Math.PI) - .254 * foot;
    position.setXYZ(i, x, y, z);
    const band = Math.round(v * 56);
    const tint = [3, 8, 45, 49].includes(band) ? stripe : [5, 6, 47].includes(band) ? thread : wool;
    const fiber = .987 + .029 * Math.cos(73 * u);
    colors.set([tint.r * fiber, tint.g * fiber, tint.b * fiber], 3 * i);
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    vertexColors: true, side: THREE.DoubleSide, roughness: .92,
  }));
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

export function bed(p, { box, post, ball }) {
  const base = group(p, -.396, 0, .164, .037);
  box(base, walnut, 0, .373, .061, 2.646, .252, 2.133);
  box(base, ivory, 0, .665, .063, 2.456, .353, 2.054);
  box(base, "#bba686", 0, .786, .05, 2.467, .031, 2.097);
  for (const s of [-1, 1]) {
    for (const end of [-.953, 1.062]) post(base, walnut, s * 1.196, .203, end, .093, .413);
    post(base, wood, s * 1.277, 1.108, -.994, .069, 1.761);
    ball(base, brass, s * 1.277, 2.022, -.994, .099);
  }
  for (const y of [.579, 1.744, 1.897]) box(base, wood, 0, y, -.988, 2.668, .094, .143);
  for (let i = -7; i <= 7; i++) box(base, walnut, i * .163, 1.159, -.991, .076, 1.129, .068);
  base.add(pillow(-.529, -.629, .104, "#e2d3b9"), pillow(.521, -.638, -.048, "#d2bfa5"), blanket());
  return base;
}
