import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditBundleAssets } from '../asset-retriever.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');

const REAL_BUNDLES = [
  path.join(ROOT, 'architecture/world-generation/build/world.rank-basin/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/templates/academy/bundle.json'),
  path.join(ROOT, 'architecture/world-generation/build/world.physics.mechanics/bundle.rev1.json'),
];

for (const bundlePath of REAL_BUNDLES) {
  test(`真实 bundle 资产审计全部解析: ${path.basename(bundlePath)}`, () => {
    const report = auditBundleAssets(bundlePath);
    assert.equal(report.ok, true);
    assert.equal(report.summary.resolvedRate, 1);
    assert.equal(report.summary.missingCount, 0);
    assert.equal(report.missing.length, 0);
    assert.ok(report.totalRefs > 0, '应统计到资产引用');
    assert.ok(report.uniqueAssetIds > 0);
    for (const check of report.checks) {
      if (check.flags.includes('procedural-placeholder')) continue;
      assert.equal(check.fileExists, true, `${check.assetId} GLB 应存在`);
      assert.ok(check.glbBytes > 0, `${check.assetId} GLB 字节数应大于 0`);
    }
  });
}

test('缺失资产必须被检出且 ok=false，不得伪装完成', () => {
  const fixture = path.join(HERE, 'fixtures', 'bundle.missing-asset.json');
  const report = auditBundleAssets(fixture);
  assert.equal(report.ok, false);
  assert.equal(report.summary.missingCount, 1);
  const bogus = report.missing.find((m) => m.assetId === 'env.does-not-exist-999');
  assert.ok(bogus, 'missing 中应包含注入的不存在资产');
  assert.ok(bogus.usedBy, 'missing 项应记录使用位置');
  assert.ok(report.summary.resolvedRate < 1);
});
