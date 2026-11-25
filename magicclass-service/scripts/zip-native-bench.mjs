/**
 * Compare the shipped Node ZIP codec with the Rust N-API prototype.
 *
 * Usage: node --experimental-strip-types scripts/zip-native-bench.mjs
 * The native module is optional; without it only the Node timings print.
 */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { performance } from 'node:perf_hooks';

import { readZip, writeZip } from '../src/archive/zip.ts';

const require = createRequire(import.meta.url);
const nativePath = fileURLToPath(new URL('../native/zip-rs/dist/zip_native.node', import.meta.url));
let native = null;
try {
  native = require(nativePath);
} catch {
  console.log('native module missing; run cargo build in native/zip-rs and copy the dll to dist/zip_native.node');
}

const text = Buffer.from('课堂归档内容'.repeat(20_000), 'utf8');
const random = Buffer.alloc(512 * 1024);
let state = 0x12345678;
for (let index = 0; index < random.length; index += 1) {
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  random[index] = state & 0xff;
}
const entries = [
  { name: 'manifest.json', data: Buffer.from('{"format":"campusmate.maic","format_version":2}', 'utf8') },
  { name: 'stages/stg_bench.json', data: text },
  { name: 'resources/blob.bin', data: random },
];
const when = new Date('2026-01-01T00:00:00.000Z');
const modifiedAt = when.getTime();
const iterations = 40;

function measure(label, action, rounds = iterations) {
  for (let index = 0; index < 3; index += 1) action();
  const started = performance.now();
  for (let index = 0; index < rounds; index += 1) action();
  return { label, ms: (performance.now() - started) / rounds };
}

const nodeBytes = writeZip(entries, { modifiedAt: when });
const nodeRead = readZip(nodeBytes);
console.log(`node write bytes=${nodeBytes.length}`);

const rows = [measure('node write', () => writeZip(entries, { modifiedAt: when }))];
rows.push(measure('node read', () => readZip(nodeBytes)));
if (native) {
  const nativeBytes = native.writeZip(entries, modifiedAt);
  const nativeRead = native.readZip(nativeBytes);
  const bytesEqual = nodeBytes.equals(nativeBytes);
  const sameContent = nodeRead.length === nativeRead.length && nodeRead.every((entry, index) => (
    entry.name === nativeRead[index].name && entry.data.equals(nativeRead[index].data)
  ));
  console.log(`rust write bytes=${nativeBytes.length} byte_equal=${bytesEqual} content_equal=${sameContent}`);
  rows.push(measure('rust write', () => native.writeZip(entries, modifiedAt)));
  rows.push(measure('rust read', () => native.readZip(nativeBytes)));
  rows.push(measure('rust read(node)', () => native.readZip(nodeBytes)));
  rows.push(measure('node read(rust)', () => readZip(nativeBytes)));
}

for (const row of rows) console.log(`${row.label}: ${row.ms.toFixed(2)} ms`);
