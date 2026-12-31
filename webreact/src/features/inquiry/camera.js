// Cameras are opt-in. A lesson and its embedded experiment share one device.
export const SAMPLE_MS = 250;
const STALE_MS = 1200;
let owner;

function modelAssets() {
  // Vite emits these literal URLs as local files. Never fetch a remote model.
  return {
    bundle: new URL("../../../node_modules/@mediapipe/tasks-vision/vision_bundle.mjs", import.meta.url).href,
    evidence: new URL("./focusEvidence.js", import.meta.url).href,
    face: new URL("./face_landmarker.task", import.meta.url).href,
    pose: new URL("./pose_landmarker_lite.task", import.meta.url).href,
    object: new URL("./efficientdet_lite2_int8.tflite", import.meta.url).href,
    simd: {
      wasmLoaderPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", import.meta.url).href,
      wasmBinaryPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", import.meta.url).href,
    },
    scalar: {
      wasmLoaderPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js", import.meta.url).href,
      wasmBinaryPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm", import.meta.url).href,
    },
  };
}

// At most one frame can be in flight. Aborting also cancels Wasm initialization.
async function openWorker(signal, assets, checkPhone) {
  const worker = new Worker(new URL("./visionWorker.js", import.meta.url));
  let pending;
  function fail() {
    pending?.reject(new Error("本地视觉模型不可用"));
  }
  function close() {
    signal.removeEventListener("abort", close);
    worker.terminate();
    fail();
  }
  function request(data, transfer, timeout) {
    const timer = setTimeout(fail, timeout);
    return new Promise((resolve, reject) => {
      pending = { resolve, reject };
      worker.postMessage(data, transfer);
    }).finally(() => {
      clearTimeout(timer);
      pending = null;
    });
  }
  worker.onerror = fail;
  worker.onmessageerror = fail;
  worker.onmessage = ({ data }) => data.failed ? fail() : pending?.resolve(data);
  signal.addEventListener("abort", close, { once: true });
  try {
    await request({ assets }, [], 20000);
  } catch (error) {
    close();
    throw error;
  }
  return {
    close,
    async detect(video) {
      const frame = await createImageBitmap(video);
      try {
        if (signal.aborted) return;
        return (await request({ frame, checkPhone: checkPhone() }, [frame], 5000)).sample;
      } finally {
        frame.close();
      }
    },
  };
}

async function loadDetector(signal, checkPhone) {
  const assets = modelAssets();
  if (globalThis.Worker && globalThis.OffscreenCanvas && globalThis.createImageBitmap) {
    try {
      return await openWorker(signal, assets, checkPhone);
    } catch {
      if (signal.aborted) return;
    }
  }
  // Basic mode stays available when workers or the larger models cannot load.
  const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
  if (signal.aborted) return;
  const files = await FilesetResolver.isSimdSupported() ? assets.simd : assets.scalar;
  const detector = await FaceDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL("./blaze_face_short_range.tflite", import.meta.url).href, delegate: "CPU" },
    runningMode: "VIDEO",
    minDetectionConfidence: 0.5,
  });
  return {
    basic: true,
    close: () => detector.close(),
    detect(video, now, light) {
      const { detections } = detector.detectForVideo(video, now);
      return cameraObservation(detections, video.videoWidth, video.videoHeight, light);
    },
  };
}

// BlazeFace gives normalized eyes, nose, mouth and ears, in that order.
// Require two consistent horizontal cues. An ambiguous pose (including
// looking down at a desk) should never count as turning to the side.
export function cameraObservation(detections, width, height, luma) {
  if (!Array.isArray(detections) || !(width > 0 && height > 0) || !usableLight(luma)) return "unknown";
  if (!detections.length) return "missing";
  if (detections.length !== 1) return "unknown";
  const { categories, keypoints, boundingBox } = detections[0];
  if (!(categories?.[0]?.score >= 0.75) || !(boundingBox?.width >= width * 0.15)) return "unknown";
  if (keypoints?.length !== 6 || !keypoints.every(({ x, y }) => x > 0 && x < 1 && y > 0 && y < 1)) return "unknown";
  const [left, right, nose, mouth, earA, earB] = keypoints;
  const eyesX = (left.x + right.x) / 2;
  const eyesY = (left.y + right.y) / 2;
  const eyeGap = Math.abs(right.x - left.x);
  const eyeToMouth = mouth.y - eyesY;
  const pitch = (nose.y - eyesY) / eyeToMouth;
  if (eyeGap < 0.04 || eyeToMouth <= 0 || pitch < 0.25 || pitch > 0.77 ||
      Math.abs(left.y - right.y) * height > eyeGap * width * 0.35) return "unknown";

  const earGap = Math.abs(earA.x - earB.x);
  if (earGap < eyeGap) return "unknown";
  const noseOffset = (nose.x - eyesX) / eyeGap;
  const faceOffset = (eyesX - (earA.x + earB.x) / 2) / earGap;
  if (Math.abs(noseOffset) <= 0.18 && Math.abs(faceOffset) <= 0.18) return "front";
  if (Math.abs(noseOffset) >= 0.32 && Math.abs(faceOffset) >= 0.16 && noseOffset * faceOffset > 0) return "away";
  return "unknown";
}

export function frameStats(context, video) {
  context.drawImage(video, 0, 0, 24, 18);
  const { data } = context.getImageData(0, 0, 24, 18);
  context.clearRect(0, 0, 24, 18);
  let sum = 0, min = 255, max = 0, signature = 0;
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    sum += luma;
    min = Math.min(luma, min);
    max = Math.max(luma, max);
    signature = (Math.imul(signature, 31) + Math.round(luma)) | 0;
  }
  const light = sum / (data.length / 4);
  return { light, signature, usable: usableLight(light) && max - min >= 18 };
}

function usableLight(luma) {
  return Number.isFinite(luma) && luma >= 38 && luma <= 235;
}

// A fresh gate belongs to one camera stream or one offline video.
export function createFrameGate() {
  let signature, changedAt;
  return (stats, now) => {
    if (stats.signature !== signature) {
      signature = stats.signature;
      changedAt = now;
    }
    if (!stats.usable) return "light";
    return now - changedAt >= 3000 ? "frozen" : null;
  };
}

function cameraError(error) {
  switch (error?.name) {
    case "NotAllowedError":
    case "SecurityError": return new Error("摄像头权限未开启，可在浏览器设置中允许后重试。");
    case "NotFoundError": return new Error("没有找到摄像头，请检查连接。");
    case "NotReadableError":
    case "AbortError": return new Error("摄像头暂不可用，请关闭其他占用摄像头的应用后重试。");
    default: return new Error("无法启动本地课堂观察，请检查摄像头和本地模型资源。");
  }
}

export async function startCamera({
  signal, onSample, onError, onReady, deviceId, canObserve = () => true, checkPhone = () => true,
}) {
  if (signal.aborted) return;
  if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("当前页面无法使用摄像头，请通过 HTTPS 或本机地址打开课堂。");
  }
  if (owner) throw new Error("此页面已有课堂在使用摄像头，请先关闭原来的提醒。");
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 18;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("浏览器不支持本地画面分析。");

  owner = signal;
  let stream, detector, timer, watchdog;
  let stopped = false;
  function stop() {
    stopped = true;
    if (owner === signal) owner = null;
    signal.removeEventListener("abort", stop);
    clearTimeout(timer);
    clearTimeout(watchdog);
    for (const track of stream?.getTracks() || []) {
      track.removeEventListener("ended", disconnected);
      track.stop();
    }
    stream = null;
    video.srcObject = null;
    detector?.close();
    detector = null;
  }
  function disconnected() {
    if (stopped) return;
    stop();
    onError(new Error("摄像头已断开，请检查连接后重新开启观察。"));
  }

  signal.addEventListener("abort", stop, { once: true });
  try {
    const source = deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" };
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { ...source, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 10 } },
    });
    // Permission requests cannot be cancelled. Dispose even a late stream.
    if (stopped) return stop();
    const [track] = stream.getVideoTracks();
    track.addEventListener("ended", disconnected);
    video.srcObject = stream;
    await video.play();
    if (stopped) return;
    detector = await loadDetector(signal, checkPhone);
    if (stopped) return stop();
    // The optional local viewfinder reuses this stream and never owns its tracks.
    onReady?.({ basic: !!detector.basic, current: track.getSettings?.().deviceId, stream });

    let lastTime = -1;
    const frameGate = createFrameGate();
    const unavailable = () => document.hidden || !canObserve() || track.muted || video.readyState < 2;
    async function sampleFrame() {
      if (stopped) return;
      const now = performance.now();
      let expired = false;
      try {
        if (unavailable()) return onSample({ quality: "unknown" }, now);
        if (video.currentTime <= lastTime) return onSample({ quality: "frozen" }, now);
        lastTime = video.currentTime;
        const stats = frameStats(context, video);
        const quality = frameGate(stats, now);
        if (quality) return onSample({ quality }, now);
        watchdog = setTimeout(() => {
          expired = true;
          if (!stopped) onSample({ quality: "slow" }, performance.now());
        }, STALE_MS);
        const result = await detector.detect(video, now, stats.light);
        if (stopped || expired) return;
        if (unavailable()) return onSample({ quality: "unknown" }, performance.now());
        if (performance.now() - now > STALE_MS) return onSample({ quality: "slow" }, performance.now());
        onSample(result, now);
      } catch {
        if (stopped) return;
        stop();
        onError(new Error("本地画面分析中断，请重新开启观察。"));
      } finally {
        clearTimeout(watchdog);
        // Keep a single frame in flight. A 270 ms inference should not
        // have to wait for the 500 ms tick before seeing a fresh frame.
        const remaining = SAMPLE_MS - (performance.now() - now);
        if (!stopped) timer = setTimeout(sampleFrame, Math.max(25, Math.ceil(remaining)));
      }
    }
    timer = setTimeout(sampleFrame, SAMPLE_MS);
  } catch (error) {
    if (stopped) return;
    stop();
    throw cameraError(error);
  }
}
