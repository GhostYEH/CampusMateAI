#!/usr/bin/env node
/**
 * run-tests.mjs — Schema 合同验证器回归套件（零依赖）。
 *
 * 正样本：必须退出码 0 且 0 错误（bundle 正样本允许过渡期 ASSET-004 旧路径警告）。
 * 负样本夹具：必须退出码 1，且输出中命中指定错误信息。
 *
 * 用法：node architecture/schema/tests/run-tests.mjs
 * 退出码：0 全部通过；1 存在失败用例。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const VALIDATOR = path.join(REPO_ROOT, 'architecture/schema/validate-world.mjs');

const rel = (p) => path.join(REPO_ROOT, p);

const cases = [];

// ---- 正样本 ----
// bundle 正样本允许过渡期 ASSET-004（旧 approved/ 路径）警告，硬性要求 0 错误。
cases.push({
  name: 'PASS bundle world.rank-basin (v1 legacy)',
  args: ['--bundle', rel('architecture/world-generation/build/world.rank-basin/bundle.json')],
  expectExit: 0,
  expectErrors: 0,
});

cases.push({
  name: 'PASS bundle world.photosynthesis-001 (v2 generic)',
  args: ['--bundle', rel('architecture/world-generation/build/world.photosynthesis-001/bundle.json')],
  expectExit: 0,
  expectErrors: 0,
});

cases.push({
  name: 'PASS fixture good-hyphen-asset (连字符 id + collision object + models/ glb)',
  args: ['--bundle', path.join(HERE, 'fixtures', 'good-hyphen-asset.json')],
  expectExit: 0,
  expectErrors: 0,
});

cases.push({
  name: 'PASS v1 spec + manifest (rank-basin 源文件)',
  args: [
    rel('WorldDesign-矩阵的秩/WorldSpec-矩阵的秩.json'),
    '--manifest', rel('assets/manifest/asset-manifest.json'),
  ],
  expectExit: 0,
  expectErrors: 0,
  expectWarnings: 0,
});

cases.push({
  name: 'PASS v2 spec + state + patch (example-world)',
  args: [
    rel('architecture/schema/example-world.json'),
    '--manifest', rel('assets/manifest/asset-manifest.json'),
    '--state', rel('architecture/schema/example-world-state.json'),
    '--patch', rel('architecture/schema/example-world-patch.json'),
  ],
  expectExit: 0,
  expectErrors: 0,
  expectWarnings: 0,
});

// ---- 负样本夹具 ----
const negatives = [
  ['bad-bundle-version.json', /bundleVersion 必须等于/],
  ['bad-spec-hash.json', /specHash 不匹配/],
  ['bad-asset-missing.json', /在 assetManifest 中不存在/],
  ['bad-quest-npc.json', /指向不存在的实体/],
  ['bad-portal-spawn.json', /不存在于 spawnPoints/],
  ['bad-interior-unmapped.json', /未在 interiorSceneMap 中映射/],
  ['bad-revision-mismatch.json', /worldRevision .* 与 worldSpec\.revision/],
  ['bad-patch-nonmonotonic.json', /非严格单调递增/],
  ['bad-entry-spawn.json', /不存在于 worldSpec\.spawnPoints/],
  ['bad-worldid-mismatch.json', /bundle\.worldId .* 与 worldSpec\.worldId/],
  ['bad-courseid-mismatch.json', /bundle\.courseId .* 与 worldSpec\.courseId/],
  ['bad-chapterid-mismatch.json', /bundle\.chapterId .* 与 worldSpec\.chapterId/],
  ['bad-id-double-sep.json', /字符串不匹配模式/],
  ['bad-glb-approved.json', /basename .* 与 slug/],
  ['bad-collision-number.json', /oneOf 要求恰好匹配/],
  ['bad-entryscene-null.json', /entryScene 缺失或为 null/],
];

for (const [file, match] of negatives) {
  cases.push({
    name: 'FAIL ' + file,
    args: ['--bundle', path.join(HERE, 'fixtures', file)],
    expectExit: 1,
    match,
  });
}

let passed = 0;
let failed = 0;
const rows = [];

for (const c of cases) {
  const res = spawnSync(process.execPath, [VALIDATOR, ...c.args], { encoding: 'utf8' });
  const out = (res.stdout || '') + (res.stderr || '');
  const exit = res.status == null ? 2 : res.status;
  const countMatch = /错误:\s*(\d+)\s+警告:\s*(\d+)/.exec(out);
  const errors = countMatch ? Number(countMatch[1]) : null;
  const warnings = countMatch ? Number(countMatch[2]) : null;

  const reasons = [];
  if (exit !== c.expectExit) reasons.push(`退出码 ${exit} ≠ ${c.expectExit}`);
  if (c.expectErrors !== undefined && errors !== c.expectErrors) reasons.push(`错误数 ${errors} ≠ ${c.expectErrors}`);
  if (c.expectWarnings !== undefined && warnings !== c.expectWarnings) reasons.push(`警告数 ${warnings} ≠ ${c.expectWarnings}`);
  if (c.match && !c.match.test(out)) reasons.push(`未命中错误信息: ${c.match}`);

  const ok = reasons.length === 0;
  if (ok) passed += 1; else failed += 1;
  rows.push({ name: c.name, exit, errors, warnings, ok, reasons });
}

for (const r of rows) {
  const tag = r.ok ? 'PASS' : 'FAIL';
  const tail = r.reasons.length ? '  (' + r.reasons.join('; ') + ')' : '';
  console.log(`[${tag}] ${r.name}  exit=${r.exit} errors=${r.errors} warnings=${r.warnings}${tail}`);
}

console.log(`\n合计: ${passed} 通过 / ${failed} 失败 / ${cases.length} 用例`);
process.exit(failed === 0 ? 0 : 1);
