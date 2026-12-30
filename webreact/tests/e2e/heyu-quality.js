import * as THREE from "three";
import { createHeyuActor, fitPortraitTexture } from "../../src/features/campus/heyuView.js";

// Render the same posed mesh twice with identical camera, MSAA and lights.
// This is separate from timing runs because readPixels stalls the pipeline.
export async function compare() {
  const controller = new AbortController();
  const actor = await createHeyuActor(controller.signal);
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  const gl = renderer.getContext();
  const { mesh, pose, width, height } = actor;
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .01, 4);
  camera.position.z = 1;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const source = mesh.material.map;
  const fit = fitPortraitTexture(renderer, mesh.material, controller.signal);
  const { FileReferences } = await (await fetch("/assets/campus/heyu/Heyu.model3.json")).json();
  // The reference uses the original HTMLImageElement upload, independent
  // of any pre-flipping or decoder conversions in the production path.
  const original = await new THREE.TextureLoader().loadAsync("/assets/campus/heyu/" + FileReferences.Textures[0]);
  original.colorSpace = THREE.SRGBColorSpace;
  const report = { frames: 0, pixels: 0, changed: 0, max: 0, levels: [] };
  function draw(map, pixels, size) {
    mesh.material.map = map;
    renderer.render(scene, camera);
    gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  }
  try {
    for (const size of [60, 90, 112, 132, 156, 168, 172, 176, 180, 192, 216, 240, 256, 288, 296, 312, 330, 352]) {
      renderer.setSize(size, size, false);
      fit(size);
      const atlas = mesh.material.map;
      report.levels.push(atlas.image.width);
      const before = new Uint8Array(size * size * 4);
      const after = new Uint8Array(before.length);
      let visible = 0;
      for (const motion of Object.keys(FileReferences.Motions)) {
        const flying = motion === "Fly";
        const state = {
          activity: flying ? "fly" : "idle", cue: flying ? undefined : { motion },
          airborne: flying ? 1 : 0, flightBank: -.2, flightYaw: -.2, flightPitch: .6, beats: 0,
        };
        for (let i = 0; i < 6; i++) {
          state.beats += .21;
          pose(.16, state, .38, -.21);
          mesh.rotation.z = i * .063;
          draw(original, before, size);
          draw(atlas, after, size);
          for (let j = 0; j < after.length; j += 4) {
            if (after[j + 3]) visible++;
            const delta = Math.max(Math.abs(before[j] - after[j]), Math.abs(before[j + 1] - after[j + 1]),
              Math.abs(before[j + 2] - after[j + 2]), Math.abs(before[j + 3] - after[j + 3]));
            if (delta) report.changed++;
            report.max = Math.max(report.max, delta);
          }
          report.frames++;
          report.pixels += size * size;
        }
      }
      if (!visible || gl.getError() !== gl.NO_ERROR) throw new Error("Guide render failed at " + size);
    }
    fit(512);
    if (mesh.material.map !== source) throw new Error("Full atlas not restored after zoom");
    return report;
  } finally {
    original.dispose();
    controller.abort();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
