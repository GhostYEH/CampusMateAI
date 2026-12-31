import test from "node:test";
import assert from "node:assert/strict";
import { createFrameGate, frameStats } from "../src/features/inquiry/camera.js";
import { measureFace, sceneEvidence, profileTurn } from "../src/features/inquiry/focusEvidence.js";
import { observation } from "../src/features/inquiry/reminder.js";

const width = 640, height = 480;
const point = (x, y, visibility = 1) => ({ x, y, visibility });

function eyes({ gap = 12, rightGap = gap, left = 0.05, right = left, extra = {} } = {}) {
  const mesh = [];
  mesh[1] = point(0.5, 0.55);
  function eye(x, size, a, b, upper, lower) {
    mesh[a] = point(x, 0.4);
    mesh[b] = point(x + 0.075, 0.4);
    for (let i = 0; i < 3; i++) {
      const px = x + (i + 1) * 0.02;
      mesh[upper[i]] = point(px, 0.4 - size / (2 * height));
      mesh[lower[i]] = point(px, 0.4 + size / (2 * height));
    }
  }
  eye(0.35, rightGap, 33, 133, [160, 158, 159], [144, 153, 145]);
  eye(0.575, gap, 362, 263, [385, 387, 386], [380, 373, 374]);
  const coeff = { eyeBlinkLeft: left, eyeBlinkRight: right, jawOpen: 0, ...extra };
  return {
    faceLandmarks: [mesh],
    faceBlendshapes: [{ categories: Object.entries(coeff).map(([categoryName, score]) => ({ categoryName, score })) }],
    facialTransformationMatrixes: [{ data: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }],
  };
}

function body() {
  const pose = [];
  pose[0] = point(0.5, 0.46);
  pose[2] = point(0.56, 0.4);
  pose[5] = point(0.44, 0.4);
  pose[7] = point(0.65, 0.45);
  pose[8] = point(0.35, 0.45);
  pose[11] = point(0.7, 0.65);
  pose[12] = point(0.3, 0.65);
  return pose;
}

const detect = options => measureFace(eyes(options), width, height);
const person = { categories: [{ categoryName: "person", score: 0.9 }] };
const empty = { faceLandmarks: [] };
const scene = (faces, poses, detections = [], crop) =>
  sceneEvidence(faces, { landmarks: poses }, { detections }, width, height, crop);

test("eye geometry in pixels must agree with both blendshapes", () => {
  assert.equal(detect().eyes, "open");
  assert.equal(detect({ gap: 6, left: 0.8 }).eyes, "closed");
  for (const bad of [{ gap: 6 }, { left: 0.9 }, { left: 0.8, gap: 4, rightGap: 11 },
    { left: 0.8, right: 0.1, gap: 5 }, { left: 1.5, gap: 5 }]) {
    assert.equal(detect(bad).eyes, "unknown");
  }
  const face = eyes();
  face.facialTransformationMatrixes[0].data[2] = Infinity;
  assert.equal(measureFace(face, width, height), null);
  assert.equal(measureFace(eyes(), 42, 36), null);
});

test("facial motions are observations, not a reason to send a reminder", () => {
  for (const [motion, extra] of [
    ["smile", { mouthSmileLeft: 0.8, mouthSmileRight: 0.73 }],
    ["jaw", { jawOpen: 0.6 }], ["brow", { browDownLeft: 0.8, browDownRight: 0.59 }],
    ["still", { browDownLeft: 0.9 }],
  ]) {
    const face = detect({ extra });
    assert.equal(face.expression, motion);
    assert.equal(observation({ ...face, quality: "visible" }), "front");
  }
});

test("body and object evidence prevent absence alerts on occlusion, multiple people or a recovered face", () => {
  assert.equal(scene(empty, []).quality, "missing");
  assert.equal(scene(empty, [], [person]).quality, "obscured");
  assert.equal(scene(empty, [body()]).quality, "obscured");
  assert.equal(scene(eyes(), [body(), body()]).quality, "multiple");
  assert.equal(scene(eyes(), [body()], [person, person]).quality, "multiple");
  assert.equal(scene({ faceLandmarks: [[], []] }, []).quality, "multiple");
  assert.equal(scene(empty, [body()], [person], { size: 330, result: eyes() }).quality, "visible");
  assert.equal(scene(empty, [body()], [], { size: 330, result: { faceLandmarks: [[], []] } }).quality, "multiple");
  assert.equal(sceneEvidence(empty, {}, {}, width, height).quality, "unknown");
});

test("a strong profile needs consistent projected eyes and nose, landmarks and upright geometry", () => {
  const pose = body();
  pose[0].x += 0.18;
  assert.equal(profileTurn(pose, width, height), false);
  pose[2].x += 0.11;
  pose[5].x += 0.11;
  assert.equal(scene(empty, [pose]).quality, "profile");
  for (const index of [0, 2, 5]) pose[index].y += 0.21;
  assert.equal(profileTurn(pose, width, height), false);
  for (const index of [0, 2, 5]) pose[index].y -= 0.21;
  pose[7].visibility = 0.35;
  assert.equal(profileTurn(pose, width, height), false);
});

test("a visible hand and confident nearby phone must coincide, and raising a hand suppresses a prompt", () => {
  const pose = body();
  const phone = {
    boundingBox: { originX: 80, originY: 320, width: 40, height: 75 },
    categories: [{ categoryName: "cell phone", score: 0.83 }],
  };
  const sample = () => scene(eyes(), [pose], [person, phone]);
  assert.equal(sample().phone, false);
  assert.equal(sample().handVisible, false);
  pose[16] = point(0.8, 0.8);
  assert.equal(sample().handVisible, true);
  assert.equal(sample().phone, false);
  pose[16] = point(0.18, 0.8);
  assert.equal(sample().phone, true);
  assert.equal(observation(sample()), "front");
  assert.equal(observation({ ...sample(), pitch: 28 }), "phone");
  phone.categories[0].score = 0.45;
  assert.equal(sample().phone, false);
  pose[15] = point(0.3, 0.2);
  assert.equal(observation({ ...sample(), pitch: 35, phone: true }), "raised");
  assert.equal(observation(scene(empty, [pose])), "raised");
});

test("a weak landscape phone needs two different hands at the same box", () => {
  const pose = body();
  const box = { originX: 240, originY: 320, width: 160, height: 56 };
  const device = { boundingBox: box, categories: [{ categoryName: "cell phone", score: 0.41 }] };
  const detected = () => scene(eyes(), [pose], [person, device]).phone;
  pose[15] = point(0.41, 0.74);
  pose[19] = point(0.5, 0.71);
  assert.equal(detected(), false);
  pose[20] = point(0.89, 0.7);
  assert.equal(detected(), false);
  pose[20] = point(0.6, 0.71, 0.4);
  assert.equal(detected(), false);
  pose[20] = point(0.6, 0.71);
  assert.equal(detected(), true);
  device.categories[0].score = 0.24;
  assert.equal(detected(), false);
  device.categories[0] = { categoryName: "book", score: 0.99 };
  assert.equal(detected(), false);
});

test("an edge-on phone needs a narrow box with opposing grips and can be disabled independently", () => {
  const pose = body();
  const box = { originX: 240, originY: 320, width: 160, height: 54 };
  const device = { boundingBox: box, categories: [{ categoryName: "cell phone", score: 0.29 }] };
  const detect = (enabled = true) => sceneEvidence(eyes(), { landmarks: [pose] },
    { detections: [person, device] }, width, height, null, enabled);
  pose[19] = point(0.39, 0.72);
  pose[20] = point(0.61, 0.72);
  assert.equal(detect().phone, true);
  assert.equal(detect(false).phone, false);
  assert.equal(detect(false).handVisible, true);
  assert.equal(detect(false).eyes, "open");
  pose[20] = point(0.49, 0.72);
  assert.equal(detect().phone, false);
  pose[20] = point(0.51, 0.72);
  pose[19] = point(0.49, 0.72);
  assert.equal(detect().phone, false);
  pose[19] = point(0.39, 0.72);
  pose[20] = point(0.61, 0.72);
  box.height = 110;
  assert.equal(detect().phone, false);
  Object.assign(box, { originX: 120, width: 400, height: 70 });
  assert.equal(detect().phone, false);
});

test("an eyeglass-sized box or upright writing tool under a deeply bowed head is not phone evidence", () => {
  const pose = body();
  const face = eyes();
  const device = {
    boundingBox: { originX: 285, originY: 120, width: 25, height: 35 },
    categories: [{ categoryName: "cell phone", score: 0.86 }],
  };
  pose[19] = point(0.47, 0.28);
  assert.equal(scene(face, [pose], [device]).phone, false);
  device.boundingBox = { originX: 277, originY: 300, width: 70, height: 125 };
  pose[19] = point(0.47, 0.74);
  assert.equal(scene(face, [pose], [device]).phone, true);
  const matrix = face.facialTransformationMatrixes[0].data;
  matrix[6] = matrix[10] = Math.SQRT1_2;
  const writing = scene(face, [pose], [device]);
  assert.equal(writing.phone, false);
  assert.equal(observation(writing), "down");
});

test("unusable contrast or lighting pauses analysis and same-mean frames can still differ", () => {
  const sample = pixels => frameStats({
    drawImage() {}, clearRect() {},
    getImageData: () => ({ data: pixels.flatMap(value => [value, value, value, 255]) }),
  }, {});
  assert.equal(sample([150, 150]).usable, false);
  assert.equal(sample([5, 55]).usable, false);
  assert.equal(sample([220, 255]).usable, false);
  assert.equal(sample([80, 180]).usable, true);
  assert.notEqual(sample([80, 180]).signature, sample([180, 80]).signature);
});

test("camera and video replay stop timing on a frozen frame and reset between streams", () => {
  const gate = createFrameGate();
  const stats = { signature: 0, usable: true };
  assert.equal(gate(stats, 0), null);
  assert.equal(gate(stats, 2999), null);
  assert.equal(gate(stats, 3000), "frozen");
  assert.equal(gate({ ...stats, usable: false }, 3250), "light");
  assert.equal(createFrameGate()(stats, 3500), null);
  assert.equal(gate({ ...stats, signature: 1 }, 3500), null);
});
