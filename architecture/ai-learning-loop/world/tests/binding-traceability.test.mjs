/**
 * binding-traceability.test.mjs — 绑定可追溯性：kind 规范化、容量边界、目标回填、活动语义去重。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readJson, deepClone } from '../../../world-generation/tools/lib/util.mjs';
import { bindKnowledgeSlots, normalizeKind, CANONICAL_KINDS } from '../../../world-generation/tools/knowledge-slot-binder.mjs';
import { listTemplates } from '../template-selector.mjs';

const labPath = listTemplates().find((t) => t.templateId === 'tpl.laboratory').sourceSpecPath;

function loadSpec() {
  return deepClone(readJson(labPath));
}

const objectives = [
  { objectiveId: 'goal.1', description: '掌握第一批知识点', knowledgePointIds: ['kp.d1', 'kp.d2', 'kp.d3', 'kp.d4'] },
  { objectiveId: 'goal.2', description: '掌握第二批知识点', knowledgePointIds: ['kp.d5', 'kp.d6', 'kp.d7'] },
  { objectiveId: 'goal.3', description: '掌握第三批知识点', knowledgePointIds: ['kp.d8', 'kp.d9', 'kp.d10'] },
];

function makeKps(n) {
  return Array.from({ length: n }, (_, i) => ({
    knowledgePointId: `kp.d${i + 1}`,
    title: `测试知识点 ${i + 1}`,
    kind: i % 3 === 0 ? 'concept' : 'definition',
    chapterId: 'chap.test',
    cognitiveLevel: 'understand',
  }));
}

test('normalizeKind：definition/空串归入 concept；合法类型直通；结果都在规范枚举内', () => {
  assert.equal(normalizeKind('concept', ''), 'concept');
  assert.equal(normalizeKind('definition', ''), 'concept');
  assert.equal(normalizeKind('', ''), 'concept');
  assert.equal(normalizeKind('process', '加成反应'), 'process');
  for (const raw of ['parameter', 'relation', 'procedure', 'structure', 'metacognition']) {
    assert.equal(normalizeKind(raw, ''), raw);
  }
  // 关键词兜底可落到具体规范类型。
  assert.ok(CANONICAL_KINDS.includes(normalizeKind('definition', '手性与对映异构')));
});

test('kind 规范化后 concept/definition 知识点可被绑定（不再零绑定）', () => {
  const spec = loadSpec();
  const result = bindKnowledgeSlots(spec, { kps: makeKps(4), chapterId: 'chap.test', objectives });
  assert.ok(result.capacity.boundPoints > 0, '至少绑定 1 个知识点');
  assert.equal(result.capacity.boundPoints + result.capacity.overflowPoints, 4);
});

test('10 个知识点 / 容量 7：bound=7，overflow=3（有容量就绑满，不提前溢出）', () => {
  const spec = loadSpec();
  const result = bindKnowledgeSlots(spec, { kps: makeKps(10), chapterId: 'chap.test', objectives, expandCoverage: 'off' });
  assert.equal(result.capacity.totalCapacity, 7);
  assert.equal(result.capacity.boundPoints, 7);
  assert.equal(result.capacity.overflowPoints, 3);
});

test('任务 objectiveIds 非空：与活动绑定的目标回填到所属任务', () => {
  const spec = loadSpec();
  bindKnowledgeSlots(spec, { kps: makeKps(10), chapterId: 'chap.test', objectives });
  for (const quest of spec.quests || []) {
    assert.ok(Array.isArray(quest.objectiveIds), `${quest.questId} 应有 objectiveIds 数组`);
    assert.ok(quest.objectiveIds.length > 0, `${quest.questId} 至少回填一个目标`);
  }
});

test('活动语义按绑定知识点生成：每个已绑定 KP 都有独立 purpose，互不雷同', () => {
  const spec = loadSpec();
  const result = bindKnowledgeSlots(spec, { kps: makeKps(10), chapterId: 'chap.test', objectives });
  assert.ok(result.kpTraces.length > 0);
  const purposes = result.kpTraces.map((t) => t.purpose);
  assert.equal(new Set(purposes).size, purposes.length, '每个 KP 的 purpose 互不相同');
  // 每个绑定知识点标题都应出现在对应活动语义中。
  for (const trace of result.kpTraces) {
    const activity = spec.activities.find((a) => a.activityId === trace.activityId);
    assert.ok(activity, `活动 ${trace.activityId} 存在`);
    assert.ok(activity.purpose.includes(trace.title), '活动 purpose 引用了绑定知识点标题');
  }
  // 整个世界内活动 purpose 互不雷同（含未落槽的模板活动按角色/主题差异化）。
  const allPurposes = spec.activities.map((a) => a.purpose).filter(Boolean);
  assert.equal(new Set(allPurposes).size, allPurposes.length, '全世界活动 purpose 互不相同');
});

test('自动扩容（auto）：10 个知识点全部 bound，pending=0，coverage.complete=true', () => {
  const spec = loadSpec();
  const result = bindKnowledgeSlots(spec, { kps: makeKps(10), chapterId: 'chap.test', objectives });
  assert.equal(result.capacity.boundPoints, 10);
  assert.equal(result.capacity.overflowPoints, 0);
  assert.equal(result.coverageReport.bound, 10);
  assert.equal(result.coverageReport.pendingExpansion, 0);
  assert.equal(result.coverageReport.complete, true);
  assert.ok(result.expansionPlan.addedSlots.length > 0, '应追加扩容槽位');
  assert.equal(result.expansionPlan.addedActivities.length, result.expansionPlan.addedSlots.length);
  assert.equal(result.expansionPlan.addedInteractables.length, result.expansionPlan.addedSlots.length);
});

test('coverage 归类守恒：四类计数之和等于 total，状态均在枚举内', () => {
  const spec = loadSpec();
  const result = bindKnowledgeSlots(spec, { kps: makeKps(10), chapterId: 'chap.test', objectives, expandCoverage: 'off' });
  const c = result.coverageReport;
  assert.equal(c.bound + c.pendingExpansion + c.optionalSkipped + c.excluded, c.total);
  assert.ok(c.entries.every((e) => ['bound', 'pending-expansion', 'optional-skipped', 'excluded'].includes(e.status)));
});
