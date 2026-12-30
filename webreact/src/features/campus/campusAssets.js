import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { fetchGlbBuffer, MODEL_BASE } from "./modelBuffers.js";
export { STUDENT_MODELS } from "./modelBuffers.js";

export async function loadModels(keys, signal) {
  const loader = new GLTFLoader();
  const entries = await Promise.all([...keys].map(async key => {
    const buffer = await fetchGlbBuffer(key);
    signal?.throwIfAborted();
    return [key, await loader.parseAsync(buffer, MODEL_BASE)];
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
