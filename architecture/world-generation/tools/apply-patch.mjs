/**
 * apply-patch.mjs — WorldPatch 原子应用器
 *
 * 流程（临时目录 → 校验 → 替换；失败回滚，不改原始 bundle）：
 *  1. 读 base bundle 与 WorldPatch；校验 worldId、baseRevision、targetRevision=base+1。
 *  2. 深拷贝 worldSpec，按 operations 应用 add / update / unlock / deprecate / replace。
 *  3. revision 推进到 targetRevision，重算 specHash，登记 appliedPatches。
 *  4. 候选产物写入临时目录；调用 schema 校验器自检（spec + manifest + patch）。
 *  5. 校验通过才原子替换目标 bundle；否则删除临时产物，原 bundle 保持不变。
 *
 * 用法：
 *  node apply-patch.mjs --bundle <bundle.json> --patch <patch.json> --out <bundle.json>
 *    [--manifest <asset-manifest.json>] [--spec-out <world-spec.json>] [--report <report.json>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readJson, writeJson, parseArgs, deepClone, specHash, nowIso, repoRoot,
} from './lib/util.mjs';
import { loadIndex, toRuntimeRecord } from './asset-selector.mjs';

const COLLECTIONS = {
  region: ['regions', 'regionId'],
  path: ['paths', 'pathId'],
  building: ['buildings', 'buildingId'],
  interior: ['interiors', 'interiorId'],
  landmark: ['landmarks', 'landmarkId'],
  npc: ['npcs', 'npcId'],
  dialogue: ['dialogues', 'dialogueId'],
  quest: ['quests', 'questId'],
  activity: ['activities', 'activityId'],
  interactable: ['interactables', 'interactableId'],
  assessment: ['assessmentPlan', 'assessmentId'],
  assetReference: ['assetReferences', 'assetId'],
  portal: ['portals', 'portalId'],
  chapter: ['chapters', 'chapterId'],
  learningMapping: ['learningMappings', 'objectiveId'],
};

function findEntity(spec, entityType, entityId) {
  const col = COLLECTIONS[entityType];
  if (!col) return null;
  const [key, idKey] = col;
  const list = spec[key] || [];
  return list.find((x) => x && x[idKey] === entityId) || null;
}

function mergeDeep(target, value) {
  if (Array.isArray(value)) return deepClone(value);
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && target[k] && typeof target[k] === 'object') {
        mergeDeep(target[k], v);
      } else {
        target[k] = deepClone(v);
      }
    }
    return target;
  }
  return value;
}

function applyOperation(spec, op) {
  const { op: action, entityType, entityId, value, condition, replacedBy } = op;
  const col = COLLECTIONS[entityType];

  if (entityType === 'spawnPoint') {
    spec.spawnPoints = spec.spawnPoints || {};
    if (action === 'add' || action === 'replace') spec.spawnPoints[entityId] = deepClone(value);
    else if (action === 'update') mergeDeep(spec.spawnPoints[entityId] || {}, value);
    return;
  }

  if (!col) throw new Error(`apply-patch: 不支持的实体类型 ${entityType}`);
  const [key, idKey] = col;
  spec[key] = spec[key] || [];
  const existing = findEntity(spec, entityType, entityId);

  switch (action) {
    case 'add': {
      if (existing) throw new Error(`apply-patch: add 实体已存在 ${entityId}`);
      spec[key].push(deepClone(value));
      break;
    }
    case 'update': {
      if (!existing) throw new Error(`apply-patch: update 实体不存在 ${entityId}`);
      mergeDeep(existing, value);
      break;
    }
    case 'replace': {
      if (!existing) throw new Error(`apply-patch: replace 实体不存在 ${entityId}`);
      const idx = spec[key].indexOf(existing);
      spec[key][idx] = deepClone(value);
      break;
    }
    case 'unlock': {
      if (entityType !== 'region') throw new Error('apply-patch: unlock 仅支持 region');
      if (!existing) throw new Error(`apply-patch: unlock 区域不存在 ${entityId}`);
      existing.unlockCondition = deepClone(condition);
      break;
    }
    case 'deprecate': {
      if (!existing) throw new Error(`apply-patch: deprecate 实体不存在 ${entityId}`);
      existing.revision = existing.revision || {};
      existing.revision.deprecatedIn = spec.revision;
      if (replacedBy) existing.revision.replacedBy = replacedBy;
      existing.revision.stability = 'deprecated';
      break;
    }
    default:
      throw new Error(`apply-patch: 未知操作 ${action}`);
  }
}

function runValidator(specPath, manifestPath, patchPath) {
  const root = repoRoot();
  const validator = path.join(root, 'architecture', 'schema', 'validate-world.mjs');
  const args = [validator, specPath];
  if (manifestPath) args.push('--manifest', manifestPath);
  if (patchPath) args.push('--patch', patchPath);
  args.push('--json');
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
  let report = null;
  try { report = JSON.parse(res.stdout || '{}'); } catch { report = { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }] }; }
  return { exitCode: res.status ?? 1, report };
}

function runBundleValidator(bundlePath) {
  const root = repoRoot();
  const validator = path.join(root, 'architecture', 'schema', 'validate-world.mjs');
  const res = spawnSync(process.execPath, [validator, '--bundle', bundlePath, '--json'], { encoding: 'utf8' });
  let report = null;
  try { report = JSON.parse(res.stdout || '{}'); } catch {
    report = { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }], warnings: [] };
  }
  return { exitCode: res.status ?? 1, report };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.bundle || !args.patch || !args.out) {
    console.error('用法: apply-patch.mjs --bundle <bundle.json> --patch <patch.json> --out <bundle.json> [--manifest m] [--spec-out s] [--report r]');
    process.exit(2);
  }
  const bundlePath = path.resolve(args.bundle);
  const patchPath = path.resolve(args.patch);
  const outPath = path.resolve(args.out);
  const manifestPath = args.manifest ? path.resolve(args.manifest) : null;
  const specOut = args['spec-out'] ? path.resolve(args['spec-out']) : null;
  const reportPath = args.report ? path.resolve(args.report) : null;

  const baseBundle = readJson(bundlePath);
  const patch = readJson(patchPath);

  // revision 与身份校验。
  const baseRevision = Number(baseBundle.worldRevision ?? baseBundle.worldSpec?.revision ?? 0);
  const targetRevision = baseRevision + 1;
  if (patch.worldId !== baseBundle.worldId) throw new Error(`worldId 不一致: patch=${patch.worldId} bundle=${baseBundle.worldId}`);
  if (Number(patch.baseRevision) !== baseRevision) throw new Error(`baseRevision 不匹配: patch=${patch.baseRevision} bundle=${baseRevision}`);
  if (Number(patch.targetRevision) !== targetRevision) throw new Error(`targetRevision 必须为 ${targetRevision}`);

  const spec = deepClone(baseBundle.worldSpec);
  const appliedOps = [];
  for (const op of patch.operations || []) {
    applyOperation(spec, op);
    appliedOps.push(`${op.op}:${op.entityType}:${op.entityId}`);
  }

  // 推进 revision 与编译元数据。
  spec.revision = targetRevision;
  spec.updatedAt = nowIso();
  // 按候选实体重算 worldScale 计数，避免补丁新增区域/室内/建筑后计数漂移。
  spec.worldScale = spec.worldScale || {};
  spec.worldScale.outdoorRegionCount = (spec.regions || []).length;
  spec.worldScale.interiorCount = (spec.interiors || []).length;
  spec.worldScale.buildingCount = (spec.buildings || []).length;

  const nextBundle = deepClone(baseBundle);
  nextBundle.worldSpec = spec;
  nextBundle.worldRevision = targetRevision;
  nextBundle.generatedAt = nowIso();
  nextBundle.specHash = specHash(spec);
  nextBundle.appliedPatches = [...(baseBundle.appliedPatches || []), {
    patchId: patch.patchId,
    revision: targetRevision,
    appliedAt: nextBundle.generatedAt,
    checksum: nextBundle.specHash,
  }];
  nextBundle.extensions = nextBundle.extensions || {};
  nextBundle.extensions['patch-ids'] = [...(nextBundle.extensions['patch-ids'] || []), patch.patchId];

  // 合并补丁新增资产到 bundle.assetManifest，保证候选清单完整。
  const patchAssetIds = (patch.operations || [])
    .filter((o) => o.entityType === 'assetReference')
    .map((o) => o.entityId);
  const manifestDoc = nextBundle.assetManifest || { manifestVersion: 'runtime-manifest/1.0', assets: [] };
  manifestDoc.assets = manifestDoc.assets || [];
  const haveIds = new Set(manifestDoc.assets.map((a) => a.id).filter(Boolean));
  const index = loadIndex();
  for (const id of patchAssetIds) {
    if (haveIds.has(id)) continue;
    const entry = index.assets.get(id);
    if (entry) {
      const rec = toRuntimeRecord(entry);
      if (rec.slug) rec.files.glb = `models/${rec.slug}.glb`;
      manifestDoc.assets.push(rec); haveIds.add(id);
    }
  }
  nextBundle.assetManifest = manifestDoc;

  // 临时目录：候选产物先落盘，校验通过再原子替换。
  const tmpDir = path.join(path.dirname(outPath), `.patch-tmp-${process.pid}`);
  fs.mkdirSync(tmpDir, { recursive: true });
  const tmpBundle = path.join(tmpDir, 'bundle.json');
  const tmpSpec = path.join(tmpDir, 'world-spec.json');
  const tmpBaseSpec = path.join(tmpDir, 'world-spec.base.json');
  const tmpManifest = path.join(tmpDir, 'asset-manifest.json');
  writeJson(tmpSpec, spec);
  writeJson(tmpBaseSpec, baseBundle.worldSpec);
  writeJson(tmpBundle, nextBundle);
  writeJson(tmpManifest, manifestDoc);

  // 补丁语义校验对照基线 spec；候选 spec 单独跑一遍语义/可达性校验。
  const patchValidation = runValidator(tmpBaseSpec, tmpManifest, patchPath);
  const candidateValidation = runValidator(tmpSpec, tmpManifest, null);
  const bundleValidation = runBundleValidator(tmpBundle);
  const allErrors = [
    ...(patchValidation.report.errors || []),
    ...(candidateValidation.report.errors || []),
    ...(bundleValidation.report.errors || []),
  ];
  const ok = patchValidation.exitCode === 0 && candidateValidation.exitCode === 0 &&
    bundleValidation.exitCode === 0 && allErrors.length === 0;

  if (!ok) {
    fs.rmSync(tmpDir, { recursive: true, force: true });
    const report = {
      ok: false, worldId: baseBundle.worldId, baseRevision, targetRevision,
      patchId: patch.patchId, appliedOps,
      validator: { patchExitCode: patchValidation.exitCode, candidateExitCode: candidateValidation.exitCode, bundleExitCode: bundleValidation.exitCode, errors: allErrors, warnings: [...(patchValidation.report.warnings || []), ...(candidateValidation.report.warnings || []), ...(bundleValidation.report.warnings || [])] },
      rolledBack: true,
    };
    if (reportPath) writeJson(reportPath, report);
    console.error('[apply-patch] 校验失败，已回滚：');
    console.error(JSON.stringify(report.validator.errors, null, 2));
    process.exit(1);
  }

  // 原子替换：同目录 rename。
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.renameSync(tmpBundle, outPath);
  if (specOut) writeJson(specOut, spec);
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const report = {
    ok: true, worldId: baseBundle.worldId, baseRevision, targetRevision,
    patchId: patch.patchId, appliedOps,
    validator: { patchExitCode: patchValidation.exitCode, candidateExitCode: candidateValidation.exitCode, bundleExitCode: bundleValidation.exitCode, counts: bundleValidation.report.counts || candidateValidation.report.counts || {} },
    out: outPath,
  };
  if (reportPath) writeJson(reportPath, report);
  console.log(`[apply-patch] OK ${baseBundle.worldId} rev ${baseRevision}->${targetRevision} patch=${patch.patchId} out=${outPath}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();