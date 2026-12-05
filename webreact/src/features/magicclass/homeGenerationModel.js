export const ADAPTIVE_GENERATION_MODE = "adaptive";

export function topicGenerationMode(fusion) {
  return fusion?.state === "ready" && fusion.capabilities?.includes("adaptive-generation")
    ? ADAPTIVE_GENERATION_MODE : "slide";
}
