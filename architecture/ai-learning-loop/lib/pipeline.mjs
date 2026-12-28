#!/usr/bin/env node
/**
 * pipeline.mjs — AI Learning Loop 课程 → 世界 编排层（Orchestrator）
 *
 * 职责边界（严格）：
 *   - 只做「阶段编排 / 缓存 / 状态记录 / 校验调用 / 发布调用 / 结果汇总」；
 *   - 绝不生成世界几何、坐标、GDScript、assetId，也不直接调用 LLM；
 *   - 所有真实工作交给既有 CLI：Agent A（course-parser）、Agent B（world-composer）、
 *     Agent C（asset-retriever / quality-control / token-cost）、五模块工具（validate-world / publish-world）。
 *
 * 对外合同见 architecture/ai-learning-loop/CONTRACT.md。
 */
import { spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { worldGeometryHash } from '../world/geometry-key.mjs';
import { readWorldIndex } from '../../../godot-client/tools/publish-world.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..', '..', '..');

export const PIPELINE_VERSION = 'ai-learning-loop/2.4.1';

export { listWorldShells } from '../world/map-designer.mjs';

export const PATHS = {
  courseCli: path.join(ROOT, 'architecture/ai-learning-loop/course/course-parser.mjs'),
  worldCli: path.join(ROOT, 'architecture/ai-learning-loop/world/world-composer.mjs'),
  assetCli: path.join(ROOT, 'architecture/ai-learning-loop/asset/asset-retriever.mjs'),
  qualityCli: path.join(ROOT, 'architecture/ai-learning-loop/quality/quality-control.mjs'),
  tokenCli: path.join(ROOT, 'architecture/ai-learning-loop/token/token-cost.mjs'),
  validator: path.join(ROOT, 'architecture/schema/validate-world.mjs'),
  publisher: path.join(ROOT, 'godot-client/tools/publish-world.mjs'),
  templatesDir: path.join(ROOT, 'architecture/world-templates/base-worlds'),
  buildDir: path.join(ROOT, 'architecture/ai-learning-loop/build'),
  worldsIndex: path.join(ROOT, 'godot-client/data/worlds.json'),
};

const SUPPORTED_EXT = new Set(['.md', '.txt', '.json', '.csv', '.pdf', '.docx', '.pptx']);

export const GENERATION_MODES = ['deterministic', 'ai', 'hybrid'];

/** 归一化生成模式：显式 mode 优先；否则沿用旧 --use-llm 语义；未知值属参数错误。 */
export function normalizeMode(mode, useLlm) {
  if (mode === undefined || mode === null || mode === '') return useLlm ? 'hybrid' : 'deterministic';
  const m = String(mode).toLowerCase();
  if (!GENERATION_MODES.includes(m)) {
    throw Object.assign(new Error(`未知生成模式：${mode}（允许 ${GENERATION_MODES.join('|')}）`), { code: 'bad_args' });
  }
  return m;
}

/**
 * 真实进度文件写入器（供上层 UI 轮询，不得由前端伪造）。
 * 形状：{ startedAt, updatedAt, done, currentStage, stages:[{name,status,ms}] }
 * 当前阶段以 status='running' 出现在 stages 末尾，完成后转为 done 并写下一阶段。
 */
export function makeProgressWriter(progressPath, startedAt) {
  const noop = { write() {} };
  if (!progressPath) return noop;
  const abs = path.resolve(progressPath);
  return {
    write(completedStages, currentStage, done = false) {
      const stages = completedStages.map((s) => ({
        name: s.name, status: s.status, ms: s.ms ?? 0, ...(s.detail ? { detail: s.detail } : {}),
      }));
      if (currentStage && !done) stages.push({ name: currentStage, status: 'running', ms: 0 });
      const payload = {
        startedAt,
        updatedAt: new Date().toISOString(),
        done,
        currentStage: done ? null : (currentStage ?? null),
        stages,
      };
      try {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.writeFileSync(abs, JSON.stringify(payload, null, 2) + '\n', 'utf8');
      } catch { /* 进度文件失败不得中断主流程 */ }
    },
  };
}

/** 视觉审查结论：只读外部审查产物，缺失时如实 pending，绝不伪造等级。 */
export function readVisualAudit(auditPath) {
  const candidates = auditPath
    ? [path.resolve(auditPath)]
    : [
      path.join(ROOT, 'integration/visual-experience-audit/visual-art-audit.json'),
      path.join(ROOT, 'integration/visual-experience-audit/visual-art-audit.md'),
    ];
  const file = candidates.find((p) => exists(p));
  if (!file) {
    return {
      status: 'pending',
      level: null,
      source: null,
      note: '未找到视觉审查产物；程序化门禁通过不代表美术质量通过',
    };
  }
  const bytes = fs.statSync(file).size;
  const sha256 = createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  let level = null;
  let summary = null;
  if (file.endsWith('.json')) {
    try {
      const data = readJson(file);
      level = data.level ?? data.grade ?? data.verdict ?? null;
      summary = data.summary ?? null;
    } catch { /* 解析失败按 pending 处理 */ }
  }
  return {
    status: 'available',
    level,
    summary,
    source: { path: file, sha256, bytes, mtime: fs.statSync(file).mtime.toISOString(), machineReadableLevel: level !== null },
    note: level === null
      ? '视觉审查产物存在但未提供机器可读等级；等级须人工确认，程序化结果不得冒充实拍结论'
      : null,
  };
}

/** 双门禁：程序化（结构）与视觉（美术）分开给结论，不合并成单一 PASS。 */
export function buildDualGate(qualityReport, visualAudit) {
  const s = qualityReport?.summary || {};
  const gateFail = s.gateFail ?? null;
  const programmaticOk = gateFail !== null ? gateFail === 0 : (s.fail ?? 1) === 0;
  const visualStatus = visualAudit?.status ?? 'pending';
  const visualOk = visualStatus === 'available' && visualAudit?.level !== null && visualAudit?.level !== undefined
    ? !/fail|reject|blocked|不通过/i.test(String(visualAudit.level))
    : null;
  const overall = visualOk === null
    ? (programmaticOk ? 'programmatic-pass/visual-pending' : 'programmatic-fail/visual-pending')
    : (programmaticOk && visualOk ? 'pass' : 'fail');
  return {
    programmatic: {
      ok: programmaticOk, gateFail, advisoryFail: s.advisoryFail ?? null,
      pass: s.pass ?? null, warn: s.warn ?? null, fail: s.fail ?? null,
    },
    visual: {
      ok: visualOk, status: visualStatus, level: visualAudit?.level ?? null,
      source: visualAudit?.source ?? null, note: visualAudit?.note ?? null,
    },
    overall,
    statement: '程序化检查与视觉审查是两道独立门禁；programmatic 通过不等于美术通过',
  };
}

/* ------------------------------------------------------------------ utils */

export function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

export function writeJson(p, data) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return p;
}

export function exists(p) {
  try { fs.accessSync(p); return true; } catch { return false; }
}

function rel(p) {
  const r = path.relative(ROOT, p);
  return r.startsWith('..') ? p : r.split(path.sep).join('/');
}

function sanitizeAsciiId(text, fallback = 'input') {
  const ascii = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return ascii || fallback;
}

/** 输入内容指纹：文件取字节，目录取「排序后的相对路径 + 字节」，文本取 UTF-8。 */
export function hashInput(input) {
  const h = createHash('sha256');
  if (typeof input === 'string' && exists(input)) {
    const st = fs.statSync(input);
    if (st.isDirectory()) {
      const files = [];
      const walk = (dir) => {
        for (const name of fs.readdirSync(dir).sort()) {
          const full = path.join(dir, name);
          const s = fs.statSync(full);
          if (s.isDirectory()) walk(full);
          else if (SUPPORTED_EXT.has(path.extname(name).toLowerCase())) files.push(full);
        }
      };
      walk(input);
      for (const f of files.sort()) {
        h.update(path.relative(input, f).split(path.sep).join('/'));
        h.update('\u0000');
        h.update(fs.readFileSync(f));
        h.update('\u0000');
      }
      return { hash: h.digest('hex'), files: files.length };
    }
    h.update(fs.readFileSync(input));
    return { hash: h.digest('hex'), files: 1 };
  }
  h.update(String(input));
  return { hash: h.digest('hex'), files: 0 };
}

export function inputSlug(input) {
  if (typeof input === 'string' && exists(input)) {
    const base = path.basename(input, path.extname(input));
    return sanitizeAsciiId(base, 'input');
  }
  return 'inline-text';
}

/** 从子进程 stdout 里稳健地取出最后一个 JSON 对象。 */
function extractJson(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch { /* fall through */ }
  const start = s.indexOf('{');
  const end = s.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try { return JSON.parse(s.slice(start, end + 1)); } catch { /* fall through */ }
  }
  return null;
}

function runNode(script, args, { timeout = 900000 } = {}) {
  const started = Date.now();
  const res = spawnSync(process.execPath, [script, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    timeout,
  });
  const ms = Date.now() - started;
  return {
    command: `node ${rel(script)} ${args.join(' ')}`,
    exitCode: typeof res.status === 'number' ? res.status : 1,
    signal: res.signal || null,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    ms,
    ok: res.status === 0,
  };
}

function stageRecord(name, res, extra = {}) {
  return {
    name,
    status: res.ok ? 'done' : 'failed',
    ms: res.ms,
    exitCode: res.exitCode,
    command: res.command,
    cached: false,
    ...(res.ok ? {} : { error: (res.stderr || res.stdout || '').slice(-2000) }),
    ...extra,
  };
}

function requireFile(p, hint) {
  if (!exists(p)) {
    const err = new Error(`缺少预期产物：${p}${hint ? `（${hint}）` : ''}`);
    err.code = 'missing_artifact';
    throw err;
  }
  return p;
}

/* ------------------------------------------------------------- token ledger */

export function ledgerPathFor(outDir) {
  return path.join(outDir, 'token-ledger.jsonl');
}

/**
 * 记录一个生成阶段的 token 事实。
 * 语义（与 CONTRACT §0.6 一致）：
 *   - 程序化阶段：input/output = 0 且 status=deterministic（「已知为零」，不是「未知」）；
 *   - LLM 阶段但网关报错：tokens = null 且 status=blocked（未知，绝不写 0）；
 *   - LLM 阶段成功但网关未回 usage：tokens = null 且 status=unavailable。
 */
export function recordStageToken(ledgerPath, entry) {
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  const row = {
    requestId: entry.requestId || randomUUID(),
    courseId: entry.courseId ?? null,
    worldId: entry.worldId ?? null,
    chapterId: entry.chapterId ?? null,
    generationStage: entry.generationStage,
    category: entry.category ?? null,
    model: entry.model ?? 'deterministic',
    provider: entry.provider ?? 'none',
    inputTokens: entry.inputTokens ?? (entry.status === 'deterministic' ? 0 : null),
    outputTokens: entry.outputTokens ?? (entry.status === 'deterministic' ? 0 : null),
    cachedTokens: entry.cachedTokens ?? 0,
    retryTokens: entry.retryTokens ?? 0,
    estimatedCost: entry.estimatedCost ?? null,
    currency: entry.currency ?? 'CNY',
    timestamp: entry.timestamp || new Date().toISOString(),
    status: entry.status,
    mode: entry.mode ?? null,
    latencyMs: entry.latencyMs ?? null,
    httpStatus: entry.httpStatus ?? null,
    cost: entry.cost ?? null,
    ...(entry.note ? { note: entry.note } : {}),
  };
  fs.appendFileSync(ledgerPath, JSON.stringify(row) + '\n', 'utf8');
  return row;
}

/** 从某个阶段的报告里推断 token 状态（A/B 的报告可能带 llm 信息）。 */
function deriveTokenStatus(report, defaultStatus = 'deterministic') {
  if (!report || typeof report !== 'object') {
    return { status: defaultStatus, model: 'deterministic', provider: 'none' };
  }
  const llm = report.llm || report.generation || report.parseMetadata?.llm || {};
  const used = report.llmUsed === true || report.parseMetadata?.llmUsed === true || llm.used === true;
  const llmStatus = report.llmStatus || llm.status || report.parseMetadata?.llmStatus || null;
  if (llmStatus === 'blocked' || report.blocked === true) {
    return { status: 'blocked', model: llm.model || 'unknown', provider: llm.provider || 'gateway' };
  }
  if (llmStatus !== 'unavailable' && !used) return { status: 'deterministic', model: 'deterministic', provider: 'none' };
  if (['ok', 'done'].includes(llmStatus) && llm.usage) {
    return { status: 'ok', model: llm.model || 'unknown', provider: llm.provider || 'gateway',
      inputTokens: llm.usage.inputTokens, outputTokens: llm.usage.outputTokens };
  }
  return { status: 'unavailable', model: llm.model || 'unknown', provider: llm.provider || 'gateway' };
}

/* ------------------------------------------------------------------ stages */

function stageCourseParse({ input, outDir, opts }) {
  const args = ['--input', input, '--out', outDir, '--json'];
  if (opts.useLlm) args.push('--use-llm');
  if (opts.auditAgents) args.push('--audit-agents');
  if (opts.mode==='ai') args.push('--require-model');
  if (opts.courseName) args.push('--course-name', opts.courseName);
  if (opts.subject) args.push('--subject', opts.subject);
  if (opts.subjectArea) args.push('--subject-area', opts.subjectArea);
  if (opts.educationLevel) args.push('--education-level', opts.educationLevel);
  if (opts.courseId) args.push('--course-id', opts.courseId);
  if (opts.documentType) args.push('--document-type', opts.documentType);
  if (opts.duration) args.push('--duration', String(opts.duration));
  if (opts.lessonPath) args.push('--lesson-path',opts.lessonPath);
  if (opts.specialtyId) args.push('--specialty',opts.specialtyId);
  if (opts.worldShell==='shell.hewang') args.push('--expedition');
  if (opts.topicOnly) args.push('--topic-only');
  if (opts.makePlayable) args.push('--make-playable');
  const res = runNode(PATHS.courseCli, args);
  return { res, stage: stageRecord('course-parse', res) };
}

function stageCompose({ outDir, opts, chapterId, extraArgs = [] }) {
  const args = [
    '--course-spec', path.join(outDir, 'course-spec.json'),
    '--learning-design', path.join(outDir, 'learning-design.json'),
    '--out', outDir,
    '--json',
    ...extraArgs,
  ];
  if (opts.template) args.push('--template', opts.template);
  if (opts.worldShell) args.push('--world-shell', opts.worldShell);
  if (opts.makePlayable) args.push('--playable-lesson', path.join(outDir, 'playable-lesson.json'));
  if (opts.makePlayable && opts.useLlm) args.push('--map-agent');
  if (chapterId) args.push('--chapter-id', chapterId);
  const res = runNode(PATHS.worldCli, args);
  return { res, stage: stageRecord('world-compose', res) };
}

function stageValidateBundle(bundlePath) {
  const res = runNode(PATHS.validator, ['--bundle', bundlePath, '--json']);
  const parsed = extractJson(res.stdout);
  const errors = Array.isArray(parsed?.errors) ? parsed.errors : [];
  const warnings = Array.isArray(parsed?.warnings) ? parsed.warnings : [];
  const ok = res.ok && (parsed?.ok !== false) && errors.length === 0;
  return {
    stage: stageRecord('schema-validation', { ...res, ok }, {
      detail: { ok, errors: errors.length, warnings: warnings.length },
    }),
    validation: { ok, errors: errors.length, warnings: warnings.length, errorsList: errors.slice(0, 20) },
    report: parsed,
  };
}

function stageValidatePatch(patchPath, baselineSpecPath) {
  // 冻结校验器的 --patch 需要位置基线 spec：node validate-world.mjs <base-spec> --patch <patch.json> --json
  const args = baselineSpecPath && exists(baselineSpecPath)
    ? [baselineSpecPath, '--patch', patchPath, '--json']
    : ['--patch', patchPath, '--json'];
  const res = runNode(PATHS.validator, args);
  const parsed = extractJson(res.stdout);
  const errors = Array.isArray(parsed?.errors) ? parsed.errors : [];
  const warnings = Array.isArray(parsed?.warnings) ? parsed.warnings : [];
  const ok = res.ok && (parsed?.ok !== false) && errors.length === 0;
  return {
    stage: stageRecord('schema-validation', { ...res, ok }, {
      detail: { ok, errors: errors.length, warnings: warnings.length },
    }),
    validation: { ok, errors: errors.length, warnings: warnings.length, errorsList: errors.slice(0, 20) },
  };
}

function stageAsset(bundlePath, outDir) {
  const out = path.join(outDir, 'asset-report.json');
  const res = runNode(PATHS.assetCli, ['--bundle', bundlePath, '--out', out, '--json']);
  const report = exists(out) ? readJson(out) : extractJson(res.stdout);
  // 报告成功产出即视为阶段完成；资产缺失是「结果」，由 report.ok 表达，不是阶段错误
  return { stage: stageRecord('asset-retrieval', { ...res, ok: Boolean(report) }), report, out };
}

function stageQuality(bundlePath, outDir) {
  const out = path.join(outDir, 'quality-report.json');
  const res = runNode(PATHS.qualityCli, ['--bundle', bundlePath, '--out', out, '--json']);
  const report = exists(out) ? readJson(out) : extractJson(res.stdout);
  return { stage: stageRecord('quality-control', { ...res, ok: Boolean(report) }), report, out };
}

function stageToken(ledgerPath, outDir) {
  const out = path.join(outDir, 'token-report.json');
  const res = runNode(PATHS.tokenCli, ['--ledger', ledgerPath, '--out', out, '--json']);
  const report = exists(out) ? readJson(out) : extractJson(res.stdout);
  return { stage: stageRecord('token-summary', res), report, out };
}

function stagePublish(bundlePath) {
  const res = runNode(PATHS.publisher, ['--bundle', bundlePath]);
  return { stage: stageRecord('publish', res) };
}

/* --------------------------------------------------------------- generate */

export function deriveWorldId(courseId) {
  const s = String(courseId || '').replace(/^course\./, '');
  return `world.${s}`;
}

function findBundle(outDir, worldId, composeRes) {
  const candidates = [];
  const parsed = extractJson(composeRes.stdout);
  if (parsed) {
    for (const key of ['bundlePath', 'bundle', 'bundleFile']) {
      if (typeof parsed[key] === 'string' && parsed[key]) {
        candidates.push(path.isAbsolute(parsed[key]) ? parsed[key] : path.resolve(ROOT, parsed[key]));
      }
    }
  }
  candidates.push(path.join(outDir, 'bundle.json'));
  candidates.push(path.join(outDir, `bundle.${worldId}.json`));
  for (const c of candidates) if (exists(c)) return c;
  return null;
}

export function generate(input, opts = {}) {
  const runId = randomUUID();
  const startedAt = new Date().toISOString();
  const absInput = typeof input === 'string' && exists(input) ? path.resolve(input) : input;
  const outDir = path.resolve(opts.out || path.join(PATHS.buildDir, inputSlug(absInput)));
  fs.mkdirSync(outDir, { recursive: true });

  const fingerprint = hashInput(absInput);
  const MODE = normalizeMode(opts.mode, opts.useLlm);
  const useLlm = MODE === 'ai' || MODE === 'hybrid';
  const cacheKey = createHash('sha256')
    .update(JSON.stringify({
      v: PIPELINE_VERSION,
      mode: MODE,
      inputHash: fingerprint.hash,
      template: opts.template || 'auto',
      worldShell: opts.worldShell || 'fixed',
      shellSource: opts.worldShell === 'shell.hewang'
        ? hashInput(path.join(ROOT, 'godot-client/data/bundle.world.shell.hewang.json')).hash : null,
      worldId: opts.worldId || null,
      chapterId: opts.chapterId || null,
      courseId: opts.courseId || null,
      courseName: opts.courseName || null,
      duration: opts.duration || null,
      lessonPath: opts.lessonPath || null,
      specialtyId: opts.specialtyId || null,
      educationLevel: opts.educationLevel || null,
      fieldPlanVersion: 7,
      topicOnly: Boolean(opts.topicOnly),
    }))
    .digest('hex');

  const resultPath = path.join(outDir, 'result.json');
  const stages = [];
  const progressPath = opts.progressPath ? path.resolve(opts.progressPath) : null;
  const progress = makeProgressWriter(progressPath, startedAt);

  // ---- cache hit：同一输入 + 同一模板 → 0 生成、0 LLM、世界状态不动 ----
  if (!opts.force && !opts.auditAgents && exists(resultPath)) {
    const prev = readJson(resultPath);
    const bundleOk = prev.bundlePath && exists(prev.bundlePath);
    if (prev.cacheKey === cacheKey && bundleOk && prev.validation?.ok) {
      const ledger = ledgerPathFor(outDir);
      recordStageToken(ledger, {
        courseId: prev.courseId, worldId: prev.worldId, chapterId: prev.chapterId,
        generationStage: 're-entry', category: 're-entry', mode: opts.mode || 'deterministic',
        status: 'deterministic', note: 'cache hit: 未重新解析、未重新生成、未调用 LLM',
      });
      const result = {
        ...prev,
        cached: true,
        cacheKey,
        cacheHit: { at: new Date().toISOString(), runId, reason: '相同输入指纹 + 相同模板，直接读取缓存 bundle' },
        stages: [{ name: 'cache', status: 'cached', ms: 0, cached: true }],
        elapsedMs: 0,
      };
      result.tokenSummary = summarizeLedger(ledger);
      writeJson(resultPath, result);
      return result;
    }
  }

  const warnings = [];

  // ---- 1. course-parse（Agent A） ----
  progress.write(stages, 'course-parse');
  const parseOut = stageCourseParse({ input: absInput, outDir, opts: { ...opts, mode:MODE, useLlm, makePlayable: true } });
  stages.push(parseOut.stage);
  progress.write(stages, 'world-compose');
  if (!parseOut.res.ok) {
    const reported = extractJson(parseOut.res.stdout || '');
    if (reported?.code && reported?.error) return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage: 'course-parse',
      code: reported.code, message: reported.error, generationMode: MODE, progress,
    });
    return finalizeFailure(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage: 'course-parse', res: parseOut.res });
  }
  requireFile(path.join(outDir, 'course-spec.json'), 'Agent A 未产出 CourseSpec');
  const courseSpec = readJson(path.join(outDir, 'course-spec.json'));

  // 课程资料准入闸门：资料不足（无章节/无知识点/Plan 未过）不得生成世界，避免产出空世界冒充成果
  const parseReport = exists(path.join(outDir, 'parse-report.json')) ? readJson(path.join(outDir, 'parse-report.json')) : null;
  if (opts.topicOnly) warnings.push(...(parseReport?.warnings || []));
  if (parseReport && parseReport.usableForWorldGeneration === false) {
    return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages,
      stage: 'course-parse',
      code: 'input_not_usable_for_world_generation',
      message: '课程资料未达到生成世界的准入条件（章节/知识点为空，或 Learning Plan V2 未通过校验）',
      reasons: [
        ...(parseReport.structureReady === false ? ['structureReady=false：未解析出可用章节或知识点'] : []),
        ...((parseReport.validation?.designPlanErrors || []).slice(0, 10)),
      ],
      hint: '请补充课程大纲/教材内容后重试；系统不会用编造内容补齐缺失知识点。',
    });
  }
  // AI 模式：模型网关不可用时必须如实失败，不得退化成"看起来是 AI 生成"
  const llmMeta = parseReport?.llm || {};
  const llmInfo = {
    status: parseReport?.llmStatus || (useLlm ? 'unavailable' : 'deterministic'),
    used: parseReport?.llmUsed === true,
    model: llmMeta.model ?? null,
    provider: llmMeta.provider ?? null,
    latencyMs: llmMeta.latencyMs ?? null,
    httpStatus: llmMeta.httpStatus ?? null,
    usage: llmMeta.usage ?? null,
    errorCode: llmMeta.errorCode ?? llmMeta.error?.code ?? null,
  };
  if (MODE === 'ai' && llmInfo.status !== 'done') {
    const blocked = llmInfo.status === 'blocked';
    return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages,
      stage: 'course-parse',
      code: blocked ? 'llm_blocked' : 'llm_unavailable',
      message: blocked
        ? 'AI 模式要求真实模型调用，但网关拒绝了凭据（401/invalid_api_key）；不降级为确定性冒充 AI'
        : `AI 模式要求真实模型调用，但网关不可用（${llmInfo.status}）；不降级为确定性冒充 AI`,
      reasons: [
        `llmStatus=${llmInfo.status}`,
        llmInfo.errorCode ? `errorCode=${llmInfo.errorCode}` : null,
        llmInfo.httpStatus ? `httpStatus=${llmInfo.httpStatus}` : null,
        '可改用 hybrid（自动回退确定性）或 deterministic 模式',
      ].filter(Boolean),
      hint: '修复 3010 网关凭据后重试 ai 模式；或选择 hybrid 模式以获得带降级说明的确定性结果。',
      generationMode: MODE, llm: llmInfo, progress,
    });
  }

  const courseId = courseSpec.courseId;
  const worldId = opts.worldId || deriveWorldId(courseId);
  const chapterId = opts.chapterId || courseSpec.chapters?.[0]?.chapterId || 'chap.base';
  const ledger = ledgerPathFor(outDir);

  recordStageToken(ledger, {
    courseId, worldId, chapterId, generationStage: 'course-parse', category: 'first-world-generation', mode: MODE,
    ...deriveTokenStatus(opts.topicOnly ? { parseMetadata: courseSpec.parseMetadata } : null),
  });
  for (const call of parseReport?.teaching?.calls || []) {
    recordStageToken(ledger, { courseId, worldId, chapterId, category: 'first-world-generation', mode: MODE, ...call });
  }
  const schedule=parseReport?.teaching?.plan;
  const teamCoverage=schedule?.coverage;
  const fallback = parseReport?.teaching?.agents?.filter(a => a.status === 'fallback' && !/^(stations|narrator)/.test(a.id)) || [];
  if (teamCoverage && parseReport.teaching.source==='model' && (teamCoverage.narrated<teamCoverage.total || teamCoverage.stations<teamCoverage.total))
    warnings.push(`智能体讲解覆盖 ${teamCoverage.narrated}/${teamCoverage.total}，地图题覆盖 ${teamCoverage.stations}/${teamCoverage.total}，其余使用课程材料。`);
  if (schedule?.work.source==='material' && parseReport.teaching.source==='model') warnings.push('独立任务已按本课材料和教学法补齐，建议核对题目条件。');
  if (fallback.length) warnings.push(`${fallback.map(a => a.label).join('、')}输出不可用，已按课程材料补齐对应环节。`);
  if (parseReport?.teaching?.agents?.some(a=>a.status==='unchecked')) warnings.push('审校结果不可用，题目仅通过结构校验，建议核对内容。');
  if (MODE === 'ai' && parseReport?.teaching?.source === 'material') {
    return finalizeGate(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage: 'course-parse',
      code: 'teaching_agents_failed', message: '教学智能体均未产出有效内容，请检查模型或切换混合模式。',
      generationMode: MODE, llm: llmInfo, progress });
  }
  if (!courseSpec.chapters?.length) warnings.push('CourseSpec.chapters 为空');
  if (courseSpec.missingInformation?.length) {
    warnings.push(`CourseSpec 标记缺失信息 ${courseSpec.missingInformation.length} 条（未编造补齐）`);
  }

  requireFile(path.join(outDir, 'learning-design.json'), 'Agent A 未产出 Learning Design');
  recordStageToken(ledger, {
    courseId, worldId, chapterId, generationStage: 'learning-design', category: 'first-world-generation', mode: MODE,
    ...deriveTokenStatus(readJson(path.join(outDir, 'learning-design.json'))),
  });

  // ---- 2. world-compose（Agent B：模板选择 + 特化 + GameDesign + 槽绑定 + bundle） ----
  const worldShell = opts.worldShell || 'fixed';
  const composeOut = stageCompose({ outDir, opts: { ...opts, worldShell, useLlm, makePlayable: Boolean(parseReport?.teaching) }, chapterId, extraArgs: ['--world-id', worldId] });
  stages.push(composeOut.stage);
  progress.write(stages, 'schema-validation');
  if (!composeOut.res.ok) {
    const reported = extractJson(composeOut.res.stdout || '');
    const reasons = reported?.validation?.errorsList?.map(e=>`${e.code} ${e.path || ''} ${e.message}`);
    if (reasons?.length) return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage:'world-compose', generationMode:MODE, llm:llmInfo, progress,
      code:'world_validation_failed', message:'地图与课程的关联校验失败，未发布此世界。', reasons,
    });
    return finalizeFailure(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage: 'world-compose', res: composeOut.res, generationMode:MODE, llm:llmInfo, progress });
  }

  // ---- 3. 模板选择 / GameDesign / 绑定 账本 ----
  const templateReport = exists(path.join(outDir, 'template-selection.json'))
    ? readJson(path.join(outDir, 'template-selection.json')) : null;
  const gameDesign = exists(path.join(outDir, 'game-design.json'))
    ? readJson(path.join(outDir, 'game-design.json')) : null;
  const bindingsReport = exists(path.join(outDir, 'bindings.json'))
    ? readJson(path.join(outDir, 'bindings.json')) : null;
  const composeReport = readJson(path.join(outDir, 'compose-report.json'));
  for (const entry of composeReport.tokenEntries || []) {
    recordStageToken(ledger, { courseId, worldId, chapterId, category: 'first-world-generation', mode: MODE, ...entry });
  }
  for (const [name, report] of [['template-selection', templateReport], ['game-design', gameDesign], ['knowledge-binding', bindingsReport]]) {
    recordStageToken(ledger, {
      courseId, worldId, chapterId, generationStage: name, category: 'first-world-generation', mode: MODE,
      ...deriveTokenStatus(report),
    });
  }

  // ---- 4. schema validation ----
  const bundlePath = findBundle(outDir, worldId, composeOut.res);
  if (!bundlePath) {
    return finalizeFailure(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage: 'world-compose',
      res: { ...composeOut.res, ok: false, stderr: `${composeOut.res.stderr}\n未找到 bundle 产物（期望 ${outDir}/bundle.json）` },
    });
  }
  const v = stageValidateBundle(bundlePath);
  stages.push(v.stage);
  progress.write(stages, 'asset-retrieval');
  const bundle = readJson(bundlePath);
  const templateSelected = templateReport?.selected || opts.template || null;

  // ---- 5. asset / quality（Agent C） ----
  const assetOut = stageAsset(bundlePath, outDir);
  stages.push(assetOut.stage);
  progress.write(stages, 'quality-control');
  recordStageToken(ledger, { courseId, worldId, chapterId, generationStage: 'asset-retrieval', category: 'first-world-generation', mode: MODE, ...deriveTokenStatus(assetOut.report) });

  const qualityOut = stageQuality(bundlePath, outDir);
  stages.push(qualityOut.stage);
  progress.write(stages, 'publish');
  recordStageToken(ledger, { courseId, worldId, chapterId, generationStage: 'quality-control', category: 'first-world-generation', mode: MODE, ...deriveTokenStatus(qualityOut.report) });

  const coveragePath = path.join(outDir, 'coverage.json');
  const coverage = exists(coveragePath) ? readJson(coveragePath) : null;
  const coverageOk = !coverage || coverage.complete !== false;
  const qualityGateFail = qualityOut.report?.summary?.gateFail;
  const qualityGateOk = qualityOut.stage.status === 'done'
    && (qualityGateFail !== undefined ? qualityGateFail === 0 : (qualityOut.report?.summary?.fail ?? 0) === 0);
  const validForPublish = v.validation.ok && assetOut.stage.status === 'done'
    && assetOut.report?.ok !== false && qualityGateOk && coverageOk;
  if (!validForPublish) {
    return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages,
      stage: !v.validation.ok ? 'schema-validation' : assetOut.stage.status !== 'done' || assetOut.report?.ok === false
        ? 'asset-retrieval' : 'quality-control',
      code: 'world_validation_failed', message: '世界未通过运行检查，已停止发布。',
      generationMode: MODE, llm: llmInfo, progress,
    });
  }

  // ---- 6. publish（可选） ----
  let published = false;
  let publishRecord = null;
  if (opts.publish) {
    const p = stagePublish(bundlePath);
    stages.push(p.stage);
    progress.write(stages, 'token-summary');
    published = p.stage.status === 'done';
    publishRecord = published
      ? readWorldIndex(path.dirname(PATHS.worldsIndex)).worlds.find((w) => w.worldId === worldId) || null
      : null;
    if (!published) return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage: 'publish',
      code: 'world_publish_failed', message: '世界发布失败，请稍后重试。',
      generationMode: MODE, llm: llmInfo, progress,
    });
  }

  // ---- 7. token summary ----
  const tokenOut = stageToken(ledger, outDir);
  stages.push(tokenOut.stage);
  progress.write(stages, null, false);

  const visualAudit = readVisualAudit(opts.visualAuditPath);
  const dualGate = buildDualGate(qualityOut.report, visualAudit);
  const coverageSummary = coverage ? {
    total: coverage.total ?? null,
    bound: coverage.bound ?? null,
    pendingExpansion: coverage.pendingExpansion ?? null,
    optionalSkipped: coverage.optionalSkipped ?? null,
    excluded: coverage.excluded ?? null,
    complete: coverage.complete ?? null,
  } : null;
  const result = {
    ok: true,
    runId,
    pipelineVersion: PIPELINE_VERSION,
    generatedAt: new Date().toISOString(),
    startedAt,
    elapsedMs: stages.reduce((a, s) => a + (s.ms || 0), 0),
    cached: false,
    cacheKey,
    courseId,
    courseName: courseSpec.courseName,
    subject: courseSpec.subject,
    subjectArea: courseSpec.subjectArea,
    educationLevel: courseSpec.educationLevel,
    worldId,
    chapterId,
    worldRevision: bundle.worldRevision ?? 0,
    geometryHash: worldGeometryHash(bundle.worldSpec),
    generationMode: MODE,
    aiUsed: llmInfo.status === 'done',
    llm: llmInfo,
    coverage: coverageSummary,
    teaching: composeReport.teaching ? {...composeReport.teaching,plan:schedule} : null,
    mapDesign: composeReport.mapDesign ?? null,
    worldShell: composeReport.mapDesign?.shellId ?? null,
    fixedMap: composeReport.mapDesign?.fixed === true,
    template: templateSelected,
    templateConfidence: templateReport?.confidence ?? null,
    capacity: templateReport?.capacity ?? null,
    overflow: templateReport?.overflow ?? null,
    expansionSuggestions: bindingsReport?.expansionSuggestions ?? [],
    outDir,
    bundlePath,
    artifactPaths: {
      courseSpec: path.join(outDir, 'course-spec.json'),
      learningDesign: path.join(outDir, 'learning-design.json'),
      templateSelection: path.join(outDir, 'template-selection.json'),
      gameDesign: path.join(outDir, 'game-design.json'),
      mapPlan: composeReport.mapDesign ? path.join(outDir, 'map-plan.json') : null,
      bindings: path.join(outDir, 'bindings.json'),
      bundle: bundlePath,
      assetReport: assetOut.out,
      qualityReport: qualityOut.out,
      gateReport: path.join(outDir, 'gate-report.json'),
      coverage: coverage ? coveragePath : null,
      tokenReport: tokenOut.out,
      tokenLedger: ledger,
    },
    counts: {
      chapters: courseSpec.chapters?.length ?? 0,
      knowledgePoints: courseSpec.topics?.length ?? 0,
      learningObjectives: courseSpec.learningObjectives?.length ?? 0,
      regions: bundle.worldSpec?.regions?.length ?? 0,
      npcs: bundle.worldSpec?.npcs?.length ?? 0,
      quests: bundle.worldSpec?.quests?.length ?? 0,
      activities: bundle.worldSpec?.activities?.length ?? 0,
      assets: bundle.assetManifest?.assets?.length ?? 0,
    },
    validation: v.validation,
    assets: {
      ok: assetOut.report?.ok ?? null,
      resolvedRate: assetOut.report?.summary?.resolvedRate ?? null,
      missing: assetOut.report?.missing?.length ?? null,
      totalRefs: assetOut.report?.totalRefs ?? null,
    },
    quality: {
      ok: qualityGateOk,
      gateFail: qualityOut.report?.summary?.gateFail ?? null,
      advisoryFail: qualityOut.report?.summary?.advisoryFail ?? null,
      pass: qualityOut.report?.summary?.pass ?? null,
      warn: qualityOut.report?.summary?.warn ?? null,
      fail: qualityOut.report?.summary?.fail ?? null,
      unavailable: qualityOut.report?.summary?.unavailable ?? null,
      score: qualityOut.report?.summary?.score ?? null,
      visualAuditRequired: true,
      programmaticOnly: true,
      coverage: coverageSummary,
      dualGate,
      programmatic: dualGate.programmatic,
      visualAudit: dualGate.visual,
    },
    tokenSummary: tokenSummaryFrom(tokenOut.report, ledger),
    progressPath,
    published,
    publishRecord,
    warnings,
    stages,
  };

  writeJson(resultPath, result);
  progress.write(stages, null, true);
  writeJson(path.join(outDir, 'gate-report.json'), {
    generatedAt: result.generatedAt,
    worldId,
    mode: MODE,
    dualGate,
    visualAudit,
    coverage: coverageSummary,
    statement: '程序化门禁与视觉审查分别判定；本文件不把 pending 视觉审查写成通过',
  });
  return result;
}

/** 把 Agent C 的 token-report 转成 result.json 的 tokenSummary（优先 summary.totals，缺字段时回退本地汇总）。 */
function tokenSummaryFrom(report, ledgerFile) {
  const s = report && report.summary ? report.summary : null;
  if (!s || !s.totals) return summarizeLedger(ledgerFile);
  const calls = s.totals.calls || 0;
  const status = (s.blockedCount || 0) > 0 ? 'blocked'
    : (s.unavailableCount || 0) > 0 ? 'unavailable'
      : (calls > 0 && (s.deterministicCount || 0) === calls) ? 'deterministic' : 'ok';
  return {
    ...s.totals,
    status,
    currency: s.currency || 'CNY',
    pricing: s.pricing || 'unavailable',
    stages: Object.keys(s.byStage || {}).length,
    byStage: s.byStage || {},
    byCategory: s.byCategory || {},
    byStatus: s.byStatus || {},
    byMode: s.byMode || {},
    totalLatencyMs: s.totalLatencyMs ?? null,
    costEstimate: s.costEstimate || { available: false, currency: 'CNY', reason: '无单价表' },
    blockedCount: s.blockedCount || 0,
    unavailableCount: s.unavailableCount || 0,
    deterministicCount: s.deterministicCount || 0,
  };
}
function summarizeLedger(ledgerPath) {
  if (!exists(ledgerPath)) {
    return { totalInput: null, totalOutput: null, status: 'unavailable', stages: 0 };
  }
  const rows = fs.readFileSync(ledgerPath, 'utf8').split('\n').filter(Boolean).map((l) => {
    try { return JSON.parse(l); } catch { return null; }
  }).filter(Boolean);
  const statuses = new Set(rows.map((r) => r.status));
  const status = statuses.has('blocked') ? 'blocked'
    : statuses.has('unavailable') ? 'unavailable'
      : statuses.has('ok') ? 'ok' : 'deterministic';
  const sum = (key) => {
    let any = false; let total = 0;
    for (const r of rows) {
      if (typeof r[key] === 'number') { any = true; total += r[key]; }
    }
    return any ? total : null;
  };
  return {
    totalInput: sum('inputTokens'),
    totalOutput: sum('outputTokens'),
    cachedTokens: sum('cachedTokens'),
    retryTokens: sum('retryTokens'),
    estimatedCost: null,
    currency: 'CNY',
    status,
    stages: rows.length,
  };
}

function finalizeGate(outDir, resultPath, {
  runId, startedAt, cacheKey, stages, stage, code, message, reasons = [], hint = null,
  generationMode = null, llm = null, progress = null, outDirOverride = null,
}) {
  if (progress) progress.write(stages, stage, true);
  const result = {
    ok: false,
    runId,
    pipelineVersion: PIPELINE_VERSION,
    generatedAt: new Date().toISOString(),
    startedAt,
    elapsedMs: stages.reduce((a, s) => a + (s.ms || 0), 0),
    cached: false,
    cacheKey,
    generationMode,
    aiUsed: false,
    llm,
    failedStage: stage,
    error: { code, message, reasons, ...(hint ? { hint } : {}) },
    outDir,
    stages,
  };
  writeJson(resultPath, result);
  return result;
}
function finalizeFailure(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage, res, generationMode = null, llm = null, progress = null }) {
  if (progress) progress.write(stages, stage, true);
  const result = {
    ok: false,
    runId,
    pipelineVersion: PIPELINE_VERSION,
    generatedAt: new Date().toISOString(),
    startedAt,
    elapsedMs: stages.reduce((a, s) => a + (s.ms || 0), 0),
    cached: false,
    cacheKey,
    generationMode,
    aiUsed: false,
    llm,
    failedStage: stage,
    error: {
      message: `阶段 ${stage} 失败（exit ${res.exitCode}）`,
      stderrTail: String(res.stderr || '').slice(-4000),
      command: res.command,
    },
    outDir,
    stages,
  };
  writeJson(resultPath, result);
  return result;
}

/* ------------------------------------------------------------------- patch */

export function resolveWorldBundle(worldId) {
  const index = readWorldIndex(path.dirname(PATHS.worldsIndex));
  const rec = (index.worlds || []).find((w) => w.worldId === worldId);
  if (!rec) {
    const err = new Error(`worlds.json 中找不到 ${worldId}`);
    err.code = 'world_not_found';
    throw err;
  }
  const bundle = path.resolve(path.join(ROOT, 'godot-client'), rec.bundlePath);
  if (!exists(bundle)) {
    const err = new Error(`worlds.json 指向的 bundle 不存在：${bundle}`);
    err.code = 'bundle_missing';
    throw err;
  }
  return { record: rec, bundlePath: bundle, bundle: readJson(bundle) };
}

/** 从新增章节文件推导一个**不与基线冲突**的 chapterId（如「第四章」→ chap.<slug>.ch4）。 */
function derivePatchChapterId(chapterSpec, baseBundle, courseId, targetRevision) {
  const chapter = (chapterSpec.chapters || [])[0] || {};
  const title = String(chapter.title || '');
  const cn = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  let n = null;
  const ar = title.match(/第\s*([0-9]+)\s*[章讲节]/);
  const cr = title.match(/第\s*([一二三四五六七八九十])\s*[章讲节]/);
  if (ar) n = Number(ar[1]);
  else if (cr) n = cn[cr[1]] || null;
  if (!n) n = Number(targetRevision) + 2;
  const slug = String(courseId || '').replace(/^course\./, '') || 'course';
  let candidate = 'chap.' + slug + '.ch' + n;
  const existsIds = new Set([
    baseBundle.chapterId,
    ...(baseBundle.worldSpec?.regions || []).map((r) => r.regionId),
    ...(baseBundle.worldSpec?.quests || []).map((q) => q.questId),
  ].filter(Boolean));
  if (existsIds.has(candidate)) candidate = 'chap.' + slug + '.ch' + n + '-p' + targetRevision;
  return candidate;
}
export function patch(worldId, input, opts = {}) {
  const runId = randomUUID();
  const startedAt = new Date().toISOString();
  const { record, bundlePath: baseBundlePath, bundle: baseBundle } = resolveWorldBundle(worldId);
  const spec = baseBundle.worldSpec || {};
  const courseId = spec.courseId || baseBundle.courseId || record.courseId;
  const absInput = path.resolve(input);
  const outDir = path.resolve(opts.out || path.join(PATHS.buildDir, `${sanitizeAsciiId(worldId)}.patch-${inputSlug(absInput)}`));
  fs.mkdirSync(outDir, { recursive: true });
  const ledger = ledgerPathFor(outDir);
  const stages = [];
  const progress = makeProgressWriter(opts.progressPath, startedAt);
  progress.write(stages, 'course-parse');

  const fingerprint = hashInput(absInput);
  const cacheKey = createHash('sha256').update(JSON.stringify({
    v: PIPELINE_VERSION, kind: 'patch', worldId, baseRevision: baseBundle.worldRevision ?? 0, inputHash: fingerprint.hash,
  })).digest('hex');
  const resultPath = path.join(outDir, 'result.json');
  if (!opts.force && exists(resultPath)) {
    const prev = readJson(resultPath);
    if (prev.cacheKey === cacheKey && prev.patchPath && exists(prev.patchPath) && prev.validation?.ok) {
      recordStageToken(ledger, {
        courseId, worldId, chapterId: prev.chapterId, generationStage: 're-entry',
        category: 're-entry', status: 'deterministic', note: '相同章节输入指纹，直接读缓存 patch',
      });
      const result = { ...prev, cached: true, stages: [{ name: 'cache', status: 'cached', ms: 0, cached: true }] };
      result.tokenSummary = summarizeLedger(ledger);
      writeJson(resultPath, result);
      return result;
    }
  }

  // 1) 用同一 courseId 解析新增章节（reader 仍归 Agent A）
  const parseRes = stageCourseParse({
    input: absInput, outDir,
    opts: {
      courseId,
      courseName: opts.courseName || spec.courseTitle || spec.title,
      subject: opts.subject || spec.subject,
      subjectArea: opts.subjectArea || spec.subjectArea,
      educationLevel: opts.educationLevel || null,
      documentType: opts.documentType || 'new-chapter',
    },
  });
  stages.push(parseRes.stage);
  progress.write(stages, 'world-compose');
  if (!parseRes.res.ok) {
    return finalizeFailure(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage: 'course-parse', res: parseRes.res });
  }
  const chapterSpec = readJson(path.join(outDir, 'course-spec.json'));
  const patchParseReport = exists(path.join(outDir, 'parse-report.json')) ? readJson(path.join(outDir, 'parse-report.json')) : null;
  if (patchParseReport && patchParseReport.structureReady === false) {
    return finalizeGate(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage: 'course-parse',
      code: 'input_not_usable_for_patch',
      message: '新增章节文件未解析出可用章节或知识点，不能生成增量 Patch',
      reasons: (patchParseReport.validationErrors || []).slice(0, 10),
    });
  }
  const newChapterId = opts.chapterId || derivePatchChapterId(chapterSpec, baseBundle, courseId, (baseBundle.worldRevision ?? 0) + 1);
  recordStageToken(ledger, {
    courseId, worldId, chapterId: newChapterId, generationStage: 'course-parse',
    category: 'new-chapter', ...deriveTokenStatus({ parseMetadata: chapterSpec.parseMetadata }),
  });

  // 2) world-compose --mode patch --base-bundle <已发布 bundle>
  const composeRes = stageCompose({
    outDir,
    opts: { template: null },
    chapterId: newChapterId,
    extraArgs: ['--mode', 'patch', '--world-id', worldId, '--base-bundle', baseBundlePath],
  });
  stages.push(composeRes.stage);
  progress.write(stages, 'schema-validation');
  if (!composeRes.res.ok) {
    return finalizeFailure(outDir, resultPath, { runId, startedAt, cacheKey, stages, stage: 'world-compose(patch)', res: composeRes.res });
  }

  const patchPath = [path.join(outDir, 'patch.json'), path.join(outDir, `patch.${newChapterId}.json`)].find(exists) || null;
  if (!patchPath) {
    return finalizeFailure(outDir, resultPath, {
      runId, startedAt, cacheKey, stages, stage: 'world-compose(patch)',
      res: { ...composeRes.res, ok: false, stderr: `${composeRes.res.stderr}\n未找到 patch.json` },
    });
  }

  // 3) patch 单独校验
  const baselineSpec = path.join(outDir, 'world-spec.base.json');
  const v = stageValidatePatch(patchPath, exists(baselineSpec) ? baselineSpec : null);
  stages.push(v.stage);
  progress.write(stages, 'publish');

  let published = false;
  if (opts.publish) {
    const updated = [path.join(outDir, 'bundle.json'), path.join(outDir, `bundle.${worldId}.json`)].find(exists);
    if (updated) {
      const p = stagePublish(updated);
      stages.push(p.stage);
      progress.write(stages, 'token-summary');
      published = p.stage.status === 'done';
    }
  }

  const tokenOut = stageToken(ledger, outDir);
  stages.push(tokenOut.stage);

  const patchJson = readJson(patchPath);
  const operations = Array.isArray(patchJson.operations) ? patchJson.operations : [];
  const result = {
    ok: v.validation.ok,
    runId,
    pipelineVersion: PIPELINE_VERSION,
    generatedAt: new Date().toISOString(),
    startedAt,
    elapsedMs: stages.reduce((a, s) => a + (s.ms || 0), 0),
    cached: false,
    cacheKey,
    kind: 'patch',
    courseId,
    worldId,
    chapterId: newChapterId,
    baseRevision: baseBundle.worldRevision ?? 0,
    targetRevision: (baseBundle.worldRevision ?? 0) + 1,
    baseBundlePath,
    outDir,
    patchPath,
    patchSummary: {
      patchId: patchJson.patchId ?? null,
      operations: operations.length,
      removedOperations: operations.filter((o) => String(o.op || '').startsWith('remove')).length,
    },
    validation: v.validation,
    published,
    tokenSummary: tokenSummaryFrom(tokenOut.report, ledger),
    stages,
  };
  writeJson(resultPath, result);
  progress.write(stages, null, true);
  return result;
}

/* ---------------------------------------------------------------- inspect */

export function inspect(input, opts = {}) {
  const absInput = typeof input === 'string' && exists(input) ? path.resolve(input) : input;
  const outDir = path.resolve(opts.out || path.join(PATHS.buildDir, '_inspect', inputSlug(absInput)));
  fs.mkdirSync(outDir, { recursive: true });
  const res = runNode(PATHS.courseCli, ['--input', absInput, '--out', outDir, '--json']);
  const stage = stageRecord('course-parse', res);
  if (!res.ok) return { ok: false, stage, outDir };
  const spec = readJson(path.join(outDir, 'course-spec.json'));
  return {
    ok: true,
    stage,
    outDir,
    courseId: spec.courseId,
    courseName: spec.courseName,
    subject: spec.subject,
    subjectArea: spec.subjectArea,
    educationLevel: spec.educationLevel,
    chapters: (spec.chapters || []).map((c) => ({
      chapterId: c.chapterId, title: c.title,
      topics: (c.topics || []).length, objectives: (c.learningObjectives || []).length,
    })),
    counts: {
      chapters: spec.chapters?.length ?? 0,
      topics: spec.topics?.length ?? 0,
      objectives: spec.learningObjectives?.length ?? 0,
      missingInformation: spec.missingInformation?.length ?? 0,
    },
    missingInformation: spec.missingInformation ?? [],
    parseMetadata: spec.parseMetadata ?? null,
    artifactPaths: {
      courseSpec: path.join(outDir, 'course-spec.json'),
      parseReport: path.join(outDir, 'parse-report.json'),
    },
  };
}

/* -------------------------------------------------------------- templates */

export function listTemplates() {
  if (!exists(PATHS.templatesDir)) throw new Error(`模板目录不存在：${PATHS.templatesDir}`);
  return fs.readdirSync(PATHS.templatesDir)
    .filter((d) => fs.statSync(path.join(PATHS.templatesDir, d)).isDirectory())
    .sort()
    .map((dir) => {
      const specPath = path.join(PATHS.templatesDir, dir, 'world-spec.json');
      const tplPath = path.join(PATHS.templatesDir, dir, 'template.json');
      const spec = exists(specPath) ? readJson(specPath) : {};
      const tpl = exists(tplPath) ? readJson(tplPath) : {};
      const slots = spec.extensions?.knowledgeSlots || [];
      return {
        dir,
        templateId: tpl.templateId || tpl.id || spec.templateId || `tpl.${dir}`,
        worldId: spec.worldId || null,
        title: spec.title || null,
        theme: spec.worldTheme ? String(spec.worldTheme).slice(0, 120) : null,
        targetAudience: spec.targetAudience || null,
        regions: spec.regions?.length ?? 0,
        npcs: spec.npcs?.length ?? 0,
        quests: spec.quests?.length ?? 0,
        activities: spec.activities?.length ?? 0,
        knowledgeSlots: slots.length,
        slotCapacity: slots.reduce((a, s) => a + (s.capacity || 0), 0) || null,
        tags: tpl.tags || tpl.subjects || null,
      };
    });
}

/* --------------------------------------------------------- report helpers */

export function qualityReport(bundlePath, outPath) {
  const out = path.resolve(outPath || `${bundlePath}.quality.json`);
  const res = runNode(PATHS.qualityCli, ['--bundle', path.resolve(bundlePath), '--out', out, '--json']);
  return {
    ok: res.ok,
    out,
    report: exists(out) ? readJson(out) : extractJson(res.stdout),
    stderr: res.stderr,
    stage: stageRecord('quality-control', res),
  };
}

export function tokenReport(ledgerPath, outPath) {
  const out = path.resolve(outPath || `${ledgerPath}.report.json`);
  const res = runNode(PATHS.tokenCli, ['--ledger', path.resolve(ledgerPath), '--out', out, '--json']);
  return {
    ok: res.ok,
    out,
    report: exists(out) ? readJson(out) : extractJson(res.stdout),
    stderr: res.stderr,
    stage: stageRecord('token-summary', res),
  };
}
