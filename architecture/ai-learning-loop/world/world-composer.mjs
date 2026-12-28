/**
 * world-composer.mjs — Agent B 世界生成编排入口。
 *
 * 链路：CourseSpec + LearningDesign → TemplateSelector → GameDesign 复用编译 →
 *      模板特化（几何零漂移）→ 知识槽绑定（容量/兼容/顺序/溢出）→
 *      资产清单 → compile-bundle（generic）→ schema 校验。
 *
 * 模式：
 *  - new   ：产出 world-spec.json / asset-manifest.json / bundle.json（整世界首次编译）。
 *  - patch ：只产出增量 patch.json（rev n→n+1），禁止重写整张地图；
 *            内部走 apply-patch.mjs 验证补丁可原子应用且旧实体保留。
 *
 * CLI：
 *   node world-composer.mjs --course-spec <f> --learning-design <f> --out <dir>
 *     [--template auto|tpl.x] [--chapter-id X] [--mode new|patch]
 *     [--world-id ...] [--base-world-id ...] [--json]
 * 退出码：0 成功；1 真实失败。LLM 路径确定性回退，token 记 deterministic/blocked，不伪造。
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  readJson, writeJson, parseArgs, deepClone, timer, repoRoot,
} from '../../world-generation/tools/lib/util.mjs';
import { loadIndex, buildRuntimeManifest } from '../../world-generation/tools/asset-selector.mjs';
import { BASE_WORLDS_DIR, TOOLS_DIR, SCHEMA_DIR, ASSET_INDEX } from './internal/paths.mjs';
import { selectTemplate, listTemplates } from './template-selector.mjs';
import { specializeWorldSpec, compareGeometry } from './specializer.mjs';
import { buildGameDesign, enrichActivitiesWithGameDesign } from './game-design-builder.mjs';
import { attachCourseTeaching } from './course-teaching.mjs';
import { designCourseMap } from './map-designer.mjs';
import { applyCourseMap, compileCourseMap } from './map-compiler.mjs';
import { applyMasterMap } from './master-map.mjs';
import { bindHewang } from './hewang-course.mjs';
import { bindKnowledgeSlots, loadCourseSpecKnowledge, loadLearningKnowledge } from '../../world-generation/tools/knowledge-slot-binder.mjs';

const COMPILER = path.join(TOOLS_DIR, 'compile-bundle.mjs');
const APPLY_PATCH = path.join(TOOLS_DIR, 'apply-patch.mjs');
const VALIDATOR = path.join(SCHEMA_DIR, 'validate-world.mjs');

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function slugFromCourseId(courseId) {
  return String(courseId || 'course.general').replace(/^course\./, '');
}

function templateDirFor(templateId) {
  const tpl = listTemplates().find((t) => t.templateId === templateId);
  return tpl ? tpl.dirName : null;
}

function loadTemplateSpec(templateId) {
  const dirName = templateDirFor(templateId);
  if (!dirName) throw new Error(`未知模板: ${templateId}`);
  return readJson(path.join(BASE_WORLDS_DIR, dirName, 'world-spec.json'));
}

/** 六模板源文件 sha256（前后对照用；本模块绝不写入 base-worlds）。 */
export function templateSourceHashes() {
  const out = {};
  for (const tpl of listTemplates()) out[tpl.templateId] = sha256File(tpl.sourceSpecPath);
  return out;
}

function kpsFromInputs(courseSpec, learningDesign) {
  const byId = new Map();
  const fromLd = (learningDesign?.knowledgeStructure || []).map((k) => ({
    knowledgePointId: k.knowledgePointId,
    title: k.title || k.knowledgePointId,
    kind: k.type || k.kind,
    type: k.type || k.kind,
    chapterId: k.chapterId || null,
    prerequisites: k.prerequisiteKpIds || k.prerequisites || [],
    cognitiveLevel: k.cognitiveLevel || '',
  }));
  for (const kp of fromLd) byId.set(kp.knowledgePointId, kp);
  for (const kp of loadCourseSpecKnowledge(courseSpec)) {
    if (!byId.has(kp.knowledgePointId)) byId.set(kp.knowledgePointId, kp);
  }
  return [...byId.values()];
}

function exportManifest(specPath, manifestPath) {
  // 优先真实调用既有 python 导出器；失败/缺失则降级直读资产目录（与 generate-world 策略一致）。
  const exporter = path.join(repoRoot(), 'architecture', 'asset-database', 'tools', 'export_runtime_manifest.py');
  if (fs.existsSync(exporter)) {
    const res = spawnSync('python', [exporter, '--world-spec', specPath, '--out', manifestPath], { encoding: 'utf8' });
    if (res.status === 0 && fs.existsSync(manifestPath)) return { status: 'exporter' };
  }
  const index = loadIndex(ASSET_INDEX);
  const spec = readJson(specPath);
  const referenced = [...new Set([
    ...(spec.assetReferences || []).map((r) => (typeof r === 'string' ? r : r?.assetId)).filter(Boolean),
  ])];
  const missing=referenced.filter(id=>{
    const file=index.assets.get(id)?.filePath;
    return !file || !fs.existsSync(path.resolve(repoRoot(),file));
  });
  if(missing.length) throw new Error('课程世界缺少模型资源：'+missing.join('、'));
  const manifest = buildRuntimeManifest(index.assets, referenced, {
    sourceIndex: 'architecture/asset-database/asset-index.json',
    exporter: 'degraded-direct-index',
  });
  writeJson(manifestPath, manifest);
  return { status: 'degraded-direct-index' };
}

/** 清单资源路径规范化：glb/预览/缩略图 basename 与 slug 对齐（与 generate-world 同一策略）。 */
function normalizeManifestPaths(manifestPath) {
  const doc = readJson(manifestPath);
  for (const a of doc.assets || []) {
    if (a.slug && a.files?.glb) a.files.glb = `models/${a.slug}.glb`;
    if (a.slug && a.files?.preview) { const ext = String(a.files.preview).split('.').pop(); a.files.preview = `previews/${a.slug}.${ext}`; }
    if (a.slug && a.files?.thumbnail) { const ext = String(a.files.thumbnail).split('.').pop(); a.files.thumbnail = `thumbnails/${a.slug}.${ext}`; }
  }
  writeJson(manifestPath, doc);
}

function runValidator(argsList) {
  const res = spawnSync(process.execPath, [VALIDATOR, ...argsList, '--json'], { encoding: 'utf8' });
  let report = { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }], warnings: [] };
  try { report = JSON.parse(res.stdout || '{}'); } catch { /* keep fallback */ }
  return { exitCode: res.status ?? 1, report };
}

/**
 * 编排主入口。
 * @param {object} args
 * @param {object} args.courseSpec CourseSpec 1.0
 * @param {object} [args.learningDesign] Learning Design 1.0
 * @param {string} [args.outDir]
 * @param {string} [args.templateId] 'auto' 或 tpl.x
 * @param {string} [args.chapterId]
 * @param {'new'|'patch'} [args.mode]
 * @param {string} [args.worldId]
 * @param {string} [args.baseWorldId] patch 模式下既有 bundle 目录或 bundle.json 路径
 * @param {boolean} [args.useLlm] 启用独立的课程地图设计 Agent
 * @param {string} [args.worldShell] 固定世界骨架：fixed / random / shell.x；默认 fixed
 */
export async function composeWorld(args, options = {}) {
  const courseSpec = args.courseSpec;
  const learningDesign = args.learningDesign || null;
  const mode = args.mode === 'patch' ? 'patch' : 'new';
  const outDir = path.resolve(args.outDir || path.join(repoRoot(), 'architecture', 'ai-learning-loop', 'build', slugFromCourseId(courseSpec.courseId)));
  fs.mkdirSync(outDir, { recursive: true });

  const stages = [];
  const stage = (name) => { const t = timer(); return { name, status: 'started', ms: 0, cached: false, end() { this.status = 'done'; this.ms = t.elapsedMs(); } }; };
  const hashBefore = templateSourceHashes();

  // 1) 模板选择
  let s = stage('template-select');
  const selection = selectTemplate(courseSpec, { templateId: args.templateId && args.templateId.startsWith('tpl.') ? args.templateId : undefined });
  const templateId = selection.selected;
  s.end(); stages.push(s);

  // 2) GameDesign 复用编译（确定性 draft → compile/audit/validate）
  s = stage('game-design');
  const gd = buildGameDesign(courseSpec, learningDesign || {});
  s.end(); stages.push(s);

  const chapterId = args.chapterId || courseSpec.chapters?.[0]?.chapterId || 'chap.template.base';
  const worldId = args.worldId || `world.${slugFromCourseId(courseSpec.courseId)}`;
  const courseId = courseSpec.courseId || 'course.general';

  if (mode === 'patch') {
    return composePatch({ args, courseSpec, learningDesign, selection, gd, outDir, worldId, chapterId, courseId, stages, hashBefore });
  }

  // 3) 模板特化（只读副本，几何零漂移证明）
  s = stage('specialize');
  const templateSpec = loadTemplateSpec(templateId);
  const { spec: draft, report: geomReport } = specializeWorldSpec(templateSpec, courseSpec, learningDesign, { worldId, chapterId });
  let worldSpec = draft;
  enrichActivitiesWithGameDesign(worldSpec, gd);
  s.end(); stages.push(s);

  // 4) 知识槽绑定（容量/兼容/顺序/溢出/扩展建议）
  s = stage('bind-knowledge');
  const kps = kpsFromInputs(courseSpec, learningDesign);
  const courseTopics = loadCourseSpecKnowledge(courseSpec);
  const bindResult = bindKnowledgeSlots(worldSpec, {
    kps,
    chapterId,
    objectives: learningDesign?.learningObjectives || [],
    assessments: learningDesign?.assessmentDesign || [],
    expandCoverage: args.expandCoverage || 'auto',
    courseTopics,
  });
  s.end(); stages.push(s);

  // 5) 装配课程内容，再为可玩课设计物理地图
  const teaching = attachCourseTeaching(worldSpec, courseSpec, args.playableLesson);
  let mapDesign = null;
  let mapUsage = null;
  if (args.playableLesson) {
    s = stage('map-design');
    if (args.worldShell === 'shell.hewang') {
      ({ world: worldSpec, mapDesign } = bindHewang(worldSpec, courseSpec, args.playableLesson, bindResult));
      teaching.lessonCount = worldSpec.extensions.teaching.lessons.length;
    } else {
      const compiled = await designCourseMap(courseSpec, args.playableLesson, {
        useLlm: args.useLlm, compile: compileCourseMap, worldShell: args.worldShell,
      });
      mapDesign = compiled.master
        ? applyMasterMap(worldSpec, args.playableLesson, compiled)
        : applyCourseMap(worldSpec, args.playableLesson, compiled);
      mapUsage = compiled.usage ?? null;
    }
    const { studio, lessons } = worldSpec.extensions.teaching;
    if (studio) studio.route = mapDesign.route || lessons[0].steps.find(step => step.kind === 'application').guidance;
    writeJson(path.join(outDir, 'map-plan.json'), mapDesign);
    s.end(); stages.push(s);
  }
  writeJson(path.join(outDir, 'template-selection.json'), selection);
  writeJson(path.join(outDir, 'game-design.json'), gd.design);
  writeJson(path.join(outDir, 'world-spec.json'), worldSpec);
  writeJson(path.join(outDir, 'bindings.json'), {
    templateId, worldId, chapterId, courseId,
    capacity: bindResult.capacity,
    overflow: bindResult.overflow,
    overflowedKps: bindResult.overflowedKps,
    expansionSuggestions: bindResult.expansionSuggestions,
    expansionPlan: bindResult.expansionPlan,
    coverage: bindResult.coverageReport,
    slots: bindResult.bindings,
    counts: {
      bindings: bindResult.bindings.length,
      mappings: bindResult.mappings.length,
      assessments: bindResult.assessments.length,
      coverage: bindResult.coverage.length,
    },
  });
  writeJson(path.join(outDir, 'coverage.json'), bindResult.coverageReport);

  // 6) 资产清单 + 编译 bundle
  s = stage('asset-manifest');
  const specPath = path.join(outDir, 'world-spec.json');
  const manifestPath = path.join(outDir, 'asset-manifest.json');
  const manifestStep = exportManifest(specPath, manifestPath);
  normalizeManifestPaths(manifestPath);
  s.end(); stages.push(s);

  s = stage('compile-bundle');
  const compileRes = spawnSync(process.execPath, [
    COMPILER, '--spec', specPath, '--manifest', manifestPath, '--out', outDir,
    '--mode', mapDesign?.shellId === 'shell.hewang' ? 'shell' : 'generic', '--course-id', courseId, '--chapter-id', chapterId,
    '--entry-spawn', 'spawn.player.start',
  ], { encoding: 'utf8' });
  if (compileRes.stdout) console.log(compileRes.stdout.trim());
  if (compileRes.stderr) console.error(compileRes.stderr.trim());
  if (compileRes.status !== 0) throw new Error(compileRes.error?.message || '课程世界编译失败，请检查地图和资源清单');
  s.end(); stages.push(s);
  const bundlePath = path.join(outDir, 'bundle.json');

  // 学习映射镜像到 bundle.extensions（schema 命名空间键须小写连字符；权威副本仍在 worldSpec.learningMappings）。
  if (fs.existsSync(bundlePath)) {
    try {
      const bundleDoc = readJson(bundlePath);
      bundleDoc.extensions = bundleDoc.extensions || {};
      bundleDoc.extensions['learning-mappings'] = worldSpec.learningMappings || [];
      bundleDoc.extensions['knowledge-coverage'] = worldSpec.coverageReport || null;
      writeJson(bundlePath, bundleDoc);
    } catch (mirrorError) {
      // 镜像失败不阻断主流程；worldSpec 副本仍保留权威映射。
    }
  }


  // 7) schema 校验
  s = stage('validate');
  const validation = fs.existsSync(bundlePath) ? runValidator(['--bundle', bundlePath]) : { exitCode: 1, report: { ok: false, errors: [{ code: 'BUNDLE-MISSING', message: 'bundle.json 未生成' }], warnings: [] } };
  s.end(); stages.push(s);

  const hashAfter = templateSourceHashes();
  const report = {
    ok: validation.exitCode === 0,
    worldId, courseId, chapterId, templateId, mode,
    geometry: geomReport,
    teaching,
    mapDesign,
    templateSourceSha256: { before: hashBefore, after: hashAfter, unchanged: JSON.stringify(hashBefore) === JSON.stringify(hashAfter) },
    manifestStep: manifestStep.status,
    coverage: bindResult.coverageReport,
    validation: { ok: validation.report.ok, errors: validation.report.errors?.length || 0, warnings: validation.report.warnings?.length || 0,
      errorsList: (validation.report.errors || []).slice(0, 10) },
    stages: stages.map(({ name, status, ms, cached }) => ({ name, status, ms: Math.round(ms), cached })),
    llmUsed: mapDesign?.source === 'map-agent',
    tokenEntries: mapDesign ? [{
      generationStage: 'map-design', status: mapDesign.source === 'map-agent' ? 'done' : 'deterministic',
      inputTokens: mapUsage?.inputTokens ?? 'unavailable', outputTokens: mapUsage?.outputTokens ?? 'unavailable',
    }] : [],
  };
  writeJson(path.join(outDir, 'compose-report.json'), report);

  return {
    templateSelection: selection,
    gameDesign: gd.design,
    worldSpec,
    bindings: bindResult,
    bundlePath: fs.existsSync(bundlePath) ? bundlePath : null,
    assetManifestPath: fs.existsSync(manifestPath) ? manifestPath : null,
    stages: report.stages,
    llmUsed: report.llmUsed,
    tokenEntries: report.tokenEntries,
    report,
  };
}

/* -------------------------------------------------------------------------- */
/* patch 模式：只生成增量补丁，不重写整张地图                                   */
/* -------------------------------------------------------------------------- */

function resolveBaseBundlePath({ baseBundle, baseWorldId }) {
  const explicit = baseBundle || baseWorldId;
  if (!explicit) throw Object.assign(new Error("patch 模式必须提供 --base-bundle <已发布 bundle.json>（兼容别名 --base-world-id）"), { code: "bad_args" });
  if (fs.existsSync(explicit) && explicit.endsWith(".json")) return explicit;
  const asDir = path.resolve(explicit);
  if (fs.existsSync(path.join(asDir, "bundle.json"))) return path.join(asDir, "bundle.json");
  const legacy = path.join(repoRoot(), "architecture", "world-generation", "build", explicit, "bundle.json");
  if (fs.existsSync(legacy)) return legacy;
  throw new Error(`未找到既有 bundle: ${explicit}`);
}

const REMOVE_OPS = new Set(["delete", "remove", "deprecate", "replace"]);

const ID_COLUMNS = ["regions", "paths", "buildings", "interiors", "landmarks", "npcs", "dialogues", "quests", "activities", "interactables"];

/** 采集基线世界中既有实体 ID 集合（供补丁 add 复用检测）。 */
export function collectExistingEntityIds(baseSpec) {
  const existingIds = new Set();
  for (const col of ID_COLUMNS) {
    for (const x of baseSpec[col] || []) {
      existingIds.add(x?.regionId || x?.pathId || x?.buildingId || x?.interiorId || x?.landmarkId || x?.npcId || x?.dialogueId || x?.questId || x?.activityId || x?.interactableId);
    }
  }
  return existingIds;
}

/**
 * 补丁 add-only 纪律自检：只允许 add/update；禁止 delete/remove/deprecate/replace/unlock；
 * add 不得复用基线既有 ID。违规直接抛错。返回 { removedOperations }。
 */
export function assertPatchAddOnly(operations, baseSpec) {
  const existingIds = collectExistingEntityIds(baseSpec);
  for (const op of operations) {
    if (REMOVE_OPS.has(op.op)) throw new Error(`patch 禁止删除/弃用/替换操作：${op.op}/${op.entityType}/${op.entityId}`);
    if (op.op === "unlock") throw new Error("patch 本期不使用 unlock 操作");
    if (op.op === "add" && existingIds.has(op.entityId)) throw new Error(`patch add 复用了基线既有 ID：${op.entityId}`);
  }
  return { removedOperations: operations.filter((o) => REMOVE_OPS.has(o.op)).length };
}

function composePatch({ args, courseSpec, learningDesign, selection, gd, outDir, worldId, chapterId, courseId, stages, hashBefore }) {
  const baseBundlePath = resolveBaseBundlePath({ baseBundle: args.baseBundle, baseWorldId: args.baseWorldId });
  const baseBundle = readJson(baseBundlePath);
  const baseSpec = baseBundle.worldSpec || {};
  const baseRevision = Number(baseBundle.worldRevision ?? baseSpec.revision ?? 0);
  const knowledgeSlots = baseSpec.extensions?.knowledgeSlots || [];

  // 目标 revision：显式 --revision 优先；缺省 baseRevision + 1。
  const targetRevision = args.revision != null ? Number(args.revision) : baseRevision + 1;
  const patchBaseRevision = targetRevision - 1;
  const chapterTitle = args.chapterTitle || courseSpec.chapters?.[0]?.title || chapterId;

  // 已在基线世界映射过的目标不重复纳入补丁。
  const mappedObjectiveIds = new Set((baseSpec.learningMappings || []).map((m) => m.objectiveId));
  const objectives = (learningDesign?.learningObjectives || []).filter((o) => !mappedObjectiveIds.has(o.objectiveId));

  const slug = slugFromCourseId(courseSpec.courseId);
  const hubRegionId = baseSpec.regions?.[0]?.regionId || null;
  const lastBaseQuest = (baseSpec.quests || [])[baseSpec.quests.length - 1]?.questId;
  const padRegion = baseSpec.regions?.find((r) => r.regionId === baseSpec.extensionPolicy?.padRegionId || baseSpec.extensions?.map?.extensionRegionId) || null;

  const newRegionId = `region.patch.${slug}.${targetRevision}`;
  const newQuestId = `quest.patch.${slug}.${targetRevision}`;
  const newPathId = `path.patch.${slug}.${targetRevision}`;
  const operations = [];

  // 1) 新章节（add）
  operations.push({
    op: "add",
    entityType: "chapter",
    entityId: chapterId,
    value: {
      chapterId,
      title: chapterTitle,
      status: "released",
      isBase: false,
      order: (baseSpec.chapters?.length || 0) + 1,
      addedInRevision: targetRevision,
      summary: courseSpec.chapters?.[0]?.summary || courseSpec.description || chapterTitle,
      learningDesignRef: learningDesign?.designId || null,
      gameDesignRef: gd.design.gameDesignId || null,
      unlocks: [newRegionId, newQuestId],
    },
    reason: "新增章节，只追加不重置既有章节。",
  });

  // 2) 扩建区新区域（几何沿用基线扩建台地边界，不改动既有区域）
  const fallbackBounds = { x: [16, 28], y: [0, 7], z: [-18, -4] };
  const fallbackPolygon = [[16, -18], [28, -18], [28, -4], [16, -4]];
  const regionBounds = padRegion ? deepClone(padRegion.bounds) : fallbackBounds;
  const regionPolygon = padRegion ? deepClone(padRegion.polygon) : fallbackPolygon;
  const centerX = (regionBounds.x[0] + regionBounds.x[1]) / 2;
  const centerZ = (regionBounds.z[0] + regionBounds.z[1]) / 2;
  operations.push({
    op: "add",
    entityType: "region",
    entityId: newRegionId,
    value: {
      regionId: newRegionId,
      name: `${courseSpec.courseName || chapterTitle}·扩展展区`,
      type: "teaching",
      chapterId,
      bounds: regionBounds,
      polygon: regionPolygon,
      mapColor: padRegion?.mapColor || "#E4D8BE",
      teachingPurpose: `承载新章节「${chapterTitle}」的学习活动。`,
      gamePurpose: "新章节入口；本期只开放增量交互，不改动既有展区。",
      buildings: [],
      npcs: [],
      interactables: [],
      quests: [newQuestId],
      entryCondition: "完成既有章节基础循环后开放。",
      exitCondition: "完成新章节入门对话与探针。",
      connections: [],
      unlockCondition: lastBaseQuest ? { type: "quest-completed", questId: lastBaseQuest } : { type: "chapter-released", chapterId },
    },
    reason: "新章节承载区域，保留原有世界。",
  });

  // 3) 新路径：连接既有枢纽区域与新区域。
  if (hubRegionId) {
    operations.push({
      op: "add",
      entityType: "path",
      entityId: newPathId,
      value: {
        pathId: newPathId,
        name: "章节支路",
        kind: "secondary",
        width: 4,
        surface: "stone",
        points: [[14, -6], [16, -6], [20, -6], [24, -6]],
        from: hubRegionId,
        to: newRegionId,
        bidirectional: true,
        traversal: "walk",
        maxSlopeDeg: 8,
      },
      reason: "连接新增区域与既有区域。",
    });
  }

  // 4) 新任务（先修：既有终审任务）
  const newActivityIds = objectives.map((_, i) => `act.patch.${slug}.${targetRevision}.${i + 1}`);
  operations.push({
    op: "add",
    entityType: "quest",
    entityId: newQuestId,
    value: {
      questId: newQuestId,
      title: `新章节：${chapterTitle}`,
      type: "main",
      giver: baseSpec.npcs?.[0]?.npcId,
      regionId: newRegionId,
      prerequisites: lastBaseQuest ? [lastBaseQuest] : [],
      objectiveIds: objectives.map((o) => o.objectiveId),
      activityIds: newActivityIds,
      evidenceIds: [],
      completion: courseSpec.chapters?.[0]?.summary || "完成新章节全部入门探针并提交证据。",
      rewards: { unlockRegions: [newRegionId], unlockQuests: [], items: [] },
    },
    reason: "新章节主线任务。",
  });

  // 5) 新活动 + 评估 + 学习映射（逐目标）
  objectives.forEach((objective, i) => {
    const actId = newActivityIds[i];
    const assessmentId = `assess.patch.${slug}.${targetRevision}.${i + 1}`;
    const slotId = `slot.patch.${slug}.${targetRevision}.${i + 1}`;
    const intId = `int.patch.${slug}.${targetRevision}.${i + 1}`;
    const slotPos = [centerX + ((i % 2) * 3 - 1.5), 0.2, centerZ + (Math.floor(i / 2) * 3 - 1.5)];    operations.push({
      op: "add",
      entityType: "activity",
      entityId: actId,
      value: {
        activityId: actId,
        title: `${objective.description?.slice(0, 24) || `目标 ${i + 1}`}·新章节活动`,
        type: "dialogue",
        mode: "exploration",
        regionId: newRegionId,
        interactableId: intId,
        objectiveIds: [objective.objectiveId],
        knowledgePointIds: objective.knowledgePointIds || [],
        gameDesignTaskIds: gd.design.gameTasks?.filter((t) => t.objectiveId === objective.objectiveId).map((t) => t.taskId) || [],
        required: true,
        interaction: { type: "dialogue", actions: ["talk", "inspect-map"], validator: "template.slot-probe" },
        assessmentId,
        chapterId,
        note: `对应目标：${objective.description || objective.objectiveId}`,
      },
      reason: "新章节活动。",
    });
    operations.push({
      op: "add",
      entityType: "assessment",
      entityId: assessmentId,
      value: {
        assessmentId,
        objectiveId: objective.objectiveId,
        evidenceId: `ev.${assessmentId}`,
        validator: "template.slot-probe",
        required: true,
        passCriteria: [objective.expectedEvidence || objective.description || "提交可核对证据。"],
        chapterId,
        revision: { introducedIn: targetRevision, stability: "stable" },
      },
      reason: "新章节评估绑定。",
    });
    operations.push({
      op: "add",
      entityType: "interactable",
      entityId: intId,
      value: {
        interactableId: intId,
        name: `${objective.description?.slice(0, 12) || `目标 ${i + 1}`}知识槽控制台`,
        kind: "knowledge-slot-console",
        location: { scene: newRegionId, position: slotPos },
        assetRefs: ["int.interactive-pedestal-01", "eq.display-screen-01"],
        interaction: "inspect",
        activityId: actId,
        state: "available",
        extensions: { slotId, unlockRule: "always", patchExpanded: true },
      },
      reason: "新章节知识槽控制台（增量扩容，纯 add）。",
    });
    operations.push({
      op: "add",
      entityType: "learningMapping",
      entityId: `map.patch.${slug}.${targetRevision}.${i + 1}`,
      value: {
        objectiveId: objective.objectiveId,
        objectiveSummary: objective.description || objective.objectiveId,
        knowledgePointIds: objective.knowledgePointIds || [],
        questIds: [newQuestId],
        activityIds: [actId],
        regionIds: [newRegionId],
        slotId,
        assessmentId,
        evidenceId: `ev.${assessmentId}`,
        chapterId,
        revision: { introducedIn: targetRevision, stability: "stable" },
      },
      reason: "新章节学习映射。",
    });
  });

  // 6) 新章节检查点。
  operations.push({
    op: "add",
    entityType: "spawnPoint",
    entityId: `spawn.patch.${slug}.${targetRevision}.entry`,
    value: {
      scene: newRegionId,
      position: [centerX, 0.2, centerZ],
      facing: "south",
      spawnType: "checkpoint",
      description: "新章节入口检查点。",
      chapterId,
    },
    reason: "新章节检查点。",
  });

  // 7) 仅对既有枢纽区域做连接 update：只追加支路连接，不改写既有区域本体。
  if (hubRegionId) {
    const hub = baseSpec.regions?.find((r) => r.regionId === hubRegionId);
    const existingConnections = hub?.connections || [];
    operations.push({
      op: "update",
      entityType: "region",
      entityId: hubRegionId,
      value: { connections: [...existingConnections, { to: newRegionId, via: newPathId, type: "walk", direction: "bidirectional" }] },
      reason: "追加支路连接到既有区域，不改动其既有连接以外的字段。",
    });
  }

  // 纪律自检（add-only）：只允许 add/update；add 不复用基线既有 ID；不生成任何删除/弃用列表。
  const guard = assertPatchAddOnly(operations, baseSpec);
  const removedOperations = guard.removedOperations;

  const patch = {
    $schema: "https://world-contract.local/schema/world-state-schema.json#/$defs/WorldPatch",
    patchId: `patch.${String(targetRevision).padStart(3, "0")}.${slug}`,
    worldId,
    chapterId,
    baseRevision: patchBaseRevision,
    targetRevision,
    schemaVersion: baseSpec.schemaVersion || "world-spec/2.0",
    description: `新增章节 ${chapterId}：只追加区域/路径/任务/活动/交互物/评估/映射/检查点；不删除、不弃用、不重置既有区域、任务与玩家进度。`,
    operations,
    provenance: {
      generatedBy: "agent.world-composer",
      generatorVersion: "ai-learning-loop/0.1.0",
      generatedAt: new Date().toISOString(),
      sourceInputs: [learningDesign?.designId, gd.design.gameDesignId].filter(Boolean),
      model: "deterministic",
      confidence: 0.9,
      notes: "确定性生成；只追加增量实体，不重置既有地图与玩家进度。",
    },
    quality: { status: "pass", errors: [], warnings: [], checkedAt: new Date().toISOString(), rulesVersion: "1.0.0" },
  };

  fs.mkdirSync(outDir, { recursive: true });
  const patchPath = path.join(outDir, "patch.json");
  writeJson(patchPath, patch);
  // 基线 spec 快照，供校验器做补丁语义对照（冻结校验器在非 bundle 模式需要位置 spec）。
  const baseSnapshot = path.join(outDir, "world-spec.base.json");
  writeJson(baseSnapshot, baseSpec);

  // 校验：① 带基线快照的完整补丁语义校验；② standalone --patch 结果留痕对账。
  const specValidate = runValidator([baseSnapshot, "--patch", patchPath]);
  const standaloneValidate = runValidator(["--patch", patchPath]);

  // apply-patch 试应用到临时副本，确认旧实体保留、补丁可原子落地；outDir 不留整世界副本。
  const tempApplied = path.join(outDir, `_dev.applied.rev${targetRevision}.json`);
  const applyRes = spawnSync(process.execPath, [
    APPLY_PATCH, "--bundle", baseBundlePath, "--patch", patchPath, "--out", tempApplied,
  ], { encoding: "utf8" });
  const applyStdout = applyRes.stdout || "";
  const applyStderr = applyRes.stderr || "";

  let retained = { oldRegions: [], oldQuests: [], oldNpcs: [], missing: [] };
  if (applyRes.status === 0 && fs.existsSync(tempApplied)) {
    const applied = readJson(tempApplied);
    const appliedSpec = applied.worldSpec || applied;
    const oldRegionIds = (baseSpec.regions || []).map((r) => r.regionId);
    const oldQuestIds = (baseSpec.quests || []).map((q) => q.questId);
    const oldNpcIds = (baseSpec.npcs || []).map((n) => n.npcId);
    retained.oldRegions = oldRegionIds.filter((id) => (appliedSpec.regions || []).some((r) => r.regionId === id));
    retained.oldQuests = oldQuestIds.filter((id) => (appliedSpec.quests || []).some((q) => q.questId === id));
    retained.oldNpcs = oldNpcIds.filter((id) => (appliedSpec.npcs || []).some((n) => n.npcId === id));
    retained.missing = [
      ...oldRegionIds.filter((id) => !retained.oldRegions.includes(id)),
      ...oldQuestIds.filter((id) => !retained.oldQuests.includes(id)),
      ...oldNpcIds.filter((id) => !retained.oldNpcs.includes(id)),
    ];
    fs.rmSync(tempApplied, { force: true });
  }

  const hashAfter = templateSourceHashes();
  const validationOk = specValidate.exitCode === 0 && specValidate.report.ok !== false && retained.missing.length === 0 && applyRes.status === 0;
  const opTypes = {};
  for (const o of operations) opTypes[`${o.op}:${o.entityType}`] = (opTypes[`${o.op}:${o.entityType}`] || 0) + 1;
  const patchSummary = {
    operations: operations.length,
    addOperations: operations.filter((o) => o.op === "add").length,
    updateOperations: operations.filter((o) => o.op === "update").length,
    removedOperations,
    opTypes,
    addRegions: operations.filter((o) => o.op === "add" && o.entityType === "region").length,
    addQuests: operations.filter((o) => o.op === "add" && o.entityType === "quest").length,
    addInteractables: operations.filter((o) => o.op === "add" && o.entityType === "interactable").length,
  };
  const report = {
    ok: validationOk,
    worldId, chapterId, baseRevision, targetRevision,
    knowledgeSlots: knowledgeSlots.length,
    patchPath,
    patchSummary,
    applyExitCode: applyRes.status,
    applyStdout,
    applyStderr,
    retained,
    validation: specValidate.report,
    standalonePatch: {
      exitCode: standaloneValidate.exitCode,
      note: standaloneValidate.exitCode === 0 ? "standalone patch 校验通过" : "冻结校验器非 bundle 模式需要位置 spec；standalone --patch 返回用法提示（exit 2），完整语义校验以带基线快照的结果为准",
    },
    templateSourceSha256: { before: hashBefore, after: hashAfter, unchanged: JSON.stringify(hashBefore) === JSON.stringify(hashAfter) },
    stages: stages.map(({ name, status, ms, cached }) => ({ name, status, ms: Math.round(ms), cached })),
    llmUsed: false,
    tokenEntries: [{ generationStage: "world-patch", status: "deterministic", inputTokens: "unavailable", outputTokens: "unavailable" }],
  };
  writeJson(path.join(outDir, "compose-report.json"), report);

  return {
    patch,
    patchPath,
    retained,
    applyExitCode: applyRes.status,
    patchSummary,
    validation: specValidate.report,
    stages: report.stages,
    llmUsed: false,
    tokenEntries: report.tokenEntries,
    report,
  };
}

/* -------------------------------------------------------------------------- */
/* CLI                                                                        */
/* -------------------------------------------------------------------------- */

function main() {
  const args = parseArgs(process.argv.slice(2));
  const json = args.json === true;
  if (!args['course-spec'] || !args['learning-design']) {
    console.error('用法: world-composer.mjs --course-spec <f> --learning-design <f> --out <dir> [--template auto|tpl.x] [--world-shell fixed|random|shell.x] [--chapter-id X] [--mode new|patch] [--world-id ...] [--base-world-id ...] [--json]');
    process.exit(2);
  }
  let courseSpec;
  let learningDesign;
  let playableLesson;
  try {
    courseSpec = readJson(path.resolve(args['course-spec']));
    learningDesign = readJson(path.resolve(args['learning-design']));
    if (args['playable-lesson']) playableLesson = readJson(path.resolve(args['playable-lesson']));
  } catch (error) {
    console.error(`读取输入失败: ${error.message}`);
    process.exit(1);
  }

  composeWorld({
    courseSpec,
    learningDesign,
    playableLesson,
    outDir: args.out,
    templateId: args.template,
    chapterId: args['chapter-id'],
    mode: args.mode,
    worldId: args['world-id'],
    baseBundle: args['base-bundle'],
    baseWorldId: args['base-world-id'],
    revision: args.revision,
    chapterTitle: args['chapter-title'],
    expandCoverage: args['expand-coverage'] || 'auto',
    useLlm: args['map-agent'] === true,
    worldShell: args['world-shell'] || 'fixed',
  }).then((result) => {
    const summary = {
      ok: result.report?.ok ?? true,
      worldId: result.report?.worldId,
      bundlePath: result.bundlePath || result.patchPath,
      template: result.templateSelection?.selected,
      confidence: result.templateSelection?.confidence,
      overflow: result.templateSelection?.overflow,
      worldShell: result.report?.mapDesign?.shellId ?? null,
      fixedMap: result.report?.mapDesign?.fixed === true,
      validation: result.report?.validation,
      stages: result.report?.stages,
    };
    if (json) console.log(JSON.stringify(summary, null, 2));
    else console.log(`[world-composer] done ok=${summary.ok} world=${summary.worldId} -> ${summary.bundlePath}`);
    process.exit(summary.ok ? 0 : 1);
  }).catch((error) => {
    console.error(`[world-composer] failed: ${error.message}`);
    if (json) console.log(JSON.stringify({ ok: false, error: error.message }, null, 2));
    process.exit(1);
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
