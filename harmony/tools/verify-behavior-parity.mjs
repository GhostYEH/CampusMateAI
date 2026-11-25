/**
 * Cross-language parity check: ArkTS preprocessor formulas vs the Rust core.
 *
 * Usage:
 *   node harmony/tools/verify-behavior-parity.mjs --oracle <behavior-oracle.exe>
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { parseArgs } from 'node:util';

const SIZE = 224;
const PLANE = SIZE * SIZE;
const FRAME_SIZE = 3 * PLANE;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

const { values } = parseArgs({ options: { oracle: { type: 'string' }, bench: { type: 'boolean' } } });
if (!values.oracle) throw new Error('--oracle is required');

function toNchw(frame) {
  if (frame.width <= 0 || frame.height <= 0 || frame.pixels.length < frame.width * frame.height * 4) return undefined;
  const box = expandedBox(frame.personBox, frame.width, frame.height);
  if (box === undefined) return undefined;
  const output = new Float32Array(FRAME_SIZE);
  const roiWidth = box.right - box.left;
  const roiHeight = box.bottom - box.top;
  for (let y = 0; y < SIZE; y += 1) {
    const sourceY = Math.min(frame.height - 1, Math.max(0, box.top + (y + 0.5) * roiHeight / SIZE - 0.5));
    const y0 = Math.floor(sourceY);
    const y1 = Math.min(frame.height - 1, y0 + 1);
    const yWeight = sourceY - y0;
    for (let x = 0; x < SIZE; x += 1) {
      const sourceX = Math.min(frame.width - 1, Math.max(0, box.left + (x + 0.5) * roiWidth / SIZE - 0.5));
      const x0 = Math.floor(sourceX);
      const x1 = Math.min(frame.width - 1, x0 + 1);
      const xWeight = sourceX - x0;
      const topLeft = (y0 * frame.width + x0) * 4;
      const topRight = (y0 * frame.width + x1) * 4;
      const bottomLeft = (y1 * frame.width + x0) * 4;
      const bottomRight = (y1 * frame.width + x1) * 4;
      const target = y * SIZE + x;
      for (let channel = 0; channel < 3; channel += 1) {
        const top = frame.pixels[topLeft + channel] * (1 - xWeight) + frame.pixels[topRight + channel] * xWeight;
        const bottom = frame.pixels[bottomLeft + channel] * (1 - xWeight) + frame.pixels[bottomRight + channel] * xWeight;
        const pixel = top * (1 - yWeight) + bottom * yWeight;
        output[channel * PLANE + target] = (pixel / 255.0 - MEAN[channel]) / STD[channel];
      }
    }
  }
  return output;
}

function expandedBox(input, width, height) {
  const rawWidth = input.right - input.left;
  const rawHeight = input.bottom - input.top;
  if (rawWidth < 2 || rawHeight < 2) return undefined;
  const extraX = rawWidth * 0.10;
  const extraY = rawHeight * 0.10;
  const box = {
    left: Math.max(0, input.left - extraX),
    top: Math.max(0, input.top - extraY),
    right: Math.min(width, input.right + extraX),
    bottom: Math.min(height, input.bottom + extraY),
  };
  return box.right - box.left >= 2 && box.bottom - box.top >= 2 ? box : undefined;
}

function toChw(frame) {
  if (frame.width <= 0 || frame.height <= 0 || frame.pixels.length < frame.width * frame.height * 4) return undefined;
  const output = new Float32Array(FRAME_SIZE);
  for (let y = 0; y < SIZE; y += 1) {
    const sourceY = Math.min(frame.height - 1, Math.max(0, (y + 0.5) * frame.height / SIZE - 0.5));
    const y0 = Math.floor(sourceY);
    const y1 = Math.min(frame.height - 1, y0 + 1);
    const yWeight = sourceY - y0;
    for (let x = 0; x < SIZE; x += 1) {
      const sourceX = Math.min(frame.width - 1, Math.max(0, (x + 0.5) * frame.width / SIZE - 0.5));
      const x0 = Math.floor(sourceX);
      const x1 = Math.min(frame.width - 1, x0 + 1);
      const xWeight = sourceX - x0;
      const topLeft = (y0 * frame.width + x0) * 4;
      const topRight = (y0 * frame.width + x1) * 4;
      const bottomLeft = (y1 * frame.width + x0) * 4;
      const bottomRight = (y1 * frame.width + x1) * 4;
      const target = y * SIZE + x;
      for (let channel = 0; channel < 3; channel += 1) {
        const top = frame.pixels[topLeft + channel] * (1 - xWeight) + frame.pixels[topRight + channel] * xWeight;
        const bottom = frame.pixels[bottomLeft + channel] * (1 - xWeight) + frame.pixels[bottomRight + channel] * xWeight;
        output[channel * PLANE + target] = top * (1 - yWeight) + bottom * yWeight;
      }
    }
  }
  return output;
}

function pixels(width, height, generate) {
  const output = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [red, green, blue, alpha] = generate(x, y);
      const offset = (y * width + x) * 4;
      output[offset] = red;
      output[offset + 1] = green;
      output[offset + 2] = blue;
      output[offset + 3] = alpha;
    }
  }
  return output;
}

const fixtures = [
  {
    name: 'solid-red-37x29',
    frame: { width: 37, height: 29, pixels: pixels(37, 29, () => [255, 0, 0, 255]),
      personBox: { left: 5, top: 4, right: 30, bottom: 24 } },
  },
  {
    name: 'gradient-61x41',
    frame: { width: 61, height: 41, pixels: pixels(61, 41, (x, y) => [x * 4, y * 6, (x + y) * 2, 255]),
      personBox: { left: 3.5, top: 2.25, right: 55.5, bottom: 36.75 } },
  },
  {
    name: 'single-column-1x9',
    nchw: false,
    frame: { width: 1, height: 9, pixels: pixels(1, 9, (x, y) => [y * 20, 255 - y * 20, 0, 255]),
      personBox: { left: 0, top: 0, right: 1, bottom: 8 } },
  },
  {
    name: 'single-pixel-1x1',
    nchw: false,
    frame: { width: 1, height: 1, pixels: pixels(1, 1, () => [13, 57, 211, 255]),
      personBox: { left: 0, top: 0, right: 1, bottom: 1 } },
  },
  {
    name: 'edge-roi-100x40',
    frame: { width: 100, height: 40, pixels: pixels(100, 40, (x, y) => [(x * 3) % 256, (y * 7) % 256, (x + y) % 256, 255]),
      personBox: { left: -4, top: 2, right: 96, bottom: 44 } },
  },
  {
    name: 'fractional-roi',
    frame: { width: 48, height: 32, pixels: pixels(48, 32, (x, y) => [(x * 5 + y) % 256, x % 256, y % 256, 255]),
      personBox: { left: 10.5, top: 6.25, right: 33.75, bottom: 25.5 } },
  },
];

const work = mkdtempSync(join(tmpdir(), 'behavior-parity-'));
try {
  for (const fixture of fixtures) {
    const frame = fixture.frame;
    const rawPath = join(work, `${fixture.name}.raw`);
    writeFileSync(rawPath, Buffer.from(frame.pixels));
    const nchwOut = join(work, `${fixture.name}.nchw.f32`);
    const chwOut = join(work, `${fixture.name}.chw.f32`);
    const box = frame.personBox;
    if (fixture.nchw !== false) {
      execFileSync(values.oracle, [
        'nchw', rawPath, String(frame.width), String(frame.height),
        String(box.left), String(box.top), String(box.right), String(box.bottom), nchwOut,
      ]);
    }
    execFileSync(values.oracle, ['chw', rawPath, String(frame.width), String(frame.height), chwOut]);
    for (const [kind, expected, outputPath] of [
      ['nchw', fixture.nchw === false ? undefined : toNchw(frame), nchwOut],
      ['chw', toChw(frame), chwOut],
    ]) {
      if (expected === undefined) continue;
      const bytes = readFileSync(outputPath);
      const actual = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length / 4);
      if (expected === undefined || actual.length !== expected.length) throw new Error(`${fixture.name} ${kind}: missing output`);
      let maxDelta = 0;
      let exact = true;
      for (let index = 0; index < expected.length; index += 1) {
        if (expected[index] !== actual[index]) exact = false;
        maxDelta = Math.max(maxDelta, Math.abs(expected[index] - actual[index]));
      }
      const tolerance = kind === 'nchw' ? 1e-5 : 1e-4;
      if (maxDelta > tolerance) throw new Error(`${fixture.name} ${kind}: max delta ${maxDelta} > ${tolerance}`);
      console.log(`${fixture.name} ${kind}: ${expected.length} values, exact=${exact}, max_delta=${maxDelta}`);
    }
  }
  if (values.bench) {
    const frame = {
      width: 640,
      height: 480,
      pixels: pixels(640, 480, (x, y) => [(x * 4) % 256, (y * 6) % 256, (x + y) % 256, 255]),
      personBox: { left: 10, top: 8, right: 620, bottom: 460 },
    };
    for (let index = 0; index < 5; index += 1) {
      toNchw(frame);
      toChw(frame);
    }
    const started = performance.now();
    for (let index = 0; index < 100; index += 1) toNchw(frame);
    const nchwMs = (performance.now() - started) / 100;
    const startedChw = performance.now();
    for (let index = 0; index < 100; index += 1) toChw(frame);
    const chwMs = (performance.now() - startedChw) / 100;
    console.log(`js 640x480: nchw=${nchwMs.toFixed(3)} ms chw=${chwMs.toFixed(3)} ms`);
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
