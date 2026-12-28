/**
 * patch-guard.test.mjs — 补丁 add-only 纪律：只允许 add/update；旧实体不进删除列表；add 不复用旧 ID。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPatchAddOnly, collectExistingEntityIds } from '../world-composer.mjs';

const baseSpec = {
  regions: [{ regionId: 'region.hub' }],
  paths: [{ pathId: 'path.main' }],
  quests: [{ questId: 'quest.base' }],
  npcs: [{ npcId: 'npc.guide' }],
  activities: [],
  interactables: [],
  buildings: [],
  interiors: [],
  landmarks: [],
  dialogues: [],
};

test('合规补丁（add 新实体 + update 既有区域连接）通过自检', () => {
  const ops = [
    { op: 'add', entityType: 'region', entityId: 'region.new', value: {} },
    { op: 'add', entityType: 'path', entityId: 'path.new', value: {} },
    { op: 'update', entityType: 'region', entityId: 'region.hub', value: { connections: [] } },
  ];
  const guard = assertPatchAddOnly(ops, baseSpec);
  assert.equal(guard.removedOperations, 0);
});

test('add 复用基线既有 ID 必须抛错', () => {
  const ops = [{ op: 'add', entityType: 'region', entityId: 'region.hub', value: {} }];
  assert.throws(() => assertPatchAddOnly(ops, baseSpec), /复用.*基线/);
});

test('delete/remove/deprecate/replace 旧实体必须抛错（旧区域/任务/NPC 不进删除列表）', () => {
  for (const op of ['delete', 'remove', 'deprecate', 'replace']) {
    const ops = [{ op, entityType: 'region', entityId: 'region.hub' }];
    assert.throws(() => assertPatchAddOnly(ops, baseSpec), /禁止/);
  }
});

test('unlock 操作本期不允许', () => {
  const ops = [{ op: 'unlock', entityType: 'region', entityId: 'region.new' }];
  assert.throws(() => assertPatchAddOnly(ops, baseSpec), /unlock/);
});

test('既有实体 ID 集合采集完整', () => {
  const ids = collectExistingEntityIds(baseSpec);
  assert.ok(ids.has('region.hub'));
  assert.ok(ids.has('quest.base'));
  assert.ok(ids.has('npc.guide'));
});


