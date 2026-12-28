/**
 * util.mjs — World Generator 共享工具（确定性、零依赖）
 * 仅本模块内使用；不读取、不打印任何密钥。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export function repoRoot() {
  // tools/lib/util.mjs -> ../../../../..
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
}

export function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const body = JSON.stringify(obj, null, 2) + '\n';
  fs.writeFileSync(p, body, { encoding: 'utf8', flag: 'w' });
}

/** 无 BOM UTF-8 文本写入（G: 盘写入统一走此函数）。 */
export function writeText(p, text) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text, { encoding: 'utf8', flag: 'w' });
}

export function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith('--')) { out[key] = next; i += 1; } else { out[key] = true; }
  }
  return out;
}

/** assetId(点号) -> slug(连字符)，与 asset-index / runtime manifest 约定一致。 */
export function slugFromId(id) {
  return String(id).replace(/\./g, '-');
}

/** 稳定字符串散列（32 位整数），用于确定性 seed。 */
export function hashString(str) {
  let h = 2166136261;
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** mulberry32 确定性 PRNG：同 seed 同序列。 */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a += 0x6D2B79F5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 规范化序列化：对象键排序、数组保序；用于 specHash。 */
export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

export function sha256Hex(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

export function specHash(spec) {
  return sha256Hex(canonical(spec));
}

export function nowIso() {
  return new Date().toISOString();
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/** 坐标是否在 AABB bounds 内（含 0.01 容差）。 */
export function insideBounds(bounds, x, z) {
  if (!bounds) return true;
  const tol = 0.01;
  const { x: bx, z: bz } = bounds;
  if (bx && (x < bx[0] - tol || x > bx[1] + tol)) return false;
  if (bz && (z < bz[0] - tol || z > bz[1] + tol)) return false;
  return true;
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/** 计时辅助：返回 [start, elapsedMs]。 */
export function timer() {
  const t0 = process.hrtime.bigint();
  return {
    elapsedMs() { return Number(process.hrtime.bigint() - t0) / 1e6; },
  };
}