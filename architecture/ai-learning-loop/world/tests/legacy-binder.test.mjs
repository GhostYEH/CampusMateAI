/**
 * 回归测试：旧版 knowledge-binder.mjs CLI 在新增 knowledge-slot-binder.mjs 之后仍可独立运行、行为未变。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { readJson, repoRoot } from '../../../world-generation/tools/lib/util.mjs';

const root = repoRoot();
const LEGACY_BINDER = path.join(root, 'architecture', 'world-generation', 'tools', 'knowledge-binder.mjs');
const TEMPLATE_SPEC = path.join(root, 'architecture', 'world-templates', 'base-worlds', 'academy', 'world-spec.json');
const EXISTING_LD = path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'learning-design.json');

test('旧版 knowledge-binder.mjs CLI 退出码 0 且产出绑定结果', (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aill-legacy-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const specCopy = path.join(tmp, 'spec-copy.json');
  const bindingsOut = path.join(tmp, 'bindings.json');
  fs.copyFileSync(TEMPLATE_SPEC, specCopy);

  const res = spawnSync(process.execPath, [LEGACY_BINDER, '--spec', specCopy, '--ld', EXISTING_LD, '--out', bindingsOut], {
    encoding: 'utf8',
  });

  assert.equal(res.status, 0, `旧 binder 退出码应为 0；stderr=${res.stderr}`);
  assert.ok(fs.existsSync(bindingsOut), 'bindings.json 应已产出');
  const bindings = readJson(bindingsOut);
  assert.equal(bindings.slots.length, 4, '旧 binder 应绑定四个知识槽');
  assert.ok((bindings.counts?.mappings ?? 0) >= 1, '应至少产出一条学习映射');
  assert.ok((bindings.counts?.assessments ?? 0) >= 1, '应至少产出一条评估绑定');
});
