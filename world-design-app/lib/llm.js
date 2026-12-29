import { config } from './config.js';

export class LLMError extends Error {
  constructor(message, { status = 502, code = 'llm_error', details = '', upstreamStatus, retryAfter } = {}) {
    super(message);
    this.name = 'LLMError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.upstreamStatus = upstreamStatus;
    this.retryAfter = retryAfter;
  }
}

function contentToText(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part.text === 'string') return part.text;
        return '';
      })
      .join('');
  }
  return '';
}

// Only the classroom outline asks for incremental content. Reassemble the
// ordinary completion envelope so JSON validation and usage accounting stay
// on the same path. Never send reasoning deltas to a preview callback.
async function readCompletionStream(response, onContent) {
  let pending = '', content = '', model, usage, finish;
  function consume(event) {
    const data = event.split(/\r?\n/).filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).trimStart()).join('\n').trim();
    if (!data) return false;
    if (data === '[DONE]') return true;
    let frame;
    try { frame = JSON.parse(data); } catch { /* Invalid upstream frame. */ }
    if (!frame || frame.error) throw new LLMError('模型流返回异常', { code: 'upstream_invalid_response' });
    model = frame.model || model;
    usage = frame.usage || usage;
    const choice = frame.choices?.[0];
    if (choice && (choice.index ?? 0) === 0) {
      const delta = contentToText(choice.delta?.content ?? choice.message?.content ?? choice.text);
      finish = choice.finish_reason || finish;
      if (delta) {
        content += delta;
        onContent(content);
      }
    }
    return false;
  }
  let ended = false;
  for await (const part of response.body.pipeThrough(new TextDecoderStream())) {
    const frames = (pending + part).split(/\r?\n\r?\n/);
    pending = frames.pop();
    if (frames.some(consume)) { ended = true; break; }
  }
  if (!ended && !consume(pending) && !finish) {
    throw new LLMError('模型流提前中断', { code: 'truncated' });
  }
  return JSON.stringify({ model, usage, choices: [{ message: { content }, finish_reason: finish }] });
}

function parseJsonLoose(text) {
  const cleaned = String(text || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) throw new Error('empty content');

  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;

  try {
    return JSON.parse(candidate);
  } catch {
    // 模型偶尔会在 JSON 前后加解释，截取第一个 { 到最后一个 }。
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('no json object found');
  }
}

async function callChat(
  messages,
  {
    temperature = 0.6,
    maxTokens = config.maxTokens,
    schema = null,
    schemaName = 'response',
    model = config.model,
    reasoningEffort = '',
    maxMode = false,
    concise = false,
    preferJsonObject = false,
    timeoutMs = config.timeoutMs,
    signal,
    onContent,
  } = {},
) {
  const endpoint = `${config.baseUrl}/chat/completions`;
  const body = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream: Boolean(onContent),
  };
  if (onContent) body.stream_options = { include_usage: true };
  if (reasoningEffort) body.reasoning_effort = reasoningEffort;
  if (maxMode) body.max_mode = true;
  if (concise && /deepseek/i.test(model)) body.thinking = { type: 'disabled' };

  const modes = preferJsonObject
    ? ['json_object', 'none']
    : schema ? ['json_schema', 'json_object', 'none'] : ['json_object', 'none'];

  const applyResponseFormat = (mode) => {
    if (mode === 'json_schema') {
      body.response_format = {
        type: 'json_schema',
        json_schema: { name: schemaName, strict: true, schema },
      };
      return;
    }
    if (mode === 'json_object') {
      body.response_format = { type: 'json_object' };
      return;
    }
    delete body.response_format;
  };

  const send = () =>
    fetch(endpoint, {
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]) : AbortSignal.timeout(timeoutMs),
    });

  let response = null;
  let rawText = '';
  let lastErrorText = '';
  let extrasDropped = false;

  try {
    for (let index = 0; index < modes.length; index += 1) {
      applyResponseFormat(modes[index]);
      response = await send();
      rawText = body.stream && response.ok && /text\/event-stream/i.test(response.headers.get('content-type'))
        ? await readCompletionStream(response, onContent)
        : await response.text();

      if (response.ok) {
        let emptyContent = false;
        try {
          const payload = JSON.parse(rawText);
          const content = payload?.choices?.[0]?.message?.content || '';
          emptyContent = !content.trim();
        } catch {
          emptyContent = false;
        }
        if (emptyContent && index < modes.length - 1) {
          lastErrorText = '模型在该输出模式下返回空内容';
          continue;
        }
        break;
      }

      // Some local OpenAI-compatible gateways only implement regular JSON.
      if (body.stream && [400, 422, 501].includes(response.status) && /stream|流式/i.test(rawText)) {
        body.stream = false;
        delete body.stream_options;
        index -= 1;
        continue;
      }
      const mentionsExtra = [400, 422].includes(response.status) && !extrasDropped
        && ['reasoning_effort', 'max_mode', 'thinking'].some((key) => body[key] !== undefined
          && new RegExp(key, 'i').test(rawText));
      if (mentionsExtra) {
        delete body.reasoning_effort;
        delete body.max_mode;
        delete body.thinking;
        extrasDropped = true;
        index -= 1;
        continue;
      }

      const canFallback =
        [400, 422].includes(response.status) &&
        /response_format|json_schema|json_object|unsupported|unknown field|schema/i.test(rawText);

      if (canFallback) {
        lastErrorText = rawText;
        continue;
      }

      throw new LLMError(`模型服务返回 HTTP ${response.status}`, {
        status: 502,
        code: 'upstream_http_error',
        upstreamStatus: response.status,
        retryAfter: response.headers?.get('retry-after'),
        details: rawText.slice(0, 800),
      });
    }

    if (!response || !response.ok) {
      throw new LLMError(`模型服务返回 HTTP ${response?.status || 'unknown'}`, {
        status: 502,
        code: 'upstream_http_error',
        details: (lastErrorText || rawText).slice(0, 800),
      });
    }
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof LLMError) throw error;
    const cause = error?.cause?.code || error?.code || '';
    if (error?.name === 'TimeoutError' || cause === 'UND_ERR_CONNECT_TIMEOUT') {
      throw new LLMError('模型服务响应超时', {
        code: 'timeout',
        details: `超过 ${timeoutMs}ms 未返回`,
      });
    }
    throw new LLMError('无法连接模型服务', {
      code: 'connection_failed',
      details: [cause, error.message].filter(Boolean).join(' · '),
    });
  }

  let payload;
  try {
    payload = JSON.parse(rawText);
  } catch {
    throw new LLMError('模型服务返回的不是 JSON', {
      code: 'upstream_invalid_response',
      details: rawText.slice(0, 800),
    });
  }

  const choice = payload?.choices?.[0];
  const content = contentToText(choice?.message?.content ?? choice?.text ?? payload?.output_text);

  if (!content.trim()) {
    const reason = choice?.finish_reason || 'unknown';
    throw new LLMError(
      reason === 'length'
        ? '模型输出被截断，请增大 LLM_MAX_TOKENS'
        : '模型返回了空内容',
      {
        code: reason === 'length' ? 'truncated' : 'empty_completion',
        details: `finish_reason=${reason}，reasoning=${(choice?.message?.reasoning_content || '').length} 字`,
      },
    );
  }

  return {
    content,
    finishReason: choice?.finish_reason || 'unknown',
    usage: payload?.usage || null,
    model: payload?.model || model,
  };
}

/**
 * 调用模型并保证返回一个 JSON 对象。
 * 第一次解析失败时，会把原文发回模型做一次“只修 JSON、不改事实”的修复。
 */
export async function chatJSON({
  system,
  user,
  temperature = 0.6,
  maxTokens = config.maxTokens,
  schema = null,
  schemaName = 'response',
  model = config.model,
  reasoningEffort = '',
  maxMode = false,
  concise = false,
  preferJsonObject = false,
  returnTextOnInvalidJson = false,
  timeoutMs = config.timeoutMs,
  signal,
  onContent,
}) {
  const first = await callChat(
    [
      { role: 'system', content: system },
      { role: 'user', content: user },
    ],
    { temperature, maxTokens, schema, schemaName, model, reasoningEffort, maxMode, concise, preferJsonObject, timeoutMs, signal, onContent },
  );

  try {
    return {
      data: parseJsonLoose(first.content),
      usage: first.usage,
      model: first.model,
      raw: first.content,
    };
  } catch {
    if (returnTextOnInvalidJson) {
      return { data: null, usage: first.usage, model: first.model, raw: first.content };
    }
    const repair = await callChat(
      [
        {
          role: 'system',
          content:
            '你是一个严格的 JSON 修复器。只输出修复后的 JSON 对象，不要 Markdown 代码围栏，不要解释，不要增删事实。',
        },
        {
          role: 'user',
          content: `下面的内容需要修复为合法 JSON。保持原有结构和事实不变，只修复语法：\n\n${first.content.slice(0, 14000)}`,
        },
      ],
      { temperature: 0, maxTokens, schema, schemaName, model, reasoningEffort, maxMode, concise, preferJsonObject, timeoutMs, signal },
    );

    try {
      return {
        data: parseJsonLoose(repair.content),
        usage: repair.usage,
        model: repair.model,
        raw: repair.content,
      };
    } catch {
      if (first.finishReason === 'length') {
        throw new LLMError('模型输出被截断，请增大 LLM_MAX_TOKENS', {
          code: 'truncated',
          details: `finish_reason=length，原始内容 ${first.content.length} 字；可把 .env 里的 LLM_MAX_TOKENS 调到 64000`,
        });
      }
      throw new LLMError('模型返回的内容无法解析为 JSON', {
        code: 'invalid_json',
        details: first.content.slice(0, 1000),
      });
    }
  }
}
