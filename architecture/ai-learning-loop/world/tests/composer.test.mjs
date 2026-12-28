/**
 * 编排入口测试：new 模式完整 bundle 校验通过；patch 模式只出增量、旧区域/旧任务保留。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, repoRoot } from '../../../world-generation/tools/lib/util.mjs';
import { composeWorld } from '../world-composer.mjs';

const FIX_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'organic-chemistry');

function loadFixture(name) {
  return readJson(path.join(FIX_DIR, name));
}

function mkdir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('new 模式：产出完整 bundle，schema 校验 0 错误，几何零漂移，模板源未被改动', async () => {
  const courseSpec = loadFixture('course-spec.json');
  const learningDesign = loadFixture('learning-design.json');
  const outDir = mkdir('aill-new-');

  const result = await composeWorld({
    courseSpec,
    learningDesign,
    outDir,
    mode: 'new',
    worldId: 'world.organic-chemistry',
    chapterId: 'chap.organic.base',
  });

  assert.equal(result.report.ok, true);
  assert.ok(result.bundlePath && fs.existsSync(result.bundlePath), 'bundle.json 应存在');
  assert.equal(result.report.validation.errors, 0);
  assert.equal(result.report.geometry.geometryInvariant, true);
  assert.ok(result.report.templateSourceSha256.unchanged, '六模板源文件 sha256 前后应一致');

  // GameDesign：每个任务的 objectiveId 必须能在 LD 目标中找到
  const objectiveIds = new Set(learningDesign.learningObjectives.map((o) => o.objectiveId));
  for (const task of result.gameDesign.gameTasks || []) {
    assert.ok(objectiveIds.has(task.objectiveId), `任务 ${task.taskId} 的 objectiveId=${task.objectiveId} 不在 LD 目标中`);
  }

  // 世界活动回填 GD 四要素
  for (const act of result.worldSpec.activities || []) {
    for (const field of ['purpose', 'playerAction', 'completionCriteria', 'learningEvidence']) {
      assert.ok(typeof act[field] === 'string' && act[field].length > 0, `活动 ${act.activityId} 缺 ${field}`);
    }
  }

  // 产物名：world-spec.json / asset-manifest.json / bundle.json
  assert.ok(fs.existsSync(path.join(outDir, 'world-spec.json')));
  assert.ok(fs.existsSync(path.join(outDir, 'asset-manifest.json')));
  assert.ok(fs.existsSync(path.join(outDir, 'bundle.json')));
});

test('patch 模式：rev0→rev1 只出增量 patch.json，旧区域/旧任务/NPC 全部保留', async () => {
  const courseSpec = loadFixture('course-spec.json');
  const learningDesign = loadFixture('learning-design.json');
  const baseDir = mkdir('aill-base-');

  const base = await composeWorld({
    courseSpec,
    learningDesign,
    outDir: baseDir,
    mode: 'new',
    worldId: 'world.organic-chemistry',
    chapterId: 'chap.organic.base',
  });
  assert.equal(base.report.ok, true);

  const baseBundle = readJson(base.bundlePath);
  const baseSpec = baseBundle.worldSpec || baseBundle;
  const oldRegionIds = (baseSpec.regions || []).map((r) => r.regionId);
  const oldQuestIds = (baseSpec.quests || []).map((q) => q.questId);
  const oldNpcIds = (baseSpec.npcs || []).map((n) => n.npcId);

  const patchDir = mkdir('aill-patch-');
  const patch = await composeWorld({
    courseSpec,
    learningDesign,
    outDir: patchDir,
    mode: 'patch',
    baseWorldId: baseDir,
    worldId: 'world.organic-chemistry',
    chapterId: 'chap.organic.second',
  });

  assert.equal(patch.report.ok, true);
  assert.equal(patch.applyExitCode, 0);
  assert.ok(patch.patchPath && fs.existsSync(patch.patchPath));
  // 增量模式不得重写整张地图
  assert.ok(!fs.existsSync(path.join(patchDir, 'bundle.json')), 'patch 模式不得产出整世界 bundle.json');

  // 旧实体保留
  assert.equal(patch.retained.missing.length, 0);
  assert.equal(patch.retained.oldRegions.length, oldRegionIds.length);
  assert.equal(patch.retained.oldQuests.length, oldQuestIds.length);
  assert.equal(patch.retained.oldNpcs.length, oldNpcIds.length);

  // 禁止删除/弃用/替换操作
  assert.equal(patch.patchSummary.removedOperations, 0);
  const REMOVE = new Set(['delete', 'remove', 'deprecate', 'replace', 'unlock']);
  for (const op of patch.patch.operations) {
    assert.ok(!REMOVE.has(op.op), `补丁出现禁止操作 ${op.op}/${op.entityId}`);
  }
});
