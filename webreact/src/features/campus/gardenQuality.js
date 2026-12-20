export const GARDEN_QUALITY = { high: "高清", ultra: "超清", light: "流畅" };
const STORAGE_KEY = "campus.garden.quality";

export function preferredQuality() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    if (Object.hasOwn(GARDEN_QUALITY, value)) return value;
  } catch { /* Storage can be disabled. */ }
  return "high";
}

export function saveQuality(value) {
  try { localStorage.setItem(STORAGE_KEY, value); } catch { /* Keep the in-memory choice. */ }
}

// Limit total MSAA buffer size even when an external monitor has a high DPR.
export function gardenDensity(quality, width, height, dpr, constrained = false) {
  const pixels = Math.max(1, width * height);
  const maxRatio = Math.sqrt(8_294_400 / pixels);
  if (quality === "light") return Math.min(1, Math.sqrt(1_440_000 / pixels));
  if (quality === "ultra") return Math.min(2.5, Math.max(2, dpr), maxRatio);
  const target = constrained ? 1 : Math.min(2, Math.max(1.5, dpr));
  return Math.min(target, Math.max(1, Math.sqrt(4_665_600 / pixels)), maxRatio);
}

// Only sustained GPU pressure should switch HD to native resolution. The idle
// loop intentionally draws at ~15 Hz, so sample consecutive animation frames.
export function createFrameMonitor() {
  let slow = 0;
  let fast = 0;
  let constrained = false;
  return (seconds) => {
    slow = seconds > .052 ? slow + 1 : 0;
    fast = seconds > 0 && seconds < .021 ? fast + 1 : 0;
    if (slow >= 8) constrained = true;
    if (fast >= 90) constrained = false;
    return constrained;
  };
}
