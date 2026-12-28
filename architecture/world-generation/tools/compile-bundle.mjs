#!/usr/bin/env node
/**
 * compile-bundle.mjs — WorldSpec → RuntimeWorldBundle 编译器（v0，冻结合同 world-contract/1.0.0）
 *
 * 职责边界（最小风险版）：
 *  - 只做确定性转换与校验，不生成教学内容、不调用 LLM、不改源 WorldSpec 文件。
 *  - world-spec/1.0 只在 bundle 快照内补齐 v2 视图字段，源文件字节不变。
 *  - 产出 bundle.json / world-spec.json(快照) / asset-manifest.json(裁剪) / compile-report.json。
 *
 * 用法：
 *  node architecture/world-generation/tools/compile-bundle.mjs \
 *    --spec <world-spec.json> --manifest <asset-manifest.json> \
 *    --out <dir> [--mode legacy|generic] [--course-id id] [--chapter-id id] [--entry-spawn id]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const BUNDLE_VERSION = 'runtime-world-bundle/1.0';
const GENERIC_INTERIOR_SCENE = 'generic.interior';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) { out[key] = next; i++; } else { out[key] = true; }
  }
  return out;
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(obj, null, 2) + '\n', 'utf8');
}

/** 稳定序列化：对象键排序、数组保序。用于 specHash。 */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

function sha256(text) {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/** v1 → 编译期 v2 视图补齐（只作用于快照，不写回源文件）。 */
function normalizeSpec(source, { courseId, chapterId }) {
  const spec = JSON.parse(JSON.stringify(source));
  const added = [];
  const add = (key, value) => { if (spec[key] === undefined) { spec[key] = value; added.push(key); } };

  add('revision', 0);
  add('courseId', courseId || 'course.rank-basin');
  add('chapterId', chapterId || 'chap.rank-basin.base');
  add('chapters', [{
    chapterId: spec.chapterId,
    title: spec.title || '基础章节',
    status: 'released',
    isBase: true,
    order: 0,
    addedInRevision: 0
  }]);
  add('expansion', { mode: 'single-file', baseRevision: spec.revision || 0, patchIds: [], policy: 'append-only' });
  add('compatibility', { minRuntimeSchema: String(spec.schemaVersion || 'world-spec/1.0') });
  add('dialogues', []);
  if (!Array.isArray(spec.spawnPoints) && spec.spawnPoints == null) { spec.spawnPoints = {}; added.push('spawnPoints'); }
  return { spec, added };
}

function pickEntrySpawn(spec, preferId) {
  const spawns = spec.spawnPoints && typeof spec.spawnPoints === 'object' ? spec.spawnPoints : {};
  const ids = Object.keys(spawns);
  if (preferId && spawns[preferId]) return { spawnId: preferId, spawn: spawns[preferId] };
  const playerStart = ids.find((id) => (spawns[id].spawnType || '') === 'player-start');
  const picked = playerStart || ids[0];
  if (!picked) return null;
  return { spawnId: picked, spawn: spawns[picked] };
}

function collectAssetIds(spec) {
  const ids = new Set();
  const addRef = (ref) => {
    if (!ref) return;
    if (typeof ref === 'string') ids.add(ref);
    else if (typeof ref === 'object' && ref.assetId) ids.add(ref.assetId);
  };
  for (const ref of spec.assetReferences || []) if (ref && ref.assetId) ids.add(ref.assetId);
  for (const lm of spec.landmarks || []) (lm.assetRefs || []).forEach(addRef);
  for (const b of spec.buildings || []) { addRef(b.assetId); (b.assetRefs || []).forEach(addRef); }
  for (const it of spec.interiors || []) {
    (it.assetRefs || []).forEach(addRef);
    for (const o of it.layoutObjects || []) addRef(o.assetId);
  }
  for (const x of spec.interactables || []) (x.assetRefs || []).forEach(addRef);
  for (const n of spec.npcs || []) addRef(n.characterAssetId);
  return [...ids].sort();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.spec || !args.manifest || !args['out']) {
    console.error('用法: compile-bundle.mjs --spec <spec.json> --manifest <manifest.json> --out <dir> [--mode legacy|generic]');
    process.exit(2);
  }
  const specPath = path.resolve(args.spec);
  const manifestPath = path.resolve(args.manifest);
  const outDir = path.resolve(args['out']);
  const source = readJson(specPath);
  const manifestDoc = readJson(manifestPath);

  const warnings = [];
  const errors = [];
  const mode = String(args.mode || (source.worldId === 'world.rank-basin' ? 'legacy' : 'generic'));
  const { spec, added } = normalizeSpec(source, {
    courseId: args['course-id'],
    chapterId: args['chapter-id']
  });

  const entry = pickEntrySpawn(spec, args['entry-spawn']);
  if (!entry) errors.push('spawnPoints 为空，无法确定入口场景');
  if (entry && !entry.spawn.scene) errors.push('入口出生点缺少 scene 字段');

  // 资产裁剪：只保留本世界实际引用的资产。
  const wanted = new Set(collectAssetIds(spec));
  const allAssets = manifestDoc.assets || [];
  const assets = allAssets.filter((a) => wanted.has(a.id));
  const missingInManifest = [...wanted].filter((id) => !assets.some((a) => a.id === id));
  if (missingInManifest.length) {
    errors.push(`以下 assetId 在 manifest 中不存在: ${missingInManifest.join(', ')}`);
  }
  const unreferenced = allAssets.filter((a) => !wanted.has(a.id)).map((a) => a.id);

  const interiorSceneMap = {};
  const interiorIds = [];
  for (const it of spec.interiors || []) {
    const id = it.interiorId;
    if (!id) { warnings.push('存在无 interiorId 的室内'); continue; }
    interiorIds.push(id);
    interiorSceneMap[id] = mode === 'legacy' ? id : GENERIC_INTERIOR_SCENE;
  }
  const sceneKeys = [...new Set([...interiorIds.map((id) => interiorSceneMap[id]), entry ? entry.spawn.scene : 'outdoor.main'])].filter(Boolean);

  const specHash = sha256(canonical(spec));
  const bundle = {
    bundleVersion: BUNDLE_VERSION,
    worldId: spec.worldId,
    courseId: spec.courseId,
    chapterId: spec.chapterId,
    worldRevision: Number(spec.revision || 0),
    schemaVersion: spec.schemaVersion,
    worldSpec: spec,
    assetManifest: {
      manifestVersion: 'runtime-asset-manifest/1.0',
      generatedAt: new Date().toISOString(),
      sourceIndex: path.relative(process.cwd(), manifestPath).replace(/\\/g, '/'),
      styleProfile: manifestDoc.styleProfile || {},
      counts: { assets: assets.length, referenced: wanted.size, unreferencedInSource: unreferenced.length },
      assets
    },
    entryScene: entry ? { sceneKey: entry.spawn.scene, spawnId: entry.spawnId, position: entry.spawn.position, facing: entry.spawn.facing } : { sceneKey: 'outdoor.main', spawnId: 'spawn.missing' },
    interiorSceneMap,
    sceneKeys,
    generatedAt: new Date().toISOString(),
    specHash,
    appliedPatches: [],
    sourceRefs: {
      generatorVersion: 'compile-bundle/0.1.0',
      assetIndexVersion: String(manifestDoc.schemaVersion || ''),
      specFile: path.basename(specPath)
    },
    extensions: { runtime: { mode } }
  };

  if (errors.length) {
    writeJson(path.join(outDir, 'compile-report.json'), { ok: false, errors, warnings, mode, addedFields: added });
    console.error('编译失败:\n- ' + errors.join('\n- '));
    process.exit(1);
  }

  writeJson(path.join(outDir, 'bundle.json'), bundle);
  writeJson(path.join(outDir, 'world-spec.snapshot.json'), spec);
  writeJson(path.join(outDir, 'asset-manifest.json'), bundle.assetManifest);
  const report = {
    ok: true,
    worldId: spec.worldId,
    courseId: spec.courseId,
    chapterId: spec.chapterId,
    revision: bundle.worldRevision,
    schemaVersion: spec.schemaVersion,
    mode,
    specHash,
    addedFields: added,
    counts: {
      regions: (spec.regions || []).length,
      buildings: (spec.buildings || []).length,
      interiors: (spec.interiors || []).length,
      npcs: (spec.npcs || []).length,
      quests: (spec.quests || []).length,
      activities: (spec.activities || []).length,
      interactables: (spec.interactables || []).length,
      portals: (spec.portals || []).length,
      assetReferences: (spec.assetReferences || []).length,
      manifestAssets: assets.length
    },
    unreferencedAssets: unreferenced.length,
    warnings,
    errors: []
  };
  writeJson(path.join(outDir, 'compile-report.json'), report);
  console.log(`[compile-bundle] OK ${spec.worldId} rev=${bundle.worldRevision} mode=${mode} assets=${assets.length} out=${outDir}`);
  if (warnings.length) console.log('[compile-bundle] warnings: ' + warnings.join('; '));
}

main();
