import { test } from "node:test";
import assert from "node:assert/strict";
import { Group, Vector3 } from "three";
import { ROOMS } from "../src/features/campus/rooms/rooms.js";
import { buildInterior } from "../src/features/campus/rooms/architecture.js";
import { addStations } from "../src/features/campus/rooms/exhibits.js";
import { furniture } from "../src/features/campus/rooms/furniture.js";
import { roomKit } from "../src/features/campus/rooms/roomKit.js";

// The renderer isn't needed for geometry tests. Only the hand-painted
// lettering needs a 2D canvas. Browser tests exercise the real textures.
function stubDrawingSurface(t) {
  const previous = globalThis.document;
  t.after(() => {
    if (previous === undefined) delete globalThis.document;
    else globalThis.document = previous;
  });
  const brush = {
    fillText() {}, stroke() {}, closePath() {}, beginPath() {}, arc() {}, lineTo() {}, moveTo() {},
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
    const kit = roomKit(root);
    const furnishings = furniture(kit);
    const setLight = buildInterior(root, kit, furnishings, room);
    const stations = addStations(root, kit, furnishings, room);
    const animate = kit.assemble();
    assert.equal(stations.length, room.stations.length);
    assert.ok(stations.every(([x, y, z]) => new Vector3(x, y, z).length() < 10 && y > 0));
    assert.ok(stations[0][0] < stations[1][0] && stations[1][0] < stations[2][0]);
    setLight("day");
    animate(0);
    const initial = meshes(root);
    const transforms = initial.map(m => m.matrixWorld.clone());
    // A static batch keeps a shelf of books and dozens of leaves from
    // turning into individual draw calls.
    assert.ok(initial.some(m => m.isInstancedMesh && m.count > 10));
    for (const [i, phase] of ["dusk", "night", "dawn", "day"].entries()) {
      setLight(phase);
      animate(1.13 + i * 3.78);
      const next = meshes(root);
      assert.equal(next.length, initial.length);
      assert.ok(next.every((m, j) => m === initial[j]));
      assert.ok(next.some((m, j) => !m.matrixWorld.equals(transforms[j])));
    }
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
