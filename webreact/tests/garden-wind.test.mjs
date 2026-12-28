import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { canStand, GROVE } from "../src/features/campus/academyMap.js";
import { bindPennants, bindPlantVisibility, bindPlantWind, createLeafFall, preparePlant, sampleWind } from "../src/features/campus/gardenWind.js";

async function loadModel(name) {
  const bytes = await readFile(new URL(`../public/assets/campus/${name}.glb`, import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "");
  return scene;
}

test("a gust reaches the eastern tree later, along the same world direction regardless of planting yaw", async () => {
  const geometry = (await loadModel("elm")).children[0].geometry;
  const trees = new THREE.InstancedMesh(geometry, undefined, 2);
  trees.setMatrixAt(1, new THREE.Matrix4().makeRotationY(Math.PI / 2).scale(new THREE.Vector3(.7, .7, .7)).setPosition(10, 0, 0));
  const update = bindPlantWind(trees, "elm");
  const { breeze } = geometry.attributes;
  update(1);
  const west = new THREE.Vector2().fromBufferAttribute(breeze, 0);
  assert.ok(west.distanceTo(sampleWind(new THREE.Vector2(), 10, 0, 1)) > .1);
  update(3.6);
  assert.ok(west.distanceTo(new THREE.Vector2(breeze.getY(1), -breeze.getX(1))) < 1e-6);
});

test("cached wind scales follow a change in the visible instance order", () => {
  const matrices = [30, 0].map((x, i) => {
    const scale = i ? .72 : 1.26;
    return new THREE.Matrix4().makeRotationY(.37 + i)
      .scale(new THREE.Vector3(scale, scale, scale)).setPosition(x, 0, -5);
  });
  const trees = new THREE.InstancedMesh(new THREE.BoxGeometry().deleteAttribute("uv"), undefined, 2);
  matrices.forEach((matrix, i) => trees.setMatrixAt(i, matrix));
  const update = bindPlantWind(trees, "elm");
  const cull = bindPlantVisibility(trees, matrices);
  const { breeze } = trees.geometry.attributes;
  update(1);
  const [x, z, u, v] = breeze.array;
  assert.notEqual(x, u);
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 100);
  assert.ok(cull(new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix)));
  update(1);
  assert.deepEqual([...breeze.array], [u, v, x, z]);
});

test("plant culling keeps the shadow batch and waits for the new matrix order to reach the GPU", () => {
  const matrices = [30, -1, -30, 1].map(x => new THREE.Matrix4().makeTranslation(x, 0, -5));
  const trees = new THREE.InstancedMesh(new THREE.BoxGeometry(), undefined, matrices.length);
  matrices.forEach((matrix, index) => trees.setMatrixAt(index, matrix));
  const cull = bindPlantVisibility(trees, matrices);
  const camera = new THREE.PerspectiveCamera(60, 1, .1, 100);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(camera.projectionMatrix);
  const draw = () => {
    trees.onBeforeRender();
    const count = trees.count;
    trees.onAfterRender();
    assert.equal(trees.count, 4, "all trees remain available to cast shadows");
    return count;
  };
  trees.instanceMatrix.onUploadCallback();
  assert.equal(cull(frustum), true);
  assert.equal(draw(), 4, "a reused shadow buffer still has the previous ordering");
  trees.instanceMatrix.onUploadCallback();
  assert.equal(draw(), 2);
  const x = index => trees.instanceMatrix.array[index * 16 + 12];
  assert.deepEqual([0, 1, 2, 3].map(x), [-1, 1, 30, -30]);
  assert.equal(cull(frustum), false, "unchanged visibility avoids another upload");
  assert.equal(draw(), 2);
  camera.position.x = 30;
  camera.updateMatrixWorld();
  frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  assert.equal(cull(frustum), true);
  assert.equal(draw(), 4);
  trees.instanceMatrix.onUploadCallback();
  assert.equal(draw(), 1);
  assert.equal(x(0), 30);
});

test("sprays hinge around the base edge of each asset's four-vertex leaf and tree roots stay fixed", async () => {
  for (const name of ["elm", "blossom", "spruce", "shrub", "meadow", "verge_rose", "far_elm", "far_spruce"]) {
    const geometry = (await loadModel(name)).children[0].geometry;
    preparePlant(geometry, name);
    const { position, uv, windPivot, windHinge } = geometry.attributes;
    const point = (attr, i) => new THREE.Vector3().fromBufferAttribute(attr, i);
    for (let i = 0; i < position.count; i++) {
      if (uv.getX(i) < 0) {
        assert.equal(windHinge.getW(i), 0, name);
        if (position.getY(i) <= .01) assert.equal(windPivot.getW(i), 0, name);
        continue;
      }
      const a = point(position, i), b = point(position, i + 1);
      const base = a.clone().lerp(b, .5);
      const axis = b.sub(a).normalize();
      assert.ok(uv.getY(i) > uv.getY(i + 2), name);
      for (let j = i; j < i + 4; j++) {
        assert.ok(point(windPivot, j).distanceTo(base) < 1e-5, name);
        assert.ok(point(windHinge, j).distanceTo(axis) < 1e-5, name);
        if (j >= i + 2) assert.ok(point(position, j).distanceTo(base) * windHinge.getW(j) <= .05501, name);
      }
      i += 3;
    }
  }
});

test("tower flags ripple above the roof without moving the mast or accumulating drift", async () => {
  for (const [model, height] of [["gate", 14], ["library", 12.04], ["observatory", 11.8]]) {
    const mesh = (await loadModel(model)).getObjectByName("Patina");
    const position = mesh.geometry.attributes.position;
    const rest = position.array.slice();
    const update = bindPennants(mesh, { model });
    update(2);
    const snapshot = position.array.slice();
    update(3);
    let moving = 0;
    for (let i = 0; i < position.count; i++) {
      assert.equal(position.getX(i), rest[3 * i]);
      if (position.getZ(i) === snapshot[3 * i + 2]) continue;
      assert.ok(rest[3 * i + 1] > height && rest[3 * i + 1] < height + 1.2, model);
      moving++;
    }
    assert.equal(moving, 132, model);
    update(2);
    assert.deepEqual(position.array, snapshot);
  }
});

for (const name of ["blossom", "elm"]) {
  test(`${name} fall starts in motion, respects obstacles, settles and pauses`, async () => {
    const scene = new THREE.Scene();
    const geometry = (await loadModel(name)).children[0].geometry;
    preparePlant(geometry, name);
    const group = GROVE.filter(([, , kind]) => kind === name);
    const trees = new THREE.InstancedMesh(geometry, undefined, group.length);
    let seed = 1314;
    const random = () => {
      seed = Math.imul(seed, 1664525) + 1013904223 | 0;
      return (seed >>> 0) / 4294967296;
    };
    group.forEach(([x, z, , s], i) => {
      trees.setMatrixAt(i, new THREE.Matrix4().makeRotationY(random() * Math.PI * 2)
        .scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z));
    });
    const update = createLeafFall(scene, trees, name, random);
    const [batch] = scene.children;
    const { color } = batch.geometry.attributes;
    const matrices = batch.instanceMatrix.array;
    const previous = new THREE.Vector3();
    let descending = 0, landed = 0, fading = 0;
    for (let frame = 0; frame <= 180; frame++) {
      update(frame / 15, false);
      let airborne = 0;
      for (let i = 0; i < batch.count; i++) {
        if (color.getW(i) <= .01) continue;
        const offset = i * 16 + 12;
        const x = matrices[offset], y = matrices[offset + 1], z = matrices[offset + 2];
        assert.ok(canStand([x, z]) && y >= .032);
        if (y > .034) airborne++;
        else if (color.getW(i) < .95) fading++;
        else landed++;
        if (i === 0) {
          if (previous.y > y && y > .034) descending++;
          previous.set(x, y, z);
        }
      }
      assert.ok(airborne >= group.length * (name === "blossom" ? 10 : 3));
    }
    assert.ok(descending && landed && fading);
    const before = matrices.slice();
    update(12, true);
    assert.equal(batch.visible, false);
    assert.deepEqual(matrices, before);
    update(12.1, false);
    assert.equal(batch.visible, true);
    assert.ok(matrices.every(Number.isFinite));
  });
}
