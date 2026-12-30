import { preloadModels, STUDENT_MODELS } from "../modelBuffers.js";

let enginePromise;

export function preloadCampusRoom() {
  if (!enginePromise) {
    enginePromise = import("./roomView.js").catch(error => {
      enginePromise = undefined;
      throw error;
    });
    preloadModels(STUDENT_MODELS);
  }
  return enginePromise;
}
