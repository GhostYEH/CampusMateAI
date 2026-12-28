import test from 'node:test';
import assert from 'node:assert/strict';
import { chatJSON, probe, doctor } from '../gateway.mjs';

function stubFetch(handler) {
  globalThis.fetch = handler;
}

function jsonResponse(status, payload) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(payload),
  };
}

test('成功调用：usage 从 prompt_tokens/completion_tokens 解析，不填 0', async () => {
  stubFetch(async () => jsonResponse(200, {
    model: 'deepseek-v4.1-flash',
    usage: { prompt_tokens: 120, completion_tokens: 80 },
  }));
  const r = await chatJSON({ user: 'ping', retries: 0 });
  assert.equal(r.status, 'ok');
  assert.equal(r.ok, true);
  assert.equal(r.httpStatus, 200);
  assert.deepEqual(r.usage, { inputTokens: 120, outputTokens: 80 });
  assert.equal(r.error, null);
  assert.equal(r.provider, 'gateway');
});

test('响应无 usage 字段 → usage 为 null，绝不填 0', async () => {
  stubFetch(async () => jsonResponse(200, { model: 'm', choices: [] }));
  const r = await chatJSON({ user: 'ping', retries: 0 });
  assert.equal(r.status, 'ok');
  assert.equal(r.usage, null);
});

test('401 → blocked / invalid_api_key，不重试，usage null', async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    return jsonResponse(401, { error: { code: 'invalid_api_key', message: 'Missing/invalid API key', type: 'api_error' } });
  });
  const r = await chatJSON({ user: 'ping', retries: 2 });
  assert.equal(r.status, 'blocked');
  assert.equal(r.error.code, 'invalid_api_key');
  assert.equal(r.retries, 0);
  assert.equal(r.usage, null);
  assert.equal(calls, 1);
});

test('超时 → unavailable / timeout，按退避重试到上限后返回', async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    const err = new Error('The operation was aborted due to timeout');
    err.name = 'TimeoutError';
    throw err;
  });
  const r = await chatJSON({ user: 'ping', retries: 2, timeoutMs: 100 });
  assert.equal(r.status, 'unavailable');
  assert.equal(r.error.code, 'timeout');
  assert.equal(r.retries, 2);
  assert.equal(calls, 3);
  assert.equal(r.usage, null);
});

test('5xx → unavailable，重试 2 次后仍失败', async () => {
  let calls = 0;
  stubFetch(async () => {
    calls += 1;
    return jsonResponse(503, { error: { message: 'busy' } });
  });
  const r = await chatJSON({ user: 'ping', retries: 2 });
  assert.equal(r.status, 'unavailable');
  assert.equal(r.retries, 2);
  assert.equal(calls, 3);
});

test('doctor 只暴露 hasApiKey 布尔，不暴露 key 值', async () => {
  const d = await doctor();
  assert.equal(d.provider, 'gateway');
  assert.equal(typeof d.hasApiKey, 'boolean');
  assert.ok(!('apiKey' in d));
  assert.ok(typeof d.baseUrl === 'string');
});

test('probe 在 401 时返回 blocked 形状（不抛出）', async () => {
  stubFetch(async () => jsonResponse(401, { error: { code: 'invalid_api_key', message: 'Missing/invalid API key' } }));
  const r = await probe();
  assert.equal(r.status, 'blocked');
  assert.equal(r.error.code, 'invalid_api_key');
  assert.equal(r.provider, 'gateway');
});
