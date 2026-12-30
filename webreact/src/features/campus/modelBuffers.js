import { unpackAsset } from "./packedAsset.js";

export const MODEL_BASE = "/assets/campus/";
export const STUDENT_MODELS = ["char-student-01", "explorer_pack"];

// Cache bytes, never a live skeleton, material or texture. A failed download
// leaves no entry behind, so a later visit can retry.
const buffers = new Map();
const packed = import.meta.campusModels;

async function download(key) {
  const url = packed?.[key];
  if (url && typeof DecompressionStream !== "undefined") {
    try {
      return await unpackAsset(url);
    } catch { /* Fall back to the source GLB if this host or decoder fails. */ }
  }
  const response = await fetch(MODEL_BASE + key + ".glb");
  if (!response.ok) throw new Error(`Failed to load ${key}.glb (${response.status})`);
  return response.arrayBuffer();
}

export function fetchGlbBuffer(key) {
  if (!buffers.has(key)) {
    buffers.set(key, download(key).catch(error => {
      buffers.delete(key);
      throw error;
    }));
  }
  return buffers.get(key);
}

// Begin transfers alongside the renderer chunk. Parsing can start as soon
// as each individual model arrives. Only the actual loader reports errors.
export function preloadModels(keys) {
  for (const key of keys) fetchGlbBuffer(key).catch(() => {});
}
