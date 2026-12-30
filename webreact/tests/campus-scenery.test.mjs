import { test } from "node:test";
import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import { ROOMS } from "../src/features/campus/rooms/rooms.js";
import { buildChamber, disposeTree } from "../src/features/campus/rooms/roomScene.js";
import { roomKit, roomResources } from "../src/features/campus/rooms/roomKit.js";

// Mirror the production drawing API. The hardware test separately samples
// the rendered room, including its actual textures and GPU shaders.
function stubDrawingSurface(t) {
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const gradient = { addColorStop() {} };
  const brush = {
    createLinearGradient: () => gradient, createRadialGradient: () => gradient,
    setTransform() {}, transform() {}, save() {}, restore() {}, rotate() {}, translate() {}, scale() {},
    fillText() {}, stroke() {}, closePath() {}, beginPath() {}, arc() {}, lineTo() {}, moveTo() {},
    rect() {}, strokeRect() {}, fillRect() {}, clip() {}, fill() {}, quadraticCurveTo() {}, ellipse() {},
  };
  globalThis.document = {
    createElement(name) {
      assert.equal(name, "canvas");
      return { getContext: () => brush };
    },
  };
}

function meshes(group) {
  group.updateMatrixWorld(true);
  const result = [];
  group.traverse(node => {
    if (!node.isMesh) return;
    assert.ok(node.matrixWorld.elements.every(Number.isFinite));
    if (node.material.vertexColors) assert.ok(node.geometry.hasAttribute("color"), "missing vertex colours black out a complete batch");
    if (node.isInstancedMesh) {
      assert.ok(node.instanceMatrix.array.every(Number.isFinite));
      assert.ok(node.instanceColor.array.every(Number.isFinite));
    }
    result.push(node);
  });
  return result;
}

for (const room of Object.values(ROOMS)) {
  test(`${room.id} assembles three stations, animates them and reuses its geometry across phases`, t => {
    stubDrawingSurface(t);
    const root = new Group();
    const resources = roomResources();
    const { daylight: setLight, stations, animate, interior } = buildChamber(root, resources, room);
    assert.equal(stations.length, room.stations.length);
    assert.ok(stations.every(([x, y, z]) => new Vector3(x, y, z).length() < 10 && y > 0));
    assert.ok(stations[0][0] < stations[1][0] && stations[1][0] < stations[2][0]);
    setLight("day");
    animate(0);
    const initial = meshes(root);
    const maps = new Set(initial.map(m => m.material.map).filter(Boolean));
    // A single print atlas per room must fit the WebGL2 minimum texture
    // size, even for the widest board and the smallest label together.
    for (const map of maps) {
      assert.ok(map.image.width <= 2048 && map.image.height <= 2048, "room texture is too large");
    }
    const triangles = initial.reduce((sum, m) => sum +
      (m.geometry.index?.count ?? m.geometry.attributes.position.count) * (m.isInstancedMesh ? m.count : 1) / 3, 0);
    assert.ok(triangles < 190_000, `${room.id} uses ${triangles} triangles`);
    const transforms = initial.map(m => m.matrixWorld.clone());
    const instances = initial.map(m => m.instanceMatrix?.array.slice());
    // A static batch keeps a shelf of books and dozens of leaves from
    // turning into individual draw calls.
    assert.ok(initial.some(m => m.isInstancedMesh && m.count > 10));
    for (const [i, phase] of ["dusk", "night", "dawn", "day"].entries()) {
      setLight(phase);
      animate(1.13 + i * 3.78);
      const next = meshes(root);
      assert.equal(next.length, initial.length);
      assert.ok(next.every((m, j) => m === initial[j]));
      assert.ok(next.some((m, j) => !m.matrixWorld.equals(transforms[j])) ||
        next.some((m, j) => m.instanceMatrix?.array.some((v, k) => v !== instances[j][k])));
    }
    const disposed = new Set();
    for (const map of maps) map.addEventListener("dispose", () => disposed.add(map));
    disposeTree(interior, resources.shared);
    assert.deepEqual(disposed, new Set([...maps].filter(map => !resources.shared.has(map))));
    assert.equal(root.children.length, 0);
  });
}

test("a moving parent retains its child instances after static batching", () => {
  const group = new Group();
  const kit = roomKit(group);
  const shelf = kit.box(group, "#abcdef", 2, 1, 0, 1, 1, 1);
  kit.box(shelf, "#234567", 1, 0, 0, 1, 1, 1);
  kit.animate(shelf, (node, time) => { node.position.x = 2 + time; });
  const update = kit.assemble();
  const batch = meshes(group).find(m => m.parent === shelf);
  assert.equal(batch.count, 2);
  update(3);
  assert.equal(batch.getWorldPosition(new Vector3()).x, 5);
});
