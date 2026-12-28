/**
 * asset/asset-retriever.mjs — 资产装配审计（Agent C）
 *
 * 复用只读资产库：architecture/asset-database/asset-index.json（138 件，冻结）。
 * 不随机替换资产；缺失资产如实列入 missing，绝不伪装成已完成。
 *
 * 导出：
 *   auditBundleAssets(bundleOrPath, options = {}) -> {
 *     ok, bundleId, totalRefs, uniqueAssetIds, resolved,
 *     missing: [{ assetId, usedBy, reason }],
 *     requested: [{ assetId, usedBy, reason, fallback }],
 *     checks: [{ assetId, fileExists, glbBytes, category, usageFit,
 *                scaleHints, orientationHint, hasMaterial, collisionState,
 *                license, flags }],
 *     summary: { resolvedRate, missingCount, categoryCount, duplicateRefs }
 *   }
 *
 * CLI：node asset/asset-retriever.mjs --bundle <p> --out <r.json> [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(HERE, '..', '..', '..');
const INDEX_PATH = path.join(PROJECT_ROOT, 'architecture', 'asset-database', 'asset-index.json');

const ASSET_KEY_RE = /^(assetId|assetRef|assetRefs|prefabAssetId|characterAssetId|requestedCharacterAssetId|rewardAssetId|modelAssetId|iconAssetId)$/i;

let _indexCache = null;

function loadIndex() {
  if (_indexCache) return _indexCache;
  const raw = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  const byId = new Map((raw.assets || []).map((a) => [a.assetId, a]));
  _indexCache = { raw, byId };
  return _indexCache;
}

function readBundle(bundleOrPath) {
  if (bundleOrPath && typeof bundleOrPath === 'object') return bundleOrPath;
  return JSON.parse(fs.readFileSync(bundleOrPath, 'utf8'));
}

/** 递归收集 bundle 内所有资产引用，保留使用位置（usedBy）。 */
function collectRefs(bundle) {
  const refs = [];
  const walk = (obj, locator) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((x, i) => walk(x, `${locator}[${i}]`));
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (ASSET_KEY_RE.test(k)) {
        if (typeof v === 'string' && v.trim()) {
          refs.push({ assetId: v.trim(), usedBy: `${locator}.${k}`, field: k });
        } else if (Array.isArray(v)) {
          v.forEach((x) => {
            if (typeof x === 'string' && x.trim()) {
              refs.push({ assetId: x.trim(), usedBy: `${locator}.${k}`, field: k });
            }
          });
        }
      }
      walk(v, `${locator}.${k}`);
    }
  };
  walk(bundle.worldSpec || bundle, '$');
  return refs;
}

/** 依据使用位置推断期望用途类别，用于类别/用途匹配检查。 */
function expectedCategory(usedBy, field) {
  if (/characterAssetId|npc/i.test(usedBy) || field === 'characterAssetId') return 'character';
  if (/building|prefab/i.test(usedBy)) return 'structure';
  if (/interactable|landmark|prop|deco|furn|eq|int\./i.test(usedBy)) return 'prop';
  return 'general';
}

function usageFit(rec, usedBy, field) {
  const want = expectedCategory(usedBy, field);
  if (!rec) return 'unknown';
  const cats = new Set([rec.category, ...(rec.categories || [])]);
  const cat = String(rec.category || '').toLowerCase();
  if (want === 'character') {
    return cat === 'character' || /char|npc/i.test(rec.assetId) ? 'match' : 'review';
  }
  if (want === 'structure') {
    return cats.has('structure') || /arch|env|building/i.test(cat) ? 'match' : 'review';
  }
  if (want === 'prop') {
    return ['furniture', 'equipment', 'interactive', 'decoration', 'structure'].some((c) => cats.has(c)) ? 'match' : 'review';
  }
  return 'unknown';
}

function resolveGlbPath(rec) {
  if (!rec.filePath || path.isAbsolute(rec.filePath)) return null;
  const file = path.resolve(PROJECT_ROOT, rec.filePath);
  const approved = path.join(PROJECT_ROOT, 'assets', 'approved') + path.sep;
  return file.startsWith(approved) ? file : null;
}

export function auditBundleAssets(bundleOrPath, options = {}) {
  const bundle = readBundle(bundleOrPath);
  const { byId } = loadIndex();
  const refs = collectRefs(bundle);

  const missingAssetIds = new Set(
    ((bundle.worldSpec && bundle.worldSpec.missingAssets) || []).map((m) => m.requestId || m.assetId).filter(Boolean),
  );

  const checks = [];
  const missing = [];
  const requested = [];
  const seen = new Map();

  let glbRefCount = 0;
  let resolvedCount = 0;
  const categorySet = new Set();

  for (const ref of refs) {
    const { assetId, usedBy, field } = ref;
    const rec = byId.get(assetId);

    // 程序化占位（胶囊/无人机）：设计使然的运行时占位，不是 GLB 资产，不计入缺失。
    if (assetId.startsWith('procedural.')) {
      if (!seen.has(assetId)) {
        seen.set(assetId, true);
        checks.push({
          assetId,
          fileExists: null,
          glbBytes: null,
          category: 'procedural-placeholder',
          usageFit: 'unknown',
          scaleHints: null,
          orientationHint: null,
          hasMaterial: null,
          collisionState: null,
          license: null,
          flags: ['procedural-placeholder'],
        });
      }
      continue;
    }

    // 角色资产“申请项”：未入库但已登记到 missingAssets 并声明 fallback，不计入 GLB 缺失分母。
    if (field === 'requestedCharacterAssetId') {
      const documented = missingAssetIds.has(assetId);
      const fallback = (bundle.worldSpec?.missingAssets || []).find((m) => (m.requestId || m.assetId) === assetId)?.fallback || null;
      requested.push({ assetId, usedBy, reason: documented ? 'character asset requested; fallback declared in missingAssets' : 'character asset requested; not in index', fallback });
      continue;
    }

    glbRefCount += 1;

    if (!rec) {
      missing.push({ assetId, usedBy, reason: 'assetId 不在 138 件资产索引中' });
      if (!seen.has(assetId)) {
        seen.set(assetId, true);
        checks.push({
          assetId,
          fileExists: false,
          glbBytes: 0,
          category: null,
          usageFit: 'unknown',
          scaleHints: null,
          orientationHint: null,
          hasMaterial: null,
          collisionState: null,
          license: null,
          flags: ['not-in-index'],
        });
      }
      continue;
    }

    const glbPath = resolveGlbPath(rec);
    let fileExists = false;
    let glbBytes = 0;
    try {
      const st = fs.statSync(glbPath);
      fileExists = st.isFile();
      glbBytes = fileExists ? st.size : 0;
    } catch {
      fileExists = false;
    }

    const flags = [];
    if (!fileExists) flags.push('glb-missing');
    else if (glbBytes <= 0) flags.push('glb-empty');

    if (!fileExists || glbBytes <= 0) {
      missing.push({ assetId, usedBy, reason: `GLB 文件缺失或为空（${rec.filePath || '未知路径'}）` });
    } else {
      resolvedCount += 1;
      categorySet.add(rec.category);
    }

    if (!seen.has(assetId)) {
      seen.set(assetId, true);
      const license = rec.license || {};
      checks.push({
        assetId,
        fileExists,
        glbBytes,
        category: rec.category || null,
        usageFit: usageFit(rec, usedBy, field),
        scaleHints: rec.dimensions
          ? { size: [rec.dimensions.width, rec.dimensions.height, rec.dimensions.depth], unit: rec.dimensions.unit || 'm' }
          : null,
        orientationHint: rec.forwardAxis || null,
        hasMaterial: Array.isArray(rec.materials) ? rec.materials.length > 0 : Boolean(rec.materialCount),
        collisionState: rec.collisionStatus || null,
        license: license.spdx || null,
        flags,
      });
    }
  }

  const totalRefs = refs.length;
  const uniqueAssetIds = [...new Set(refs.map((r) => r.assetId))];
  const duplicateRefs = totalRefs - uniqueAssetIds.length;
  const resolvedRate = glbRefCount === 0 ? 1 : Number((resolvedCount / glbRefCount).toFixed(4));

  return {
    ok: missing.length === 0,
    bundleId: bundle.worldId || bundle.worldSpec?.worldId || null,
    totalRefs,
    uniqueAssetIds: uniqueAssetIds.length,
    resolved: resolvedCount,
    missing,
    requested,
    checks,
    summary: {
      resolvedRate,
      missingCount: missing.length,
      categoryCount: categorySet.size,
      duplicateRefs,
    },
  };
}

function parseArgs(argv) {
  const out = { bundle: null, out: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--bundle') out.bundle = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--json') out.json = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.bundle) {
    console.error('用法: node asset/asset-retriever.mjs --bundle <bundle.json> [--out <report.json>] [--json]');
    process.exit(2);
  }
  const report = auditBundleAssets(args.bundle);
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  if (args.json || !args.out) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`asset audit: ok=${report.ok} resolvedRate=${report.summary.resolvedRate} missing=${report.summary.missingCount}`);
  }
  process.exit(report.ok ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
