// Only consecutive usable camera samples count. Reminders never affect grading.
export const DELAY = 20_000;
export const COOLDOWN = 120_000;
export const SNOOZE = { notes: 300_000, mistake: 600_000 };
export const LIMITS = { away: DELAY, missing: DELAY, closed: 5_000, phone: 12_000 };
const CALIBRATION = 2000;
const CHECK_WINDOW = 8000;
const NEUTRAL = { yaw: 0, pitch: 0 };
const clamp = (value, bound) => Math.max(-bound, Math.min(bound, value));

// A sideways head can also be looking down at notes. Keep the direction
// visible in the panel even when the reminder policy suppresses that turn.
export function sideFacing(sample, baseline = NEUTRAL, continuing = false) {
  if (sample === "away" || sample?.quality === "profile") return true;
  if (sample?.quality !== "visible") return false;
  const { yaw, pitch, roll, offset } = sample;
  // A smaller exit threshold prevents a one-degree wobble restarting a turn.
  return [yaw, pitch, roll, offset].every(Number.isFinite) && Math.abs(roll) <= 30 && Math.abs(pitch) <= 35 &&
    Math.abs(yaw) >= 33 && Math.abs(yaw - baseline.yaw) >= (continuing ? 33 : 38) &&
    Math.abs(offset) >= 0.18 && offset * yaw < 0;
}

// Neither a facial expression nor looking down is a reason to prompt.
// Basic mode supplies the original four strings.
export function observation(sample, baseline = NEUTRAL, turned = sideFacing(sample, baseline)) {
  if (typeof sample === "string") return sample;
  const { quality, yaw, pitch, roll, offset, raised, phone, eyes } = sample || {};
  if (raised) return "raised";
  if (quality === "profile") return "away";
  if (quality !== "visible") return quality || "unknown";
  if (![yaw, pitch, roll, offset].every(Number.isFinite) || Math.abs(roll) > 30) return "unclear";
  if (pitch >= 22 || pitch - baseline.pitch >= 18) return phone ? "phone" : "down";
  if (pitch < -35) return "unclear";
  if (turned) return "away";
  if (Math.abs(yaw - baseline.yaw) > 20 || Math.abs(offset) > 0.2 ||
      Math.abs(roll) > 20 || Math.abs(pitch) > 20) return "uncertain";
  return eyes === "closed" ? "closed" : "front";
}

export function createReminder() {
  let baseline, calibration, candidate, expression, last, handsUnseenSince, check;
  let repetitions = 0, openFrames = 0, quietUntil = 0;
  let view = null;

  function interrupt() {
    calibration = candidate = expression = view = check = null;
    handsUnseenSince = undefined;
    last = -Infinity;
    repetitions = 0;
    if (!baseline) openFrames = 0;
  }
  interrupt();

  function calibrate(input, now) {
    const { yaw = 0, pitch = 0 } = input;
    if (!calibration || Math.abs(calibration.yaw - yaw) > 8 || Math.abs(calibration.pitch - pitch) > 8) {
      calibration = { start: now, yaw, pitch, count: 0 };
      openFrames = 0;
    }
    const count = ++calibration.count;
    calibration.yaw += (yaw - calibration.yaw) / count;
    calibration.pitch += (pitch - calibration.pitch) / count;
    if (now - calibration.start >= CALIBRATION && count >= 4) {
      baseline = { yaw: clamp(calibration.yaw, 6), pitch: clamp(calibration.pitch, 12) };
    }
  }

  function timing(state, now, eyesReady) {
    // A hand can briefly cover the phone. Only preserve already confirmed
    // time while the head stays down. Never count the occluded interval.
    if (candidate?.state === "phone" && (state === "down" || candidate.paused)) {
      const gap = now - candidate.last;
      if (gap > 750 || candidate.skipped + gap > 2000) candidate = null;
      else if (state === "down") {
        candidate.paused = true;
        return null;
      } else if (state === "phone") {
        candidate.skipped += gap;
        candidate.paused = false;
      }
    }
    const limit = LIMITS[state];
    if (!baseline || !limit || now < quietUntil || (state === "closed" && !eyesReady)) {
      candidate = null;
      return null;
    }
    if (candidate?.state !== state) candidate = { state, start: now, skipped: 0 };
    candidate.last = now;
    return { elapsed: now - candidate.start - candidate.skipped, limit };
  }

  // This is a camera placement check, never a shortened reminder. A user
  // starts it explicitly. Its samples cannot prime the normal reminder timer.
  function checkView(now) {
    if (!check) return null;
    return { target: check.target, status: check.status, remaining: Math.max(0, Math.ceil((check.until - now) / 1000)) };
  }

  function checkPosition(target, now) {
    if (!baseline || !view || !Number.isFinite(now)) return;
    if (target !== null && !["away", "down", "raised", "closed", "phone"].includes(target)) return;
    if (target === "closed" && !view.eyesReady) return;
    candidate = null;
    check = target ? { target, status: "running", until: now + CHECK_WINDOW, count: 0 } : null;
    view = { ...view, check: checkView(now), limit: 0, elapsed: 0 };
  }

  function checking(state, now) {
    if (check?.status !== "running") return false;
    if (now >= check.until) check.status = "retry";
    else if (state !== check.target) check.count = 0;
    else {
      if (check.count++ === 0) check.since = now;
      if (check.count >= 4 && now - check.since >= 2000) check.status = "seen";
    }
    return true;
  }

  function sample(input, now) {
    if (!Number.isFinite(now)) {
      interrupt();
      return false;
    }
    if (now - last > 1200 || now <= last) interrupt();
    last = now;
    const turned = sideFacing(input, baseline, candidate?.state === "away");
    const state = observation(input, baseline, turned);
    if (!baseline) {
      if (state === "front") calibrate(input, now);
      else calibration = null;
    }
    if (state === "front" && input.eyes === "open") openFrames = Math.min(openFrames + 1, 3);
    const eyesReady = openFrames >= 3;
    const motion = input?.expression || "unknown";
    repetitions = motion === expression ? repetitions + 1 : 1;
    expression = motion;
    if (input?.quality === "visible" && input.handVisible === false) handsUnseenSince ??= now;
    else handsUnseenSince = undefined;
    const timer = checking(state, now) ? null : timing(state, now, eyesReady);
    view = {
      state, ready: !!baseline, eyesReady, turned, check: checkView(now),
      progress: baseline ? 100 : calibration ? Math.min(99, Math.round(100 * (now - calibration.start) / CALIBRATION)) : 0,
      expression: repetitions >= 3 ? motion : "unknown",
      eyes: input?.eyes || "unknown", phone: !!input?.phone,
      handVisible: input?.handVisible === true ? true :
        handsUnseenSince !== undefined && now - handsUnseenSince >= 2000 ? false : null,
      quiet: Math.max(0, Math.ceil((quietUntil - now) / 1000)),
      elapsed: timer ? Math.floor(timer.elapsed / 1000) : 0,
      limit: timer ? timer.limit / 1000 : 0,
    };
    if (!timer || timer.elapsed < timer.limit) return false;
    quietUntil = now + COOLDOWN;
    candidate = null;
    return true;
  }

  return {
    sample, interrupt, checkPosition,
    view: () => view,
    resetView() {
      baseline = undefined;
      interrupt();
    },
  };
}

export function validLesson(data) {
  return data?.type === "hewan:state" &&
    ["rev", "activity", "actions"].every(k => Number.isSafeInteger(data[k]) && data[k] >= 0) &&
    ["title", "task", "device"].every(k => typeof data[k] === "string" && data[k].length <= 120) &&
    ["ready", "passed", "reviewable"].every(k => typeof data[k] === "boolean");
}
