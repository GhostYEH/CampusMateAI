// This MediaPipe release uses importScripts for its Wasm loader. Keep the
// worker classic and load both ES modules from the application's local assets.
let analyze;
self.onmessage = async ({ data: { assets, frame, checkPhone } }) => {
  try {
    if (assets) {
      const vision = await import(/* @vite-ignore */ assets.bundle);
      const { createVision } = await import(/* @vite-ignore */ assets.evidence);
      const files = await vision.FilesetResolver.isSimdSupported() ? assets.simd : assets.scalar;
      analyze = await createVision(vision, files, assets);
      self.postMessage({ ready: true });
    } else {
      self.postMessage({ sample: analyze(frame, checkPhone) });
    }
  } catch {
    self.postMessage({ failed: true });
  } finally {
    frame?.close();
  }
};
