import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { canStand, LAKES, ROADS } from "../src/features/campus/academyMap.js";
import { addMeadow } from "../src/features/campus/gardenFloor.js";
import { addKoi, floatLotuses, koiPosition } from "../src/features/campus/gardenPond.js";

test("meadow plants and fallen petals stay off roads, entrances and ponds", () => {
  const scene = new THREE.Scene();
  const updates = [];
  let seed = 1314;
  const random = () => {
    seed = Math.imul(seed, 1664525) + 1013904223 | 0;
    return (seed >>> 0) / 4294967296;
  };
  addMeadow(scene, new THREE.MeshLambertMaterial(), random, updates);
  const point = new THREE.Vector2();
  const matrix = new THREE.Matrix4();
  const roads = ROADS.flatMap((road, index) => road.slice(1).map((end, i) => ({
    line: new THREE.Line3(new THREE.Vector3(...road[i], 0), new THREE.Vector3(...end, 0)),
    radius: index ? 1.65 : 2.32,
  })));
  const p = new THREE.Vector3(), closest = new THREE.Vector3();
  for (const mesh of scene.children) {
    assert.ok(mesh.isInstancedMesh && mesh.count > 0);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      const x = matrix.elements[12], z = matrix.elements[14];
      assert.ok(canStand([x, z]));
      p.set(x, z, 0);
      for (const { line, radius } of roads) {
        assert.ok(line.closestPointToPoint(p, true, closest).distanceTo(p) > radius);
      }
      for (const [cx, cz, rx, rz] of LAKES) {
        assert.ok(point.set((x - cx) / rx, (z - cz) / rz).length() > 1);
      }
    }
  }
  assert.equal(scene.children.length, 4);
  for (const update of updates) update(2);
  assert.ok(scene.children[0].geometry.attributes.breeze.array.every(Number.isFinite));
});

test("koi turn along their paths below the water and leave ripples at the point of surfacing", () => {
  const scene = new THREE.Scene();
  const lakes = LAKES.map(() => ({ material: { uniforms: { uRise: { value: new THREE.Vector3() } } } }));
  const update = addKoi(scene, { value: 0 }, lakes);
  const [mesh] = scene.children;
  const transform = new THREE.Matrix4(), axis = new THREE.Vector3(), p = new THREE.Vector3();
  const next = new THREE.Vector3();
  for (let t = 0; t < 90; t += .25) {
    update(t);
    for (let i = 0; i < mesh.count; i++) {
      const lake = LAKES[Math.floor(i / 3)];
      const [x, z, rx, rz] = lake;
      mesh.getMatrixAt(i, transform);
      p.setFromMatrixPosition(transform);
      assert.ok(Math.hypot((p.x - x) / rx, (p.z - z) / rz) < .7);
      const vertices = mesh.geometry.attributes.position;
      for (let j = 0; j < vertices.count; j++) {
        assert.ok(next.fromBufferAttribute(vertices, j).applyMatrix4(transform).y < .022);
      }
      axis.setFromMatrixColumn(transform, 0).normalize();
      koiPosition(next, lake, i % 3, t + .08).sub(p).normalize();
      assert.ok(axis.dot(next) > .96);
    }
  }
  update(0);
  const rise = lakes[0].material.uniforms.uRise.value;
  const origin = rise.clone();
  update(1);
  assert.ok(Math.hypot(origin.x - rise.x, origin.y - rise.y) < 1e-5);
  assert.equal(rise.z, 1);
  assert.notEqual(rise.z, lakes[1].material.uniforms.uRise.value.z);
});

test("lotus bobbing is bounded above the water and repeated draws never accumulate drift", () => {
  const pads = new THREE.InstancedMesh(new THREE.BufferGeometry(), undefined, 1);
  const matrix = new THREE.Matrix4().makeTranslation(6, .027, 8);
  pads.setMatrixAt(0, matrix);
  const update = floatLotuses(pads);
  for (let t = 0; t < 30; t += .1) {
    update(t);
    pads.getMatrixAt(0, matrix);
    assert.ok(matrix.elements[13] > .022);
    assert.ok(Math.hypot(matrix.elements[12] - 6, matrix.elements[14] - 8) < .04);
  }
  update(2);
  const before = pads.instanceMatrix.array.slice();
  update(16);
  update(2);
  assert.deepEqual(pads.instanceMatrix.array, before);
});
