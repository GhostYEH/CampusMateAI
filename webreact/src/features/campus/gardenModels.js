import { ACADEMY } from "./academyMap.js";
import { STUDENT_MODELS } from "./modelBuffers.js";

export const LEAVES = ["elm", "spruce", "blossom", "shrub", "verge_rose", "meadow", "far_elm", "far_spruce"];
export const FLOWERS = ["verge_blue", "verge_coral", "verge_gold", "verge_rose"];
export const MODELS = new Set([
  ...ACADEMY.map(p => p.model), ...LEAVES, ...FLOWERS,
  "lamp", "lotus", "rushes", "coping", "rail_garden", "verge_bench", "rock", "balloon", ...STUDENT_MODELS,
]);
