// Frame-level diagnostics only. No camera, uploads, stored predictions or downloads.
// node webreact/scripts/evaluate-classroom-vision.mjs --biwi <biwi_head_pose> --cew <CEW> --sit <archive> [--dev]
import {createHash} from "node:crypto";
import {readdirSync, readFileSync} from "node:fs";
import {join} from "node:path";
import {parseArgs} from "node:util";
import {withVisionBrowser} from "./classroom-vision-browser.mjs";

const {values: {biwi, cew, sit, dev}} = parseArgs({options: {
  biwi: {type: "string"}, cew: {type: "string"}, sit: {type: "string"}, dev: {type: "boolean", default: false},
}});
if (!biwi && !cew && !sit) throw Error("Pass --biwi, --cew or --sit with unpacked local dataset roots.");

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

function homeFrames() {
  const split = dev ? "val" : "test";
  const yaml = readFileSync(join(sit, "data.yaml"), "utf8");
  const names = yaml.match(/^names:\s*\[([^\]]+)\]/m)?.[1].split(",").map(s => s.trim().replace(/['"]/g, ""));
  if (names?.length !== 10 || names[1] !== "kanshu" || names[5] !== "shuxie" || names[6] !== "kanshouji") {
    throw Error("Check SiTBehavior class order before comparing results");
  }
  const dir = name => join(sit, "datasets", name, split);
  const labels = readdirSync(dir("labels")).filter(n => n.endsWith(".txt")).sort();
  const images = new Set(readdirSync(dir("images")).filter(n => n.endsWith(".jpg")));
  if (!labels.length || images.size !== labels.length || !labels.every(n => images.has(n.replace(/\.txt$/, ".jpg")))) {
    throw Error("Expected matching SiTBehavior images and labels");
  }
  return labels.map(name => {
    const rows = readFileSync(join(dir("labels"), name), "utf8").trim().split(/\r?\n/);
    const ids = rows.map(line => {
      const fields = line.trim().split(/\s+/);
      if (fields.length !== 5 || !/^\d$/.test(fields[0]) ||
          !fields.slice(1).every(v => Number.isFinite(Number(v)))) throw Error("Invalid SiTBehavior YOLO label");
      return Number(fields[0]);
    });
    return {path: join(dir("images"), name.replace(/\.txt$/, ".jpg")), positive: ids.includes(6),
      notes: !ids.includes(6) && (ids.includes(1) || ids.includes(5))};
  });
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

async function evaluate(task, frames) {
  const results = [];
  await withVisionBrowser(frames, async page => {
    await page.evaluate(async task => {
      const eyes = task === "eyes", home = task === "home";
      const mp = await import("/mp.js");
      const {createFaceModel, measureFace, createVision} = await import("/focusEvidence.js");
      const {frameStats, cameraObservation} = await import("/camera.js");
      const {observation, sideFacing} = await import("/reminder.js");
      const wasm = await mp.FilesetResolver.forVisionTasks("/wasm");
      const face = "/face_landmarker.task";
      const model = eyes ? await createFaceModel(mp, wasm, face) : await createVision(mp, wasm, {
        face, pose: "/pose_landmarker_lite.task", object: "/efficientdet_lite2_int8.tflite",
      });
      const legacy = task === "head" && await mp.FaceDetector.createFromOptions(wasm, {
        baseOptions: {modelAssetPath: "/blaze_face_short_range.tflite", delegate: "CPU"},
        runningMode: "IMAGE", minDetectionConfidence: 0.5,
      });
      const canvas = new OffscreenCanvas(24, 18);
      const context = canvas.getContext("2d", {willReadFrequently: true});
      const webcam = new OffscreenCanvas(1, 1);
      const scaleContext = webcam.getContext("2d");
      window.predict = async index => {
        const image = await createImageBitmap(await (await fetch("/frame/" + index)).blob());
        const {width, height} = image;
        try {
          if (home) {
            const scale = Math.min(1, 640 / width, 480 / height);
            webcam.width = Math.round(width * scale);
            webcam.height = Math.round(height * scale);
            scaleContext.drawImage(image, 0, 0, webcam.width, webcam.height);
          }
          const frame = home ? webcam : image;
          const {usable, light} = frameStats(context, frame);
          if (eyes) {
            const state = usable && measureFace(model.detect(frame), width, height)?.eyes;
            return {value: state === "closed" ? true : state === "open" ? false : null};
          }
          const old = legacy && cameraObservation(legacy.detect(frame).detections, width, height, light);
          const start = performance.now();
          const sample = usable ? model(frame) : {quality: "light"};
          const state = observation(sample);
          if (home) return {
            value: state === "phone" ? true : ["front", "closed", "down", "away", "raised"].includes(state) ? false : null,
            ms: performance.now() - start,
          };
          const direction = sideFacing(sample);
          return {
            legacy: old === "away" ? true : old === "front" ? false : null,
            direction: direction ? true : sample.quality === "visible" ? false : null,
            multiple: state === "multiple",
            value: state === "away" ? true : ["front", "closed", "down", "phone"].includes(state) ? false : null,
            ms: performance.now() - start,
          };
        } finally {
          image.close();
        }
      };
    }, task);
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
  if (task === "head") {
    report("BIWI BlazeFace", frames, results.map(x => x.legacy));
    report("BIWI head direction", frames, results.map(x => x.direction));
    console.log("Multiple people", results.filter(x => x.multiple).length);
  }
  if (task !== "eyes") {
    const times = results.map(x => x.ms).sort((a, b) => a - b);
    console.log("Inference ms p50/p95", ...[0.5, 0.95].map(q => times[Math.floor(q * times.length)].toFixed(1)));
  }
  if (task === "home") {
    const notes = results.filter((_, i) => frames[i].notes);
    console.log("SiTBehavior reading/writing labeled as phone", notes.filter(x => x.value).length, "/", notes.length);
  }
  const labels = {home: "SiTBehavior head down with handheld phone", eyes: "CEW closed eyes",
    head: "BIWI turn after suppressing notes / raised hand"};
  report(labels[task], frames, results.map(x => x.value));
}

console.log(dev ? "Development" : "Test", "single images, without personal calibration or reminder timing");
if (cew) await evaluate("eyes", eyeFrames());
if (biwi) await evaluate("head", headFrames());
if (sit) await evaluate("home", homeFrames());
