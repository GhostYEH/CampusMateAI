#!/usr/bin/env node
/**
 * publish-world.mjs — 把 RuntimeWorldBundle 发布为 Godot 客户端运行时数据。
 *
 * 用法：
 *   node godot-client/tools/publish-world.mjs --bundle <bundle.json 路径>
 *
 * 动作：
 *   1. 校验 bundle JSON 结构（必须含 worldSpec）；
 *   2. 写每世界副本 data/bundle.<worldId>.json；仅 rank-basin 同步覆盖默认 data/bundle.json；
 *   3. 从 bundle.assetManifest 生成按世界隔离的 data/asset-manifest-world.<worldId>.json；
 *   4. upsert data/worlds.json 世界索引（含 data/templates/bundles/ 下模板 bundle），并同步 build/web/worlds.json。
 *
 * 只读约束（文件所有权）：
 *   - 不写 godot-client/data/asset-manifest.json：模板批次导出器负责的全局资产库（冻结）；
 *     运行时资产解析只使用 bundle 内嵌 assetManifest。
 *   - 不复制/覆盖 godot-client/assets/models/*.glb（资产导出器负责）。
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, copyFileSync, renameSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const GODOT_CLIENT_DIR = resolve(__dirname, "..");
const DATA_DIR = resolve(GODOT_CLIENT_DIR, "data");
const DEFAULT_WORLD_ID = "world.rank-basin";

function parseArgs(argv) {
  const args = { bundle: null, out: GODOT_CLIENT_DIR };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--bundle") args.bundle = argv[i + 1];
    else if (argv[i] === "--out") args.out = argv[i + 1];
    else if (argv[i].startsWith("--bundle=")) args.bundle = argv[i].split("=")[1];
  }
  return args;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf-8"));
}

// 内置索引只读。用户目录可能尚未发布过课程，或仅包含本机发布的增量记录。
export function readWorldIndex(dataDir = DATA_DIR, { strict = false } = {}) {
  let index = { schemaVersion: "runtime-world-index/1.0" };
  const records = new Map();
  for (const name of ["worlds.default.json", "worlds.json"]) {
    const file = resolve(dataDir, name);
    if (!existsSync(file)) continue;
    try {
      const source = readJson(file);
      if (!Array.isArray(source?.worlds) || source.worlds.some(w => !w?.worldId)) {
        throw new Error("缺少有效的世界记录");
      }
      index = { ...index, ...source };
      for (const record of source.worlds) records.set(record.worldId, record);
    } catch (error) {
      // 读取仍可展示另一份索引。发布时遇到损坏的文件须停止，避免覆盖历史。
      if (strict) throw new Error(`无法读取 ${name}，已停止发布：${error.message}`);
    }
  }
  return { ...index, worlds: [...records.values()] };
}

function writeJsonAtomically(filename, value) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(value, null, 2), "utf8");
    renameSync(temporary, filename);
  } finally {
    rmSync(temporary, { force: true });
  }
}

function bundleRecord(bundle, bundleRelPath) {
  const spec = bundle.worldSpec ?? {};
  const runtime = bundle.extensions?.runtime ?? {};
  const manifest = bundle.assetManifest ?? { assets: [] };
  const worldId = String(bundle.worldId ?? spec.worldId ?? "");
  return {
    worldId,
    title: String(spec.title ?? worldId),
    courseId: String(spec.courseId ?? bundle.courseId ?? ""),
    chapterId: String(spec.chapterId ?? bundle.chapterId ?? ""),
    worldRevision: Number.isInteger(bundle.worldRevision) ? bundle.worldRevision : 0,
    mode: runtime.mode ?? (worldId === DEFAULT_WORLD_ID ? "legacy" : "generic"),
    entryScene: bundle.entryScene ?? {},
    manifestCount: Array.isArray(manifest.assets) ? manifest.assets.length : 0,
    ...(spec.extensions?.teaching?.studio ? { studio: true } : {}),
    bundlePath: bundleRelPath,
    publishedAt: new Date().toISOString()
  };
}

function upsertRecord(index, record) {
  const existing = index.worlds.findIndex((w) => String(w.worldId) === record.worldId);
  if (existing >= 0) index.worlds[existing] = record;
  else index.worlds.push(record);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.bundle) {
    console.error("[publish-world] 缺少 --bundle <path>");
    process.exit(2);
  }
  const bundlePath = resolve(process.cwd(), args.bundle);
  if (!existsSync(bundlePath)) {
    console.error(`[publish-world] bundle 不存在: ${bundlePath}`);
    process.exit(2);
  }

  const bundle = readJson(bundlePath);
  if (typeof bundle !== "object" || bundle === null || Array.isArray(bundle)) {
    console.error("[publish-world] bundle 顶层必须是对象");
    process.exit(2);
  }
  if (typeof bundle.worldSpec !== "object" || bundle.worldSpec === null) {
    console.error("[publish-world] bundle 缺少 worldSpec 快照");
    process.exit(2);
  }

  const dataDir = resolve(args.out, "data");
  const webDir = resolve(args.out, "build", "web");
  mkdirSync(dataDir, { recursive: true });
  mkdirSync(webDir, { recursive: true });

  const worldId = String(bundle.worldId ?? bundle.worldSpec?.worldId ?? "");
  if (!/^world\.[a-z0-9._-]+$/i.test(worldId) || bundle.worldSpec.worldId !== worldId) {
    console.error("[publish-world] 世界标识无效或不一致");
    process.exit(2);
  }
  const indexPath = resolve(dataDir, "worlds.json");
  const index = readWorldIndex(dataDir, { strict: true });
  const perWorldRel = `data/bundle.${worldId}.json`;
  const perWorldOut = resolve(dataDir, `bundle.${worldId}.json`);
  writeJsonAtomically(perWorldOut, bundle);

  // 默认启动 bundle 仅由 rank-basin 覆盖；其他世界通过索引 bundlePath 进入，不抢占默认件。
  if (worldId === DEFAULT_WORLD_ID) {
    writeJsonAtomically(resolve(dataDir, "bundle.json"), bundle);
  }

  // 按世界隔离的清单副本；不触碰全局冻结主清单 asset-manifest.json。
  const manifest = bundle.assetManifest ?? { manifestVersion: "runtime-asset-manifest/1.0", assets: [] };
  const worldManifestOut = resolve(dataDir, `asset-manifest-world.${worldId}.json`);
  writeJsonAtomically(worldManifestOut, manifest);

  // 世界索引（upsert by worldId，多世界共存）。
  upsertRecord(index, bundleRecord(bundle, perWorldRel));

  // 发现当前输出目录的新模板，保留已有的发布时间和同名世界的用户发布记录。
  const templateDir = resolve(dataDir, "templates", "bundles");
  if (existsSync(templateDir)) {
    for (const file of readdirSync(templateDir)) {
      if (!file.endsWith(".bundle.json")) continue;
      try {
        const tpl = readJson(resolve(templateDir, file));
        const record = bundleRecord(tpl, `data/templates/bundles/${file}`);
        if (!index.worlds.some(w => w.worldId === record.worldId)) index.worlds.push(record);
      } catch (err) {
        console.warn(`[publish-world] 模板 bundle 跳过: ${file} (${err.message})`);
      }
    }
  }

  writeJsonAtomically(indexPath, index);
  writeJsonAtomically(resolve(webDir, "worlds.json"), index);
  const tplIndexSrc = resolve(dataDir, "templates", "index.json");
  if (existsSync(tplIndexSrc)) {
    copyFileSync(tplIndexSrc, resolve(webDir, "templates-index.json"));
  }

  console.log(`[publish-world] published ${worldId} (mode=${bundleRecord(bundle, perWorldRel).mode}, revision=${bundleRecord(bundle, perWorldRel).worldRevision})`);
  console.log(`  per-world bundle -> ${perWorldOut}`);
  if (worldId === DEFAULT_WORLD_ID) console.log(`  default bundle  -> ${resolve(dataDir, "bundle.json")}`);
  console.log(`  world manifest  -> ${worldManifestOut} (${Array.isArray(manifest.assets) ? manifest.assets.length : 0} assets)`);
  console.log(`  index           -> ${indexPath}`);
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))) main();
