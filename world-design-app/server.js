import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { config, publicConfig, publicDir, dataDir } from './lib/config.js';
import { readWorldIndex } from '../godot-client/tools/publish-world.mjs';
import { chatJSON, LLMError } from './lib/llm.js';
import { gameSpecPrompt, learningPlanPrompt, lessonFlowRepairPrompt, outlinePrompt, worldCandidatesPrompt, worldPrompt } from './lib/prompts.js';
import { normalizeOutline, normalizeWorld } from './lib/normalize.js';
import {
  BRANCH_SELECTION_SCHEMA, CPU_SELECTION_SCHEMA, GAME_SPEC_SELECTION_SCHEMA, LEARNING_DESIGN_PLAN_SCHEMA, LEARNING_PLAN_SCHEMA, LEARNING_PLAN_V2_SCHEMA, OUTLINE_SCHEMA,
  PLANNED_ROUTE_SELECTION_SCHEMA, PLANNED_WORLD_SCHEMA, WORLD_CANDIDATES_SCHEMA, WORLD_SCHEMA,
} from './lib/schemas.js';
import {
  buildLearningDesign, describeLearningDesign, generateLearningDesign, LEARNING_DESIGN_SCHEMA,
  normalizeDesignInput, validateLearningDesign,
} from './lib/learning-design.js';
import {
  GAME_DESIGN_DRAFT_SCHEMA, GAME_DESIGN_SCHEMA,
  describeGameDesign, generateGameDesign, validateGameDesign,
} from './lib/game-design.js';
import {
  SCENE_DESIGN_DRAFT_SCHEMA, SCENE_DESIGN_SCHEMA,
  compileSceneDesign, describeSceneDesign, generateSceneDesign, validateSceneDesign,
} from './lib/scene-design.js';
import { compileGameSpec } from './lib/game-spec.js';
import { compileClassroom } from './lib/classroom-pipeline.js';
import {
  evaluateMatrixClassroom, findClassroomCase, normalizeEvaluationInput, recordLearningEvaluation,
} from './lib/learning-evaluation.js';
import { lessonPlanMarkdown } from './lib/lesson-markdown.js';
import { formatRules } from './lib/gameplay-rules.js';
import { assetCandidates, promptAssets, publicAssets } from './lib/asset-catalog.js';
import { bindWorldDesign, chooseMechanic, designInterface, gameDesignInputs, lessonDesign } from './lib/lesson-design.js';
import {
  checkShape, compileOutline, goalIds, islandContext, knowledgeLimit, layouts, methods,
  planningResources, validateLearningPlan, validatePlannedWorld, validateWorldCandidates,
} from './lib/planning.js';
import { FileStore, SaveNotFoundError, CorruptSaveError, InvalidIdentityError } from './lib/persistence/file-store.js';
import { toProjection, fromProjection } from './lib/persistence/projection.js';
import { validateWorldState } from './lib/persistence/validate-world-state.js';
import { createAiCourseHandlers } from './lib/ai-course/api.js';
import { practiceFor, starterTutor, tutorReply } from './lib/ai-course/tutor.js';
import { invitationFor } from './lib/ai-course/invitations.js';
import { speechClip } from './lib/ai-course/speech.js';

const AUDIENCES = new Set([
  'k12-primary',
  'k12-junior',
  'k12-senior',
  'undergraduate',
  'graduate',
  'professional',
  'lifelong',
]);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
};

class HttpError extends Error {
  constructor(status, message, code = 'http_error') {
    super(message);
    this.name = 'HttpError';
    this.status = status;
    this.code = code;
  }
}

fs.mkdirSync(dataDir, { recursive: true });
const gameSpecsDir = path.join(publicDir, 'game', 'specs');
fs.mkdirSync(gameSpecsDir, { recursive: true });

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  let size = 0;

  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) {
      throw new HttpError(413, '请求体过大，最大 1 MB', 'payload_too_large');
    }
    chunks.push(chunk);
  }

  if (!size) return {};

  try {
    const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new HttpError(400, '请求体不是合法 JSON', 'invalid_json');
  }
}

function saveArtifact(name, payload) {
  try {
    const file = path.join(dataDir, `${name}.json`);
    fs.writeFileSync(file, JSON.stringify(payload, null, 2), 'utf8');
  } catch (error) {
    console.warn(`[store] 无法写入 ${name}：${error.message}`);
  }
}

function readArtifact(name) {
  try {
    const file = path.join(dataDir, `${name}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

// ---------- Persistence Integration（存档链路） ----------
const savesDir = process.env.WORLD_SAVE_DIR ? path.resolve(process.env.WORLD_SAVE_DIR) : path.join(dataDir, 'saves');
const saveStore = new FileStore({ rootDir: savesDir });

// AI 课程 → 可玩世界：任务编排与 API 处理器（详见 lib/ai-course/）
const aiCourse = createAiCourseHandlers({ readJson, HttpError, sendJson });

const PERSISTENCE_CORS_ORIGINS = new Set([
  'http://127.0.0.1:8777',
  'http://localhost:8777',
  'http://127.0.0.1:8787',
  'http://localhost:8787',
]);

function applyPersistenceCors(req, res) {
  const origin = req.headers.origin;
  if (origin && PERSISTENCE_CORS_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, If-Match');
}

function projectRoot() {
  return path.resolve(path.join(dataDir, ".."), "..");
}

function bundleBuildRoot() {
  return path.join(projectRoot(), "architecture", "world-generation", "build");
}

function godotDataRoot() {
  return path.join(projectRoot(), "godot-client", "data");
}

// 世界注册表缓存：1s TTL + 源文件 mtime/size 指纹，发布新 bundle 后自动失效。
const registryCache = { at: 0, fingerprint: "", entries: [] };

function registryFingerprint() {
  const parts = [];
  const pushStat = (file) => {
    try {
      const s = fs.statSync(file);
      parts.push(`${file}:${s.mtimeMs}:${s.size}`);
    } catch { /* 缺失文件不计入指纹 */ }
  };
  const godotData = godotDataRoot();
  pushStat(path.join(godotData, "worlds.default.json"));
  pushStat(path.join(godotData, "worlds.json"));
  try {
    for (const f of fs.readdirSync(godotData, { withFileTypes: true })) {
      if (f.isFile() && /^bundle\..+\.json$/.test(f.name)) pushStat(path.join(godotData, f.name));
    }
  } catch { /* 无 godot 数据目录 */ }
  try {
    for (const d of fs.readdirSync(bundleBuildRoot(), { withFileTypes: true })) {
      if (d.isDirectory()) pushStat(path.join(bundleBuildRoot(), d.name, "bundle.json"));
    }
  } catch { /* 无 build 目录 */ }
  return parts.join("|");
}

function loadWorldRegistry() {
  const now = Date.now();
  const fingerprint = registryFingerprint();
  if (registryCache.entries.length && now - registryCache.at < 1000 && fingerprint === registryCache.fingerprint) {
    return registryCache.entries;
  }

  const map = new Map();
  const apply = (worldId, patch, source) => {
    if (!worldId) return;
    const rec = map.get(worldId) || { worldId };
    for (const [k, v] of Object.entries(patch)) {
      if (v !== undefined) rec[k] = v;
    }
    rec.source = source;
    map.set(worldId, rec);
  };

  // 1) build 基线 bundle（Generator 产物）
  let buildEntries = [];
  try {
    buildEntries = fs.readdirSync(bundleBuildRoot(), { withFileTypes: true });
  } catch { buildEntries = []; }
  for (const entry of buildEntries) {
    if (!entry.isDirectory()) continue;
    const bundleFile = path.join(bundleBuildRoot(), entry.name, "bundle.json");
    if (!fs.existsSync(bundleFile)) continue;
    try {
      const bundle = JSON.parse(fs.readFileSync(bundleFile, "utf8"));
      const spec = bundle.worldSpec || {};
      apply(bundle.worldId || entry.name, {
        title: spec.title || entry.name,
        courseId: bundle.courseId ?? spec.courseId ?? null,
        chapterId: bundle.chapterId ?? spec.chapterId ?? null,
        worldRevision: Number.isInteger(bundle.worldRevision)
          ? bundle.worldRevision
          : (Number.isInteger(spec.revision) ? spec.revision : 0),
        worldVersion: spec.worldVersion ?? null,
        schemaVersion: bundle.schemaVersion ?? spec.schemaVersion ?? null,
        manifestCount: Array.isArray(bundle.assetManifest?.assets) ? bundle.assetManifest.assets.length : null,
      }, "build");
    } catch { /* 跳过损坏基线 bundle */ }
  }

  // 2) 内置世界与本机发布记录，按 worldId 合并。
  for (const rec of readWorldIndex().worlds) {
    apply(rec.worldId, {
      title: rec.title,
      courseId: rec.courseId,
      chapterId: rec.chapterId,
      worldRevision: Number.isInteger(rec.worldRevision) ? rec.worldRevision : undefined,
      manifestCount: Number.isInteger(rec.manifestCount) ? rec.manifestCount : undefined,
      mode: rec.mode,
      publishedAt: rec.publishedAt,
      bundlePath: rec.bundlePath,
    }, "index");
  }

  // 3) 已发布按世界 bundle（权威当前修订号/标题/版本），覆盖基线与索引
  let godotFiles = [];
  try {
    godotFiles = fs.readdirSync(godotDataRoot(), { withFileTypes: true });
  } catch { godotFiles = []; }
  for (const f of godotFiles) {
    if (!f.isFile() || !/^bundle\..+\.json$/.test(f.name)) continue;
    const bundleFile = path.join(godotDataRoot(), f.name);
    try {
      const bundle = JSON.parse(fs.readFileSync(bundleFile, "utf8"));
      const spec = bundle.worldSpec || {};
      const worldId = bundle.worldId || spec.worldId;
      apply(worldId, {
        title: spec.title,
        courseId: bundle.courseId ?? spec.courseId,
        chapterId: bundle.chapterId ?? spec.chapterId,
        worldRevision: Number.isInteger(bundle.worldRevision) ? bundle.worldRevision : undefined,
        worldVersion: spec.worldVersion,
        schemaVersion: bundle.schemaVersion ?? spec.schemaVersion,
        manifestCount: Array.isArray(bundle.assetManifest?.assets) ? bundle.assetManifest.assets.length : undefined,
        bundlePath: `data/${f.name}`,
        invitation: invitationFor(bundle) || undefined,
      }, "published");
    } catch { /* 跳过损坏发布件 */ }
  }

  registryCache.entries = [...map.values()];
  registryCache.at = now;
  registryCache.fingerprint = fingerprint;
  return registryCache.entries;
}

function listBundles() {
  return loadWorldRegistry();
}

function findBundle(worldId) {
  return loadWorldRegistry().find((w) => w.worldId === worldId) || null;
}

function validationHttpError(errors) {
  const error = new HttpError(400, errors.map((e) => e.message).join('；'), 'invalid_request');
  error.details = { fields: errors };
  return error;
}

function persistState(state, { existingCreatedAt } = {}) {
  const now = new Date().toISOString();
  const next = JSON.parse(JSON.stringify(state));
  next.createdAt = state.createdAt || existingCreatedAt || now;
  next.updatedAt = now;
  const projection = toProjection(next);
  const saved = saveStore.save(next.worldId, next.saveId, {
    state: next,
    projection,
    createdAt: next.createdAt,
    updatedAt: next.updatedAt,
  });
  return { state: next, projection, saved };
}

function loadSaveOr404(worldId, saveId) {
  try {
    return saveStore.load(worldId, saveId);
  } catch (error) {
    if (error instanceof SaveNotFoundError) throw new HttpError(404, error.message, 'state_not_found');
    if (error instanceof CorruptSaveError) throw new HttpError(503, error.message, 'state_corrupt');
    if (error instanceof InvalidIdentityError) throw new HttpError(400, error.message, 'invalid_identity');
    throw error;
  }
}

function assertRevisionCurrent(doc, bundle) {
  const state = doc.state;
  if (!bundle) return;
  if (state.worldRevision < bundle.worldRevision) {
    const error = new HttpError(409, '存档世界版本落后于当前 bundle，需要迁移', 'revision_conflict');
    error.body = {
      currentRevision: bundle.worldRevision,
      storedRevision: state.worldRevision,
      requiredMigration: true,
      worldId: state.worldId,
    };
    error.details = error.body;
    throw error;
  }
  if (state.worldRevision > bundle.worldRevision) {
    const error = new HttpError(409, '存档世界版本超前于当前 bundle，请升级客户端', 'state_version_ahead');
    error.body = {
      currentRevision: bundle.worldRevision,
      storedRevision: state.worldRevision,
      worldId: state.worldId,
    };
    error.details = error.body;
    throw error;
  }
}

async function handleListWorlds(req, res) {
  sendJson(res, 200, { ok: true, worlds: listBundles() });
}

async function handleCreateSave(req, res) {
  const body = await readJson(req);
  const validation = validateWorldState(body);
  if (!validation.ok) throw validationHttpError(validation.errors);
  if (saveStore.exists(body.worldId, body.saveId)) {
    throw new HttpError(409, '存档已存在；如需覆盖请使用 PUT', 'save_already_exists');
  }
  const { state, projection, saved } = persistState(body);
  sendJson(res, 201, {
    ok: true,
    saveId: state.saveId,
    worldId: state.worldId,
    checksum: saved.checksum,
    state,
    projection,
  });
}

async function handleGetSave(req, res, url, saveId) {
  const worldId = url.searchParams.get('worldId');
  if (!worldId) throw new HttpError(400, '缺少 query 参数 worldId', 'missing_world_id');
  const doc = loadSaveOr404(worldId, saveId);
  const bundle = findBundle(doc.state.worldId);
  assertRevisionCurrent(doc, bundle);
  sendJson(res, 200, {
    ok: true,
    saveId,
    worldId: doc.state.worldId,
    state: fromProjection(doc),
    projection: doc.projection,
    checksum: doc.envelope.checksum,
    updatedAt: doc.envelope.updatedAt,
  });
}

async function handlePutSave(req, res, url, saveId) {
  const body = await readJson(req);
  const queryWorldId = url.searchParams.get('worldId') || undefined;
  const validation = validateWorldState(body, { expectedSaveId: saveId, expectedWorldId: queryWorldId });
  if (!validation.ok) throw validationHttpError(validation.errors);
  let existingCreatedAt;
  if (saveStore.exists(body.worldId, saveId)) {
    try {
      const existing = saveStore.load(body.worldId, saveId);
      existingCreatedAt = existing.envelope.createdAt;
    } catch {
      // 旧信封损坏时继续覆盖，不阻断写入
    }
  }
  const { state, projection, saved } = persistState(body, { existingCreatedAt });
  sendJson(res, 200, {
    ok: true,
    saveId: state.saveId,
    worldId: state.worldId,
    checksum: saved.checksum,
    state,
    projection,
  });
}

async function handleListWorldSaves(req, res, worldId) {
  const summaries = saveStore.listByWorld(worldId);
  sendJson(res, 200, { ok: true, worldId, saves: summaries });
}

async function handleMigrateSave(req, res, saveId) {
  const body = await readJson(req).catch(() => ({}));
  let worldId = typeof body.worldId === 'string' ? body.worldId : null;
  let doc;
  if (worldId) {
    doc = loadSaveOr404(worldId, saveId);
  } else {
    const all = saveStore.listAll();
    for (const [wid, saves] of Object.entries(all)) {
      if (saves.some((s) => s.saveId === saveId && !s.corrupt)) { worldId = wid; break; }
    }
    if (!worldId) throw new HttpError(404, '存档不存在', 'state_not_found');
    doc = loadSaveOr404(worldId, saveId);
  }

  const bundle = findBundle(doc.state.worldId);
  if (!bundle) {
    throw new HttpError(404, `未找到世界 ${doc.state.worldId} 的 bundle，无法确定当前修订号`, 'world_not_found');
  }
  const fromRevision = doc.state.worldRevision;
  if (fromRevision === bundle.worldRevision) {
    sendJson(res, 200, {
      ok: true, migrated: false, worldId, saveId,
      fromRevision, toRevision: bundle.worldRevision,
      state: fromProjection(doc),
    });
    return;
  }
  if (fromRevision > bundle.worldRevision) {
    throw new HttpError(409, '存档版本超前，拒绝迁移', 'state_version_ahead');
  }

  const backupPath = saveStore.backup(worldId, saveId, 'pre-migration');
  const state = JSON.parse(JSON.stringify(doc.state));
  state.worldRevision = bundle.worldRevision;
  state.updatedAt = new Date().toISOString();
  state.appliedPatches = Array.isArray(state.appliedPatches) ? state.appliedPatches : [];
  state.appliedPatches.push({
    patchId: `patch.migration.rev-${fromRevision}-to-${bundle.worldRevision}`,
    revision: bundle.worldRevision,
    appliedAt: state.updatedAt,
  });
  const projection = toProjection(state);
  const saved = saveStore.save(worldId, saveId, {
    state,
    projection,
    createdAt: doc.envelope.createdAt,
    updatedAt: state.updatedAt,
  });
  sendJson(res, 200, {
    ok: true,
    migrated: true,
    worldId,
    saveId,
    fromRevision,
    toRevision: bundle.worldRevision,
    backupPath,
    checksum: saved.checksum,
    changes: [`worldRevision 由 ${fromRevision} 对齐到当前 bundle 修订 ${bundle.worldRevision}；玩家进度与学习记录未重置`],
    state,
  });
}

async function handleLatest(req, res) {
  const outline = readArtifact('outline-latest');
  if (!outline) {
    throw new HttpError(404, '还没有保存过课程大纲', 'no_saved_outline');
  }

  const savedWorld = readArtifact('world-latest');
  const world =
    savedWorld && savedWorld.planId === outline.planId &&
      (outline.islands || []).some((island) => island.id === savedWorld.islandId)
      ? savedWorld
      : null;
  const savedGameSpec = readArtifact('game-spec-latest');
  const gameSpec =
    savedGameSpec && world && savedGameSpec.islandId === world.islandId &&
      savedGameSpec.planId === world.planId && savedGameSpec.worldId === world.worldId ? savedGameSpec : null;

  const playUrl = gameSpec ? gamePlayUrl(gameSpec, storedGameSpecFile(gameSpec)) : null;
  sendJson(res, 200, { ok: true, outline, world, gameSpec, playUrl });
}

function clampInt(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

async function handleHealth(req, res) {
  sendJson(res, 200, {
    ok: true,
    service: 'world-design-app',
    model: publicConfig.model,
    baseUrl: publicConfig.baseUrl,
    hasApiKey: publicConfig.hasApiKey,
    time: new Date().toISOString(),
  });
}

function planningInput(body) {
  const course = typeof body.course === 'string' ? body.course.trim() : '';
  if (course.length < 2 || course.length > 500) {
    throw new HttpError(400, '课程主题需要 2–500 个字', 'invalid_course');
  }
  const sourceText = body.sourceText ?? '';
  const background = body.background ?? '';
  const learningGoals = body.learningGoals ?? [];
  if (typeof sourceText !== 'string' || sourceText.length > 6000 ||
      typeof background !== 'string' || background.length > 500 ||
      !Array.isArray(learningGoals) || learningGoals.length > 6 ||
      learningGoals.some((goal) => typeof goal !== 'string' || !goal.trim() || goal.length > 300)) {
    throw new HttpError(400, '输入最多 6 个学习目标（每个 300 字）、500 字学情和 6000 字参考材料', 'invalid_planning_input');
  }
  return {
    course, sourceText: sourceText.trim(), background: background.trim(),
    learningGoals: learningGoals.map((goal) => goal.trim()),
    audience: AUDIENCES.has(body.audience) ? body.audience : 'undergraduate',
    duration: clampInt(body.duration, 90, 15, 600),
    language: body.language === 'en-US' ? 'en-US' : 'zh-CN',
  };
}

function validateInput(validate) {
  try {
    return validate();
  } catch (error) {
    throw new HttpError(422, error.message, 'invalid_plan_contract');
  }
}

async function generateChecked(prompt, schema, schemaName, validate, schemaFor = null, chatOptions = {}) {
  if (!config.apiKey) {
    throw new HttpError(500, '服务端未配置 LLM_API_KEY，请检查 .env', 'missing_api_key');
  }
  const contract = `${prompt.user}\n\n输出 JSON Schema：\n${JSON.stringify(schema)}`;
  let user = contract;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const result = await chatJSON({
      system: prompt.system, user, temperature: 0.45, schema, schemaName, ...chatOptions,
    });
    try {
      checkShape(result.data, schemaFor ? schemaFor(result.data) : schema);
      validate(result.data);
      return result;
    } catch (error) {
      error.generated = result.data;
      if (attempt === 1) {
        const failure = new HttpError(422, error.message, 'invalid_generated_contract');
        failure.generated = result.data;
        throw failure;
      }
      user = `${contract}\n\n上次输出存在一个校验错误，重新输出完整 JSON 并修复：${error.message}`;
    }
  }
}

async function handleLessonMarkdown(req, res) {
  const body = await readJson(req);
  if (!body.plan || typeof body.plan !== 'object') {
    throw new HttpError(400, '缺少教学规划', 'missing_plan');
  }
  const markdown = lessonPlanMarkdown(body.plan, {
    methodNames: body.methodNames || {},
    formats: body.formats || [],
  });
  sendJson(res, 200, { ok: true, markdown });
}

const LESSON_FLOW_REPAIR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lessonFlow', 'timeBudget'],
  properties: {
    lessonFlow: LEARNING_PLAN_V2_SCHEMA.properties.lessonFlow,
    timeBudget: LEARNING_PLAN_V2_SCHEMA.properties.timeBudget,
  },
};

async function handleLearningPlan(req, res) {
  const input = planningInput(await readJson(req));
  let result;
  try {
    result = await generateChecked(
      learningPlanPrompt({
        input,
        methods,
        requestedGoals: input.learningGoals.length ? goalIds(input) : null,
        pointLimit: knowledgeLimit(input.duration),
      }),
      LEARNING_PLAN_V2_SCHEMA, 'learning_plan',
      (data) => validateLearningPlan(data, input),
      (data) => (data?.planVersion === 2 ? LEARNING_PLAN_V2_SCHEMA : LEARNING_PLAN_SCHEMA),
      {
        maxTokens: Math.max(config.maxTokens, 64000),
        reasoningEffort: 'low',
        maxMode: true,
        preferJsonObject: true,
        timeoutMs: 300000,
      },
    );
  } catch (error) {
    const partial = error.generated;
    if (error.status !== 422 || !/缺少 lessonFlow/.test(error.message || '') || partial?.planVersion !== 2) {
      throw error;
    }
    const repair = await chatJSON({
      ...lessonFlowRepairPrompt({ input, plan: partial }),
      temperature: 0.3,
      maxTokens: 48000,
      schema: LESSON_FLOW_REPAIR_SCHEMA,
      schemaName: 'lesson_flow',
      reasoningEffort: 'low',
      maxMode: true,
      preferJsonObject: true,
      timeoutMs: 180000,
    });
    partial.lessonFlow = repair.data.lessonFlow;
    if (repair.data.timeBudget) partial.timeBudget = repair.data.timeBudget;
    partial.warnings = partial.warnings || [];
    try {
      validateLearningPlan(partial, input);
    } catch (validationError) {
      throw new HttpError(422, validationError.message, 'invalid_generated_contract');
    }
    result = { data: partial, model: repair.model, usage: repair.usage };
  }
  const plan = result.data;
  if (plan.planVersion !== 2) {
    plan.warnings = [...(plan.warnings || []), '本次生成回退为旧版教案结构，缺少误解库、世界化映射与课时流程；建议重新生成以启用完整教案。'];
  }
  saveArtifact('plan-latest', { ok: true, input, plan, methods, formats: formatRules(plan.goals.map((goal) => goal.format)) });
  sendJson(res, 200, {
    ok: true, input, plan, methods,
    formats: formatRules(plan.goals.map((goal) => goal.format)),
  });
}

function designInputOrThrow(body) {
  try {
    return normalizeDesignInput(body);
  } catch (error) {
    throw new HttpError(400, error.message, 'invalid_design_input');
  }
}

async function handleLearningDesign(req, res) {
  const input = designInputOrThrow(await readJson(req));
  let result;
  try {
    result = await generateLearningDesign(input, {
      maxTokens: Math.max(config.maxTokens, 64000),
      timeoutMs: 300000,
    });
  } catch (error) {
    if (error.code === 'invalid_learning_design') {
      throw new HttpError(422, error.message, 'invalid_learning_design');
    }
    throw error;
  }
  saveArtifact('learning-design-latest', {
    ok: true, input, design: result.design, quality: result.quality,
  });
  saveArtifact('learning-design-plan-latest', { ok: true, input, plan: result.plan });
  sendJson(res, 200, {
    ok: true,
    input,
    design: result.design,
    plan: result.plan,
    quality: result.quality,
    summary: describeLearningDesign(result.design),
    model: result.meta.model,
    usage: result.meta.usage,
  });
}

async function handleLearningDesignFromPlan(req, res) {
  const body = await readJson(req);
  if (!body.plan || typeof body.plan !== 'object') {
    throw new HttpError(400, '缺少教学规划 plan', 'missing_plan');
  }
  if (body.plan.planVersion !== 2) {
    throw new HttpError(422, '只支持 planVersion 2 的教学规划', 'unsupported_plan_version');
  }
  const input = designInputOrThrow({
    ...(body.input || {}),
    course: body.input?.course || body.input?.topic || body.plan.title,
  });
  const design = buildLearningDesign(body.plan, input, {
    designId: body.designId,
    model: body.model || 'plan-projection',
    generatedAt: new Date().toISOString(),
  });
  const quality = validateLearningDesign(design, { plan: body.plan, input });
  if (!quality.ok) {
    throw new HttpError(422, quality.errors.map((item) => item.message).join('；'), 'invalid_learning_design');
  }
  saveArtifact('learning-design-from-plan-latest', { ok: true, input, design, quality });
  sendJson(res, 200, {
    ok: true, input, design, quality, summary: describeLearningDesign(design),
  });
}

async function handleLearningDesignValidate(req, res) {
  const body = await readJson(req);
  if (!body.design || typeof body.design !== 'object') {
    throw new HttpError(400, '缺少 LearningDesign design', 'missing_design');
  }
  if (body.input) designInputOrThrow(body.input);
  const result = validateLearningDesign(body.design, {
    plan: body.plan || null,
    input: body.input || null,
  });
  sendJson(res, result.ok ? 200 : 422, { ok: result.ok, ...result });
}


async function handleGameDesign(req, res) {
  const body = await readJson(req);
  if (!body.design && !body.learningDesign) {
    throw new HttpError(400, '缺少 LearningDesign design', 'missing_learning_design');
  }
  let result;
  try {
    result = await generateGameDesign(body, {
      maxAttempts: body.maxAttempts,
      maxTokens: body.maxTokens,
      timeoutMs: body.timeoutMs,
      themeHint: body.themeHint,
      modeHints: body.modeHints,
      maxTasksPerLevel: body.maxTasksPerLevel,
      language: body.language,
    });
  } catch (error) {
    throw new HttpError(422, error.message, error.code || 'invalid_game_design');
  }
  saveArtifact('game-design-latest', {
    ok: true,
    input: { designId: result.design.learningDesignRef.designId },
    design: result.design,
    quality: result.quality,
  });
  sendJson(res, 200, {
    ok: true,
    design: result.design,
    quality: result.quality,
    summary: describeGameDesign(result.design),
    model: result.meta.model,
    usage: result.meta.usage,
  });
}

async function handleGameDesignCompile(req, res) {
  const body = await readJson(req);
  if (!body.design && !body.learningDesign) {
    throw new HttpError(400, '缺少 LearningDesign design', 'missing_learning_design');
  }
  if (!body.draft || typeof body.draft !== 'object') {
    throw new HttpError(400, '缺少 GameDesign 草稿 draft', 'missing_draft');
  }
  let result;
  try {
    result = await generateGameDesign(body, {
      draft: body.draft,
      maxTasksPerLevel: body.maxTasksPerLevel,
      language: body.language,
    });
  } catch (error) {
    throw new HttpError(422, error.message, error.code || 'invalid_game_design');
  }
  saveArtifact('game-design-compile-latest', {
    ok: true,
    input: { designId: result.design.learningDesignRef.designId },
    design: result.design,
    quality: result.quality,
  });
  sendJson(res, 200, {
    ok: true,
    design: result.design,
    quality: result.quality,
    summary: describeGameDesign(result.design),
  });
}

async function handleGameDesignValidate(req, res) {
  const body = await readJson(req);
  if (!body.design || typeof body.design !== 'object') {
    throw new HttpError(400, '缺少 GameDesign design', 'missing_game_design');
  }
  const result = validateGameDesign(body.design, {
    design: body.learningDesign || null,
    plan: body.plan || null,
  });
  sendJson(res, result.ok ? 200 : 422, { ok: result.ok, ...result });
}

async function handleSceneDesign(req, res) {
  const body = await readJson(req);
  if (!body.learningDesign && !body.design) {
    throw new HttpError(400, '缺少 LearningDesign design', 'missing_learning_design');
  }
  if (!body.gameDesign && !body.gameDesignSpec) {
    throw new HttpError(400, '缺少 GameDesignSpec gameDesign', 'missing_game_design');
  }
  let result;
  try {
    result = await generateSceneDesign(body, {
      maxAttempts: body.maxAttempts,
      maxTokens: body.maxTokens,
      timeoutMs: body.timeoutMs,
    });
  } catch (error) {
    throw new HttpError(422, error.message, error.code || 'invalid_scene_design');
  }
  saveArtifact('scene-design-latest', {
    ok: true,
    input: { designId: result.design.learningDesignRef.designId, gameDesignId: result.design.gameDesignRef.gameDesignId },
    design: result.design,
    quality: result.quality,
  });
  sendJson(res, 200, {
    ok: true,
    design: result.design,
    quality: result.quality,
    summary: describeSceneDesign(result.design),
    model: result.meta.model,
    usage: result.meta.usage,
    fallback: Boolean(result.meta.fallback),
  });
}

async function handleSceneDesignCompile(req, res) {
  const body = await readJson(req);
  if (!body.learningDesign && !body.design) {
    throw new HttpError(400, '缺少 LearningDesign design', 'missing_learning_design');
  }
  if (!body.gameDesign && !body.gameDesignSpec) {
    throw new HttpError(400, '缺少 GameDesignSpec gameDesign', 'missing_game_design');
  }
  if (!body.draft || typeof body.draft !== 'object') {
    throw new HttpError(400, '缺少 Scene Design 草稿 draft', 'missing_draft');
  }
  let design;
  try {
    design = compileSceneDesign(body, body.draft);
  } catch (error) {
    throw new HttpError(422, error.message, error.code || 'invalid_scene_design');
  }
  const quality = validateSceneDesign(design, {
    design: body.learningDesign || body.design,
    gameDesign: body.gameDesign || body.gameDesignSpec,
  });
  if (!quality.ok) {
    throw new HttpError(422, quality.errors.map((item) => item.message).join('；'), 'invalid_scene_design');
  }
  saveArtifact('scene-design-compile-latest', { ok: true, design, quality });
  sendJson(res, 200, { ok: true, design, quality, summary: describeSceneDesign(design) });
}

async function handleSceneDesignValidate(req, res) {
  const body = await readJson(req);
  if (!body.design || typeof body.design !== 'object') {
    throw new HttpError(400, '缺少 SceneDesign design', 'missing_scene_design');
  }
  const result = validateSceneDesign(body.design, {
    design: body.learningDesign || null,
    gameDesign: body.gameDesign || body.gameDesignSpec || null,
  });
  sendJson(res, result.ok ? 200 : 422, { ok: result.ok, ...result });
}


async function handleClassroom(req, res) {
  const body = await readJson(req);
  let { learningDesign, gameDesign, sceneDesign } = body;
  if (!learningDesign || !gameDesign || !sceneDesign) {
    const topic = String(body.topic || body.course || '').trim();
    if (!topic) {
      throw new HttpError(400, '需要 topic，或同时提供 learningDesign / gameDesign / sceneDesign', 'missing_classroom_input');
    }
    // 主题入口默认生成一节可在一屏课堂内验收的短课；显式 duration 时尊重调用方。
    // 上游小模型输出预算有限，单目标 + 20 分钟能让 LearningDesign 完整落盘。
    const compactGoal = `能解释并应用“${String(topic).slice(0, 120)}”的核心概念，完成一个可验证任务。`;
    const learning = await generateLearningDesign({
      course: topic,
      learningGoals: body.learningGoals?.length ? body.learningGoals : [compactGoal],
      background: body.background,
      audience: body.audience,
      duration: body.duration ?? 20,
      language: body.language,
      subject: body.subject,
      difficulty: body.difficulty,
    }, {
      maxAttempts: body.maxAttempts,
      timeoutMs: body.timeoutMs,
    });
    const game = await generateGameDesign({
      design: learning.design,
      language: body.language,
      modeHints: ['exploration', 'simulation', 'challenge'],
      maxTasksPerLevel: 2,
      themeHint: body.themeHint,
    }, {
      maxAttempts: body.maxAttempts,
      timeoutMs: body.timeoutMs,
    });
    const scene = await generateSceneDesign({
      learningDesign: learning.design,
      gameDesign: game.design,
      language: body.language,
      themeHint: body.themeHint,
    }, {
      maxAttempts: body.maxAttempts,
      timeoutMs: body.timeoutMs,
    });
    learningDesign = learning.design;
    gameDesign = game.design;
    sceneDesign = scene.design;
  }
  let compiled;
  try {
    const filename = /矩阵|matrix|row.?echelon/i.test(String(body.specName || body.topic || ''))
      ? 'classroom-matrix.json'
      : `classroom-${Date.now()}.json`;
    compiled = compileClassroom({
      learningDesign,
      gameDesign,
      sceneDesign,
      write: { directory: gameSpecsDir, filename },
    });
  } catch (error) {
    throw new HttpError(422, error.message, 'invalid_classroom');
  }
  sendJson(res, 200, compiled);
}

async function handleClassroomCompile(req, res) {
  const body = await readJson(req);
  if (!body.learningDesign || !body.gameDesign || !body.sceneDesign) {
    throw new HttpError(400, '缺少 learningDesign / gameDesign / sceneDesign', 'missing_classroom_input');
  }
  let compiled;
  try {
    compiled = compileClassroom({
      learningDesign: body.learningDesign,
      gameDesign: body.gameDesign,
      sceneDesign: body.sceneDesign,
      write: body.write === false ? null : {
        directory: gameSpecsDir,
        filename: `classroom-${Date.now()}.json`,
      },
    });
  } catch (error) {
    throw new HttpError(422, error.message, 'invalid_classroom');
  }
  sendJson(res, 200, compiled);
}

async function handleLearningEvaluation(req, res) {
  const body = await readJson(req);
  let input;
  try {
    input = normalizeEvaluationInput(body);
  } catch (error) {
    throw new HttpError(error.status || 400, error.message, error.code || 'invalid_evaluation');
  }
  const specs = gameplaySpecFiles('classroom-');
  const match = findClassroomCase(specs.map((file) => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return null;
    }
  }).filter(Boolean), input.courseVersion);
  if (!match) {
    throw new HttpError(404, '没有找到与该 courseVersion 匹配的课堂规格', 'unknown_course_version');
  }
  if (match.caseSpec.activityId !== input.activityId) {
    throw new HttpError(409, 'activityId 与课堂规格不一致', 'activity_mismatch');
  }
  const evaluation = evaluateMatrixClassroom(input, match.caseSpec);
  const recorded = recordLearningEvaluation({
    input,
    caseSpec: match.caseSpec,
    evaluation,
    directory: path.join(dataDir, 'learning-evaluations'),
  });
  sendJson(res, 200, {
    ok: true,
    contract: 'learning-evaluation',
    recordId: recorded.recordId,
    courseVersion: input.courseVersion,
    activityId: input.activityId,
    verified: recorded.verified,
    verification: recorded.verification,
    summary: recorded.summary,
  });
}

function gameplaySpecFiles(prefix = '') {
  return fs.readdirSync(gameSpecsDir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json') && !name.startsWith('._'))
    .map((name) => path.join(gameSpecsDir, name));
}

async function handleWorldPlans(req, res) {
  const body = await readJson(req);
  const input = planningInput(body.input || {});
  validateInput(() => validateLearningPlan(body.plan, input));
  const resources = planningResources(input, body.plan);
  const result = await generateChecked(
    worldCandidatesPrompt({ input, plan: body.plan, resources, layouts }),
    WORLD_CANDIDATES_SCHEMA, 'world_candidates', (data) => validateWorldCandidates(data, body.plan, resources),
  );
  sendJson(res, 200, {
    ok: true, ...result.data,
    resourceNames: Object.fromEntries(resources.map((resource) => [resource.id, resource.title || resource.label])),
  });
}

async function handleSelectWorldPlan(req, res) {
  const body = await readJson(req);
  const input = planningInput(body.input || {});
  validateInput(() => {
    validateLearningPlan(body.plan, input);
    validateWorldCandidates({ candidates: body.candidates }, body.plan, planningResources(input, body.plan));
  });
  const candidate = Number.isInteger(body.index) && body.candidates[body.index];
  if (!candidate) throw new HttpError(400, '请选择一个已有的世界方案', 'missing_world_candidate');
  const outline = compileOutline(body.plan, candidate, input);
  saveArtifact('outline-latest', outline);
  sendJson(res, 200, { ok: true, outline });
}

function plannedIsland(outline, island) {
  return validateInput(() => {
    if (!/^[0-9a-f-]{36}$/.test(outline.planId) || !Array.isArray(island.goalIds) ||
        !Array.isArray(island.resourceIds) || !Object.hasOwn(layouts, island.layout)) {
      throw new Error('章节方案数据无效，请重新选择世界方案');
    }
    validateLearningPlan(outline.teachingPlan, planningInput(outline.input || {}));
    const context = islandContext(outline, island);
    if (!context.goals.length || context.goals.length !== context.blueprints.length) {
      throw new Error('单岛缺少章节学习目标或评估蓝图');
    }
    return context;
  });
}

async function handleOutline(req, res) {
  if (!config.apiKey) {
    throw new HttpError(500, '服务端未配置 LLM_API_KEY，请检查 .env', 'missing_api_key');
  }

  const body = await readJson(req);
  const course = String(body.course || '').trim();

  if (course.length < 2) {
    throw new HttpError(400, '请先输入课程主题（至少 2 个字）', 'missing_course');
  }
  if (course.length > 500) {
    throw new HttpError(400, '课程主题过长，最多 500 字', 'course_too_long');
  }

  const audience = AUDIENCES.has(body.audience) ? body.audience : 'undergraduate';
  const duration = clampInt(body.duration, 90, 15, 600);
  const language = body.language === 'en-US' ? 'en-US' : 'zh-CN';

  const prompt = outlinePrompt({ course, audience, duration, language });
  const result = await chatJSON({
    system: prompt.system,
    user: prompt.user,
    temperature: 0.6,
    maxTokens: config.maxTokens,
    schema: OUTLINE_SCHEMA,
    schemaName: 'chapter_outline',
  });

  const outline = normalizeOutline(result.data, { course, audience, duration });
  saveArtifact('outline-latest', outline);

  sendJson(res, 200, {
    ok: true,
    outline,
    meta: {
      model: result.model,
      usage: result.usage,
    },
  });
}

async function handleWorld(req, res) {
  if (!config.apiKey) {
    throw new HttpError(500, '服务端未配置 LLM_API_KEY，请检查 .env', 'missing_api_key');
  }

  const body = await readJson(req);
  const course = String(body.course || '').trim();
  const islandId = String(body.islandId || '').trim();
  const outline = body.outline;

  if (!outline || typeof outline !== 'object') {
    throw new HttpError(400, '缺少课程大纲，请先生成大纲', 'missing_outline');
  }
  if (!Array.isArray(outline.islands) || !Array.isArray(outline.knowledgePoints)) {
    throw new HttpError(400, '大纲结构不完整，请重新生成', 'invalid_outline');
  }

  const island = outline.islands.find((item) => item?.id === islandId);
  if (!island) {
    throw new HttpError(404, '找不到这座岛，请重新选择', 'island_not_found');
  }

  if (outline.planId) {
    const context = plannedIsland(outline, island);
    const language = outline.input.language;
    const result = await generateChecked(
      worldPrompt({
        course: outline.input.course, outline, island, language, context,
        assets: promptAssets(context.resources),
      }),
      PLANNED_WORLD_SCHEMA, 'planned_island', (data) => validatePlannedWorld(data, island, context),
    );
    const world = {
      ...result.data, planId: outline.planId, worldId: randomUUID(), playable: context.playableGoalIds.length > 0,
      teachingStage: { status: 'completed', model: result.model },
      assetCandidates: context.resources.filter((item) => ['image', 'model', 'audio'].includes(item.kind)).map((item) => item.id),
    };
    saveArtifact('world-latest', world);
    sendJson(res, 200, { ok: true, world });
    return;
  }

  const language = body.language === 'en-US' ? 'en-US' : 'zh-CN';
  const candidates = assetCandidates({ island });
  const prompt = worldPrompt({
    course: course || outline.title,
    outline,
    island,
    language,
    assets: promptAssets(candidates),
  });
  const result = await chatJSON({
    system: prompt.system,
    user: prompt.user,
    temperature: 0.7,
    maxTokens: config.maxTokens,
    schema: WORLD_SCHEMA,
    schemaName: 'island_world',
  });

  const world = bindWorldDesign(normalizeWorld(result.data, island, outline), result.data, candidates, language, result.model);
  saveArtifact('world-latest', world);

  sendJson(res, 200, {
    ok: true,
    world,
    meta: {
      model: result.model,
      usage: result.usage,
    },
  });
}

function gameSpecFileName(gameSpec, fingerprint = '') {
  const safe = String(gameSpec.islandId || 'island')
    .toLowerCase()
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return `generated.${safe || 'island'}${fingerprint ? `.${fingerprint}` : ''}.json`;
}

function storedGameSpecFile(gameSpec) {
  const fingerprint = gameSpec.lessonDesign
    ? createHash('sha256').update(JSON.stringify(gameSpec)).digest('hex').slice(0, 16)
    : '';
  return gameSpecFileName(gameSpec, fingerprint);
}

function gamePlayUrl(gameSpec, fileName) {
  if (gameSpec.mechanic?.type === 'cpu-datapath') {
    return `/game/cpu/?spec=/game/specs/${encodeURIComponent(fileName)}`;
  }
  return `/game/?spec=./specs/${encodeURIComponent(fileName)}`;
}

function saveGameSpec(gameSpec) {
  const fileName = storedGameSpecFile(gameSpec);
  const filePath = path.join(gameSpecsDir, fileName);
  if (!fs.existsSync(filePath)) {
    const temporary = `${filePath}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(gameSpec, null, 2), 'utf8');
    fs.renameSync(temporary, filePath);
  }
  saveArtifact('game-spec-latest', gameSpec);
  return fileName;
}

async function handleGameSpec(req, res) {
  if (!config.apiKey) {
    throw new HttpError(500, '服务端未配置 LLM_API_KEY，请检查 .env', 'missing_api_key');
  }

  const body = await readJson(req);
  const course = String(body.course || '').trim();
  const islandId = String(body.islandId || '').trim();
  const outline = body.outline;
  const world = body.world;

  if (!outline || typeof outline !== 'object') {
    throw new HttpError(400, '缺少课程大纲，请先生成大纲', 'missing_outline');
  }
  if (!Array.isArray(outline.islands) || !Array.isArray(outline.knowledgePoints)) {
    throw new HttpError(400, '大纲结构不完整，请重新生成', 'invalid_outline');
  }
  if (!world || typeof world !== 'object') {
    throw new HttpError(400, '缺少单岛草案，请先生成这座岛', 'missing_world');
  }

  const island = outline.islands.find((item) => item?.id === islandId);
  if (!island) {
    throw new HttpError(404, '找不到这座岛，请重新选择', 'island_not_found');
  }
  if (world.islandId !== island.id) {
    throw new HttpError(409, '单岛草案和当前岛屿不一致，请重新生成这座岛', 'world_island_mismatch');
  }

  const context = outline.planId ? plannedIsland(outline, island) : null;
  let chosenGoal;
  if (context) {
    const { planId, worldId, playable, teachingStage, assetCandidates: _assets, ...raw } = world;
    if (planId !== outline.planId || !/^[0-9a-f-]{36}$/.test(worldId || '')) {
      throw new HttpError(409, '单岛草案与已选世界方案不一致，请重新生成', 'world_plan_mismatch');
    }
    if (!context.playableGoalIds.length) {
      throw new HttpError(422, '本岛提供课堂活动任务书，当前无可编译的游戏机制', 'unsupported_mechanism');
    }
    const targetGoalId = body.goalId ?? context.playableGoalIds[0];
    if (!context.playableGoalIds.includes(targetGoalId)) {
      throw new HttpError(422, '请选择本岛中可编译为关卡的目标', 'invalid_game_goal');
    }
    chosenGoal = context.goals.find((goal) => goal.id === targetGoalId);
    context.targetGoalId = targetGoalId;
    validateInput(() => validatePlannedWorld(raw, island, context));
  }
  const language = context ? outline.input.language : body.language === 'en-US' ? 'en-US' : 'zh-CN';
  const mechanic = chosenGoal?.format || chooseMechanic(outline, island);
  const inputs = gameDesignInputs(island, world, context?.resources, mechanic);
  const prompt = gameSpecPrompt({
    course: context ? outline.input.course : course || outline.title,
    outline,
    island,
    world: inputs.world,
    language,
    mechanic,
    context,
    assets: promptAssets(inputs.assets),
  });
  const schema = mechanic === 'cpu-datapath' ? CPU_SELECTION_SCHEMA : mechanic === 'branch' ? BRANCH_SELECTION_SCHEMA
    : context ? PLANNED_ROUTE_SELECTION_SCHEMA : GAME_SPEC_SELECTION_SCHEMA;
  const schemaName = mechanic === 'cpu-datapath' ? 'island_cpu_datapath'
    : mechanic === 'branch' ? 'island_branch_selection' : 'island_game_selection';
  let gameSpec;
  let result;
  if (context) {
    result = await generateChecked(prompt, schema, schemaName, (data) => {
      gameSpec = compileGameSpec(data, { outline, island, world: inputs.world, language, context });
    });
    Object.assign(gameSpec, { planId: outline.planId, worldId: world.worldId });
  } else {
    result = await chatJSON({ ...prompt, temperature: 0.45, schema, schemaName });
    try {
      if (result.data?.verb !== mechanic) throw new Error(`玩法设计与当前运行时不匹配，预期 ${mechanic}`);
      gameSpec = compileGameSpec(result.data, { outline, island, world: inputs.world, language });
    } catch (error) {
      throw new HttpError(422, error.message, error.code || 'invalid_game_spec');
    }
  }

  const presentation = await designInterface(gameSpec, inputs.world, inputs.assets, language);
  gameSpec.lessonDesign = lessonDesign(gameSpec, inputs.world, result, presentation);
  const fileName = saveGameSpec(gameSpec);
  sendJson(res, 200, {
    ok: true,
    gameSpec,
    playUrl: gamePlayUrl(gameSpec, fileName),
    meta: {
      model: result.model,
      usage: result.usage,
    },
  });
}

async function handleApi(req, res, url) {
  applyPersistenceCors(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, If-Match',
    });
    res.end();
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ai-course/speech') {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '') ||
        (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)) {
      throw new HttpError(403, '请从本机课堂请求语音', 'speech_origin');
    }
    const {text, voice} = await readJson(req);
    try {
      const clip = await speechClip(text, voice);
      res.writeHead(200, {'Content-Type':'audio/wav','Content-Length':clip.length,'Cache-Control':'no-store'});
      res.end(clip);
    } catch (error) {
      if (error instanceof RangeError) throw new HttpError(400, error.message, 'speech_invalid');
      throw new HttpError(503, '本机语音不可用', 'speech_unavailable');
    }
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/health') {
    await handleHealth(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/latest') {
    await handleLatest(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/assets') {
    sendJson(res, 200, { ok: true, assets: publicAssets() });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/learning-design/schema') {
    sendJson(res, 200, {
      ok: true,
      designSchema: LEARNING_DESIGN_SCHEMA,
      planSchema: LEARNING_DESIGN_PLAN_SCHEMA,
    });
    return;
  }
  if (req.method === 'GET' && url.pathname === '/api/game-design/schema') {
    sendJson(res, 200, {
      ok: true,
      designSchema: GAME_DESIGN_SCHEMA,
      draftSchema: GAME_DESIGN_DRAFT_SCHEMA,
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/learning-design') {
    await handleLearningDesign(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/learning-design/from-plan') {
    await handleLearningDesignFromPlan(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/learning-design/validate') {
    await handleLearningDesignValidate(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/scene-design/schema') {
    sendJson(res, 200, {
      ok: true,
      designSchema: SCENE_DESIGN_SCHEMA,
      draftSchema: SCENE_DESIGN_DRAFT_SCHEMA,
    });
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/scene-design') {
    await handleSceneDesign(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/scene-design/compile') {
    await handleSceneDesignCompile(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/scene-design/validate') {
    await handleSceneDesignValidate(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/game-design') {
    await handleGameDesign(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/game-design/compile') {
    await handleGameDesignCompile(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/game-design/validate') {
    await handleGameDesignValidate(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/learning-plan') {
    await handleLearningPlan(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/lesson-plan/markdown') {
    await handleLessonMarkdown(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/world-plans') {
    await handleWorldPlans(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/select-world-plan') {
    await handleSelectWorldPlan(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/outline') {
    await handleOutline(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/world') {
    await handleWorld(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/classroom') {
    await handleClassroom(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/classroom/compile') {
    await handleClassroomCompile(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/learning-evaluation') {
    await handleLearningEvaluation(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/game-spec') {
    await handleGameSpec(req, res);
    return;
  }

  // ---------- Persistence Integration 存档路由 ----------
  if (req.method === 'GET' && url.pathname === '/api/worlds') {
    await handleListWorlds(req, res);
    return;
  }

  const worldBundleMatch = url.pathname.match(/^\/api\/worlds\/([a-z0-9._-]+)\/(bundle|tutor)$/i);
  const tutor = worldBundleMatch?.[2] === 'tutor';
  if (worldBundleMatch && req.method === (tutor ? 'POST' : 'GET')) {
    const worldId = worldBundleMatch[1];
    const record = findBundle(worldId);
    const relative = record?.bundlePath;
    if (!relative || !/^data\/(?:templates\/bundles\/)?[a-z0-9._-]+\.json$/i.test(relative)) {
      throw new HttpError(404, '找不到已发布的世界', 'world_bundle_not_found');
    }
    let bundle;
    try {
      bundle = JSON.parse(await fs.promises.readFile(path.join(projectRoot(), 'godot-client', relative), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(404, '世界包尚未发布', 'world_bundle_not_found');
      throw error;
    }
    if (bundle.worldId !== worldId || bundle.worldSpec?.worldId !== worldId) {
      throw new HttpError(500, '世界包标识与发布记录不一致', 'world_bundle_mismatch');
    }
    if (tutor) {
      const { mode = 'ask', question, step, mistakes, lessonId, observation } = await readJson(req);
      const teaching = bundle.worldSpec.extensions?.teaching;
      const lesson = teaching?.studio
        ? { ...teaching.studio, practice: practiceFor(teaching.lessons?.find(l=>l.lessonId===lessonId)) }
        : (['ask','explain'].includes(mode) && await starterTutor(bundle.worldSpec,lessonId));
      if (!lesson?.allowTutor) throw new HttpError(400, '这里可以先听已准备的线索', 'tutor_disabled');
      if (!['ask','explain','practice','retell'].includes(mode) && !(mode==='work' && lesson.plan?.work)) {
        throw new HttpError(400, '请选择已有的课堂助教功能', 'invalid_tutor_mode');
      }
      const limit=mode==='work'?1200:300;
      if (typeof question !== 'string' || !question.trim() || question.length > limit) {
        throw new HttpError(400, `请输入 1 到 ${limit} 字的内容`, 'invalid_question');
      }
      try {
        const answer = await tutorReply(lesson, { mode, question, step, mistakes, lessonId, observation });
        if (answer) {
          sendJson(res, 200, answer);
          return;
        }
      } catch { /* 客户端继续提供该课离线提示 */ }
      throw new HttpError(503, '助教暂时无法回答', 'tutor_unavailable');
    }
    sendJson(res, 200, bundle);
    return;
  }

  const worldSavesMatch = url.pathname.match(/^\/api\/worlds\/([^/]+)\/saves$/);
  if (worldSavesMatch && req.method === 'GET') {
    await handleListWorldSaves(req, res, decodeURIComponent(worldSavesMatch[1]));
    return;
  }

  const savesMatch = url.pathname.match(/^\/api\/saves\/([^/]+)(\/migrate)?$/);
  if (savesMatch) {
    const saveId = decodeURIComponent(savesMatch[1]);
    const isMigrate = Boolean(savesMatch[2]);
    if (isMigrate) {
      if (req.method !== 'POST') throw new HttpError(405, '只支持 POST', 'method_not_allowed');
      await handleMigrateSave(req, res, saveId);
      return;
    }
    if (req.method === 'GET') {
      await handleGetSave(req, res, url, saveId);
      return;
    }
    if (req.method === 'PUT') {
      await handlePutSave(req, res, url, saveId);
      return;
    }
    throw new HttpError(405, '只支持 GET/PUT', 'method_not_allowed');
  }

  if (req.method === 'POST' && url.pathname === '/api/saves') {
    await handleCreateSave(req, res);
    return;
  }

  // ---------- AI 课程 → 可玩世界（U1 接线） ----------
  if (req.method === 'POST' && url.pathname === '/api/ai-course/preview') {
    await aiCourse.handleGenerate(req, res, true);
    return;
  }
  if (req.method === 'POST' && url.pathname === '/api/ai-course/generate') {
    await aiCourse.handleGenerate(req, res);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/ai-course/patch') {
    await aiCourse.handlePatch(req, res);
    return;
  }

  const aiCourseJobMatch = url.pathname.match(/^\/api\/ai-course\/jobs\/([^/]+)$/);
  if (aiCourseJobMatch && req.method === 'GET') {
    aiCourse.handleJob(req, res, decodeURIComponent(aiCourseJobMatch[1]));
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ai-course/templates') {
    aiCourse.handleTemplates(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ai-course/world-shells') {
    aiCourse.handleWorldShells(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ai-course/invitations') {
    const invitations = listBundles().filter(w => w.invitation && w.publishedAt && w.mode === 'shell')
      .sort((a,b) => String(b.publishedAt).localeCompare(String(a.publishedAt)))
      .map(w => w.invitation);
    sendJson(res, 200, {ok:true, invitations});
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ai-course/worlds') {
    aiCourse.handleWorlds(req, res);
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/ai-course/health') {
    await aiCourse.handleHealth(req, res);
    return;
  }

  throw new HttpError(404, '接口不存在', 'not_found');
}

function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, '只支持 GET/HEAD', 'method_not_allowed');
  }

  if (url.pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, '路径编码不合法', 'invalid_path');
  }

  if (pathname.split('/').some((segment) => segment.startsWith('.'))) {
    throw new HttpError(404, '文件不存在', 'not_found');
  }

  const isPlayer = pathname.startsWith('/play/');
  const staticRoot = isPlayer ? path.join(projectRoot(), 'godot-client', 'build', 'web') : publicDir;
  const relative = isPlayer ? pathname.slice('/play/'.length) || 'index.html'
    : pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  let filePath = path.resolve(staticRoot, relative);

  if (filePath !== staticRoot && !filePath.startsWith(`${staticRoot}${path.sep}`)) {
    throw new HttpError(403, '禁止访问', 'forbidden');
  }

  let stat = null;
  try {
    stat = fs.statSync(filePath);
  } catch {
    stat = null;
  }

  if (stat && stat.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    try {
      stat = fs.statSync(filePath);
    } catch {
      stat = null;
    }
  }

  if (!stat || !stat.isFile()) {
    // 没有扩展名的路径回退到首页；带扩展名的资源缺失则 404。
    if (isPlayer || path.extname(relative)) {
      throw new HttpError(404, '文件不存在', 'not_found');
    }
    filePath = path.join(publicDir, 'index.html');
  }

  const extension = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME_TYPES[extension] || 'application/octet-stream',
    'Cache-Control': 'no-store',
  };

  // Revalidate exported player binaries on reload. The HTML and lesson/save
  // data remain uncached. Never serve a sidecar from a previous export.
  if (isPlayer && stat?.isFile() && ['index.wasm', 'index.pck', 'index.js'].includes(relative)) {
    const acceptsBr = String(req.headers['accept-encoding'] || '').split(',').some(item => {
      const [coding, ...params] = item.toLowerCase().trim().split(';');
      const weight = params.find(p => p.trim().startsWith('q='));
      return coding.trim() === 'br' && (!weight || Number(weight.split('=')[1]) > 0);
    });
    const packed = acceptsBr && fs.statSync(filePath + '.br', {throwIfNoEntry:false});
    const encoded = packed && packed.isFile() && packed.mtimeMs >= stat.mtimeMs;
    if (encoded) {
      headers['Content-Encoding'] = 'br';
      filePath += '.br';
    }
    headers['Cache-Control'] = 'public, max-age=0, must-revalidate';
    headers.Vary = 'Accept-Encoding';
    headers.ETag = 'W/"' + stat.size + '-' + stat.mtimeMs + (encoded ? '-br' : '') + '"';
    if (req.headers['if-none-match'] === headers.ETag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    headers['Content-Length'] = String(encoded ? packed.size : stat.size);
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }

  res.writeHead(200, headers);
  if (isPlayer && path.basename(filePath) === 'index.html') {
    // The player owns the NPC conversation. Web provides voice, IME and navigation.
    let html = fs.readFileSync(filePath, 'utf8');
    // Start the notebook before the exported player's first paint. An ordinary
    // visit to the islands keeps its original cover and downloads no notes.
    if (url.searchParams.get('meet') === '1') {
      html = html.replace('</head>', '<link rel="stylesheet" href="/course-notebook.css">' +
        '<link rel="modulepreload" href="/course-notebook.js"></head>');
    }
    res.end(html.replace('</body>', '<script type="module" src="/world-dialogue.js"></script></body>'));
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

function handleError(res, error) {
  if (res.headersSent) {
    res.destroy();
    return;
  }

  if (error instanceof HttpError) {
    sendJson(res, error.status, {
      ok: false,
      error: error.message,
      code: error.code,
      ...(error.details ? { details: error.details } : {}),
      ...(error.body || {}),
    });
    return;
  }

  if (error instanceof LLMError) {
    console.error(`[llm] ${error.code}: ${error.message}${error.details ? ` · ${error.details}` : ''}`);
    sendJson(res, error.status || 502, {
      ok: false,
      error: error.message,
      code: error.code,
      details: error.details || undefined,
    });
    return;
  }

  console.error('[server]', error);
  sendJson(res, 500, {
    ok: false,
    error: '服务器内部错误',
    code: 'internal_error',
  });
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);

  (async () => {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    serveStatic(req, res, url);
  })().catch((error) => handleError(res, error));
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`端口 ${config.port} 已被占用。请修改 .env 里的 PORT，或关闭占用该端口的进程。`);
    process.exit(1);
  }
  throw error;
});

server.listen(config.port, config.host, () => {
  console.log('');
  console.log('  World Design Studio');
  console.log(`  → http://${config.host}:${server.address().port}`);
  console.log(`  模型：${config.model}`);
  console.log(`  上游：${config.baseUrl}`);
  console.log(`  密钥：${config.apiKey ? '已配置' : '未配置（请检查 .env）'}`);
  console.log('');
});


