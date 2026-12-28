import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  GAME_DESIGN_VERSION, GAME_DESIGN_CONTRACT, GAME_MECHANIC_LIST, GAME_MECHANICS,
  auditGameDesign, compileGameDesign, normalizeGameDesignInput, validateGameDesign,
} from '../lib/game-design.js';

const root = path.resolve(import.meta.dirname, '..');
const designs = ['matrix-row-ops', 'newton-laws', 'chemical-reaction', 'history-causality', 'english-grammar', 'programming-btree'];
const design = (name) => JSON.parse(fs.readFileSync(path.join(root, 'data/learning-design-tests', name, 'design.json'), 'utf8'));

function task(objective, mechanicId, mode, actions, roles, rewardType) {
  return {
    mechanicId,
    mode,
    description: `在这个任务中，学生需要围绕目标完成${mechanicId}操作，并提交可以复核的证据。`,
    requiredActions: actions,
    expectedResult: '提交包含关键步骤、判断依据和结果的证据记录。',
    successFeedback: '证据通过检查，任务完成。',
    failureFeedback: '对照关键概念，定位失败步骤后重试。',
    objectRoles: roles,
    rewardType,
    misconceptionIds: objective.misconceptionIds?.slice(0, 1) || [],
  };
}

function richDraft(matrixDesign) {
  const [a, b, c] = matrixDesign.learningObjectives;
  return {
    gameSetting: {
      gameTitle: '矩阵行变换控制台',
      narrative: '你进入一个由矩阵、行操作和增广矩阵组成的控制台，需要通过观察、操作、排序和诊断来恢复一个被扰乱的消元流程，并提交每一步的可逆性证据。',
      theme: '矩阵与证据',
      worldContext: '矩阵板、行操作工具、初等矩阵卡和秩比较记录组成的语义工作台，不包含坐标或模型。',
    },
    missions: [{
      title: '恢复消元流程',
      description: '先辨认合法行操作，再规划消元路线，最后诊断含参数方程组的解结构。',
      objectiveIds: [a.objectiveId, b.objectiveId, c.objectiveId],
      completionCondition: '完成全部任务并提交每一步的证据。',
    }],
    levels: [
      { objectiveIds: [a.objectiveId], knowledgePointIds: a.knowledgePointIds, difficulty: 3, tasks: [
        task(a, 'inspection', 'exploration', ['inspect', 'select'], ['target', 'evidence'], 'insight'),
        task(a, 'construction', 'simulation', ['construct', 'submit'], ['tool', 'target', 'obstacle'], 'evidence'),
      ] },
      { objectiveIds: [b.objectiveId], knowledgePointIds: b.knowledgePointIds, difficulty: 4, tasks: [
        task(b, 'simulation', 'simulation', ['set-parameter', 'run', 'predict'], ['tool', 'target', 'measurement'], 'evidence'),
        task(b, 'sequencing', 'exploration', ['order', 'compare'], ['target', 'target', 'target'], 'unlock'),
      ] },
      { objectiveIds: [c.objectiveId], knowledgePointIds: c.knowledgePointIds, difficulty: 4, tasks: [
        task(c, 'diagnosis', 'challenge', ['diagnose', 'select'], ['target', 'tool', 'evidence'], 'repair'),
        task(c, 'challenge', 'challenge', ['submit', 'explain'], ['target', 'evidence'], 'mastery'),
      ] },
    ],
    rationale: '先辨认操作合法性，再在模拟中观察行变换，最后用诊断和综合挑战检验解结构判断。',
  };
}

test('12 种机制都有可读定义和校验器状态', () => {
  assert.equal(GAME_MECHANIC_LIST.length, 12);
  for (const mechanic of GAME_MECHANIC_LIST) {
    assert.ok(GAME_MECHANICS[mechanic.id]);
    assert.ok(mechanic.modes.length >= 1);
    assert.ok(mechanic.actions.length >= 2, `${mechanic.id} 至少需要两个动作`);
    assert.ok(['available', 'planned', 'missing'].includes(mechanic.validatorStatus));
  }
});

test('normalizeGameDesignInput 拒绝缺失或伪造的 LearningDesign', () => {
  assert.throws(() => normalizeGameDesignInput({}), /LearningDesign/);
  assert.throws(() => normalizeGameDesignInput({ design: { contract: 'learning-design', designId: 'ld-000000000000' } }), /合法/);
  const matrix = design('matrix-row-ops');
  const normalized = normalizeGameDesignInput({ design: matrix, modeHints: ['exploration', 'bad'] });
  assert.equal(normalized.design.designId, matrix.designId);
  assert.deepEqual(normalized.modeHints, ['exploration']);
});

test('编译 rich draft：目标、知识点、交互、对象、奖励完整', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  assert.equal(spec.gameDesignVersion, GAME_DESIGN_VERSION);
  assert.equal(spec.contract, GAME_DESIGN_CONTRACT);
  assert.match(spec.gameDesignId, /^gd-[a-f0-9]{12}$/);
  assert.equal(spec.gameTasks.length, 6);
  assert.equal(spec.levels.length, 3);
  for (const objective of matrix.learningObjectives) {
    assert.ok(spec.levels.some((level) => level.objectiveIds.includes(objective.objectiveId)));
    assert.ok(spec.gameTasks.some((task) => task.objectiveId === objective.objectiveId));
  }
  for (const task of spec.gameTasks) {
    for (const key of ['interactionType', 'inputSchema', 'action', 'validationRef', 'stateTransition', 'feedbackRef']) {
      assert.ok(task.interaction[key], `${task.taskId} 缺少 ${key}`);
    }
    assert.ok(task.requiredActions.length >= 2);
    assert.ok(task.execution.status === 'playable' || task.execution.status === 'planned');
    assert.ok(!('objectRoles' in task));
    assert.ok(!('rewardType' in task));
  }
  for (const object of spec.gameObjects) {
    for (const key of ['x', 'y', 'z', 'position', 'rotation', 'scale', 'modelUrl']) {
      assert.ok(!(key in object), `${object.objectId} 不应有坐标/模型字段`);
    }
  }
  assert.equal(spec.sceneInterface.objects.length, spec.gameObjects.length);
  assert.equal(spec.interactionInterface.tasks.length, spec.gameTasks.length);
});

test('富草稿审计无阻断错误，模式与机制有差异', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  const quality = auditGameDesign(spec, matrix);
  assert.equal(quality.errors.length, 0, JSON.stringify(quality.errors));
  assert.ok(quality.stats.taskTypes.length >= 4);
  assert.ok(quality.stats.modes.includes('exploration'));
  assert.ok(quality.stats.modes.includes('simulation'));
  assert.ok(quality.stats.modes.includes('challenge'));
});

test('validateGameDesign 同时检查 Schema 与教学引用', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  spec.quality = auditGameDesign(spec, matrix);
  const result = validateGameDesign(spec, { design: matrix });
  assert.equal(result.ok, true);
  assert.notEqual(result.status, 'fail');
});

test('审计拒绝把 planned 校验器冒充 playable', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  spec.gameTasks[0].execution.status = 'playable';
  const quality = auditGameDesign(spec, matrix);
  assert.ok(quality.errors.some((item) => item.code === 'execution-status-mismatch' || item.code === 'fake-playable'));
});

test('审计拒绝场景对象携带坐标或模型', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  spec.gameObjects[0].x = 1.5;
  const quality = auditGameDesign(spec, matrix);
  assert.ok(quality.errors.some((item) => item.code === 'object-coordinate'));
});

test('审计拒绝未覆盖目标与未知知识点', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  spec.levels[0].objectiveIds.push('goal.99');
  spec.gameTasks[0].relatedKnowledgePoints.push('kp.unknown');
  const quality = auditGameDesign(spec, matrix);
  assert.ok(quality.errors.some((item) => item.code === 'unknown-objective'));
  assert.ok(quality.errors.some((item) => item.code === 'task-unknown-knowledge' || item.code === 'task-knowledge-outside-objective'));
});

test('后置关卡的概念表征使用本关解锁条件', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  const laterPoint = matrix.learningObjectives[1].knowledgePointIds[0];
  const representation = spec.gameObjects.find((object) => object.relatedConceptId === laterPoint && object.semanticRole === 'representation');
  assert.ok(representation);
  assert.equal(representation.unlockCondition, spec.levels[1].unlockCondition);
});

test('奖励必须绑定任务证据，不能只是分数', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign(richDraft(matrix), matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  for (const reward of spec.rewards) {
    assert.ok(spec.gameTasks.some((task) => task.taskId === reward.rewardCondition.taskId));
    assert.equal(reward.relatedTaskId, reward.rewardCondition.taskId);
    assert.ok(!/^\d+$/.test(reward.rewardValue));
  }
  spec.rewards[0].rewardValue = '10';
  const quality = auditGameDesign(spec, matrix);
  assert.ok(quality.errors.some((item) => item.code === 'reward-value'));
});

test('五学科 + 编程的既有 LearningDesign 均可确定性编译', () => {
  for (const name of designs) {
    const source = design(name);
    const spec = compileGameDesign({}, source, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
    const quality = auditGameDesign(spec, source);
    assert.equal(quality.errors.length, 0, `${name}: ${JSON.stringify(quality.errors)}`);
    assert.ok(quality.stats.tasks >= source.learningObjectives.length);
    assert.equal(spec.sceneInterface.objects.length, spec.gameObjects.length);
    assert.equal(spec.interactionInterface.tasks.length, spec.gameTasks.length);
  }
});

test('不同目标层级会选到不同兜底机制，而不是统一 challenge', () => {
  const matrix = design('matrix-row-ops');
  const spec = compileGameDesign({}, matrix, null, { generationMode: 'manual', model: 'unit', attempts: 1 });
  assert.ok(spec.gameTasks.some((task) => task.taskType === 'sequencing'));
  assert.ok(spec.gameTasks.some((task) => task.taskType === 'matching' || task.taskType === 'classification'));
  assert.ok(!spec.gameTasks.every((task) => task.taskType === 'challenge'));
});
