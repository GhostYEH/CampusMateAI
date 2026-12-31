// Local video replay. No webcam, audio analysis, network, frame dumps or per-person logs.
// node webreact/scripts/evaluate-classroom-clips.mjs --har <dataset> [--dev] [--jobs 2]
import {readdirSync} from "node:fs";
import {join} from "node:path";
import {parseArgs} from "node:util";
import {withVisionBrowser} from "./classroom-vision-browser.mjs";

const {values: {har, dev, jobs}} = parseArgs({options: {
  har: {type: "string"}, dev: {type: "boolean"}, jobs: {type: "string", default: "1"},
}});
if (!har || !/^[1-4]$/.test(jobs)) throw Error("Expected --har <dataset> [--dev] [--jobs 1..4]");
const labels = ["use_smartphone", "normal", "drink_eat", "sleep", "distracted"];
const split = dev ? "train" : "test";
const clips = labels.flatMap(label => {
  const dir = join(har, split, label);
  const files = readdirSync(dir, {withFileTypes: true})
    .filter(entry => entry.isFile() && /\.mp4$/i.test(entry.name)).map(entry => entry.name).sort();
  if (!files.length || files.some(name => !name.startsWith(label + "_"))) throw Error("Check HAR folder " + label);
  return files.map(name => ({label, path: join(dir, name)}));
});

// One model per worker. Every clip starts with new calibration, timers and freeze detection.
async function setup() {
  const mp = await import("/mp.js");
  const {createVision} = await import("/focusEvidence.js");
  const {createReminder, LIMITS} = await import("/reminder.js");
  const {frameStats, createFrameGate, SAMPLE_MS} = await import("/camera.js");
  const detect = await createVision(mp, await mp.FilesetResolver.forVisionTasks("/wasm"), {
    face: "/face_landmarker.task", pose: "/pose_landmarker_lite.task", object: "/efficientdet_lite2_int8.tflite",
  });
  const stats = new OffscreenCanvas(24, 18).getContext("2d", {willReadFrequently: true});
  window.replay = async index => {
    const video = document.createElement("video");
    video.muted = true;
    const url = URL.createObjectURL(await (await fetch("/frame/" + index)).blob());
    const waitFor = event => new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("Video decoder stalled at clip " + index)), 15000);
      video["on" + event] = () => { clearTimeout(timer); resolve(); };
      video.onerror = () => { clearTimeout(timer); reject(Error("Cannot decode clip " + index)); };
    });
    try {
      const ready = waitFor("loadeddata");
      video.src = url;
      await ready;
      const {duration, videoWidth, videoHeight} = video;
      if (!Number.isFinite(duration) || duration <= 0 || !videoWidth || !videoHeight) throw Error("Invalid video");
      const scale = Math.min(1, 640 / videoWidth, 480 / videoHeight);
      const canvas = new OffscreenCanvas(Math.round(scale * videoWidth), Math.round(scale * videoHeight));
      const context = canvas.getContext("2d");
      const gate = createFrameGate(), policy = createReminder();
      const row = {clips: 1, frames: 0, visibleFrames: 0, calibrated: 0, handPhone: 0, lookingDownWithPhone: 0,
        continuous3s: 0, continuous12s: 0, timeForPhone: 0, phoneCues: 0, closedCues: 0, awayCues: 0, missingCues: 0};
      let calibratedAt, phoneSince;
      for (let ms = 0; ms < duration * 1000; ms += SAMPLE_MS) {
        if (ms) {
          const seeked = waitFor("seeked");
          video.currentTime = ms / 1000;
          await seeked;
        }
        context.drawImage(video, 0, 0, canvas.width, canvas.height);
        const quality = gate(frameStats(stats, canvas), ms);
        const sample = quality ? {quality} : detect(canvas);
        const cue = policy.sample(sample, ms);
        const view = policy.view();
        row.frames++;
        if (sample.quality === "visible") row.visibleFrames++;
        if (view.ready) {
          calibratedAt ??= ms;
          row.calibrated = 1;
          if (ms - calibratedAt >= LIMITS.phone + SAMPLE_MS) row.timeForPhone = 1;
        }
        if (view.phone) row.handPhone = 1;
        // Measure sustained visual evidence even when the clip never
        // contained the initial calibration. Never bypass it to send a cue.
        if (view.state === "phone") {
          phoneSince ??= ms;
          row.lookingDownWithPhone = 1;
          if (ms - phoneSince >= 3000) row.continuous3s = 1;
          if (ms - phoneSince >= 12000) row.continuous12s = 1;
        } else phoneSince = undefined;
        if (cue) row[view.state + "Cues"]++;
      }
      return row;
    } finally {
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    }
  };
}

const summary = Object.fromEntries(labels.map(label => [label, {}]));
let next = 0, finished = 0;
console.log("HAR", split, clips.length, "clips. No synthetic calibration or user input. Media time, no throughput estimate.");
await Promise.all(Array.from({length: Number(jobs)}, () => withVisionBrowser(clips, async page => {
  await page.evaluate(setup);
  while (next < clips.length) {
    const index = next++;
    const row = await page.evaluate(i => window.replay(i), index);
    const label = clips[index].label;
    const counts = summary[label];
    for (const [name, n] of Object.entries(row)) counts[name] = (counts[name] ?? 0) + n;
    if (++finished % 10 === 0) console.log("Processed", finished, "/", clips.length);
    if (counts.clips === clips.filter(c => c.label === label).length) console.log(label, JSON.stringify(counts));
  }
})));
console.log("Counts by source label. Cues are events. Other columns count clips unless marked as frames.");
console.table(summary);
