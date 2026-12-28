/**
 * api.js — /api/ai-course/* 路由处理器工厂。
 *
 * 由 server.js 在现有 /api/* 分支之后、静态文件之前调用：
 *   const aiCourse = createAiCourseHandlers({ readJson, HttpError, sendJson });
 *
 * 只依赖 node 内置模块；不新增 npm 依赖。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from '../config.js';
import { pathById } from '../../public/lesson-paths.js';
import { specialtyById } from '../../public/learning-fields.js';
import {
  AI_COURSE_PATHS,
  createGenerateJob,
  createPatchJob,
  getJobSnapshot,
  studioWorldIds,
  recoverJobs,
  runCliSync,
} from './jobs.js';

const BODY_LIMIT = 16 * 1024 * 1024; // 16 MB（base64 后约 12 MB 文件）
const TEMPLATE_CACHE_TTL_MS = 60_000;
const API_DIR = path.dirname(fileURLToPath(import.meta.url));
const WORLD_SHELLS_JSON = path.resolve(API_DIR, '../../../architecture/ai-learning-loop/world/world-shells.json');
const MASTER_SHELLS_JSON = path.resolve(API_DIR, '../../../architecture/ai-learning-loop/world/world-shells-master.json');

/** 读取固定世界骨架与全场景 master 变体；文件缺失时只保留 fixed / master / random 内置选项，不阻塞生成。 */
function readWorldShells() {
  try {
    const data = JSON.parse(fs.readFileSync(WORLD_SHELLS_JSON, 'utf8'));
    const shells = (data.shells || []).map(({ shellId, label, description, roadKit, sites, links }) => ({
      shellId, label, description, roadKit, sites: sites?.length ?? 0, links: links?.length ?? 0, master: false,
    }));
    if (fs.existsSync(path.resolve(API_DIR, '../../../godot-client/data/bundle.world.shell.hewang.json'))) {
      shells.unshift({ shellId: 'shell.hewang', label: '河湾学苑 · 群岛探索', description: '世界之门开课，按课题匹配岛屿和实践设施。' });
    }
    try {
      const master = JSON.parse(fs.readFileSync(MASTER_SHELLS_JSON, 'utf8'));
      for (const variant of master.variants || []) {
        shells.push({
          shellId: variant.shellId, label: variant.label, description: variant.description,
          roadKit: master.roadKit, sites: master.sites?.length ?? 0, links: master.links?.length ?? 0,
          master: true, familyId: master.familyId,
        });
      }
    } catch { /* 全场景总图缺失时仍保留轻量骨架 */ }
    return {
      version: 'world-shells/1.1',
      default: shells.some(s => s.shellId === 'shell.hewang') ? 'shell.hewang' : 'master',
      shells,
    };
  } catch {
    return { version: 'unavailable', default: 'master', shells: [] };
  }
}

const GODOT_BASE_URL = '/play';

async function readJsonBody(req, HttpError) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) {
      throw new HttpError(413, '请求体过大，最大 16 MB', 'payload_too_large');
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

function requireString(body, field, HttpError, { optional = false } = {}) {
  const value = body[field];
  if (value === undefined || value === null || value === '') {
    if (optional) return '';
    throw new HttpError(400, `缺少字段 ${field}`, `missing_${field}`);
  }
  if (typeof value !== 'string') {
    throw new HttpError(400, `字段 ${field} 必须是字符串`, `invalid_${field}`);
  }
  return value.trim();
}

const templateCache = { at: 0, payload: null };

function loadTemplates(HttpError) {
  const now = Date.now();
  if (templateCache.payload && now - templateCache.at < TEMPLATE_CACHE_TTL_MS) {
    return templateCache.payload;
  }
  const res = runCliSync(['list-templates', '--json'], { timeoutMs: 30000 });
  if (res.status !== 0) {
    const stderr = (res.stderr || '').trim().slice(-500);
    throw new HttpError(502, `CLI 模板列表调用失败：${stderr || `退出码 ${res.status}`}`, 'cli_templates_failed');
  }
  let parsed = null;
  try {
    const stdout = res.stdout || '';
    const start = stdout.indexOf('{');
    const end = stdout.lastIndexOf('}');
    parsed = JSON.parse(stdout.slice(start, end + 1));
  } catch {
    throw new HttpError(502, 'CLI 模板列表输出无法解析', 'cli_templates_invalid');
  }
  templateCache.at = now;
  templateCache.payload = { ok: true, templates: parsed.templates || [] };
  return templateCache.payload;
}

function readWorldsIndex() {
  const indexFile = path.join(AI_COURSE_PATHS.projectRoot, 'godot-client', 'data', 'worlds.json');
  let index = { worlds: [] };
  try {
    index = JSON.parse(fs.readFileSync(indexFile, 'utf8'));
  } catch {
    return [];
  }
  const records = Array.isArray(index.worlds) ? index.worlds : [];
  const interactive = studioWorldIds();
  return records.map((w) => ({
    worldId: w.worldId,
    studio: w.studio === true || interactive.has(w.worldId),
    title: w.title || w.worldId,
    courseId: w.courseId ?? null,
    worldRevision: Number.isInteger(w.worldRevision) ? w.worldRevision : null,
    mode: w.mode ?? null,
    manifestCount: Number.isInteger(w.manifestCount) ? w.manifestCount : null,
    publishedAt: w.publishedAt ?? null,
    godotUrl: `${GODOT_BASE_URL}/index.html?world=${encodeURIComponent(w.worldId)}`,
  }));
}

export function createAiCourseHandlers({ readJson: _readJson, HttpError, sendJson }) {
  recoverJobs();

  async function handleGenerate(req, res, preview=false) {
    const body = await readJsonBody(req, HttpError);
    const fileName = requireString(body, 'fileName', HttpError, { optional: true });
    const contentBase64 = requireString(body, 'contentBase64', HttpError, { optional: true });
    const courseName = requireString(body, 'courseName', HttpError, { optional: true });
    const duration = body.duration;
    const lessonPath=requireString(body,'lessonPath',HttpError,{optional:true});
    if(lessonPath && !pathById(lessonPath)) throw new HttpError(400,'无法识别课堂细分目标','invalid_lesson_path');
    const specialtyId=requireString(body,'specialtyId',HttpError,{optional:true});
    if(specialtyId && !specialtyById(specialtyId)) throw new HttpError(400,'无法识别学科专题','invalid_specialty');
    const educationLevel=requireString(body,'educationLevel',HttpError,{optional:true});
    const allowedLevels=['primary','junior','senior','undergraduate','graduate','vocational','general'];
    if(educationLevel && !allowedLevels.includes(educationLevel)) throw new HttpError(400,'无法识别学习阶段','invalid_education_level');
    if (duration !== undefined && (!Number.isInteger(duration) || duration < 15 || duration > 120)) {
      throw new HttpError(400, '课时须为 15 到 120 分钟之间的整数', 'invalid_duration');
    }
    if ((!fileName || !contentBase64) && (fileName || contentBase64 || courseName.length < 2)) {
      throw new HttpError(400, '请输入学习主题或上传完整的课程资料', 'missing_course_input');
    }
    if (courseName.length > 120) throw new HttpError(400, '主题不能超过 120 字', 'invalid_course_name');
    if(preview) {
      if(!courseName) throw new HttpError(400,'预览需要填写课题','missing_course_input');
      const {previewField}=await import('../../../architecture/ai-learning-loop/course/field-plan.mjs');
      const plan=previewField({courseName,educationLevel,lessonPath,specialtyId,duration});
      return sendJson(res,200,{ok:true,plan});
    }
    const chapterTitle = requireString(body, 'chapterTitle', HttpError, { optional: true });
    const template = requireString(body, 'template', HttpError, { optional: true }) || 'auto';
    const shells = readWorldShells();
    const worldShell = requireString(body, 'worldShell', HttpError, { optional: true }) || shells.default;
    const mode = requireString(body, 'mode', HttpError, { optional: true }) ||
      (fileName ? 'deterministic' : worldShell==='shell.hewang' ? 'ai' : 'hybrid');
    const knownShell = ['fixed', 'master', 'random'].includes(worldShell)
      || /^shell\.[a-z0-9][a-z0-9.-]*$/i.test(worldShell);
    if (!knownShell || (shells.shells.length && worldShell.startsWith('shell.')
      && !shells.shells.some((shell) => shell.shellId === worldShell))) {
      throw new HttpError(400, `未知的世界骨架：${worldShell}`, 'invalid_world_shell');
    }

    try {
      const jobId = createGenerateJob({
        fileName,
        contentBase64,
        courseName: courseName || undefined,
        lessonPath: lessonPath || undefined,
        duration,
        specialtyId: specialtyId || undefined,
        educationLevel: educationLevel || undefined,
        mode,
        template,
        worldShell,
        chapterTitle: chapterTitle || undefined,
      });
      sendJson(res, 201, { ok: true, jobId });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, error.message || '生成任务创建失败', error.code || 'job_create_failed');
    }
  }

  async function handlePatch(req, res) {
    const body = await readJsonBody(req, HttpError);
    const worldId = requireString(body, 'worldId', HttpError);
    const fileName = requireString(body, 'fileName', HttpError);
    const contentBase64 = requireString(body, 'contentBase64', HttpError);
    const chapterTitle = requireString(body, 'chapterTitle', HttpError, { optional: true });

    try {
      const jobId = createPatchJob({
        worldId,
        fileName,
        contentBase64,
        chapterTitle: chapterTitle || undefined,
      });
      sendJson(res, 201, { ok: true, jobId });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(400, error.message || '补丁任务创建失败', error.code || 'job_create_failed');
    }
  }

  function handleJob(req, res, jobId) {
    const snapshot = getJobSnapshot(jobId);
    if (!snapshot) throw new HttpError(404, '任务不存在或已被清理', 'job_not_found');
    sendJson(res, 200, { ok: true, ...snapshot });
  }

  function handleTemplates(req, res) {
    const payload = loadTemplates(HttpError);
    sendJson(res, 200, payload);
  }

  function handleWorlds(req, res) {
    sendJson(res, 200, { ok: true, godotBaseUrl: GODOT_BASE_URL, worlds: readWorldsIndex() });
  }

  function handleWorldShells(req, res) {
    sendJson(res, 200, { ok: true, ...readWorldShells() });
  }

  async function handleHealth(req, res) {
    const cliExists = fs.existsSync(AI_COURSE_PATHS.cliPath);
    let gateway = { status: 'unavailable', httpStatus: null };
    try {
      const { probe } = await import('../../../architecture/ai-learning-loop/llm/gateway.mjs');
      gateway = await probe();
    } catch {
      /* 独立部署 / 单元测试夹具中没有编排层时，健康检查如实报 unavailable */
    }
    sendJson(res, 200, {
      ok: cliExists,
      cliPath: AI_COURSE_PATHS.cliPath,
      cliExists,
      godotUrl: `${GODOT_BASE_URL}/index.html`,
      model: {
        baseUrl: config.baseUrl,
        hasApiKey: Boolean(config.apiKey),
        status: gateway.status,
        httpStatus: gateway.httpStatus,
      },
      version: AI_COURSE_PATHS.APP_VERSION,
    });
  }

  return {
    handleGenerate,
    handlePatch,
    handleJob,
    handleTemplates,
    handleWorlds,
    handleWorldShells,
    handleHealth,
  };
}
