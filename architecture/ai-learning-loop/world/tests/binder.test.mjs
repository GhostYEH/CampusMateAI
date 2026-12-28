/**
 * 知识槽绑定器测试：容量溢出、兼容检查、章节/先修顺序、扩展建议。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readJson, repoRoot } from '../../../world-generation/tools/lib/util.mjs';
import { bindKnowledgeSlots, orderKnowledge } from '../../../world-generation/tools/knowledge-slot-binder.mjs';

const BASE = path.join(repoRoot(), 'architecture', 'world-templates', 'base-worlds');

function academySpec() {
  return readJson(path.join(BASE, 'academy', 'world-spec.json'));
}

function makeKp(id, title, type, extra = {}) {
  return { knowledgePointId: id, title, kind: type, type, chapterId: 'chap.test.base', prerequisites: [], ...extra };
}

test('超过容量（10 个知识点）→ overflow=true 且 expansionSuggestions 非空', () => {
  const spec = academySpec();
  const kps = Array.from({ length: 10 }, (_, i) => makeKp(`kp.ovf.${i}`, `溢出知识点 ${i}`, i % 2 ? 'relation' : 'memory'));
  const result = bindKnowledgeSlots(spec, { kps, chapterId: 'chap.test.base', expandCoverage: 'off' });

  assert.equal(result.overflow, true);
  assert.ok(result.capacity.overflowPoints > 0);
  assert.ok(result.capacity.requiredPoints === 10);
  assert.ok(result.expansionSuggestions.length >= 2);
  assert.ok(result.expansionSuggestions.some((s) => s.kind === 'add-region'));
  assert.ok(result.expansionSuggestions.some((s) => s.kind === 'add-knowledge-slot'));
  // 建议不得直接改动地图：不含坐标/几何字段
  for (const sug of result.expansionSuggestions) {
    assert.ok(!('position' in sug));
    assert.ok(!('bounds' in sug));
  }
});

test('每个槽位不超过其容量；已绑定知识点可追溯到槽位', () => {
  const spec = academySpec();
  const kps = Array.from({ length: 5 }, (_, i) => makeKp(`kp.fit.${i}`, `知识点 ${i}`, 'memory'));
  const result = bindKnowledgeSlots(spec, { kps, chapterId: 'chap.test.base' });
  for (const slot of result.bindings) {
    assert.ok(slot.knowledgePointIds.length <= slot.capacity, `槽 ${slot.slotKey} 超出容量`);
  }
  const bound = result.bindings.flatMap((b) => b.knowledgePointIds);
  assert.equal(bound.length + result.overflowedKps.length, 5, '已绑定 + 溢出应覆盖全部知识点');
  assert.ok(bound.length <= result.capacity.totalCapacity);
});

test('先修知识点排在依赖知识点之前（拓扑顺序）', () => {
  const ordered = orderKnowledge([
    makeKp('kp.b', '依赖项', 'structure', { prerequisites: ['kp.a'] }),
    makeKp('kp.a', '先修项', 'memory'),
    makeKp('kp.c', '另一项', 'relation', { prerequisites: ['kp.a'] }),
  ]);
  const ids = ordered.map((k) => k.knowledgePointId);
  assert.ok(ids.indexOf('kp.a') < ids.indexOf('kp.b'));
  assert.ok(ids.indexOf('kp.a') < ids.indexOf('kp.c'));
});

test('不兼容类型进入终审槽或溢出，不写入不兼容槽位', () => {
  const spec = academySpec();
  // academy 教学槽 accepts: memory/argument/structure | relation/parameter/process/procedure | argument/affect/metacognition
  const kps = [
    makeKp('kp.x.1', '记忆型', 'memory'),
    makeKp('kp.x.2', '流程型', 'process'),
    makeKp('kp.x.3', '情感型', 'affect'),
  ];
  const result = bindKnowledgeSlots(spec, { kps, chapterId: 'chap.test.base' });
  const bySlot = Object.fromEntries(result.bindings.map((b) => [b.slotKey, b.knowledgePointIds]));
  // 记忆型不应进入实验槽（slot-b accepts relation/parameter/process/procedure）
  assert.ok(!bySlot['slot-b']?.includes('kp.x.1'));
});
