/**
 * token-ledger.mjs — Token 账本（JSONL，每行一条真实调用记录）
 *
 * 字段：ts, stage, model, prompt_tokens, completion_tokens, total_tokens,
 *       worldId, source=llm|deterministic, status=ok|blocked, semanticSource, reason?
 * 安全：只记录模型名与 token 数；绝不写入 API Key / Base URL / 原始 Prompt。
 */
import fs from 'node:fs';
import path from 'node:path';
import { nowIso } from './lib/util.mjs';

export function appendRecord(ledgerPath, record) {
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  const line = {
    ts: record.ts || nowIso(),
    stage: record.stage || 'unknown',
    model: record.model || 'n/a',
    prompt_tokens: Number(record.prompt_tokens ?? 0),
    completion_tokens: Number(record.completion_tokens ?? 0),
    total_tokens: Number(record.total_tokens ?? 0),
    worldId: record.worldId || 'world.unknown',
    source: record.source === 'llm' ? 'llm' : 'deterministic',
    status: record.status || (record.source === 'llm' ? 'ok' : 'fallback'),
    semanticSource: record.semanticSource || 'ld-design.json',
  };
  if (record.reason) line.reason = record.reason;
  if (record.httpStatus !== undefined) line.httpStatus = record.httpStatus;
  if (record.errorCode) line.errorCode = record.errorCode;
  fs.appendFileSync(ledgerPath, JSON.stringify(line) + '\n', 'utf8');
  return line;
}

export function readLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) return [];
  return fs.readFileSync(ledgerPath, 'utf8')
    .split(/\r?\n/)
    .filter(Boolean)
    .map((l) => { try { return JSON.parse(l); } catch { return null; } })
    .filter(Boolean);
}

export function summarize(records) {
  const sum = { llm: { prompt: 0, completion: 0, total: 0, calls: 0 }, deterministic: 0, blocked: 0 };
  for (const r of records) {
    if (r.source === 'llm' && r.status === 'ok') {
      sum.llm.prompt += r.prompt_tokens;
      sum.llm.completion += r.completion_tokens;
      sum.llm.total += r.total_tokens;
      sum.llm.calls += 1;
    } else if (r.status === 'blocked') {
      sum.blocked += 1;
    } else {
      sum.deterministic += 1;
    }
  }
  return sum;
}