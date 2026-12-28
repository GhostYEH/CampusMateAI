/**
 * token/token-cost.mjs — Token 账本 2.0（Agent C）
 *
 * 记录字段（CONTRACT 第 3 节）：
 *   requestId, courseId, worldId, chapterId, generationStage, model, provider,
 *   inputTokens, outputTokens, cachedTokens, retryTokens, estimatedCost, currency,
 *   timestamp, status
 *
 * 编排层可额外写 `category`（六类归属枚举）；归类优先级：
 *   ① 记录自带 category 且属于 6 类枚举 → 直接用；
 *   ② 否则按 generationStage 查别名映射表；
 *   ③ 都不匹配 → unmapped，并在 unmappedReasons 中按原始 stage 计数给出排查依据。
 *
 * 兼容旧 JSONL：ts→timestamp、stage→generationStage、prompt_tokens→inputTokens、
 * completion_tokens→outputTokens、total_tokens 保留为 legacyTotalTokens 供核对。
 *
 * 纪律：
 *   - 未知 token 一律 null + status 标记，绝不写成 0；
 *   - 调用失败记 blocked；网关未返回 usage 记 unavailable；确定性阶段记 deterministic；
 *   - estimatedCost 仅在提供 --pricing 单价表时计算，否则 null，报告 pricing="unavailable"，不凭空估价。
 *
 * 导出：
 *   createLedger(ledgerPath) -> { record(entry), summarize(options), entries() }
 *   summarizeTokens(entries, options = {}) -> { byStage, byModel, totals, currency,
 *     unavailableCount, blockedCount, deterministicCount, unmappedReasons, pricing }
 *
 * CLI：node token/token-cost.mjs --ledger <jsonl> --out <report.json> [--json] [--pricing <pricing.json>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const STAGE_KEYS = [
  'first-world-generation',
  'new-chapter',
  'new-region',
  'existing-region-edit',
  're-entry',
  'course-switch',
];

const MODE_KEYS = ['deterministic', 'ai', 'hybrid'];

const STAGE_ALIASES = {
  'first-world-generation': ['world-brief', 'world-generation', 'initial-compose', 'compose', 'generate-world'],
  'new-chapter': ['chapter-patch', 'patch-chapter', 'chapter-add', 'new-chapter-patch'],
  'new-region': ['region-add', 'add-region'],
  'existing-region-edit': ['region-edit', 'region-update', 'edit-region'],
  're-entry': ['reentry', 'revisit', 're-enter', 're-entering'],
  'course-switch': ['switch-course', 'change-course'],
};

function normalizeStage(stage) {
  const s = String(stage || '').toLowerCase().trim();
  if (!s) return 'unmapped';
  for (const key of STAGE_KEYS) {
    if (s === key || STAGE_ALIASES[key].includes(s)) return key;
  }
  return 'unmapped';
}

function isValidCategory(category) {
  const c = String(category || '').toLowerCase().trim();
  return STAGE_KEYS.includes(c) ? c : null;
}

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** 归一化一条记录（新字段或旧 JSONL 行）。 */
export function normalizeEntry(raw) {
  const status = raw.status || (raw.source === 'deterministic' ? 'deterministic' : 'ok');
  const rawStage = raw.generationStage ?? raw.stage ?? null;

  let inputTokens = raw.inputTokens ?? raw.prompt_tokens ?? null;
  let outputTokens = raw.outputTokens ?? raw.completion_tokens ?? null;
  inputTokens = toNumberOrNull(inputTokens);
  outputTokens = toNumberOrNull(outputTokens);
  const cachedTokens = toNumberOrNull(raw.cachedTokens ?? null);
  const retryTokens = toNumberOrNull(raw.retryTokens ?? null);
  const latencyMs = toNumberOrNull(raw.latencyMs ?? null);
  const modeRaw = String(raw.mode ?? '').toLowerCase().trim();
  const mode = MODE_KEYS.includes(modeRaw) ? modeRaw : null;

  // blocked / unavailable：usage 未知，强制 null，不信任旧账本里的 0。
  if (status === 'blocked' || status === 'unavailable') {
    inputTokens = null;
    outputTokens = null;
  } else if (status === 'deterministic') {
    // 确定性阶段不调用 LLM：token 设计上为 0；若记录里给了数值则保留。
    inputTokens = inputTokens ?? 0;
    outputTokens = outputTokens ?? 0;
  }

  return {
    requestId: raw.requestId ?? null,
    courseId: raw.courseId ?? null,
    worldId: raw.worldId ?? null,
    chapterId: raw.chapterId ?? null,
    generationStage: normalizeStage(rawStage),
    rawStage,
    category: raw.category ?? null,
    model: raw.model ?? null,
    provider: raw.provider ?? null,
    inputTokens,
    outputTokens,
    cachedTokens,
    retryTokens,
    estimatedCost: raw.estimatedCost ?? null,
    cost: raw.cost ?? raw.estimatedCost ?? null,
    currency: raw.currency ?? null,
    timestamp: raw.timestamp ?? raw.ts ?? null,
    status,
    latencyMs,
    httpStatus: raw.httpStatus ?? null,
    mode,
    // 旧字段保留供核对，不参与新口径汇总。
    legacyTotalTokens: toNumberOrNull(raw.total_tokens ?? null),
    reason: raw.reason ?? null,
    errorCode: raw.errorCode ?? null,
    _normalized: true,
  };
}

/**
 * 归类优先级：① 合法 category；② generationStage 别名映射；③ unmapped。
 */
function resolveStageBucket(entry) {
  const cat = isValidCategory(entry.category);
  if (cat) return cat;
  return entry.generationStage || 'unmapped';
}

function emptyStageBucket() {
  return { calls: 0, inputTokens: 0, outputTokens: 0, cachedTokens: 0, retryTokens: 0, estimatedCost: 0 };
}

function sumNonNull(a, b) {
  if (a === null && b === null) return null;
  return (a ?? 0) + (b ?? 0);
}

/** 按单价表估算单条成本；无单价表返回 null。 */
function estimateEntryCost(entry, pricing) {
  if (!pricing) return null;
  const rates = pricing[entry.model] || pricing.default;
  if (!rates) return null;
  let cost = 0;
  if (entry.inputTokens != null) cost += (entry.inputTokens / 1000) * (rates.inputPer1k || 0);
  if (entry.outputTokens != null) cost += (entry.outputTokens / 1000) * (rates.outputPer1k || 0);
  if (entry.cachedTokens != null) cost += (entry.cachedTokens / 1000) * (rates.cachedPer1k || 0);
  return Number(cost.toFixed(6));
}

export function summarizeTokens(entries, options = {}) {
  const pricing = options.pricing || null;
  const normalized = entries.map((e) => (e && e._normalized ? e : normalizeEntry(e)));

  const byStage = {};
  const byCategory = {};
  for (const key of [...STAGE_KEYS, 'unmapped']) {
    const bucket = emptyStageBucket();
    byStage[key] = bucket;
    byCategory[key] = bucket;
  }
  const byModel = new Map();

  const byStatus = { ok: 0, blocked: 0, unavailable: 0, deterministic: 0 };
  const byMode = { deterministic: 0, ai: 0, hybrid: 0 };

  const totals = {
    calls: 0,
    inputTokens: null,
    outputTokens: null,
    cachedTokens: null,
    retryTokens: null,
    estimatedCost: null,
    totalLatencyMs: null,
  };

  let unavailableCount = 0;
  let blockedCount = 0;
  let deterministicCount = 0;
  let currency = null;
  const unmappedReasonMap = new Map(); // generationStage -> { count, category }

  for (const e of normalized) {
    totals.calls += 1;
    totals.inputTokens = sumNonNull(totals.inputTokens, e.inputTokens);
    totals.outputTokens = sumNonNull(totals.outputTokens, e.outputTokens);
    totals.cachedTokens = sumNonNull(totals.cachedTokens, e.cachedTokens);
    totals.retryTokens = sumNonNull(totals.retryTokens, e.retryTokens);

    const bucket = resolveStageBucket(e);
    const stage = byStage[bucket] || byStage.unmapped;
    stage.calls += 1;
    stage.inputTokens = sumNonNull(stage.inputTokens, e.inputTokens) ?? 0;
    stage.outputTokens = sumNonNull(stage.outputTokens, e.outputTokens) ?? 0;
    stage.cachedTokens = sumNonNull(stage.cachedTokens, e.cachedTokens) ?? 0;
    stage.retryTokens = sumNonNull(stage.retryTokens, e.retryTokens) ?? 0;

    if (bucket === 'unmapped') {
      const reasonStage = String(e.rawStage ?? e.generationStage ?? 'unknown').trim() || 'unknown';
      const prev = unmappedReasonMap.get(reasonStage) ?? { count: 0, category: e.category ?? null };
      prev.count += 1;
      unmappedReasonMap.set(reasonStage, prev);
    }

    const modelKey = e.model || 'unknown-model';
    if (!byModel.has(modelKey)) byModel.set(modelKey, emptyStageBucket());
    const mb = byModel.get(modelKey);
    mb.calls += 1;
    mb.inputTokens = sumNonNull(mb.inputTokens, e.inputTokens) ?? 0;
    mb.outputTokens = sumNonNull(mb.outputTokens, e.outputTokens) ?? 0;
    mb.cachedTokens = sumNonNull(mb.cachedTokens, e.cachedTokens) ?? 0;
    mb.retryTokens = sumNonNull(mb.retryTokens, e.retryTokens) ?? 0;

    if (e.status === 'blocked') blockedCount += 1;
    else if (e.status === 'unavailable') unavailableCount += 1;
    else if (e.status === 'deterministic') deterministicCount += 1;
    if (byStatus[e.status] !== undefined) byStatus[e.status] += 1;

    if (e.mode && byMode[e.mode] !== undefined) byMode[e.mode] += 1;

    if (e.latencyMs != null) {
      totals.totalLatencyMs = sumNonNull(totals.totalLatencyMs, e.latencyMs);
    }

    if (e.currency) currency = e.currency;

    const cost = pricing ? estimateEntryCost(e, pricing) : null;
    if (cost != null) {
      totals.estimatedCost = sumNonNull(totals.estimatedCost, cost);
      stage.estimatedCost = sumNonNull(stage.estimatedCost, cost) ?? 0;
      mb.estimatedCost = sumNonNull(mb.estimatedCost, cost) ?? 0;
    }
  }

  const unmappedReasons = [...unmappedReasonMap.entries()]
    .map(([generationStage, info]) => ({
      generationStage,
      category: info.category,
      reason: 'missing-category-and-stage-unmatched',
      count: info.count,
    }))
    .sort((a, b) => b.count - a.count || a.generationStage.localeCompare(b.generationStage));

  const costEstimate = pricing
    ? { available: true, currency: currency ?? 'CNY', amount: totals.estimatedCost, reason: 'pricing-table-provided' }
    : { available: false, currency: currency ?? 'CNY', amount: null, reason: 'no-pricing-table' };

  return {
    byStage,
    byCategory,
    byModel: Object.fromEntries(byModel),
    byStatus,
    byMode,
    totals,
    currency,
    unavailableCount,
    blockedCount,
    deterministicCount,
    unmappedReasons,
    costEstimate,
    pricing: pricing ? 'available' : 'unavailable',
  };
}

export function createLedger(ledgerPath) {
  const entries = () => {
    if (!fs.existsSync(ledgerPath)) return [];
    return fs.readFileSync(ledgerPath, 'utf8')
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        try { return normalizeEntry(JSON.parse(line)); } catch { return null; }
      })
      .filter(Boolean);
  };

  const record = (entry) => {
    const normalized = normalizeEntry(entry);
    fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
    fs.appendFileSync(ledgerPath, JSON.stringify(normalized) + '\n', 'utf8');
    return normalized;
  };

  const summarize = (options = {}) => summarizeTokens(entries(), options);

  return { record, summarize, entries };
}

function parseArgs(argv) {
  const out = { ledger: null, out: null, json: false, pricing: null };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--ledger') out.ledger = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--json') out.json = true;
    else if (a === '--pricing') out.pricing = argv[++i];
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.ledger) {
    console.error('用法: node token/token-cost.mjs --ledger <jsonl> [--out <report.json>] [--json] [--pricing <pricing.json>]');
    process.exit(2);
  }
  let pricing = null;
  if (args.pricing) {
    pricing = JSON.parse(fs.readFileSync(args.pricing, 'utf8'));
  }
  const ledger = createLedger(args.ledger);
  const summary = ledger.summarize({ pricing });
  const report = {
    ledgerPath: args.ledger,
    pricing: summary.pricing,
    generatedAt: new Date().toISOString(),
    summary,
    entries: ledger.entries(),
  };
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  if (args.json || !args.out) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`token: calls=${summary.totals.calls} blocked=${summary.blockedCount} unavailable=${summary.unavailableCount} deterministic=${summary.deterministicCount} unmapped=${summary.byStage.unmapped.calls} pricing=${summary.pricing}`);
  }
  process.exit(0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
