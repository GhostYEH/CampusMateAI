import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { bindPennants, bindPlantWind, createBlossomFall, preparePlant, sampleWind } from "../src/features/campus/gardenWind.js";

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

test("blossom petals descend from the crown and pause when reduced motion is enabled", async () => {
  const scene = new THREE.Scene();
  const geometry = (await loadModel("blossom")).children[0].geometry;
  preparePlant(geometry, "blossom");
  const tree = new THREE.InstancedMesh(geometry, undefined, 1);
  const update = createBlossomFall(scene, tree, () => .01);
  const [petals] = scene.children;
  update(.1, false);
  const startHeight = petals.instanceMatrix.array[13];
  assert.ok(startHeight > 3);
  update(.2, false);
  const currentHeight = petals.instanceMatrix.array[13];
  assert.ok(currentHeight < startHeight);
  update(.3, true);
  assert.equal(petals.visible, false);
  assert.equal(petals.instanceMatrix.array[13], currentHeight);
  update(.4, false);
  assert.equal(petals.visible, true);
  assert.ok(petals.instanceMatrix.array.every(Number.isFinite));
});
