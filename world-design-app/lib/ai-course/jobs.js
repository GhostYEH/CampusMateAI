/**
 * jobs.js — AI 课程 → 可玩世界 的任务编排层（world-design-app 侧）。
 *
 * 职责：
 *   - 管理 job 状态机（queued / running / done / failed），内存 Map + 落盘 jobs/<jobId>.json；
 *   - 把上传的 base64 文件解码落盘到 uploads/<jobId>/<fileName>；
 *   - spawn 编排层 CLI（architecture/ai-learning-loop/cli.mjs），stdout 解析为 result；
 *   - 按 mtime 增量读取编排层写入的真实 progress.json，绝不伪造阶段推进；
 *   - 服务重启后恢复落盘 job：曾处于 queued/running 的任务标记为 server_restarted。
 *
 * 边界：本模块不读写 .env / key；不触碰编排层、godot-client、schema、visual-audit 目录。
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { dataDir, rootDir } from '../config.js';

const projectRoot = path.resolve(rootDir, '..');
const cliPath = path.join(projectRoot, 'architecture', 'ai-learning-loop', 'cli.mjs');
const aiDataDir = path.join(dataDir, 'ai-course');
const uploadsDir = path.join(aiDataDir, 'uploads');
const buildsDir = path.join(aiDataDir, 'builds');
const jobsDir = path.join(aiDataDir, 'jobs');

const APP_VERSION = (() => {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
    return String(pkg.version || '0.0.0');
  } catch {
    return '0.0.0';
  }
})();

export const AI_COURSE_PATHS = {
  projectRoot, cliPath, aiDataDir, uploadsDir, buildsDir, jobsDir, APP_VERSION,
};

export const ALLOWED_EXT = ['.md', '.txt', '.json', '.csv', '.pdf', '.docx', '.pptx'];
export const GENERATION_MODES = ['deterministic', 'ai', 'hybrid'];

/** 编排层合同约定的 7 个固定阶段（顺序即 UI 渲染顺序）。 */
export const CANONICAL_STAGES = [
  'course-parse',
  'world-compose',
  'schema-validation',
  'asset-retrieval',
  'quality-control',
  'publish',
  'token-summary',
];

const MAX_STDOUT_BYTES = 64 * 1024 * 1024;

const jobs = new Map();
let recovered = false;

function ensureDirs() {
  for (const dir of [aiDataDir, uploadsDir, buildsDir, jobsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/** 阶段状态归一到合同四态：pending / running / done / failed。 */
function normalizeStageStatus(status) {
  const s = String(status || 'pending');
  if (s === 'failed' || s === 'error') return 'failed';
  if (s === 'running') return 'running';
  if (['done', 'cached', 'skipped-deterministic', 'unavailable', 'blocked', 'ok', 'passed'].includes(s)) {
    return 'done';
  }
  return 'pending';
}

function safeFileName(fileName) {
  const base = path.basename(String(fileName || '').replace(/\\/g, '/'));
  if (!base || base === '.' || base === '..') {
    const err = new Error('文件名不合法');
    err.code = 'invalid_file_name';
    throw err;
  }
  return base;
}

function decodeBase64Field(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    const err = new Error('缺少文件内容（contentBase64）');
    err.code = 'missing_content';
    throw err;
  }
  // 兼容 data URI：data:application/pdf;base64,xxxx
  const comma = raw.indexOf(',');
  const body = raw.startsWith('data:') && comma > 0 ? raw.slice(comma + 1) : raw;
  const cleaned = body.replace(/\s+/g, '');
  if (!cleaned) {
    const err = new Error('文件内容为空');
    err.code = 'empty_content';
    throw err;
  }
  let buffer;
  try {
    buffer = Buffer.from(cleaned, 'base64');
  } catch {
    const err = new Error('base64 解码失败');
    err.code = 'invalid_base64';
    throw err;
  }
  if (!buffer.length) {
    const err = new Error('解码后文件为空');
    err.code = 'empty_content';
    throw err;
  }
  return buffer;
}

/** 从 CLI stdout 中提取单个 JSON 对象（容错前后缀日志行）。 */
function extractJson(stdout) {
  if (!stdout || !stdout.trim()) return null;
  const start = stdout.indexOf('{');
  const end = stdout.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(stdout.slice(start, end + 1));
  } catch {
    return null;
  }
}

function jobFile(jobId) {
  return path.join(jobsDir, `${jobId}.json`);
}

function persistJob(job) {
  ensureDirs();
  const snapshot = snapshotJob(job, { internal: false });
  if (job.status === 'running' || job.status === 'queued') snapshot.ownerPid = process.pid;
  fs.writeFileSync(jobFile(job.id), JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
}

/** 按 mtime 增量读取 progress.json；缺失/损坏返回 null。 */
function refreshProgress(job) {
  const progressPath = path.join(job.outDir, 'progress.json');
  let stat;
  try {
    stat = fs.statSync(progressPath);
  } catch {
    job._progressMtime = 0;
    job._progressCache = null;
    return null;
  }
  if (job._progressMtime === stat.mtimeMs && job._progressCache) {
    return job._progressCache;
  }
  let data = null;
  try {
    data = JSON.parse(fs.readFileSync(progressPath, 'utf8'));
  } catch {
    data = null;
  }
  job._progressMtime = stat.mtimeMs;
  job._progressCache = data;
  return data;
}

function mergeStages(job) {
  const byName = new Map();
  const sources = [];
  const progress = job._progressCache;
  if (progress && Array.isArray(progress.stages)) sources.push(...progress.stages);
  if (job.result && Array.isArray(job.result.stages)) sources.push(...job.result.stages);
  for (const stage of sources) {
    if (stage && stage.name) byName.set(stage.name, stage);
  }
  const stages = CANONICAL_STAGES.map((name) => {
    const stage = byName.get(name);
    if (!stage) return { name, status: 'pending', ms: 0 };
    return { name, status: normalizeStageStatus(stage.status), ms: stage.ms ?? 0 };
  });
  for (const [name, stage] of byName) {
    if (!CANONICAL_STAGES.includes(name)) {
      stages.push({ name, status: normalizeStageStatus(stage.status), ms: stage.ms ?? 0 });
    }
  }
  return stages;
}

function currentStageName(job, stages) {
  if (job.status === 'done') return null;
  if (job.status === 'failed' && job.failedStage) return job.failedStage;
  const progress = job._progressCache;
  if (progress && progress.currentStage) return progress.currentStage;
  const running = stages.find((s) => s.status === 'running');
  if (running) return running.name;
  const failed = stages.find((s) => s.status === 'failed');
  return failed ? failed.name : null;
}

/**
 * 生成 job 的对外快照（GET /api/ai-course/jobs/:id 返回形状）。
 * internal=true 时附带内存私有字段（不落盘用）。
 */
export function snapshotJob(job, { internal = false } = {}) {
  refreshProgress(job);
  const stages = mergeStages(job);
  const doneCount = stages.filter((s) => s.status === 'done' || s.status === 'failed').length;
  const result = job.result && typeof job.result === 'object' ? job.result : null;
  let agents = result?.teaching?.agents || [];
  if (!agents.length && job.kind === 'generate') {
    try { agents = JSON.parse(fs.readFileSync(path.join(job.outDir, 'agents.json'), 'utf8')); }
    catch { /* 课程拆解尚未结束或正在写入，下次轮询再读取。 */ }
  }
  // The compiler atomically replaces this small, topic-only projection.
  // Keep the last readable page during a concurrent write or a reconnect.
  if (job.kind === 'generate' && job.status !== 'failed' && !job._notebookFinal) {
    try { job.notebook = JSON.parse(fs.readFileSync(path.join(job.outDir, 'notebook.json'), 'utf8')); }
    catch { /* Older jobs and uploaded files don't produce a notebook. */ }
    if (job.status === 'done') job._notebookFinal = true;
  }
  const snapshot = {
    agents,
    ...(job.status !== 'failed' && job.notebook && { notebook: job.notebook }),
    id: job.id,
    status: job.status,
    stage: currentStageName(job, stages),
    progress: { done: doneCount, total: CANONICAL_STAGES.length },
    stages,
    result,
    error: job.error || null,
    failedStage: job.failedStage || null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
    mode: job.mode,
    kind: job.kind,
    outDir: job.outDir,
    uploadPath: job.uploadPath || null,
    worldId: result?.worldId ?? null,
    courseName: result?.courseName ?? job.courseName ?? null,
    godotUrl: result?.worldId
      ? `/play/index.html?world=${encodeURIComponent(result.worldId)}`
      : null,
  };
  if (internal) {
    snapshot._progressMtime = job._progressMtime;
    snapshot._progressCache = job._progressCache;
  }
  return snapshot;
}

function finalizeJob(job, { code, signal, spawnError, stdout, stderr }) {
  refreshProgress(job);
  const parsed = extractJson(stdout);
  let error = null;

  if (spawnError) {
    job.status = 'failed';
    error = { code: spawnError.code || 'spawn_failed', message: spawnError.message };
  } else if (code === 0 && parsed && parsed.ok !== false) {
    job.status = 'done';
  } else {
    job.status = 'failed';
    const parsedError = parsed?.error && typeof parsed.error === 'object' ? parsed.error : {};
    const tail = (stderr || '').trim().slice(-1000);
    error = {
      code: parsedError.code || (code === 2 ? 'bad_args' : code === 1 ? 'pipeline_failed' : `exit_${code ?? 'signal'}`),
      message: parsedError.message || tail || `进程退出码 ${code ?? signal ?? 'unknown'}`,
    };
  }

  if (parsed && typeof parsed === 'object') {
    job.result = parsed;
    if (parsed.failedStage) job.failedStage = parsed.failedStage;
  } else {
    job.result = null;
    if (code === 0) {
      error = { code: 'invalid_stdout', message: 'CLI 退出码 0 但 stdout 无法解析为 JSON' };
      job.status = 'failed';
    }
  }
  job.error = error;
  job.updatedAt = new Date().toISOString();
  persistJob(job);
}

function spawnCli(job, args) {
  const child = spawn(process.execPath, [cliPath, ...args], {
    cwd: projectRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });

  const stdoutChunks = [];
  const stderrChunks = [];
  let stdoutSize = 0;
  let stderrSize = 0;

  child.stdout.on('data', (chunk) => {
    if ((stdoutSize += chunk.length) <= MAX_STDOUT_BYTES) stdoutChunks.push(chunk);
  });
  child.stderr.on('data', (chunk) => {
    if ((stderrSize += chunk.length) <= MAX_STDOUT_BYTES) stderrChunks.push(chunk);
  });

  child.on('error', (spawnError) => {
    finalizeJob(job, {
      code: null,
      signal: null,
      spawnError,
      stdout: Buffer.concat(stdoutChunks).toString('utf8'),
      stderr: Buffer.concat(stderrChunks).toString('utf8'),
    });
  });

  child.on('close', (code, signal) => {
    finalizeJob(job, {
      code,
      signal,
      spawnError: null,
      stdout: Buffer.concat(stdoutChunks).toString('utf8'),
      stderr: Buffer.concat(stderrChunks).toString('utf8'),
    });
  });

  job._child = child;
}

function baseJob({ kind, mode, courseName, outDir, uploadPath, fileName }) {
  const now = new Date().toISOString();
  return {
    id: randomUUID(),
    kind,
    status: 'queued',
    mode: mode || 'deterministic',
    courseName: courseName || null,
    outDir,
    uploadPath,
    fileName: fileName || null,
    result: null,
    error: null,
    failedStage: null,
    createdAt: now,
    updatedAt: now,
    _progressMtime: 0,
    _progressCache: null,
  };
}

/**
 * 创建 generate job：解码落盘上传文件 → 准备 outDir/progress.json → spawn CLI。
 * 返回 jobId（不等待 CLI 结束）。
 */
export function createGenerateJob({ fileName, contentBase64, courseName, mode, template, chapterTitle, duration, worldShell, lessonPath, specialtyId, educationLevel }) {
  ensureDirs();
  const topicOnly = !fileName;
  const safeName = topicOnly ? 'topic.txt' : safeFileName(fileName);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) {
    const err = new Error(`不支持的文件类型 ${ext || '（无扩展名）'}；允许：${ALLOWED_EXT.join(' / ')}`);
    err.code = 'unsupported_extension';
    throw err;
  }
  if (!GENERATION_MODES.includes(mode || 'deterministic')) {
    const err = new Error(`未知生成模式：${mode}（允许 ${GENERATION_MODES.join(' | ')}）`);
    err.code = 'invalid_mode';
    throw err;
  }
  const buffer = topicOnly ? Buffer.from(courseName, 'utf8') : decodeBase64Field(contentBase64);

  const job = baseJob({
    kind: 'generate',
    mode,
    courseName,
    outDir: path.join(buildsDir, 'pending-placeholder'),
    uploadPath: null,
    fileName: safeName,
  });
  job.outDir = path.join(buildsDir, job.id);
  const uploadDir = path.join(uploadsDir, job.id);
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.mkdirSync(job.outDir, { recursive: true });
  job.uploadPath = path.join(uploadDir, safeName);
  fs.writeFileSync(job.uploadPath, buffer);

  const progressPath = path.join(job.outDir, 'progress.json');
  const args = [
    'generate',
    '--input', job.uploadPath,
    '--out', job.outDir,
    '--publish',
    '--json',
    '--mode', job.mode,
    '--progress', progressPath,
  ];
  if (template && template !== 'auto') args.push('--template', template);
  if (worldShell && worldShell !== 'auto') args.push('--world-shell', worldShell);
  if (chapterTitle) args.push('--chapter-title', chapterTitle);
  if (courseName) args.push('--course-name', courseName);
  if (duration) args.push('--duration', String(duration));
  if (lessonPath) args.push('--lesson-path',lessonPath);
  if (specialtyId) args.push('--specialty',specialtyId);
  if (educationLevel) args.push('--education-level',educationLevel);
  if (topicOnly) args.push('--topic-only', '--course-id', `course.topic-${job.id}`);

  jobs.set(job.id, job);
  persistJob(job);
  job.status = 'running';
  job.updatedAt = new Date().toISOString();
  spawnCli(job, args);
  persistJob(job);
  return job.id;
}

/** 创建 patch job：对已发布世界追加章节。 */
export function createPatchJob({ worldId, fileName, contentBase64, chapterTitle }) {
  ensureDirs();
  if (!worldId || typeof worldId !== 'string') {
    const err = new Error('缺少 worldId');
    err.code = 'missing_world_id';
    throw err;
  }
  const safeName = safeFileName(fileName);
  const ext = path.extname(safeName).toLowerCase();
  if (!ALLOWED_EXT.includes(ext)) {
    const err = new Error(`不支持的文件类型 ${ext || '（无扩展名）'}；允许：${ALLOWED_EXT.join(' / ')}`);
    err.code = 'unsupported_extension';
    throw err;
  }
  const buffer = decodeBase64Field(contentBase64);

  const job = baseJob({
    kind: 'patch',
    mode: 'deterministic',
    outDir: path.join(buildsDir, 'pending-placeholder'),
    uploadPath: null,
    fileName: safeName,
  });
  job.outDir = path.join(buildsDir, job.id);
  const uploadDir = path.join(uploadsDir, job.id);
  fs.mkdirSync(uploadDir, { recursive: true });
  fs.mkdirSync(job.outDir, { recursive: true });
  job.uploadPath = path.join(uploadDir, safeName);
  fs.writeFileSync(job.uploadPath, buffer);

  const args = [
    'patch',
    '--world', worldId,
    '--input', job.uploadPath,
    '--out', job.outDir,
    '--publish',
    '--json',
  ];
  if (chapterTitle) args.push('--chapter-title', chapterTitle);

  jobs.set(job.id, job);
  persistJob(job);
  job.status = 'running';
  job.updatedAt = new Date().toISOString();
  spawnCli(job, args);
  persistJob(job);
  return job.id;
}

export function getJobSnapshot(jobId) {
  const job = jobs.get(jobId);
  if (job) return snapshotJob(job);
  if (!/^[0-9a-f-]{36}$/i.test(jobId)) return null;
  try {
    const saved = JSON.parse(fs.readFileSync(jobFile(jobId),'utf8'));
    return saved.id === jobId ? snapshotJob(saved) : null;
  } catch { return null; }
}

export function listJobSnapshots() {
  return [...jobs.values()].map((job) => snapshotJob(job));
}

// Backwards compatibility for studios published before the index had this flag.
// Listing worlds must not poll every past job's progress file.
export function studioWorldIds() {
  const ids = new Set();
  for (const {status,result} of jobs.values()) {
    if (status === 'done' && result?.teaching?.studio) ids.add(result.worldId);
  }
  return ids;
}

/** 启动时恢复落盘 job；未完成的进程已随旧服务丢失，如实标记失败。 */
export function recoverJobs() {
  if (recovered) return;
  recovered = true;
  ensureDirs();
  let files = [];
  try {
    files = fs.readdirSync(jobsDir).filter((f) => f.endsWith('.json'));
  } catch {
    files = [];
  }
  for (const file of files) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(jobsDir, file), 'utf8'));
      if (!saved || !saved.id) continue;
      const job = {
        ...saved,
        _progressMtime: 0,
        _progressCache: null,
      };
      if (job.status === 'queued' || job.status === 'running') {
        // The independent garden preview and course server share the same jobs directory.
        if (Number.isInteger(job.ownerPid) && job.ownerPid > 0 && job.ownerPid !== process.pid) {
          try { process.kill(job.ownerPid, 0); continue; } catch { /* owner exited */ }
        }
        job.status = 'failed';
        job.error = {
          code: 'server_restarted',
          message: '服务重启时任务尚未完成，子进程已丢失；可保留 outDir 排查，或重新发起生成。',
        };
        persistJob(job);
      }
      jobs.set(job.id, job);
    } catch {
      /* 损坏的落盘记录跳过 */
    }
  }
}

/** 同步调用 CLI（短命令，如 list-templates），返回原始结果。 */
export function runCliSync(args, { timeoutMs = 30000 } = {}) {
  return spawnSync(process.execPath, [cliPath, ...args], {
    cwd: projectRoot,
    encoding: 'utf8',
    maxBuffer: MAX_STDOUT_BYTES,
    timeout: timeoutMs,
  });
}
