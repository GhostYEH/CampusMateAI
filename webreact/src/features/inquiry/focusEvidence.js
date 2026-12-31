// Runs in the camera worker. Keep pixels, boxes and landmarks inside this frame.
// All geometry uses pixels, including for non-square webcams.
const degrees = 180 / Math.PI;
const inside = p => p && p.x > 0 && p.x < 1 && p.y > 0 && p.y < 1;
const visible = p => inside(p) && p.visibility >= 0.65;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function eyeOpening(points, a, b, c, d, e, f, g, h) {
  const width = distance(points[a], points[b]);
  if (width < 10) return null;
  return (distance(points[c], points[d]) + distance(points[e], points[f]) +
    distance(points[g], points[h])) / (3 * width);
}

// Face Landmarker stores its 4x4 transformation in column-major order.
// Compare the rotation to the projected nose displacement along the eye line.
export function measureFace(result, width, height) {
  const mesh = result.faceLandmarks?.[0];
  const matrix = result.facialTransformationMatrixes?.[0]?.data;
  if (result.faceLandmarks?.length !== 1 || !mesh || matrix?.length !== 16 ||
      !matrix.every(Number.isFinite) || Math.abs(matrix[2]) > 1 || matrix[10] < 0.12) return null;
  const points = {};
  for (const i of [1, 33, 133, 160, 144, 158, 153, 159, 145, 263, 362, 385, 380, 387, 373, 386, 374]) {
    if (!inside(mesh[i])) return null;
    points[i] = { x: mesh[i].x * width, y: mesh[i].y * height };
  }
  const a = points[33], b = points[263], nose = points[1];
  const span = distance(a, b);
  if (span < 21 || b.x <= a.x) return null;
  const offset = ((nose.x - a.x) * (b.x - a.x) + (nose.y - a.y) * (b.y - a.y)) / (span * span) - 0.5;
  const yaw = Math.asin(matrix[2]) * degrees;
  const pitch = Math.atan2(matrix[6], matrix[10]) * degrees;
  const roll = Math.atan2(matrix[1], matrix[0]) * degrees;
  const scores = Object.fromEntries((result.faceBlendshapes?.[0]?.categories || [])
    .filter(c => Number.isFinite(c.score) && c.score >= 0 && c.score <= 1)
    .map(c => [c.categoryName, c.score]));
  const right = eyeOpening(points, 33, 133, 160, 144, 158, 153, 159, 145);
  const left = eyeOpening(points, 362, 263, 385, 380, 387, 373, 386, 374);
  const blink = Math.min(scores.eyeBlinkLeft, scores.eyeBlinkRight);
  let eyes = "unknown";
  if (left !== null && right !== null && Math.abs(yaw) <= 23 && Math.abs(pitch) <= 25 &&
      Math.abs(roll) <= 25 && Number.isFinite(blink)) {
    if (Math.max(left, right) <= 0.15 && blink >= 0.38) eyes = "closed";
    else if (Math.min(left, right) >= 0.16 && Math.max(scores.eyeBlinkLeft, scores.eyeBlinkRight) < 0.52) eyes = "open";
  }
  // Blendshape coefficients describe motion, not emotion probabilities.
  let expression = "unknown";
  if (Math.abs(yaw) <= 23 && Math.abs(pitch) <= 20 && Math.abs(roll) <= 23) {
    if (Math.min(scores.mouthSmileLeft, scores.mouthSmileRight) >= 0.62) expression = "smile";
    else if (scores.jawOpen >= 0.5) expression = "jaw";
    else if (Math.min(scores.browDownLeft, scores.browDownRight) >= 0.55) expression = "brow";
    else if (Number.isFinite(scores.jawOpen)) expression = "still";
  }
  return { yaw, pitch, roll, offset, eyes, expression };
}

const LEFT_HAND = [15, 17, 19, 21];
const RIGHT_HAND = [16, 18, 20, 22];

function phoneAtHand(detections, pose, width, height, pitch, crop) {
  return detections.some(({ categories, boundingBox: box }) => {
    const top = categories?.[0];
    if (!box || top?.categoryName !== "cell phone" || !(top.score >= 0.25 && top.score <= 1)) return false;
    const { width: w, height: h } = box;
    const x = box.originX + (crop?.x ?? 0) + w / 2;
    const y = box.originY + (crop?.y ?? 0) + h / 2;
    // Small boxes beside the eyes and vertical boxes over a writing hand
    // are common false matches for eyeglasses and pens.
    if (!(w > 0 && h > 0 && w <= width && h <= height) || Math.max(w / width, h / height) < 0.1 ||
        y < height * 0.35 || (pitch >= 40 && w < h)) return false;
    const pad = Math.min(width * 0.06, Math.max(w, h) * 0.55);
    const near = i => visible(pose[i]) && Math.abs(pose[i].x * width - x) <= w / 2 + pad &&
      Math.abs(pose[i].y * height - y) <= h / 2 + pad;
    // The wrist, pinky, index and thumb of one hand all count as ONE hand.
    const left = LEFT_HAND.some(near);
    const right = RIGHT_HAND.some(near);
    // A nearly edge-on, landscape phone can score low. Require both hands
    // at the same box to accept it. Crops alone need stronger evidence.
    if (left && right && w >= width * 0.12 && w >= h * 1.15) {
      if (top.score >= 0.35) return true;
      // Only accept a weaker, edge-on detection when the hands grip
      // opposite ends. Exclude boxes spanning most of a book or desk.
      if (w < width * 0.15 || w > width * 0.5 || w < h * 2.25) return false;
      return LEFT_HAND.some(i => near(i) && RIGHT_HAND.some(j => {
        if (!near(j)) return false;
        const a = pose[i].x * width - x, b = pose[j].x * width - x;
        return a * b < 0 && Math.abs(a - b) >= 0.35 * w;
      }));
    }
    return (left || right) && top.score >= (crop ? 0.6 : 0.55);
  });
}

// A strong profile can hide the face mesh. Use two agreeing body-model cues
// only when the eyes, ears, nose and shoulders are all tracked.
export function profileTurn(pose, width, height) {
  if (![0, 2, 5, 7, 8, 11, 12].every(i => visible(pose[i]))) return false;
  const point = i => ({ x: pose[i].x * width, y: pose[i].y * height });
  const a = point(8), b = point(7), nose = point(0);
  const dx = b.x - a.x, dy = b.y - a.y;
  const span2 = dx * dx + dy * dy;
  if (dx < 20 || Math.abs(dy) > dx * 0.55) return false;
  const project = p => ((p.x - a.x) * dx + (p.y - a.y) * dy) / span2 - 0.5;
  const eye = (project(point(2)) + project(point(5))) / 2;
  const turn = project(nose);
  // Nose height alone varies greatly in profile as the ears get closer
  // together. Check the eye line against the ears and nose instead.
  const vertical = p => (dx * (p.y - a.y) - dy * (p.x - a.x)) / span2;
  const eyeHeight = (vertical(point(2)) + vertical(point(5))) / 2;
  return Math.abs(turn) >= 0.52 && Math.abs(eye) >= 0.32 && turn * eye > 0 &&
    eyeHeight >= -0.36 && eyeHeight <= 0.06 && vertical(nose) - eyeHeight >= 0.12;
}

export function sceneEvidence(faces, poses, objects, width, height, crop, checkPhone = true) {
  const people = poses.landmarks;
  const detections = objects.detections;
  if (!Array.isArray(people) || !Array.isArray(faces.faceLandmarks) || !Array.isArray(detections)) {
    return { quality: "unknown" };
  }
  const persons = detections.filter(d => d.categories?.[0]?.categoryName === "person");
  if (people.length > 1 || faces.faceLandmarks.length > 1 || crop?.result.faceLandmarks.length > 1 ||
      persons.filter(d => d.categories[0].score >= 0.65).length > 1) return { quality: "multiple" };

  const pose = people[0] || [];
  const raised = !!visible(pose[0]) && [15, 16].some(i => visible(pose[i]) && pose[i].y < pose[0].y - 0.08);
  const mesh = crop?.result ?? faces;
  const face = measureFace(mesh, crop?.size ?? width, crop?.size ?? height);
  if (!face) {
    if (!mesh.faceLandmarks.length && !people.length && !persons.length) return { quality: "missing" };
    if (profileTurn(pose, width, height)) return { quality: "profile", raised };
    return { quality: mesh.faceLandmarks.length ? "unclear" : "obscured", raised };
  }
  const handVisible = LEFT_HAND.some(i => visible(pose[i])) || RIGHT_HAND.some(i => visible(pose[i]));
  const phone = checkPhone && handVisible && phoneAtHand(detections, pose, width, height, face.pitch);
  return { quality: "visible", ...face, raised, phone, handVisible };
}

const options = modelAssetPath => ({ baseOptions: { modelAssetPath, delegate: "CPU" }, runningMode: "IMAGE" });

export function createFaceModel(vision, files, model) {
  return vision.FaceLandmarker.createFromOptions(files, {
    ...options(model), numFaces: 2, minFaceDetectionConfidence: 0.45, minFacePresenceConfidence: 0.55,
    outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true,
  });
}

// One inference at a time. IMAGE mode reruns detection, so stale tracks from
// the previous view cannot carry across a pause or the optional tighter crop.
export async function createVision(vision, files, assets) {
  const face = await createFaceModel(vision, files, assets.face);
  const body = await vision.PoseLandmarker.createFromOptions(files, {
    ...options(assets.pose), numPoses: 2, minPoseDetectionConfidence: 0.45, minPosePresenceConfidence: 0.5,
  });
  const object = await vision.ObjectDetector.createFromOptions(files, {
    ...options(assets.object), scoreThreshold: 0.2, categoryAllowlist: ["person", "cell phone"],
  });
  const canvas = new OffscreenCanvas(1, 1);
  const context = canvas.getContext("2d");
  function localDetect(frame, anchor, size, model) {
    const x = Math.max(0, Math.min(frame.width - size, Math.round(anchor.x * frame.width - size / 2)));
    const y = Math.max(0, Math.min(frame.height - size, Math.round(anchor.y * frame.height - size / 2)));
    if (canvas.width !== size) canvas.width = canvas.height = size;
    context.drawImage(frame, -x, -y);
    try { return { x, y, size, result: model.detect(canvas) }; }
    finally { context.clearRect(0, 0, size, size); }
  }
  return (frame, checkPhone = true) => {
    const { width, height } = frame;
    const faces = face.detect(frame);
    const poses = body.detect(frame);
    const objects = object.detect(frame);
    const pose = poses.landmarks.length === 1 ? poses.landmarks[0] : [];
    const crop = !faces.faceLandmarks.length && visible(pose[0]) && context
      ? localDetect(frame, pose[0], Math.min(height, Math.round(width * 0.51)), face) : null;
    const sample = sceneEvidence(faces, poses, objects, width, height, crop, checkPhone);
    if (checkPhone && context && sample.quality === "visible" && !sample.phone && !sample.raised && sample.pitch >= 6) {
      // Even with the highest camera angle allowed by calibration, a head
      // pitch under 6 degrees cannot start a phone timer. Skip the extra work.
      const size = Math.min(width, height, Math.round(Math.max(width, height) * 0.43));
      // Bound inference to one extra crop. Center it between the index
      // fingers when both fit, otherwise use the more reliable one.
      const [a, b] = [pose[19], pose[20]].filter(visible);
      if (a) {
        const close = b && Math.abs(a.x - b.x) * width <= size && Math.abs(a.y - b.y) * height <= size;
        const anchor = close ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
          : b && b.visibility > a.visibility ? b : a;
        const { x, y, result } = localDetect(frame, anchor, size, object);
        sample.phone = phoneAtHand(result.detections, pose, width, height, sample.pitch, { x, y });
      }
    }
    return sample;
  };
}
