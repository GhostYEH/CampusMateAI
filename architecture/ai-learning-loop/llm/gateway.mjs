/**
 * llm/gateway.mjs — 3010 网关只读适配（Agent C，第四阶段）
 *
 * 统一返回形状：
 * { ok, status: 'ok'|'blocked'|'unavailable'|'deterministic', httpStatus, latencyMs,
 *   model, provider: 'gateway', usage: { inputTokens, outputTokens } | null,
 *   error: { code, message } | null, retries, retryTokens }
 *
 * 纪律：
 *   - 不自行读取/打印/覆盖 .env；baseUrl/key/model 复用 world-design-app/lib/config.js
 *     导出，缺失时回退到同名环境变量；key 绝不进入日志、返回值或报告；
 *   - 401/403 → blocked（401 code=invalid_api_key）；超时/5xx/网络错误 → unavailable；
 *   - 仅超时/5xx 重试，最多 2 次，退避 200/600ms；401 不重试；
 *   - usage 缺失记 null，绝不填 0；失败记录 retryTokens=null。
 */
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_PATH = path.resolve(HERE, '..', '..', '..', 'world-design-app', 'lib', 'config.js');

const RETRY_BACKOFF_MS = [200, 600];
const MAX_RETRIES = 2;

async function loadConfig() {
  try {
    const mod = await import(pathToFileURL(CONFIG_PATH).href);
    if (mod && mod.config) {
      return {
        source: 'shared-config',
        baseUrl: String(mod.config.baseUrl || '').replace(/\/+$/, ''),
        apiKey: String(mod.config.apiKey || '').trim(),
        model: String(mod.config.model || '').trim(),
        timeoutMs: Number(mod.config.timeoutMs) > 0 ? Number(mod.config.timeoutMs) : 180000,
        maxTokens: Number(mod.config.maxTokens) > 0 ? Number(mod.config.maxTokens) : 32000,
      };
    }
  } catch {
    // 共享配置不可用时回退到同名环境变量；不读取 .env 文件本身。
  }
  return {
    source: 'env-default',
    baseUrl: (process.env.LLM_BASE_URL || 'http://127.0.0.1:3010/v1').replace(/\/+$/, ''),
    apiKey: (process.env.LLM_API_KEY || '').trim(),
    model: (process.env.LLM_MODEL || 'hy4flash').trim(),
    timeoutMs: Number(process.env.LLM_TIMEOUT_MS) > 0 ? Number(process.env.LLM_TIMEOUT_MS) : 180000,
    maxTokens: Number(process.env.LLM_MAX_TOKENS) > 0 ? Number(process.env.LLM_MAX_TOKENS) : 32000,
  };
}

/** 脱敏：打码 Bearer 凭据与疑似 key 片段，再截断到 300 字符。 */
function redact(text) {
  return String(text || '')
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer [REDACTED]')
    .replace(/(sk-[A-Za-z0-9]{4})[A-Za-z0-9_-]+/g, '$1[REDACTED]')
    .slice(0, 300);
}

function toIntOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function classifyHttpStatus(status) {
  if (status === 401) return { status: 'blocked', code: 'invalid_api_key' };
  if (status === 403) return { status: 'blocked', code: 'forbidden' };
  if (status >= 500) return { status: 'unavailable', code: 'upstream_5xx' };
  if (status >= 400) return { status: 'unavailable', code: `upstream_http_${status}` };
  return { status: 'unavailable', code: 'unexpected_http' };
}

function extractErrorCode(rawText, fallback) {
  try {
    const payload = JSON.parse(rawText);
    const code = payload?.error?.code || payload?.code || payload?.error?.type;
    if (code) return String(code);
  } catch { /* 非 JSON 体，沿用兜底码 */ }
  return fallback;
}

/** 从 OpenAI 兼容响应解析 usage；字段双缺或无 usage → null，不填 0。 */
function parseUsage(payload) {
  const usage = payload?.usage;
  if (!usage || typeof usage !== 'object') return null;
  const inputTokens = toIntOrNull(usage.prompt_tokens ?? usage.input_tokens ?? null);
  const outputTokens = toIntOrNull(usage.completion_tokens ?? usage.output_tokens ?? null);
  if (inputTokens === null && outputTokens === null) return null;
  return { inputTokens, outputTokens };
}

function baseResult(status, httpStatus, latencyMs, model, usage, error, retries) {
  return {
    ok: status === 'ok',
    status,
    httpStatus: httpStatus ?? null,
    latencyMs: Number.isFinite(latencyMs) ? Math.round(latencyMs) : null,
    model: model ?? null,
    provider: 'gateway',
    usage,
    error,
    retries: retries ?? 0,
    retryTokens: null,
  };
}

async function postChat(config, body, { timeoutMs }) {
  const endpoint = `${config.baseUrl}/chat/completions`;
  const started = Date.now();
  const headers = { 'Content-Type': 'application/json' };
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  const response = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const rawText = await response.text();
  return { response, rawText, latencyMs: Date.now() - started };
}

/**
 * 聊天补全（JSON 优先）。
 * @param {{system?:string, user?:string, temperature?:number, preferJsonObject?:boolean,
 *          timeoutMs?:number, retries?:number, model?:string, maxTokens?:number}} opts
 */
export async function chatJSON({
  system,
  user,
  temperature = 0.2,
  preferJsonObject = false,
  timeoutMs,
  retries = MAX_RETRIES,
  model,
  maxTokens,
} = {}) {
  const config = await loadConfig();
  const effectiveTimeout = timeoutMs ?? config.timeoutMs;
  const effectiveModel = model || config.model;
  const body = {
    model: effectiveModel,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      { role: 'user', content: user ?? '' },
    ],
    temperature,
    max_tokens: maxTokens ?? config.maxTokens,
    stream: false,
  };
  if (preferJsonObject) body.response_format = { type: 'json_object' };

  const maxRetry = Math.min(Number.isFinite(retries) ? retries : MAX_RETRIES, MAX_RETRIES);
  let attempt = 0;
  let lastResult = null;

  for (;;) {
    let fetched;
    try {
      fetched = await postChat(config, body, { timeoutMs: effectiveTimeout });
    } catch (error) {
      const timedOut = error?.name === 'TimeoutError' || /timeout|abort/i.test(String(error?.message || ''));
      const code = timedOut ? 'timeout' : 'connection_failed';
      lastResult = baseResult('unavailable', null, null, effectiveModel, null, {
        code,
        message: redact(String(error?.message || error)),
      }, attempt);
      if (attempt < maxRetry) {
        attempt += 1;
        await sleep(RETRY_BACKOFF_MS[attempt - 1] ?? 600);
        continue;
      }
      return lastResult;
    }

    const { response, rawText, latencyMs } = fetched;
    if (response.ok) {
      let payload = null;
      try {
        payload = JSON.parse(rawText);
      } catch {
        return baseResult('unavailable', response.status, latencyMs, effectiveModel, null, {
          code: 'upstream_invalid_response',
          message: redact(rawText),
        }, attempt);
      }
      const usage = parseUsage(payload);
      return baseResult('ok', response.status, latencyMs, payload?.model || effectiveModel, usage, null, attempt);
    }

    const cls = classifyHttpStatus(response.status);
    const errorCode = extractErrorCode(rawText, cls.code);
    const error = { code: errorCode, message: redact(rawText) };
    lastResult = baseResult(cls.status, response.status, latencyMs, effectiveModel, null, error, attempt);

    // 401/403 不重试；5xx / 其余可重试错误按退避重试。
    if (cls.status === 'blocked' || attempt >= maxRetry) return lastResult;
    attempt += 1;
    await sleep(RETRY_BACKOFF_MS[attempt - 1] ?? 600);
  }
}

/** 只读探测 GET /models，不做任何写入。 */
export async function probe() {
  const config = await loadConfig();
  const endpoint = `${config.baseUrl}/models`;
  const started = Date.now();
  const headers = {};
  if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(5000),
    });
    const rawText = await response.text();
    const latencyMs = Date.now() - started;
    if (response.ok) {
      return baseResult('ok', response.status, latencyMs, config.model, null, null, 0);
    }
    const cls = classifyHttpStatus(response.status);
    return baseResult(cls.status, response.status, latencyMs, config.model, null, {
      code: extractErrorCode(rawText, cls.code),
      message: redact(rawText),
    }, 0);
  } catch (error) {
    const timedOut = error?.name === 'TimeoutError' || /timeout|abort/i.test(String(error?.message || ''));
    return baseResult('unavailable', null, Date.now() - started, config.model, null, {
      code: timedOut ? 'timeout' : 'connection_failed',
      message: redact(String(error?.message || error)),
    }, 0);
  }
}

/** 静态配置自检；只暴露 hasApiKey 布尔，不暴露 key 值。 */
export async function doctor() {
  const config = await loadConfig();
  return {
    provider: 'gateway',
    configSource: config.source,
    baseUrl: config.baseUrl,
    model: config.model,
    hasApiKey: Boolean(config.apiKey),
    timeoutMs: config.timeoutMs,
    maxTokens: config.maxTokens,
  };
}

function parseArgs(argv) {
  const out = { command: null, json: false, user: null, system: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--user') out.user = argv[++i];
    else if (a === '--system') out.system = argv[++i];
    else if (!out.command) out.command = a;
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let report;
  let exitCode = 0;
  if (args.command === 'doctor') {
    report = await doctor();
  } else if (args.command === 'chat') {
    report = await chatJSON({ system: args.system, user: args.user, preferJsonObject: true });
    exitCode = report.ok ? 0 : 1;
  } else {
    report = await probe();
    exitCode = report.ok ? 0 : 1;
  }
  console.log(JSON.stringify(report, null, 2));
  process.exit(exitCode);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
