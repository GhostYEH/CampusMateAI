/**
 * compile-template-bundles.mjs — 六模板 WorldSpec → RuntimeWorldBundle 批量编译 + 知识绑定。
 *
 * 流程（每份模板，源模板文件字节不变，所有改动只落在 build 副本与 bundle 快照）：
 *  1. 读 godot-client/data/templates/index.json 的 templateId，匹配 base-worlds 下模板 spec。
 *  2. 副本注入 courseId / chapterId / revision=0；按 activityIds 生成任务目标（Q1）。
 *  3. knowledge-binder 绑定知识槽 → mappings / assessments / coverage（副本内合并）。
 *  4. 资产清单：优先真实调用 export_runtime_manifest.py，失败降级直读 asset-index。
 *  5. 调 compile-bundle.mjs（CLI 兼容）编译 bundle；后处理 entryScene / interiorSceneMap，
 *     重算 specHash。
 *  6. validate-world.mjs --bundle 自检；全部 6/6 PASS 才允许发布到 godot-client 模板 bundles。
 *
 * 用法：
 *  node compile-template-bundles.mjs [--publish] [--ld <design.json>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readJson, writeJson, deepClone, parseArgs, repoRoot, specHash, slugFromId,
} from './lib/util.mjs';
import {
  loadIndex, buildRuntimeManifest, hasExporter, exporterPath,
} from './asset-selector.mjs';
import { bindKnowledge, loadLearningKnowledge } from './knowledge-binder.mjs';

const TOOLS_DIR = path.dirname(fileURLToPath(import.meta.url));
const COMPILER = path.join(TOOLS_DIR, 'compile-bundle.mjs');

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

/** Q1：在副本里为每个任务的 activityIds 生成目标；源模板不动。 */
function injectQuestObjectives(spec) {
  const actMap = new Map((spec.activities || []).map((a) => [a.activityId, a]));
  let generated = 0;
  for (const q of spec.quests || []) {
    const objectives = (q.activityIds || []).map((actId, i) => {
      const act = actMap.get(actId);
      return {
        objectiveId: `obj.${actId}`,
        title: act?.title || actId,
        description: act?.title || actId,
        type: 'apply',
        knowledgePointIds: act?.knowledgePointIds || [],
        activityIds: [actId],
        assessmentId: null,
        required: true,
        order: i,
      };
    });
    q.objectives = objectives;
    q.objectiveIds = objectives.map((o) => o.objectiveId);
    generated += objectives.length;
  }
  return generated;
}

function normalizeManifestPaths(manifestDoc) {
  for (const a of manifestDoc.assets || []) {
    if (a.slug && a.files?.glb) a.files.glb = `models/${a.slug}.glb`;
    if (a.slug && a.files?.preview) { const ext = a.files.preview.split('.').pop(); a.files.preview = `previews/${a.slug}.${ext}`; }
    if (a.slug && a.files?.thumbnail) { const ext = a.files.thumbnail.split('.').pop(); a.files.thumbnail = `thumbnails/${a.slug}.${ext}`; }
  }
  return manifestDoc;
}

function resolveEntryScene(spec, indexEntry) {
  const spawns = spec.spawnPoints || {};
  const spawn = spawns['spawn.player.start'];
  let sceneKey = spawn?.scene;
  const idxScene = indexEntry?.entryScene || '';
  if (/^(region|interior|generic)\./.test(idxScene)) sceneKey = idxScene;
  if (!sceneKey) sceneKey = spec.regions?.[0]?.regionId;
  return {
    sceneKey,
    spawnId: 'spawn.player.start',
    position: spawn?.position,
    facing: spawn?.facing,
  };
}

function findBaseWorld(root, templateId) {
  const baseDir = path.join(root, 'architecture', 'world-templates', 'base-worlds');
  const dirs = fs.readdirSync(baseDir, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name);
  for (const dir of dirs) {
    const specPath = path.join(baseDir, dir, 'world-spec.json');
    if (!fs.existsSync(specPath)) continue;
    const spec = readJson(specPath);
    if (spec.extensions?.template?.templateId === templateId) return { dir, specPath, sourceSpec: spec };
  }
  for (const dir of dirs) {
    const specPath = path.join(baseDir, dir, 'world-spec.json');
    if (!fs.existsSync(specPath)) continue;
    const spec = readJson(specPath);
    if (spec.worldId === `world.template.${dir}`) return { dir, specPath, sourceSpec: spec };
  }
  return null;
}

function runValidator(bundlePath) {
  const root = repoRoot();
  const validator = path.join(root, 'architecture', 'schema', 'validate-world.mjs');
  const res = spawnSync(process.execPath, [validator, '--bundle', bundlePath, '--json'], { encoding: 'utf8' });
  let report = null;
  try { report = JSON.parse(res.stdout || '{}'); } catch {
    report = { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }], warnings: [] };
  }
  return { exitCode: res.status ?? 1, report };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = repoRoot();
  const indexPath = path.join(root, 'godot-client', 'data', 'templates', 'index.json');
  const buildRoot = path.join(root, 'architecture', 'world-generation', 'build', 'templates');
  const ldPath = args.ld || path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'learning-design.json');
  const kps = loadLearningKnowledge(ldPath);
  const indexDoc = readJson(indexPath);
  const index = loadIndex();

  const results = [];
  for (const entry of indexDoc.templates || []) {
    const tplId = entry.templateId;
    const found = findBaseWorld(root, tplId);
    if (!found) { results.push({ templateId: tplId, pass: false, errors: [{ code: 'NO-SOURCE', message: '未匹配到 base-worlds 模板 spec' }] }); continue; }
    const { dir: prefix, specPath, sourceSpec } = found;
    const outDir = path.join(buildRoot, prefix);
    fs.mkdirSync(outDir, { recursive: true });

    // 1) 副本注入身份（源文件字节不变）
    const spec = deepClone(sourceSpec);
    const courseId = `course.${prefix}`;
    const chapterId = `chap.${prefix}.base`;
    spec.courseId = courseId;
    spec.chapterId = chapterId;
    spec.revision = 0;

    // 2) 任务目标注入（Q1）
    const objectivesGenerated = injectQuestObjectives(spec);

    // 3) 知识绑定（副本内合并 mappings / assessments / coverage）
    const binder = bindKnowledge(spec, { kps, chapterId });

    const workSpecPath = path.join(outDir, 'world-spec.json');
    writeJson(workSpecPath, spec);

    // 4) 资产清单：优先真实导出器，失败降级直读目录。
    const manifestPath = path.join(outDir, 'asset-manifest.json');
    const referenced = collectAssetIds(spec);
    let exporterStatus = 'degraded-direct-index';
    let exporterSummary = null;
    if (hasExporter(root)) {
      const py = exporterPath(root);
      const res = spawnSync('python', [py, '--world-spec', workSpecPath, '--out', manifestPath], { encoding: 'utf8' });
      if (res.status === 0) {
        exporterStatus = 'exporter';
        try { exporterSummary = JSON.parse(res.stdout); } catch { exporterSummary = { raw: res.stdout }; }
      }
    }
    if (exporterStatus !== 'exporter') {
      const manifest = buildRuntimeManifest(index.assets, referenced, { sourceIndex: 'architecture/asset-database/asset-index.json', exporter: 'degraded-direct-index' });
      writeJson(manifestPath, manifest);
    }
    const manifestDoc = readJson(manifestPath);
    normalizeManifestPaths(manifestDoc);
    writeJson(manifestPath, manifestDoc);
    const assetFailures = referenced.filter((id) => !manifestDoc.assets.some((a) => a.id === id));

    // 5) 调既有编译器（CLI 兼容）
    const compileRes = spawnSync(process.execPath, [
      COMPILER, '--spec', workSpecPath, '--manifest', manifestPath, '--out', outDir,
      '--mode', 'generic', '--course-id', courseId, '--chapter-id', chapterId,
      '--entry-spawn', 'spawn.player.start',
    ], { encoding: 'utf8' });

    const bundlePath = path.join(outDir, 'bundle.json');
    if (compileRes.status !== 0 || !fs.existsSync(bundlePath)) {
      results.push({ templateId: tplId, prefix, pass: false, compileExit: compileRes.status, errors: [{ code: 'COMPILE', message: (compileRes.stderr || compileRes.stdout).trim() }] });
      continue;
    }

    // 6) 后处理 bundle 副本：entryScene / interiorSceneMap / specHash
    const bundle = readJson(bundlePath);
    bundle.entryScene = resolveEntryScene(spec, entry);
    const interiorSceneMap = {};
    for (const it of spec.interiors || []) interiorSceneMap[it.interiorId] = 'generic.interior';
    bundle.interiorSceneMap = interiorSceneMap;
    bundle.sceneKeys = [...new Set([...Object.values(interiorSceneMap), bundle.entryScene.sceneKey].filter(Boolean))];
    bundle.worldSpec = spec;
    bundle.specHash = specHash(spec);
    writeJson(bundlePath, bundle);
    writeJson(path.join(outDir, 'world-spec.snapshot.json'), spec);

    // 绑定产物落盘
    writeJson(path.join(outDir, 'bindings.json'), {
      templateId: tplId, worldId: spec.worldId, chapterId, courseId,
      knowledgeSource: path.relative(root, ldPath).replace(/\\/g, '/'),
      slots: binder.bindings,
      counts: {
        bindings: binder.bindings.length,
        mappings: binder.mappings.length,
        assessments: binder.assessments.length,
        coverage: binder.coverage.length,
        objectivesGenerated,
      },
    });

    // 7) 校验
    const validation = runValidator(bundlePath);
    const counts = validation.report.counts || {};
    results.push({
      templateId: tplId, prefix, worldId: spec.worldId, title: entry.title,
      mode: 'generic', pass: validation.report.ok !== false && validation.exitCode === 0,
      exitCode: validation.exitCode,
      objectivesGenerated,
      mappings: binder.mappings.length,
      assetFailures,
      counts,
      entryScene: bundle.entryScene,
      assets: bundle.assetManifest?.assets?.length || 0,
      errors: validation.report.errors || [],
      warnings: validation.report.warnings || [],
      exporter: exporterStatus,
      bundlePath: path.relative(root, bundlePath).replace(/\\/g, '/'),
    });
  }

  const passCount = results.filter((r) => r.pass).length;
  const summary = {
    generatedAt: new Date().toISOString(),
    total: results.length,
    passCount,
    allPass: passCount === results.length && results.length === 6,
    results: results.map((r) => ({
      templateId: r.templateId, worldId: r.worldId, title: r.title, pass: r.pass,
      objectivesGenerated: r.objectivesGenerated, mappings: r.mappings,
      assetFailures: r.assetFailures?.length || 0, assets: r.assets,
      errors: r.errors?.length || 0, warnings: r.warnings?.length || 0,
      entryScene: r.entryScene, bundlePath: r.bundlePath,
    })),
  };
  writeJson(path.join(buildRoot, 'compile-summary.json'), summary);

  for (const r of results) {
    console.log(`[template] ${r.templateId} pass=${r.pass} objectives=${r.objectivesGenerated} mappings=${r.mappings} assets=${r.assets} failures=${r.assetFailures?.length || 0} errors=${r.errors?.length || 0} warnings=${r.warnings?.length || 0}`);
  }
  console.log(`[compile-template-bundles] ${passCount}/${results.length} PASS`);

  // 8) 仅当 6/6 PASS 才发布到 godot-client 模板 bundles 目录。
  if (summary.allPass && args.publish) {
    const pubDir = path.join(root, 'godot-client', 'data', 'templates', 'bundles');
    fs.mkdirSync(pubDir, { recursive: true });
    const published = results.map((r) => {
      const bundle = readJson(path.join(root, r.bundlePath));
      const file = `${r.templateId}.bundle.json`;
      writeJson(path.join(pubDir, file), bundle);
      return {
        templateId: r.templateId,
        worldId: r.worldId,
        title: r.title,
        mode: r.mode,
        entryScene: r.entryScene,
        assets: r.assets,
        bundleFile: file,
      };
    });
    writeJson(path.join(pubDir, 'index.json'), { version: '1.0.0', publishedAt: new Date().toISOString(), bundles: published });
    console.log(`[publish] ${published.length} bundles -> ${path.relative(root, pubDir)}`);
  } else if (summary.allPass) {
    console.log('[publish] 未加 --publish，跳过发布（加 --publish 在 6/6 PASS 后发布）。');
  } else {
    console.log('[publish] 存在未通过模板，禁止发布。');
    process.exit(1);
  }
}

main().catch((err) => { console.error('[compile-template-bundles] fatal:', err); process.exit(1); });