import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createLedger, summarizeTokens, normalizeEntry } from '../token-cost.mjs';

const SIX_STAGES = [
  'first-world-generation',
  'new-chapter',
  'new-region',
  'existing-region-edit',
  're-entry',
  'course-switch',
];

const RAW_ENTRIES = [
  // 1. 正常 LLM 调用，带真实 usage
  {
    requestId: 'r1', courseId: 'course.x', worldId: 'w.x', chapterId: 'c.1',
    generationStage: 'new-chapter', model: 'm-x', provider: 'openai-compat',
    status: 'ok', inputTokens: 120, outputTokens: 80, cachedTokens: 10, retryTokens: 0,
  },
  // 2. 确定性阶段（不调用 LLM）
  { requestId: 'r2', status: 'deterministic', generationStage: 're-entry', model: null },
  // 3. 调用被阻塞（401），usage 未知
  { requestId: 'r3', status: 'blocked', generationStage: 'existing-region-edit', errorCode: 'invalid_api_key' },
  // 4. 旧字段格式 JSONL 行：网关未返回 usage → unavailable
  {
    ts: '2026-12-06T01:00:00Z', stage: 'world-brief', model: 'm-old',
    prompt_tokens: 0, completion_tokens: 0, total_tokens: 0, worldId: 'w-old',
    source: 'llm', status: 'unavailable',
  },
];

test('状态计数：blocked / deterministic / unavailable 分别正确', () => {
  const summary = summarizeTokens(RAW_ENTRIES);
  assert.equal(summary.blockedCount, 1);
  assert.equal(summary.deterministicCount, 1);
  assert.equal(summary.unavailableCount, 1);
  assert.equal(summary.totals.calls, 4);
  for (const stage of SIX_STAGES) assert.ok(Object.prototype.hasOwnProperty.call(summary.byStage, stage));
});

test('未知 token 一律 null，绝不写成 0', () => {
  const norm = RAW_ENTRIES.map(normalizeEntry);
  const blocked = norm.find((e) => e.status === 'blocked');
  const unavailable = norm.find((e) => e.status === 'unavailable');
  assert.equal(blocked.inputTokens, null);
  assert.equal(blocked.outputTokens, null);
  assert.equal(unavailable.inputTokens, null);
  assert.equal(unavailable.outputTokens, null);
  // 正常调用的真实数值保留
  assert.equal(norm[0].inputTokens, 120);
  assert.equal(norm[0].outputTokens, 80);
});

test('旧 JSONL 字段兼容映射（ts/stage/prompt_tokens/completion_tokens/total_tokens）', () => {
  const legacy = normalizeEntry(RAW_ENTRIES[3]);
  assert.equal(legacy.timestamp, '2026-12-06T01:00:00Z');
  assert.equal(legacy.generationStage, 'first-world-generation');
  assert.equal(legacy.legacyTotalTokens, 0);
  assert.equal(legacy.model, 'm-old');
});

test('无单价表时 estimatedCost 为 null，pricing=unavailable，不凭空估价', () => {
  const summary = summarizeTokens(RAW_ENTRIES);
  assert.equal(summary.pricing, 'unavailable');
  assert.equal(summary.totals.estimatedCost, null);
  for (const stage of Object.keys(summary.byStage)) {
    assert.equal(summary.byStage[stage].estimatedCost, 0);
  }
});

test('提供单价表时才估算成本', () => {
  const pricing = { 'm-x': { inputPer1k: 2, outputPer1k: 4, cachedPer1k: 1 } };
  const summary = summarizeTokens([RAW_ENTRIES[0]], { pricing });
  assert.equal(summary.pricing, 'available');
  assert.ok(summary.totals.estimatedCost > 0);
});

test('createLedger 记录追加与回读一致', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loop-token-ledger-'));
  const ledgerPath = path.join(tmpDir, 'token-ledger.jsonl');
  const ledger = createLedger(ledgerPath);
  const rec = ledger.record(RAW_ENTRIES[0]);
  assert.ok(rec.requestId === 'r1');
  const entries = ledger.entries();
  assert.equal(entries.length, 1);
  assert.equal(entries[0].inputTokens, 120);
  const summary = ledger.summarize();
  assert.equal(summary.totals.calls, 1);
});

test('category 优先于 stage 映射；非法 category 回退 stage；unmappedReasons 给出排查依据', () => {
  const entries = [
    // category 合法 → 用 category，即使 stage 名不在六类枚举内
    { requestId: 'c1', generationStage: 'course-parse', category: 'new-chapter', status: 'ok', inputTokens: 10, outputTokens: 5 },
    // 无 category，stage 别名命中
    { requestId: 'c2', generationStage: 'region-add', status: 'ok', inputTokens: 7, outputTokens: 3 },
    // 都不匹配 → unmapped，并在 unmappedReasons 记录原始 stage
    { requestId: 'c3', generationStage: 'unknown-fancy-stage', status: 'ok', inputTokens: 4, outputTokens: 2 },
    // 非法 category（拼写错误）→ 回退 stage 别名映射
    { requestId: 'c4', generationStage: 'reentry', category: 'not-a-category', status: 'ok', inputTokens: 1, outputTokens: 1 },
  ];
  const summary = summarizeTokens(entries);
  assert.equal(summary.byStage['new-chapter'].calls, 1);
  assert.equal(summary.byStage['new-region'].calls, 1);
  assert.equal(summary.byStage['re-entry'].calls, 1);
  assert.equal(summary.byStage.unmapped.calls, 1);
  // byCategory 与按阶段归类结果一致，键为六类分类 + unmapped
  for (const key of [...SIX_STAGES, 'unmapped']) {
    assert.equal(summary.byCategory[key].calls, summary.byStage[key].calls, `byCategory.${key} calls 一致`);
  }
  assert.deepEqual(summary.unmappedReasons, [{
    generationStage: 'unknown-fancy-stage',
    category: null,
    reason: 'missing-category-and-stage-unmatched',
    count: 1,
  }]);
});

test('byStatus / byMode 汇总与 totalLatencyMs 正确', () => {
  const entries = [
    { requestId: 's1', status: 'ok', mode: 'ai', generationStage: 'new-chapter', inputTokens: 100, outputTokens: 40, latencyMs: 120 },
    { requestId: 's2', status: 'deterministic', mode: 'deterministic', generationStage: 'course-parse', latencyMs: 8 },
    { requestId: 's3', status: 'blocked', mode: 'hybrid', generationStage: 'existing-region-edit', errorCode: 'invalid_api_key' },
    { requestId: 's4', status: 'unavailable', mode: 'ai', generationStage: 'new-region', latencyMs: 3000 },
  ];
  const summary = summarizeTokens(entries);
  assert.deepEqual(summary.byStatus, { ok: 1, blocked: 1, unavailable: 1, deterministic: 1 });
  assert.deepEqual(summary.byMode, { deterministic: 1, ai: 2, hybrid: 1 });
  // 仅累加非 null 延迟；blocked 行无延迟不计入。
  assert.equal(summary.totals.totalLatencyMs, 3128);
});

test('成本估算：无单价表 costEstimate.available=false 且 amount=null；不凭空估价', () => {
  const summary = summarizeTokens(RAW_ENTRIES);
  assert.equal(summary.costEstimate.available, false);
  assert.equal(summary.costEstimate.amount, null);
  assert.equal(summary.costEstimate.reason, 'no-pricing-table');
  assert.equal(summary.costEstimate.currency, 'CNY');
});

test('可选账本字段 latencyMs/httpStatus/mode/cost 被保留；非法 mode 归一为 null', () => {
  const norm = normalizeEntry({
    requestId: 'x1', status: 'ok', mode: 'ai', latencyMs: 95, httpStatus: 200,
    cost: null, estimatedCost: null, inputTokens: 10, outputTokens: 5,
  });
  assert.equal(norm.latencyMs, 95);
  assert.equal(norm.httpStatus, 200);
  assert.equal(norm.mode, 'ai');
  assert.equal(norm.cost, null);
  const badMode = normalizeEntry({ requestId: 'x2', status: 'ok', mode: 'telepathy' });
  assert.equal(badMode.mode, null);
});

test('状态口径：blocked/unavailable token 强制 null；deterministic 才是 0；ok 行保留真实 usage', () => {
  const entries = [
    { requestId: 'b', status: 'blocked', generationStage: 're-entry', inputTokens: 999, outputTokens: 999 },
    { requestId: 'u', status: 'unavailable', generationStage: 're-entry', inputTokens: 999, outputTokens: 999 },
    { requestId: 'd', status: 'deterministic', generationStage: 'course-parse' },
    { requestId: 'o', status: 'ok', generationStage: 'new-chapter', inputTokens: 200, outputTokens: 90 },
  ];
  const norm = entries.map(normalizeEntry);
  assert.equal(norm[0].inputTokens, null);
  assert.equal(norm[0].outputTokens, null);
  assert.equal(norm[1].inputTokens, null);
  assert.equal(norm[1].outputTokens, null);
  assert.equal(norm[2].inputTokens, 0);
  assert.equal(norm[2].outputTokens, 0);
  assert.equal(norm[3].inputTokens, 200);
  assert.equal(norm[3].outputTokens, 90);
});
