import test from "node:test";
import assert from "node:assert/strict";
import { Color, DynamicDrawUsage, Group, Matrix4 } from "three";
import { group, roomKit, roomResources } from "../src/features/campus/rooms/roomKit.js";
import { fetchGlbBuffer, preloadModels } from "../src/features/campus/modelBuffers.js";

test("repeated animated props share one draw and preserve local transforms and colours after hiding", () => {
  const root = new Group();
  root.position.x = 100;
  const kit = roomKit(root);
  const canopy = group(root, 10, 0, 0);
  const colors = [0xff0000, 0x00ff00, 0x0000ff, 0xffff00];
  const nodes = colors.map((color, index) => {
    const node = group(index < 2 ? canopy : root, index, 0, 0);
    kit.box(node, color, 1, 0, 0, 1, 2, 3);
    return kit.animate(node, (part, time) => { part.position.y = time + index; });
  });
  const update = kit.assemble();
  const [mesh] = root.children.filter(child => child.isInstancedMesh);
  assert.equal(mesh.instanceMatrix.usage, DynamicDrawUsage);
  assert.equal(mesh.count, 4);
  const result = new Matrix4();
  const tint = new Color();
  function check(time, expected) {
    update(time);
    assert.equal(mesh.count, expected.length);
    for (const [i, index] of expected.entries()) {
      mesh.getMatrixAt(i, result);
      const x = index + 1 + (index < 2 ? 10 : 0);
      assert.deepEqual(result, new Matrix4().makeScale(1, 2, 3).setPosition(x, time + index, 0));
      mesh.getColorAt(i, tint);
      assert.equal(tint.getHex(), colors[index]);
    }
  }
  const originalVersion = mesh.instanceColor.version;
  check(1, [0, 1, 2, 3]);
  assert.equal(mesh.instanceColor.version, originalVersion);
  canopy.visible = false;
  check(2, [2, 3]);
  nodes[2].visible = false;
  check(3, [3]);
  canopy.visible = true;
  check(4, [0, 1, 3]);
  nodes[2].visible = true;
  check(5, [0, 1, 2, 3]);
});

test("a visit reuses primitive resources, never reuses a room's per-instance state", () => {
  const shared = roomResources();
  const draw = resources => {
    const root = new Group();
    const kit = roomKit(root, resources);
    for (let i = 0; i < 70; i++) kit.box(group(root, i), "#123456", 0, 1, 2, 1, 1, 1);
    kit.assemble();
    assert.equal(root.children.length, 1);
    const [mesh] = root.children;
    assert.equal(mesh.matrixAutoUpdate, false);
    assert.equal(mesh.count, 70);
    assert.ok(mesh.castShadow && mesh.receiveShadow);
    return mesh;
  };
  const first = draw(shared);
  const second = draw(shared);
  assert.equal(first.geometry, second.geometry);
  assert.equal(first.material, second.material);
  assert.notEqual(first.instanceMatrix, second.instanceMatrix);
  assert.notEqual(first.geometry, draw(roomResources()).geometry);
});

test("model prefetched for travel is shared, and a failed transfer can be retried", async t => {
  const calls = [];
  const body = new Uint8Array([1, 2, 3]);
  t.mock.method(globalThis, "fetch", async path => {
    calls.push(path);
    return calls.length === 1 ? new Response(null, { status: 503 }) : new Response(body);
  });
  preloadModels(["student"]);
  await assert.rejects(fetchGlbBuffer("student"), /503/);
  preloadModels(["student", "bag"]);
  const one = fetchGlbBuffer("student");
  assert.equal(one, fetchGlbBuffer("student"));
  assert.deepEqual(new Uint8Array(await one), body);
  await fetchGlbBuffer("bag");
  assert.deepEqual(calls, ["/assets/campus/student.glb", "/assets/campus/student.glb", "/assets/campus/bag.glb"]);
});
