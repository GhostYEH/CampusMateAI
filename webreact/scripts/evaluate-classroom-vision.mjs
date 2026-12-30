// Frame-level diagnostics only. No camera, uploads, stored predictions or downloads.
// node webreact/scripts/evaluate-classroom-vision.mjs --biwi <biwi_head_pose> --cew <CEW> [--dev]
import {createHash} from "node:crypto";
import {readdirSync, readFileSync} from "node:fs";
import {join, extname} from "node:path";
import {fileURLToPath} from "node:url";
import {parseArgs} from "node:util";
import {browserTest} from "../../iot-lab/test/browser.mjs";

const {values: {biwi, cew, dev}} = parseArgs({options: {
  biwi: {type: "string"}, cew: {type: "string"}, dev: {type: "boolean", default: false},
}});
if (!biwi && !cew) throw Error("Pass --biwi and/or --cew with the unpacked local dataset roots.");
const root = fileURLToPath(new URL("../", import.meta.url));
const models = join(root, "src/features/inquiry");
const mp = join(root, "node_modules/@mediapipe/tasks-vision");
const assets = new Map([["/mp.js", join(mp, "vision_bundle.mjs")]]);
for (const name of readdirSync(join(mp, "wasm"))) assets.set("/wasm/" + name, join(mp, "wasm", name));
for (const name of readdirSync(models)) {
  if (/\.(js|task|tflite)$/.test(name)) assets.set("/" + name, join(models, name));
}

function headFrames() {
  const frames = [];
  // Keep repeat recordings of F02, F03, F05 and M01 on the same side.
  for (let i = 1; i <= 24; i++) {
    if ([1, 2, 7, 8, 21, 22].includes(i) !== dev) continue;
    const folder = join(biwi, String(i).padStart(2, "0"));
    const files = readdirSync(folder).filter(n => /_rgb\.(jpg|png)$/.test(n)).sort();
    if (!files.length) throw Error("Expected RGB frames in " + folder);
    for (let j = 0; j < files.length; j += 5) {
      const path = join(folder, files[j]);
      const rotation = readFileSync(path.replace(/_rgb\.(jpg|png)$/, "_pose.txt"), "utf8").trim().split(/\s+/).map(Number);
      const yaw = Math.atan2(-rotation[6], Math.hypot(rotation[0], rotation[3])) * 180 / Math.PI;
      if (!Number.isFinite(yaw)) throw Error("Invalid rotation matrix");
      frames.push({path, positive: Math.abs(yaw) >= 35});
    }
  }
  return frames;
}

function eyeFrames() {
  const frames = [];
  for (const label of ["closed", "open"]) {
    const folder = join(cew, label);
    for (const name of readdirSync(folder).sort()) {
      if (!name.endsWith(".jpg") || name.startsWith("aug")) continue;
      const group = label === "closed" ? name.split(".")[0] : name.slice(0, name.lastIndexOf("_"));
      const hash = createHash("sha256").update(group).digest("hex");
      if ((BigInt("0x" + hash) % 5n === 0n) === dev) frames.push({path: join(folder, name), positive: label === "closed"});
    }
  }
  if (!frames.length) throw Error("Expected CEW originals under closed/ and open/");
  return frames;
}

function report(name, frames, predictions) {
  let tp = 0, fp = 0, positives = 0, abstained = 0;
  frames.forEach(({positive}, i) => {
    if (positive) positives++;
    if (predictions[i] === null) abstained++;
    if (predictions[i] === true) positive ? tp++ : fp++;
  });
  const ratio = (a, b) => b ? +(a / b).toFixed(4) : null;
  console.log(name, {frames: frames.length, positives, abstained, tp, fp, fnIncludingAbstentions: positives - tp,
    precision: ratio(tp, tp + fp), recall: ratio(tp, positives), falsePositiveRate: ratio(fp, frames.length - positives),
    f1: ratio(2 * tp, positives + tp + fp)});
}

async function evaluate(eyes, frames) {
  const origin = "http://127.0.0.1:15174";
  const results = [];
  await browserTest({close: async () => {}}, async page => {
    // Fulfill only indexed local files. No running HTTP server is needed.
    await page.context().route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || route.request().method() !== "GET") return route.abort();
      if (url.pathname === "/") return route.fulfill({body: "<!doctype html><title>Local vision</title>", contentType: "text/html"});
      const match = url.pathname.match(/^\/frame\/(\d+)$/);
      const path = match ? frames[Number(match[1])]?.path : assets.get(url.pathname);
      if (!path) return route.abort();
      const mime = {".jpg": "image/jpeg", ".png": "image/png", ".wasm": "application/wasm", ".mjs": "text/javascript", ".js": "text/javascript"};
      return route.fulfill({path, contentType: mime[extname(path)] || "application/octet-stream"});
    });
    await page.goto(origin);
    await page.evaluate(async eyes => {
      const mp = await import("/mp.js");
      const {createFaceModel, measureFace, createVision} = await import("/focusEvidence.js");
      const {frameStats, cameraObservation} = await import("/camera.js");
      const {observation, sideFacing} = await import("/reminder.js");
      const wasm = await mp.FilesetResolver.forVisionTasks("/wasm");
      const face = "/face_landmarker.task";
      const model = eyes ? await createFaceModel(mp, wasm, face) : await createVision(mp, wasm, {
        face, pose: "/pose_landmarker_lite.task", object: "/efficientdet_lite0_int8.tflite",
      });
      const legacy = !eyes && await mp.FaceDetector.createFromOptions(wasm, {
        baseOptions: {modelAssetPath: "/blaze_face_short_range.tflite", delegate: "CPU"},
        runningMode: "IMAGE", minDetectionConfidence: 0.5,
      });
      const canvas = new OffscreenCanvas(24, 18);
      const context = canvas.getContext("2d", {willReadFrequently: true});
      window.predict = async index => {
        const frame = await createImageBitmap(await (await fetch("/frame/" + index)).blob());
        const {width, height} = frame;
        try {
          const {usable, light} = frameStats(context, frame);
          if (eyes) {
            const state = usable && measureFace(model.detect(frame), width, height)?.eyes;
            return {value: state === "closed" ? true : state === "open" ? false : null};
          }
          const old = cameraObservation(legacy.detect(frame).detections, width, height, light);
          const start = performance.now();
          const sample = usable ? model(frame) : {quality: "light"};
          const state = observation(sample);
          const direction = sideFacing(sample);
          return {
            legacy: old === "away" ? true : old === "front" ? false : null,
            direction: direction ? true : sample.quality === "visible" ? false : null,
            multiple: state === "multiple",
            value: state === "away" ? true : ["front", "closed", "down", "phone"].includes(state) ? false : null,
            ms: performance.now() - start,
          };
        } finally {
          frame.close();
        }
      };
    }, eyes);
    for (let i = 0; i < frames.length; i += 50) {
      const batch = await page.evaluate(async ([from, to]) => {
        const rows = [];
        for (let i = from; i < to; i++) rows.push(await window.predict(i));
        return rows;
      }, [i, Math.min(frames.length, i + 50)]);
      results.push(...batch);
      if (results.length % 500 === 0) console.log("Processed", results.length, "/", frames.length);
    }
  });
  if (!eyes) {
    report("BIWI BlazeFace", frames, results.map(x => x.legacy));
    report("BIWI head direction", frames, results.map(x => x.direction));
    console.log("Multiple people", results.filter(x => x.multiple).length);
    const times = results.map(x => x.ms).sort((a, b) => a - b);
    console.log("Inference ms p50/p95", ...[0.5, 0.95].map(q => times[Math.floor(q * times.length)].toFixed(1)));
  }
  report(eyes ? "CEW closed eyes" : "BIWI turn after suppressing notes / raised hand", frames, results.map(x => x.value));
}

console.log(dev ? "Development" : "Held-out", "single images, without personal calibration or reminder timing");
if (cew) await evaluate(true, eyeFrames());
if (biwi) await evaluate(false, headFrames());
