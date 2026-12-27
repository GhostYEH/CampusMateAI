// Only the four coarse observations leave this module. No frames, landmarks or
// personal identifiers are retained between samples.
const SAMPLE_MS = 250;

async function loadDetector() {
  const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
  // The package does not export wasm/* subpaths. Literal URLs let Vite emit
  // these as local assets, including the classic (non-ESM) loader script.
  const files = await FilesetResolver.isSimdSupported() ? {
    wasmLoaderPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", import.meta.url).href,
    wasmBinaryPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", import.meta.url).href,
  } : {
    wasmLoaderPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js", import.meta.url).href,
    wasmBinaryPath: new URL("../../../node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm", import.meta.url).href,
  };
  return FaceDetector.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL("./blaze_face_short_range.tflite", import.meta.url).href, delegate: "CPU" },
    runningMode: "VIDEO",
    minDetectionConfidence: 0.5,
  });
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

function frameLuma(context, video) {
  context.drawImage(video, 0, 0, 24, 18);
  const { data } = context.getImageData(0, 0, 24, 18);
  context.clearRect(0, 0, 24, 18);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
  }
  return sum / (data.length / 4);
}

function usableLight(luma) {
  return Number.isFinite(luma) && luma >= 38 && luma <= 235;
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

export async function startCamera({ signal, onSample, onError, canObserve = () => true }) {
  if (signal.aborted) return;
  if (!globalThis.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    throw new Error("当前页面无法使用摄像头，请通过 HTTPS 或本机地址打开课堂。");
  }
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const canvas = document.createElement("canvas");
  canvas.width = 24;
  canvas.height = 18;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("浏览器不支持本地画面分析。");

  let stream, detector, timer;
  let stopped = false;
  function stop() {
    stopped = true;
    signal.removeEventListener("abort", stop);
    clearInterval(timer);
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
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 10 } },
    });
    // Permission requests and model creation cannot be cancelled mid-flight.
    // Dispose any late resource even if this session has already ended.
    if (stopped) return stop();
    const [track] = stream.getVideoTracks();
    track.addEventListener("ended", disconnected);
    video.srcObject = stream;
    await video.play();
    if (stopped) return;
    detector = await loadDetector();
    if (stopped) return stop();

    let lastTime = -1;
    let lastLight, changedAt;
    timer = setInterval(() => {
      if (stopped) return;
      if (document.hidden || !canObserve() || track.muted || video.readyState < 2 || video.currentTime <= lastTime) {
        onSample("unknown");
        return;
      }
      lastTime = video.currentTime;
      try {
        const light = frameLuma(context, video);
        const now = performance.now();
        // Some drivers repeat a frozen frame while still advancing currentTime.
        if (light !== lastLight) {
          lastLight = light;
          changedAt = now;
        }
        if (!usableLight(light) || now - changedAt >= 3000) return onSample("unknown");
        const { detections } = detector.detectForVideo(video, now);
        onSample(cameraObservation(detections, video.videoWidth, video.videoHeight, light));
      } catch {
        stop();
        onError(new Error("本地画面分析中断，请重新开启观察。"));
      }
    }, SAMPLE_MS);
  } catch (error) {
    if (stopped) return;
    stop();
    throw cameraError(error);
  }
}
