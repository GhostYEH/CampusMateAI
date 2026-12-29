import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

const BASE = "/assets/campus/";
export const STUDENT_MODELS = ["char-student-01", "explorer_pack"];
// Only share the encoded models. Each scene owns its material instances,
// skeleton, animation state and GPU resources.
const glbBufferCache = new Map();

function fetchGlbBuffer(key) {
  let pending = glbBufferCache.get(key);
  if (!pending) {
    pending = fetch(BASE + key + ".glb").then(res => {
      if (!res.ok) throw new Error(`Failed to load ${key}.glb (${res.status})`);
      return res.arrayBuffer();
    }).catch(err => {
      glbBufferCache.delete(key);
      throw err;
    });
    glbBufferCache.set(key, pending);
  }
  return pending;
}

export async function loadModels(keys, signal) {
  const loader = new GLTFLoader();
  const entries = await Promise.all([...keys].map(async key => {
    const buffer = await fetchGlbBuffer(key);
    signal?.throwIfAborted();
    return [key, await loader.parseAsync(buffer, BASE)];
  }));
  return Object.fromEntries(entries);
}

export function createStudent(models, paint) {
  const character = models["char-student-01"];
  const student = character.scene;
  const bag = models.explorer_pack.scene;
  bag.children[0].material = paint;
  student.getObjectByName("UpperChest")?.add(bag);
  student.scale.multiplyScalar(1.16);
  student.rotation.y = Math.PI;
  const mixer = new THREE.AnimationMixer(student);
  const actions = Object.fromEntries(character.animations.filter(clip => ["idle", "walk", "run"].includes(clip.name))
    .map(clip => [clip.name, mixer.clipAction(clip)]));
  actions.idle.play();
  return { student, mixer, actions };
}
