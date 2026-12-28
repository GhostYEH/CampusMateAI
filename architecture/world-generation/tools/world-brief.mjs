/**
 * world-brief.mjs — 世界语义简报
 *
 * 职责：从 LD（可选 GD）派生世界身份/主题/剧情等纯语义字段。
 *  - --use-llm 关闭（默认）：完全由 LD 确定性内容兜底，source=deterministic。
 *  - --use-llm 开启：真实调用本地网关；LLM 只产出上述语义 JSON；绝不产出坐标、代码、引擎配置。
 *  - LLM 不可用/鉴权失败/非法返回：写 blocked 记录（带真实 HTTP 状态、错误码与原因），
 *    回退确定性简报；不伪造 token，不静默兜底。
 *
 * 安全：密钥只在本模块内读取并装入 Authorization 头；日志/账本只保留模型名与 token 数。
 */
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot, nowIso } from './lib/util.mjs';
import { appendRecord } from './token-ledger.mjs';

const BRIEF_FIELDS = [
  'worldTheme', 'worldPremise', 'worldIdentity', 'mainStory', 'playerRole',
  'mainConflict', 'learningMotivation', 'tone', 'targetAudience',
];

function deterministicBrief(ld, gd) {
  const basic = ld?.basicInformation || {};
  const setting = gd?.gameSetting || {};
  const objectives = ld?.learningObjectives || [];
  const scope = basic.learningScope?.includes || [];
  return {
    worldTheme: `${basic.topic || '物理'}·校准站`,
    worldPremise: setting.narrative || objectives[0]?.description || basic.topic || '',
    worldIdentity: `${basic.subject || ''}·${basic.topic || ''}`.replace(/^·/, ''),
    mainStory: (gd?.missions || []).map((m) => m.title).filter(Boolean).join('；')
      || setting.theme || objectives.map((o) => o.description).join('；'),
    playerRole: setting.narrative?.includes('见习') ? '见习诊断员' : '课程学习者',
    mainConflict: '情境中的受力记录与运动预测存在矛盾，需要用证据与定律完成校准。',
    learningMotivation: scope[0] || objectives[0]?.description || '',
    tone: 'guided-diagnostic',
    targetAudience: basic.targetAudience || '',
    _semanticSource: 'ld-design.json',
  };
}

function envFilePath(root) {
  return path.join(root, 'world-design-app', '.env');
}

function loadEnv(envPath) {
  const out = {};
  if (!fs.existsSync(envPath)) return out;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '').trim();
  }
  return out;
}

function buildPrompt(ld) {
  const basic = ld?.basicInformation || {};
  const objectives = (ld?.learningObjectives || []).map((o) => ({
    objectiveId: o.objectiveId, description: o.description,
  }));
  const kps = (ld?.knowledgeStructure || []).map((k) => ({
    knowledgePointId: k.knowledgePointId, title: k.title,
  }));
  return JSON.stringify({
    instruction: '你是课程世界语义编剧。依据下面的 Learning Design 抽取世界身份与剧情语义字段。'
      + '只输出 JSON；禁止输出坐标、地图布局、代码、引擎节点、资产路径或任何实现细节。',
    learningDesign: {
      subject: basic.subject, topic: basic.topic, targetAudience: basic.targetAudience,
      objectives, knowledgePoints: kps,
    },
    requiredFields: BRIEF_FIELDS,
  });
}

function looseParse(text) {
  const cleaned = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('empty content');
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  try { return JSON.parse(candidate); } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(candidate.slice(start, end + 1));
    throw new Error('no json object found');
  }
}

class BriefError extends Error {
  constructor(message, { httpStatus = 0, errorCode = '', bodySnippet = '' } = {}) {
    super(message);
    this.name = 'BriefError';
    this.httpStatus = httpStatus;
    this.errorCode = errorCode;
    this.bodySnippet = bodySnippet;
  }
}

async function callLlm(ld, opts) {
  const root = opts.root || repoRoot();
  const envPath = opts.envPath || envFilePath(root);
  const env = loadEnv(envPath);
  const base = env.LLM_BASE_URL;
  const key = env.LLM_API_KEY;
  const model = env.LLM_MODEL || 'unknown';
  if (!base || !key) throw new BriefError('LLM 网关配置缺失（LLM_BASE_URL / LLM_API_KEY）', { errorCode: 'config_missing' });

  const endpoint = `${base.replace(/\/+$/, '')}/chat/completions`;
  const modes = ['json_object', 'none'];
  let lastStatus = 0;
  let lastCode = '';
  let lastBody = '';

  for (let index = 0; index < modes.length; index += 1) {
    const body = {
      model,
      temperature: 0.4,
      max_tokens: 600,
      messages: [
        { role: 'system', content: '只输出语义 JSON，字段见 requiredFields；不得包含坐标或代码。' },
        { role: 'user', content: buildPrompt(ld) },
      ],
    };
    if (modes[index] === 'json_object') body.response_format = { type: 'json_object' };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const rawText = await resp.text();
      lastStatus = resp.status;
      lastBody = rawText.slice(0, 500);
      let payload = {};
      try { payload = JSON.parse(rawText); } catch { /* non-JSON body */ }
      lastCode = payload?.error?.code || '';

      if (resp.ok) {
        const content = payload?.choices?.[0]?.message?.content || '';
        if (!content.trim()) throw new BriefError('模型返回空内容', { httpStatus: resp.status, errorCode: 'empty_completion' });
        const parsed = looseParse(content);
        const usage = payload?.usage || {};
        return {
          brief: Object.fromEntries(BRIEF_FIELDS.map((f) => [f, parsed[f] ?? ''])),
          usage: {
            prompt_tokens: usage.prompt_tokens ?? 0,
            completion_tokens: usage.completion_tokens ?? 0,
            total_tokens: usage.total_tokens ?? 0,
          },
          model: payload?.model || model,
        };
      }

      // 400/422 且报错指向 response_format 时，去掉该字段重试一次。
      const mentionsFormat = /response_format|json_object|unsupported|unknown field|schema/i.test(rawText);
      if ([400, 422].includes(resp.status) && mentionsFormat && index === 0) continue;
      throw new BriefError(`模型服务返回 HTTP ${resp.status}`, {
        httpStatus: resp.status, errorCode: lastCode || 'upstream_http_error', bodySnippet: lastBody,
      });
    } catch (err) {
      if (err instanceof BriefError) throw err;
      if (err?.name === 'AbortError') throw new BriefError('模型服务响应超时（20s）', { errorCode: 'timeout' });
      throw new BriefError(`无法连接模型服务：${err.message}`, { errorCode: 'connection_failed' });
    } finally {
      clearTimeout(timer);
    }
  }
  throw new BriefError('模型服务返回错误', { httpStatus: lastStatus, errorCode: lastCode || 'upstream_http_error', bodySnippet: lastBody });
}

/**
 * @returns {Promise<{brief:object, record:object}>}
 */
export async function generateBrief(ld, gd, opts = {}) {
  const ledgerPath = opts.ledgerPath;
  const worldId = opts.worldId || 'world.unknown';
  const fallback = deterministicBrief(ld, gd);

  const baseRecord = {
    ts: nowIso(),
    stage: 'world-brief',
    worldId,
    semanticSource: 'ld-design.json',
  };

  if (!opts.useLlm) {
    const record = appendRecord(ledgerPath, {
      ...baseRecord,
      model: 'n/a',
      prompt_tokens: 0, completion_tokens: 0, total_tokens: 0,
      source: 'deterministic', status: 'fallback',
      reason: 'LLM 未启用（--use-llm 缺省关闭），由 LD 确定性内容兜底。',
    });
    return { brief: fallback, record };
  }

  try {
    const { brief, usage, model } = await callLlm(ld, opts);
    const merged = { ...fallback, ...brief, _semanticSource: 'llm-brief.json' };
    const record = appendRecord(ledgerPath, {
      ...baseRecord,
      model, ...usage, source: 'llm', status: 'ok',
      semanticSource: 'llm-brief.json',
    });
    return { brief: merged, record };
  } catch (err) {
    const record = appendRecord(ledgerPath, {
      ...baseRecord,
      model: loadEnv(opts.envPath || envFilePath(opts.root || repoRoot())).LLM_MODEL || 'unknown',
      prompt_tokens: 0, completion_tokens: 0, total_tokens: 0,
      source: 'deterministic', status: 'blocked',
      httpStatus: err.httpStatus ?? 0,
      errorCode: err.errorCode || 'unknown',
      reason: `LLM 调用失败，已回退 LD 确定性简报：${err.message}${err.bodySnippet ? `；响应片段: ${err.bodySnippet}` : ''}`,
    });
    return { brief: fallback, record };
  }
}