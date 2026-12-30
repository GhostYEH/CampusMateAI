import { useSyncExternalStore } from "react";
import { readPreferences } from "../../features/settings/settingsPreferences.js";

function guideEnabled() {
  try { return readPreferences().showGuide; } catch { return true; }
}

function subscribe(sync) {
  window.addEventListener("storage", sync);
  window.addEventListener("campus-guide-change", sync);
  return () => {
    window.removeEventListener("storage", sync);
    window.removeEventListener("campus-guide-change", sync);
  };
}

export function useGuideEnabled() {
  return useSyncExternalStore(subscribe, guideEnabled, () => true);
}
