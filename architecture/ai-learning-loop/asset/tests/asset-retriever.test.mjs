import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditBundleAssets } from '../asset-retriever.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..', '..', '..');

test('资产索引可以离开原工作站，独立解析所有已批准模型', () => {
  const { assets } = JSON.parse(fs.readFileSync(path.join(ROOT, 'architecture/asset-database/asset-index.json'), 'utf8'));
  assert.equal(assets.length, 138);
  for (const record of assets) {
    assert.equal('absolutePath' in record || 'previewAbsolutePath' in record, false);
    for (const name of ['filePath', 'previewPath', 'thumbnailPath', 'licensePath']) {
      assert.match(record[name], /^assets\//);
      assert.ok(fs.statSync(path.join(ROOT, record[name])).isFile(), record[name]);
    }
  }
  const report = auditBundleAssets({ assetRefs: assets.map(asset => asset.assetId) });
  assert.equal(report.resolved, assets.length);
  assert.equal(report.missing.length, 0);
});

test('河湾学苑物联网世界的全部模型引用可在本地解析', () => {
  const report = auditBundleAssets(path.join(ROOT, 'godot-client/data/bundle.world.shell.hewang.json'));
  assert.equal(report.ok, true);
  assert.ok(report.totalRefs > 0);
  assert.equal(report.resolved, report.totalRefs);
});

const REAL_BUNDLES = [
  path.join(ROOT, 'godot-client/data/bundle.json'),
  path.join(ROOT, 'godot-client/data/templates/bundles/tpl.academy.bundle.json'),
  path.join(ROOT, 'godot-client/data/bundle.world.physics.mechanics.json'),
];

for (const bundlePath of REAL_BUNDLES) {
  test(`真实 bundle 资产审计全部解析: ${path.relative(ROOT, bundlePath)}`, () => {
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
