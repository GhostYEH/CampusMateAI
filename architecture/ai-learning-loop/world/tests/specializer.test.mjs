/**
 * 模板特化器测试：只改语义文本；坐标/几何/assetRef 零漂移。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson } from '../../../world-generation/tools/lib/util.mjs';
import { BASE_WORLDS_DIR } from '../internal/paths.mjs';
import { specializeWorldSpec } from '../specializer.mjs';

const FIX_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'organic-chemistry');

function loadFixture(name) {
  return readJson(path.join(FIX_DIR, name));
}

test('特化后几何零漂移：bounds/polygon/connections/position/assetRefs 完全一致', () => {
  const source = readJson(path.join(BASE_WORLDS_DIR, 'lab', 'world-spec.json'));
  const courseSpec = loadFixture('course-spec.json');
  const learningDesign = loadFixture('learning-design.json');

  const { spec, report } = specializeWorldSpec(source, courseSpec, learningDesign, {
    worldId: 'world.organic-chemistry',
    chapterId: 'chap.organic.base',
  });

  assert.equal(report.geometryInvariant, true);
  assert.equal(report.differences.length, 0);
  assert.ok(report.comparedFieldCount > 100, `比较字段数应充足：${report.comparedFieldCount}`);

  // 区域几何原样继承
  assert.equal(spec.regions.length, source.regions.length);
  source.regions.forEach((srcRegion, i) => {
    const dstRegion = spec.regions[i];
    assert.deepEqual(dstRegion.bounds, srcRegion.bounds, `region ${srcRegion.regionId} bounds 漂移`);
    assert.deepEqual(dstRegion.polygon, srcRegion.polygon, `region ${srcRegion.regionId} polygon 漂移`);
    assert.deepEqual(dstRegion.connections, srcRegion.connections, `region ${srcRegion.regionId} connections 漂移`);
  });

  // NPC 位置/朝向原样继承
  source.npcs.forEach((srcNpc, i) => {
    const dstNpc = spec.npcs[i];
    assert.deepEqual(dstNpc.position, srcNpc.position, `npc ${srcNpc.npcId} position 漂移`);
    assert.deepEqual(dstNpc.facing, srcNpc.facing, `npc ${srcNpc.npcId} facing 漂移`);
  });

  // 交互物引用原样继承
  source.interactables.forEach((srcX, i) => {
    const dstX = spec.interactables[i];
    assert.deepEqual(dstX.assetRefs, srcX.assetRefs, `interactable ${srcX.interactableId} assetRefs 漂移`);
    assert.equal(dstX.assetId, srcX.assetId, `interactable ${srcX.interactableId} assetId 漂移`);
  });

  // 语义文本确实被改写
  assert.notEqual(spec.title, source.title);
  assert.notEqual(spec.worldTheme, source.worldTheme);
});
