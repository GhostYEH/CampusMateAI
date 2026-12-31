import test from "node:test";
import assert from "node:assert/strict";
import { cameraObservation, startCamera } from "../src/features/inquiry/camera.js";

function face({ turn = 0, noseY = 0.49, earShift = 0, score = 0.93 } = {}) {
  return {
    categories: [{ score }],
    boundingBox: { width: 200 },
    keypoints: [
      [0.43, 0.4], [0.57, 0.4], [0.5 + turn, noseY], [0.5, 0.56],
      [0.35 + earShift, 0.51], [0.65 + earShift, 0.51],
    ].map(([x, y]) => ({ x, y })),
  };
}

const observe = (faces, luma = 120) => cameraObservation(faces, 640, 480, luma);

test("side turns require two confident horizontal cues in the same direction", () => {
  assert.equal(observe([face()]), "front");
  for (const side of [1, -1]) {
    const turn = side * 0.06;
    assert.equal(observe([face({ turn, earShift: -turn })]), "away");
    assert.equal(observe([face({ turn, earShift: turn })]), "unknown");
    assert.equal(observe([face({ turn })]), "unknown");
    assert.equal(observe([face({ turn: side * 0.035 })]), "unknown");
  }
});

test("looking down or tilting one's head does not count as a side turn", () => {
  const turned = { turn: 0.06, earShift: -0.06 };
  assert.equal(observe([face({ ...turned, noseY: 0.54 })]), "unknown");
  const tilted = face(turned);
  tilted.keypoints[0].y = 0.32;
  assert.equal(observe([tilted]), "unknown");
});

test("only a well-lit empty detection is missing", () => {
  assert.equal(observe([]), "missing");
  for (const light of [20, 255, NaN]) {
    assert.equal(observe([], light), "unknown");
    assert.equal(observe([face()], light), "unknown");
  }
  assert.equal(observe(undefined), "unknown");
  assert.equal(observe([face(), face()]), "unknown");
  assert.equal(observe([face({ score: 0.6 })]), "unknown");
  assert.equal(observe([{ ...face(), keypoints: [] }]), "unknown");
  assert.equal(observe([{ ...face(), boundingBox: { width: 50 } }]), "unknown");
});

function mockCapture(t, getUserMedia, extra = {}) {
  const video = { play: async () => {} };
  for (const [key, value] of Object.entries({
    isSecureContext: true,
    navigator: { mediaDevices: { getUserMedia } },
    document: { createElement: (tag) => tag === "video" ? video : { getContext: () => ({}) } },
    ...extra,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else delete globalThis[key];
    });
  }
  return video;
}

test("an aborted permission request releases the late stream without sampling", async (t) => {
  const controller = new AbortController();
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() });
  const deferred = Promise.withResolvers();
  mockCapture(t, ({ audio }) => {
    assert.equal(audio, false);
    return deferred.promise;
  });
  const startup = startCamera({ signal: controller.signal, onSample: assert.fail, onError: assert.fail });
  controller.abort();
  deferred.resolve({ getTracks: () => [track] });
  await startup;
  assert.equal(track.stop.mock.callCount(), 1);
});

test("aborting during playback startup immediately stops video and detaches it", async (t) => {
  const controller = new AbortController();
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() });
  const video = mockCapture(t, async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }));
  const playing = Promise.withResolvers();
  const ready = Promise.withResolvers();
  video.play = () => {
    playing.resolve();
    return ready.promise;
  };
  const startup = startCamera({ signal: controller.signal, onSample: assert.fail, onError: assert.fail });
  await playing.promise;
  controller.abort();
  assert.equal(video.srcObject, null);
  assert.equal(track.stop.mock.callCount(), 1);
  ready.resolve();
  await startup;
  track.dispatchEvent(new Event("ended"));
  assert.equal(track.stop.mock.callCount(), 1);
});

test("permission denial rejects with a helpful message and no camera data", async (t) => {
  mockCapture(t, async () => { throw new DOMException("browser detail", "NotAllowedError"); });
  await assert.rejects(startCamera({ signal: new AbortController().signal }), /摄像头权限/);
});

test("slow inference schedules one fresh frame, rejects stale or muted replies and stops on abort", async t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0, worker, enabled = true;
  const flush = () => new Promise(resolve => setImmediate(resolve));
  async function advance(ms) {
    now += ms;
    t.mock.timers.tick(ms);
    await flush();
  }
  const captured = [], samples = [];
  class CameraWorker {
    constructor() { worker = this; }
    postMessage(data) {
      if (data.assets) this.onmessage({ data: { ready: true } });
      else captured.push([now, data.checkPhone]);
    }
    reply() { this.onmessage({ data: { sample: { quality: "visible" } } }); }
    terminate() {}
  }
  const track = Object.assign(new EventTarget(), { stop: t.mock.fn() });
  const video = mockCapture(t, async () => ({ getTracks: () => [track], getVideoTracks: () => [track] }), {
    Worker: CameraWorker, OffscreenCanvas: class {}, createImageBitmap: async () => ({ close() {} }),
    performance: { now: () => now },
  });
  const make = document.createElement;
  document.createElement = tag => tag === "video" ? make(tag) : { getContext: () => ({
    drawImage() {}, clearRect() {},
    getImageData: () => ({ data: [90, 90, 90, 255, 160, 160, 160, 255] }),
  }) };
  video.readyState = 4;
  Object.defineProperty(video, "currentTime", { get: () => now / 1000 });
  const control = new AbortController();
  t.after(() => control.abort());
  await startCamera({
    signal: control.signal, onError: assert.fail, checkPhone: () => enabled,
    onSample: (sample, at) => samples.push([sample.quality, at]),
  });
  await advance(250);
  await advance(320);
  assert.deepEqual(captured, [[250, true]]);
  worker.reply();
  await flush();
  enabled = false;
  await advance(25);
  assert.deepEqual(captured, [[250, true], [595, false]]);
  await advance(1200);
  assert.deepEqual(samples, [["visible", 250], ["slow", 1795]]);
  worker.reply();
  await flush();
  assert.equal(samples.length, 2);
  await advance(25);
  track.muted = true;
  worker.reply();
  await flush();
  assert.deepEqual(samples.at(-1), ["unknown", 1820]);
  control.abort();
  await advance(2500);
  assert.equal(track.stop.mock.callCount(), 1);
  assert.equal(captured.length, 3);
  assert.equal(samples.length, 3);
});
