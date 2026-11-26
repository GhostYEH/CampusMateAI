import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const file = process.argv[2] ?? new URL('../native/spatial-projection-rs/target/wasm32-unknown-unknown/release/classroom_spatial_projection.wasm', import.meta.url);
const bytes = await readFile(file);
const { instance } = await WebAssembly.instantiate(bytes);
const { memory, vertex_buffer, project_batch } = instance.exports;
const yaw = .65, pitch = .36;
const [a, b, c, d] = [Math.sin(yaw), Math.cos(yaw), Math.sin(pitch), Math.cos(pitch)];
const camera = [b, 0, -a, -a*c, d, -b*c, a*d, c, b*d, 320, 240, 150];

function projectJs(vertices, [rx, ry, rz, ux, uy, uz, dx, dy, dz, cx, cy, scale]) {
  for (let i = 0; i < vertices.length; i += 3) {
    const x = vertices[i], y = vertices[i + 1], z = vertices[i + 2];
    vertices[i] = cx + (x*rx + y*ry + z*rz)*scale;
    vertices[i + 1] = cy - (x*ux + y*uy + z*uz)*scale;
    vertices[i + 2] = x*dx + y*dy + z*dz;
  }
}

for (const spheres of [1, 16]) {
  const values = [];
  for (let object = 0; object < spheres; object++) {
    for (let ring = 0; ring <= 10; ring++) {
      const height = -.5 * Math.cos(ring * Math.PI / 10);
      const radius = .5 * Math.sin(ring * Math.PI / 10);
      for (let side = 0; side < 16; side++) {
        const angle = side * 2 * Math.PI / 16;
        values.push(object / 2 + radius * Math.cos(angle), height, radius * Math.sin(angle));
      }
    }
  }
  const input = Float64Array.from(values);
  const js = new Float64Array(input.length);
  const wasm = new Float64Array(memory.buffer, vertex_buffer(), input.length);
  const runJs = () => { js.set(input); projectJs(js, camera); };
  const runWasm = () => { wasm.set(input); project_batch(input.length / 3, ...camera); };
  runJs();
  runWasm();
  assert.deepEqual(wasm, js);
  assert.equal(project_batch(16 * 176 + 1, ...camera), 0);

  const medians = [runJs, runWasm].map((run) => {
    for (let i = 0; i < 5000; i++) run();
    const measurements = Array.from({ length: 5 }, () => {
      const start = performance.now();
      for (let i = 0; i < 10000; i++) run();
      return (performance.now() - start) / 10;
    }).sort((left, right) => left - right);
    return measurements[2].toFixed(2);
  });
  console.log(`${input.length / 3} vertices: JavaScript ${medians[0]} µs, Rust/Wasm ${medians[1]} µs per batch`);
}
