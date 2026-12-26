import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readHeyu, sampleMotion } from "../src/features/campus/heyuRig.js";
import { heyuAnimator } from "../src/features/campus/heyuView.js";

const asset = name => readFileSync(new URL("../public/assets/campus/heyu/" + name, import.meta.url));
const { FileReferences: refs } = JSON.parse(asset("Heyu.model3.json"));
const motions = Object.fromEntries(Object.entries(refs.Motions).map(([name, [entry]]) =>
  [name, JSON.parse(asset(entry.File))]));

function model() {
  const bytes = asset(refs.Moc);
  return readHeyu(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
}

test("Heyu's texture, draw indices and parameter bindings match the original model", () => {
  const rig = model();
  const png = asset(refs.Textures[0]);
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [2048, 2048]);
  assert.equal(rig.positions.length, rig.uvs.length);
  assert.ok(rig.uvs.every(v => v >= 0 && v <= 1));
  assert.ok(Math.max(...rig.indices) < rig.positions.length / 2);
  const { Parameters } = JSON.parse(asset(refs.DisplayInfo));
  assert.equal(Parameters.length, 15);
  assert.deepEqual(Parameters.map(p => p.Id), Object.keys(rig.defaults));
  const rest = rig.positions.slice();
  for (const { Id } of Parameters) {
    rig.pose({ [Id]: rig.defaults[Id] === 1 ? 0 : 1 });
    assert.ok(rig.positions.every(Number.isFinite));
    assert.notDeepEqual(rig.positions, rest, Id);
  }
  const open = rig.colors.slice();
  rig.pose({ ParamEyeLOpen: 0 });
  assert.ok(rig.colors.some((v, i) => v === 0 && open[i] === 1));
  assert.ok(rig.colors.some((v, i) => v === 1 && open[i] === 0));
  rig.pose({});
  assert.deepEqual(rig.colors, open);
  assert.deepEqual(rig.positions, rest);
});

test("all five authored motions use supported curves and loops are seamless", () => {
  const rig = model();
  assert.deepEqual(Object.keys(motions).sort(), ["Fly", "Greet", "Idle", "Listen", "Nod"]);
  for (const motion of Object.values(motions)) {
    const { Duration, Loop, AreBeziersRestricted } = motion.Meta;
    assert.equal(AreBeziersRestricted, true);
    for (const { Id, Segments } of motion.Curves) {
      assert.ok(Object.hasOwn(rig.defaults, Id));
      assert.equal(Segments.at(-2), Duration);
      if (Loop) assert.equal(Segments[1], Segments.at(-1));
    }
    for (let i = 0; i <= 30; i++) {
      const values = {};
      sampleMotion(motion, Duration * i / 30, values);
      rig.pose(values);
      assert.ok(rig.positions.every(Number.isFinite));
    }
  }
  const wink = {};
  sampleMotion(motions.Greet, .55, wink);
  assert.equal(wink.ParamEyeLOpen, 0);
});

test("Heyu listens, points, flies and settles back to idle without a stuck pose", () => {
  let pose;
  const update = heyuAnimator({ defaults: model().defaults, pose: p => { pose = p; } }, motions);
  function step(activity, frames, focus, left) {
    for (let i = 0; i < frames; i++) update(1 / 30, { activity, focus, left }, .5, -.3);
  }
  step("listen", 12);
  assert.ok(pose.ParamBrowY > .5 && pose.ParamHover > .25);
  step("point", 35, "library", true);
  assert.ok(pose.ParamWingL > .7 && pose.ParamWingR < .1);
  step("point", 35, "lab", false);
  assert.ok(pose.ParamWingR > .7 && pose.ParamWingL < .1);
  step("fly", 15);
  assert.ok(pose.ParamHover > .4 && pose.ParamWingL > .5 && pose.ParamWingR > .5);
  step("idle", 45);
  assert.ok(pose.ParamHover < .01 && pose.ParamWingL < .01 && pose.ParamWingR < .01);
  assert.ok(pose.ParamEyeBallX > 0 && pose.ParamEyeBallY < 0);
});
