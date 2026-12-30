import { test, after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { Group, InstancedMesh, Matrix4 } from "three";

const vite = await createServer({
  root: fileURLToPath(new URL("..", import.meta.url)),
  configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true }, logLevel: "error",
});
after(() => vite.close());
const { buildTerrain, UNIT } = await vite.ssrLoadModule("/src/components/island/islandTerrain.ts");

const tiles = ["forest", "rock", "moss", "village", "waterfall", "water", "river", "forest"]
  .map((kind, index) => ({
    kind, x: index, z: 1, height: 0.5, elevation: index === 0 ? 0.8 : 0.15,
    delay: index * 0.05, unlockOrder: [1, 4, 3, 5, 6, 7, 8, 2][index],
  }));

function mount(unlocked) {
  const terrain = buildTerrain(tiles, unlocked);
  const meshes = {};
  for (const batch of terrain.layers) {
    batch.mesh = new InstancedMesh(undefined, undefined, batch.parts.length);
    meshes[batch.layer] = batch.mesh;
  }
  return { ...terrain, meshes };
}

function transform(mesh, index) {
  const matrix = new Matrix4();
  mesh.getMatrixAt(index, matrix);
  return matrix;
}

function close(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} vs ${expected}`);
}

test("island batches retain unlock order, tile hit IDs and per-tree wind", () => {
  const { cells, layers, meshes, update } = mount(2);
  assert.deepEqual(cells.map(c => c.index), [0, 7]);
  assert.ok(layers.every(layer => layer.parts.map(part => part.cell.index).join() === "0,7"));
  assert.equal(update(0, 0, false, -1), true);
  assert.equal(update(4, 1 / 60, false, -1), false);
  const side = transform(meshes.tileSide, 0);
  close(side.elements[5], 0.5);
  close(side.elements[13], 0.8 - 0.25 + Math.sin(4 * 1.2 + 0.7) * 0.08);
  close(transform(meshes.treeTrunk, 1).elements[12], 7 * UNIT);
  const branch = transform(meshes.treeCrown1, 1);
  update(5, 1 / 60, false, -1);
  assert.ok(!branch.equals(transform(meshes.treeCrown1, 1)));
  assert.equal(update(5, 1 / 60, false, 7), true);
  assert.ok(cells[1].hover > 0 && cells[1].hover < 0.25);
  assert.equal(cells[0].hover, 0);
});

test("only tiles with identical shading share a tinted draw", () => {
  const { layers } = mount(8);
  const parts = name => layers.find(batch => batch.layer === name).parts;
  assert.deepEqual(parts("landTop").map(part => [part.cell.index, part.tint]),
    [[0, "forestTop"], [1, "rockTop"], [2, "mossTop"], [3, "villageTop"], [7, "forestTop"]]);
  assert.deepEqual(parts("waterTop").map(part => part.cell.index), [5]);
  assert.deepEqual(parts("riverTop").map(part => part.cell.index), [4, 6]);
  assert.deepEqual(parts("fern").map(part => part.tint), ["fern2", "fern1", "fern2", "fern1", "fern2"]);
});

test("reduced motion settles fully, retains exact pick height and skips redundant uploads", () => {
  const { cells, layers, meshes, update } = mount(8);
  const water = cells.find(cell => cell.tile.kind === "river");
  water.decoration = new Group();
  update(2, 0.05, false, -1);
  assert.equal(update(2.1, 0.05, true, water.index), false);
  close(transform(meshes.treeCrown1, 0).elements[1], 0);
  close(transform(meshes.landTop, 0).elements[13], 0.82);
  close(transform(meshes.riverTop, 1).elements[13], 0.42);
  assert.deepEqual(water.decoration.matrix, water.transform);
  const versions = layers.map(batch => batch.mesh.instanceMatrix.version);
  update(7, 0.05, true, water.index);
  assert.deepEqual(layers.map(batch => batch.mesh.instanceMatrix.version), versions);
  update(9, 0.05, true, -1);
  close(transform(meshes.riverTop, 1).elements[13], 0.17);
});
