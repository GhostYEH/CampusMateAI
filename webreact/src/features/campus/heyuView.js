import * as THREE from "three";
import { createHeyuPuppet } from "./heyuMotion.js";
import { registerPortrait } from "./heyuFlight.js";

export { heyuAnimator } from "./heyuMotion.js";

export function writeHeyuVertices(rig, position, state) {
  const amount = state.airborne || 0;
  if (!amount) {
    for (let i = 0; i < position.count; i++) position.setXYZ(i, rig.positions[2 * i], rig.positions[2 * i + 1], 0);
    return;
  }
  const phase = (state.beats || 0) * 2 * Math.PI;
  const lift = -Math.cos(phase - .48);
  const sweep = Math.sin(phase - .48);
  for (let i = 0; i < position.count; i++) {
    const x = rig.positions[2 * i], y = rig.positions[2 * i + 1];
    const wing = rig.span[i] * amount;
    if (wing) {
      const tip = wing * wing;
      position.setXYZ(i, x + wing * (.28 + .06 * lift), y + tip * (.09 * lift - .085 * sweep),
        tip * (.16 * sweep - .1));
    } else {
      // The feet fold up slightly under the belly when the wings open.
      const tuck = amount * THREE.MathUtils.smoothstep(-y, .4, .83);
      // A shallow curved surface keeps the face and scarf at different
      // depths in three-quarter view. The dock uses the exact flat export.
      const depth = amount * .18 * Math.max(0, 1 - 2.2 * x * x - 1.65 * y * y);
      position.setXYZ(i, x, y + tuck * .12, depth - tuck * .18);
    }
  }
}

export async function createHeyuActor(signal) {
  const puppet = await createHeyuPuppet(signal);
  if (!puppet) return;
  const { rig, atlas, animate } = puppet;
  const image = new THREE.Texture(atlas);
  image.colorSpace = THREE.SRGBColorSpace;
  image.needsUpdate = true;
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(new Float32Array(rig.positions.length / 2 * 3), 3);
  const color = new THREE.BufferAttribute(rig.colors, 4);
  geometry.setAttribute("position", position.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("color", color.setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute("uv", new THREE.BufferAttribute(rig.uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(rig.indices, 1));
  // Meshes occupy a single atlas in back-to-front order. Draw all
  // layers in one pass, without depth testing between overlapping parts.
  const material = new THREE.MeshBasicMaterial({
    map: image, vertexColors: true, transparent: true, side: THREE.DoubleSide,
    depthWrite: false, toneMapped: false, forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  function pose(dt, activity, px, py) {
    animate(dt, activity, px, py);
    writeHeyuVertices(rig, position, activity);
    position.needsUpdate = color.needsUpdate = true;
  }
  const dispose = () => {
    mesh.removeFromParent();
    geometry.dispose();
    material.dispose();
    material.map.dispose();
  };
  signal.addEventListener("abort", dispose, { once: true });
  function transfer(lifetime) {
    signal.removeEventListener("abort", dispose);
    lifetime.addEventListener("abort", dispose, { once: true });
  }
  return { mesh, pose, width: rig.width, height: rig.height, transfer };
}

// A docked portrait samples only the smaller levels of the GPU-generated
// sRGB mip chain. Copy those levels directly, without resizing the source
// image. Keep ample headroom for wing deformation and camera perspective.
export function fitPortraitTexture(renderer, material, signal) {
  const source = material.map;
  let level = 0;
  const restore = () => {
    if (level) material.map.dispose();
    material.map = source;
    level = 0;
  };
  renderer.domElement.addEventListener("webglcontextrestored", restore, { signal });
  return function fit(cssWidth) {
    const pixels = cssWidth * renderer.getPixelRatio();
    const target = pixels <= 176 ? 2 : pixels <= 352 ? 1 : 0;
    if (level === target) return;
    restore();
    if (!target) return;
    const size = source.image.width >> target;
    const map = new THREE.FramebufferTexture(size, size);
    map.colorSpace = source.colorSpace;
    map.minFilter = source.minFilter;
    map.magFilter = source.magFilter;
    map.generateMipmaps = true;
    renderer.initTexture(source);
    renderer.copyTextureToTexture(source, map, null, null, target, 0);
    // Three retains both framebuffer attachments after the copy. WebGL
    // keeps a deleted texture resident until the last attachment is gone.
    // Rebind two tiny stand-ins via the public API before releasing them.
    const read = new THREE.FramebufferTexture(1, 1);
    const write = new THREE.FramebufferTexture(1, 1);
    renderer.initTexture(read);
    renderer.copyTextureToTexture(read, write);
    read.dispose();
    write.dispose();
    material.map = map;
    level = target;
    source.dispose();
  };
}

// Keep the guide in the same render pass as its surroundings, above the
// scenery but below the HTML controls. No extra WebGL context or RAF loop.
export async function addHeyuOverlay(scene, renderer, signal) {
  const actor = await createHeyuActor(signal);
  if (!actor || signal.aborted) return;
  return overlay(actor, scene, renderer, signal);
}

function overlay(actor, scene, renderer, signal) {
  const { mesh } = actor;
  mesh.material.depthTest = false;
  mesh.material.fog = false;
  mesh.renderOrder = 100;
  mesh.visible = false;
  scene.add(mesh);
  const fit = fitPortraitTexture(renderer, mesh.material, signal);
  return { ...actor, fit };
}

// Losing the detached portrait context can stall the driver's other WebGL
// work. Dispose the portrait resources immediately and let the room finish
// its camera move before requesting context loss. Keep only the extension
// and canvas here, so the renderer and animation rig can be collected.
function retirePortrait(canvas, renderer, transferred) {
  renderer.dispose();
  if (canvas.isConnected) return;
  if (!transferred) {
    renderer.forceContextLoss();
    return;
  }
  const ext = renderer.getContext().getExtension("WEBGL_lose_context");
  if (ext) setTimeout(() => {
    if (!canvas.isConnected) ext.loseContext();
  }, 1200);
}

export async function mountHeyu(canvas, state, signal) {
  const actor = await createHeyuActor(signal);
  if (!actor || signal.aborted) return;
  const { mesh, pose, width, height } = actor;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  // The dock and walk share the rig and decoded pixels, but each context
  // must own its mip chain. The dock never needs a second full-size atlas.
  const walking = canvas.closest(".academy-viewport[data-status]");
  const portrait = walking ? mesh.clone() : mesh;
  if (walking) {
    portrait.material = mesh.material.clone();
    portrait.material.map = mesh.material.map.clone();
  }
  const fit = fitPortraitTexture(renderer, portrait.material, signal);
  const camera = new THREE.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .01, 4);
  camera.position.z = 1;
  const scene = new THREE.Scene();
  scene.add(portrait);
  let flying = false, transferred = false;
  let frame, last, visible = false, x = 0, y = 0, pointed = 0;
  let originX = 0, originY = 0;
  function pointer(event) {
    if (!visible || flying || event.pointerType === "touch") return;
    x = Math.tanh((event.clientX - originX) / 330);
    y = Math.tanh((originY - event.clientY) / 260);
    pointed = performance.now();
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (last && now - last < (state.current.light ? 60 : 32)) return;
    const dt = last ? Math.min(.08, (now - last) / 1000) : 1 / 30;
    last = now;
    const follow = pointed && now - pointed < 3600;
    const px = follow ? x : state.current.focus ? (state.current.left ? -.72 : .72) : .18;
    const py = follow ? y : .12;
    fit(canvas.width);
    pose(dt, state.current, px, py);
    renderer.render(scene, camera);
    if (!canvas.dataset.ready) canvas.dataset.ready = "true";
  }
  function sync() {
    cancelAnimationFrame(frame);
    last = undefined;
    if (!flying && visible && !document.hidden && !signal.aborted) frame = requestAnimationFrame(draw);
  }
  // The walking clone shares the texture and rig. An uninterrupted indoor
  // visit transfers ownership before the portrait's React cleanup runs.
  function handOver(scene, renderer) {
    const controller = new AbortController();
    actor.transfer(controller.signal);
    const carried = overlay(actor, scene, renderer, controller.signal);
    transferred = true;
    return { controller, actor: carried };
  }
  registerPortrait(canvas, mesh, pose, active => {
    flying = active;
    pointed = 0;
    if (!active && !signal.aborted) renderer.render(scene, camera);
    sync();
  }, signal, handOver);
  const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); });
  function measure() {
    const rect = canvas.getBoundingClientRect();
    originX = rect.left + rect.width / 2;
    originY = rect.top + rect.height * .43;
    const size = Math.ceil(rect.width * Math.min(3, Math.max(2, window.devicePixelRatio)));
    if (size && size !== canvas.width) {
      renderer.setSize(size, size, false);
      last = undefined;
    }
  }
  const resize = new ResizeObserver(measure);
  watch.observe(canvas);
  resize.observe(canvas);
  window.addEventListener("resize", measure, { signal });
  window.addEventListener("pointermove", pointer, { passive: true, signal });
  document.addEventListener("visibilitychange", sync, { signal });
  signal.addEventListener("abort", () => {
    cancelAnimationFrame(frame);
    watch.disconnect();
    resize.disconnect();
    if (walking) {
      portrait.material.map.dispose();
      portrait.material.dispose();
    }
    retirePortrait(canvas, renderer, transferred);
    delete canvas.dataset.ready;
  }, { once: true });
}
