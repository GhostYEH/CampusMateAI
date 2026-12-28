import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { evaluateQuality } from '../quality-control.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');

const EXPECTED_IDS = [
  'blank-area-ratio',
  'building-density',
  'road-connectivity',
  'asset-duplication',
  'asset-category-variety',
  'npc-distribution',
  'missing-collision',
  'model-face-count',
  'draw-calls',
  'lod-status',
  'region-reachability',
  'structural-integrity',
  'knowledge-coverage',
];

/** 结构性/阻断类门禁指标（与 quality-control.mjs 内 GATE_METRICS 对齐）。 */
const EXPECTED_GATE_IDS = [
  'road-connectivity',
  'region-reachability',
  'structural-integrity',
  'missing-collision',
  'asset-duplication',
  'knowledge-coverage',
];

const BASELINE_BUNDLES = [
  path.join(ROOT, 'architecture/world-generation/build/world.rank-basin/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/world.physics.mechanics/bundle.rev1.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/academy/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/lab/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/workshop/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/historic/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/nature/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/nexus/bundle.json'),
];

for (const bundlePath of BASELINE_BUNDLES) {
  test(`基线 bundle 12 项齐全且 gateFail=0: ${path.basename(bundlePath)}`, () => {
    const report = evaluateQuality(bundlePath, { bundlePath, skipCalibration: true });
    assert.equal(report.metrics.length, 13);
    assert.deepEqual(report.metrics.map((m) => m.id), EXPECTED_IDS);
    assert.equal(report.programmatic, true);
    assert.equal(report.visualAuditRequired, true);

    for (const m of report.metrics) {
      assert.ok(['pass', 'warn', 'fail', 'unavailable'].includes(m.status), `${m.id} 状态合法`);
      assert.equal(typeof m.gate, 'boolean', `${m.id} 必须带 gate 布尔语义`);
      assert.ok(typeof m.method === 'string' && m.method.length > 0, `${m.id} 应记录计算方法`);
      if (m.status === 'unavailable') {
        // 源数据缺字段时 value 必须为 null，不允许填 0 冒充。
        assert.equal(m.value, null, `${m.id} 缺字段时 value 必须为 null`);
      }
    }

    // ① 8 个已验收基线不得有 gate 失败，且整体放行。
    assert.equal(report.summary.gateFail, 0);
    assert.equal(report.ok, true);

    const unavailable = report.metrics.filter((m) => m.status === 'unavailable').length;
    const counted = report.summary.pass + report.summary.warn + report.summary.fail;
    assert.equal(counted, 13 - unavailable);
    assert.ok(report.summary.score >= 0 && report.summary.score <= 1);
  });
}

test('② 门禁指标集合固定且非空：5 个结构性 gate，其余为 advisory', () => {
  const report = evaluateQuality(BASELINE_BUNDLES[0], { skipCalibration: true });
  const gateIds = report.metrics.filter((m) => m.gate).map((m) => m.id).sort();
  assert.deepEqual(gateIds, [...EXPECTED_GATE_IDS].sort());
  assert.ok(gateIds.length > 0 && gateIds.length < 12);
  const advisoryIds = report.metrics.filter((m) => !m.gate).map((m) => m.id).sort();
  assert.equal(advisoryIds.length, 13 - EXPECTED_GATE_IDS.length);
});

test('③ 断裂坏世界夹具：gateFail>0 且 ok=false，门禁能拦住坏世界', () => {
  const fixture = path.join(HERE, 'fixtures', 'bundle.broken-world.json');
  const report = evaluateQuality(fixture, { bundlePath: fixture, skipCalibration: true });
  assert.ok(report.summary.gateFail > 0, '断裂世界必须产生 gate 失败');
  assert.equal(report.ok, false);
  const gateFails = report.metrics.filter((m) => m.gate && m.status === 'fail').map((m) => m.id);
  assert.ok(
    gateFails.includes('road-connectivity') || gateFails.includes('region-reachability'),
    `应至少拦下道路断裂或区域不可达，实际 gate 失败: ${gateFails.join(', ')}`,
  );
});
