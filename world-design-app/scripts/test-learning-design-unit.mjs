import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  buildLearningDesign,
  normalizeDesignInput,
  validateLearningDesign,
} from '../lib/learning-design.js';
import { validateLearningPlan } from '../lib/planning.js';

const input = {
  course: '矩阵的初等行变换',
  audience: 'undergraduate',
  duration: 45,
  language: 'zh-CN',
  learningGoals: [],
};

function makePlan() {
  const rubric = (meets, approaching, support) => [
    { level: 'meets', descriptor: meets },
    { level: 'approaching', descriptor: approaching },
    { level: 'needs-support', descriptor: support },
  ];
  const point = (id, title, prerequisites, extra = {}) => ({
    id,
    title,
    type: 'procedure',
    difficulty: 3,
    why: `${title}是矩阵行变换学习链中的关键一步，它把定义与后续计算连接起来。`,
    prerequisites,
    evidence: `学生提交${title}的操作记录，标出每一步依据。`,
    keyConcepts: ['初等行变换', '行阶梯形'],
    formulas: [],
    rules: ['只能使用交换、非零倍乘、倍加三类行变换。'],
    relationships: [],
    sourceRefs: [],
    content: {
      explanation: `${title}需要先确认当前主元，再用合法行变换消去同列下方元素，并保持行空间不变。`,
      coreClaim: '初等行变换不改变矩阵的行空间。',
      workedExample: '取矩阵[[1,2],[2,4]]，第二行减去第一行的2倍，得到[[1,2],[0,0]]，主元只有一个。',
      boundaryCase: '若用某行乘0来消元，会改变行空间，这不是合法的初等行变换。',
    },
    ...extra,
  });

  return {
    planVersion: 2,
    title: '矩阵初等行变换：从操作到行阶梯形',
    subject: '数学',
    subjectArea: 'mathematics',
    bigIdea: '初等行变换保持行空间不变，因此可以用它把矩阵化为行阶梯形并读出主元。',
    essentialQuestions: ['为什么行变换不改变矩阵的行空间？', '怎样判断一个矩阵已经化为行阶梯形？'],
    primaryMethodId: 'method.workshop-style',
    methodRationale: '先建立不变量，再在具体矩阵上执行行变换，最后用主元检查结果。',
    difficulty: 3,
    learningScope: {
      includes: ['三类初等行变换', '行阶梯形的判定', '主元与秩的关系'],
      excludes: ['行列式展开', '特征值与特征向量'],
    },
    prerequisiteGaps: [],
    knowledgePoints: [
      point('kp.row-ops', '三类初等行变换', []),
      point('kp.echelon-form', '行阶梯形的判定', ['kp.row-ops'], {
        relationships: [{ targetId: 'kp.row-ops', type: 'part-of', description: '行阶梯形由一系列初等行变换得到。' }],
        formulas: [{ expression: 'R_i <- R_i + k R_j', meaning: '把第 j 行的 k 倍加到第 i 行', conditions: 'i 不等于 j，k 为任意数' }],
      }),
      point('kp.pivot', '主元与主元列', ['kp.echelon-form'], {
        relationships: [{ targetId: 'kp.echelon-form', type: 'part-of', description: '主元是行阶梯形每一非零行的首非零元。' }],
      }),
      point('kp.rank-row-ops', '行变换与秩不变', ['kp.pivot'], {
        relationships: [{ targetId: 'kp.pivot', type: 'cause-effect', description: '主元个数等于秩，行变换不改变主元个数。' }],
      }),
    ],
    goals: [
      {
        id: 'goal.1',
        objective: '给定一个3×3数值矩阵，学生能选择并执行合法初等行变换，把它化为行阶梯形，并标注每一步使用的变换类型。',
        methodId: 'method.workshop-style',
        knowledgePointIds: ['kp.row-ops', 'kp.echelon-form'],
        learnerAction: '先观察首列是否存在非零元，再选择行交换或倍加，逐步消去同列下方元素，最后检查非零行首元是否逐行右移。',
        evidence: '提交一张行变换记录单，写出每一步变换类型、作用行和变换后的矩阵。',
        transfer: '换一个首列为零的3×3矩阵，仍要求化为行阶梯形并记录变换类型。',
        format: 'sequence',
        cognitiveLevel: 'apply',
        difficulty: 3,
        prerequisites: [],
        assessmentType: 'performance-task',
        misconceptions: [
          {
            id: 'goal.1.m1',
            statement: '行交换会改变矩阵的秩。',
            symptom: '遇到首列为零时拒绝交换，或交换后把秩改小。',
            probe: '交换两行后，两行张成的空间是否改变？',
            remediation: '用两组张成空间相同的行向量做对照，说明交换只改变排列。',
            cause: '把矩阵的行顺序当成行空间本身，忽略了行空间只由向量集合决定。',
            knowledgePointId: 'kp.row-ops',
          },
          {
            id: 'goal.1.m2',
            statement: '某一行乘0也是合法的初等行变换。',
            symptom: '用0倍乘把一行变成零行来消元。',
            probe: '行乘0后，行空间还是原来的空间吗？',
            remediation: '列出三类合法变换，并用单位矩阵乘0的反例说明行空间改变。',
            cause: '把“倍乘”误解为任意常数，没有注意倍乘因子必须非零。',
            knowledgePointId: 'kp.row-ops',
          },
        ],
        worldAffordance: {
          manipulable: '选择一行并执行交换、非零倍乘或倍加。',
          observable: '矩阵实时变化，非法倍乘0被拒绝。',
          invariant: '合法行变换下行空间不变。',
          primitive: 'step-through',
          grammar: 'workshop',
        },
        evidenceRubric: rubric(
          '独立把3×3矩阵化为行阶梯形，所有行变换合法且记录完整。',
          '行变换合法，但漏记一步或未检查非零行首元位置。',
          '需要提示“先找首列非零元”才能开始。',
        ),
        hintLadder: ['先看第一列有没有非零元。', '选定主元后，用它消去同列下方元素。'],
        failureModes: [
          { symptom: '用0倍乘消元。', misconceptionId: 'goal.1.m2', nextMove: '退回三类合法变换清单，改用倍加。' },
        ],
      },
      {
        id: 'goal.2',
        objective: '给定一个已化为行阶梯形的矩阵，学生能圈出全部主元，数出主元个数并报告矩阵的秩，说明主元个数与秩一致的理由。',
        methodId: 'method.workshop-style',
        knowledgePointIds: ['kp.pivot', 'kp.rank-row-ops'],
        learnerAction: '先逐行找到首个非零元并圈出，再统计主元个数，最后用“主元个数等于秩”的规则核对报告值。',
        evidence: '提交主元圈选图和秩的报告，附一句说明主元个数与秩的关系。',
        transfer: '换一个含零行的4×3矩阵，仍要求圈主元、数个数并报告秩。',
        format: 'sequence',
        cognitiveLevel: 'analyze',
        difficulty: 3,
        prerequisites: ['goal.1'],
        assessmentType: 'performance-task',
        misconceptions: [
          {
            id: 'goal.2.m1',
            statement: '秩就是矩阵的非零行数，不需要看主元。',
            symptom: '直接数非零行，把[[1,1],[1,1]]的秩报成2。',
            probe: '非零行的首非零元是否已经逐行右移？',
            remediation: '并排展示原矩阵与行阶梯形，先消成零行再数主元。',
            cause: '把“非零行”与“行阶梯形中的非零行”混为一谈，忽略了消元前一行可能被另一行表示。',
            knowledgePointId: 'kp.pivot',
          },
          {
            id: 'goal.2.m2',
            statement: '主元列号就是原矩阵的列号，所以主元列向量可以直接当极大无关组。',
            symptom: '行变换后直接拿变换后的列向量组合作答。',
            probe: '行变换后，列向量本身有没有改变？',
            remediation: '用同一矩阵在行变换前后的列向量对照，说明要回到原矩阵取对应列。',
            cause: '把“主元列位置不变”误当成“列向量不变”，混淆了位置与向量本身。',
            knowledgePointId: 'kp.rank-row-ops',
          },
        ],
        worldAffordance: {
          manipulable: '点击矩阵元素标记主元，并输入秩。',
          observable: '主元高亮，计数器和秩报告同步更新。',
          invariant: '主元个数等于秩。',
          primitive: 'annotate',
          grammar: 'workshop',
        },
        evidenceRubric: rubric(
          '主元全部圈对，主元个数与所报秩一致，并能说明理由。',
          '主元基本正确，但漏圈一个或理由只复述规则。',
          '需要提示“首个非零元”才能找到主元。',
        ),
        hintLadder: ['从第一行开始，找每行第一个非零元。', '数一数圈出的主元总数，再和报告的秩对照。'],
        failureModes: [
          { symptom: '直接数非零行报秩。', misconceptionId: 'goal.2.m1', nextMove: '要求先化行阶梯形，再数主元。' },
        ],
      },
    ],
    lessonFlow: [
      {
        id: 'beat.1', phase: 'launch', minutes: 10, title: '不变量引入',
        teacherMove: '展示两个行向量成比例的矩阵，提问行空间是否改变。',
        studentMove: '写出两个矩阵的行向量关系，猜测行变换的作用。',
        artifact: '行空间猜测卡', checkpoint: '能说出行变换可能保持行空间。', goalIds: ['goal.1'],
      },
      {
        id: 'beat.2', phase: 'practice', minutes: 20, title: '行变换操作',
        teacherMove: '示范一次倍加，并强调三类合法变换。',
        studentMove: '在3×3矩阵上执行行变换并记录每一步。',
        artifact: '行变换记录单', checkpoint: '所有变换合法且矩阵接近行阶梯形。', goalIds: ['goal.1'],
      },
      {
        id: 'beat.3', phase: 'feedback', minutes: 5, title: '主元核对',
        teacherMove: '抽取两份记录单，对比主元位置。',
        studentMove: '圈出主元并统计个数。',
        artifact: '主元圈选图', checkpoint: '主元逐行右移。', goalIds: ['goal.2'],
      },
      {
        id: 'beat.4', phase: 'transfer', minutes: 10, title: '秩报告',
        teacherMove: '给出含零行的新矩阵。',
        studentMove: '独立圈主元、报秩并说明理由。',
        artifact: '秩报告', checkpoint: '主元个数与秩一致。', goalIds: ['goal.2'],
      },
    ],
    timeBudget: { intro: 10, practice: 20, feedback: 5, transfer: 10 },
    warnings: [],
  };
}

function codes(result) {
  return result.errors.map((item) => item.code);
}

function warningCodes(result) {
  return result.warnings.map((item) => item.code);
}

test('fixture plan is a valid Learning Plan V2', () => {
  const errors = validateLearningPlan.bind(null, makePlan(), input);
  assert.doesNotThrow(errors);
});

test('buildLearningDesign compiles a native design that passes audit', () => {
  const plan = makePlan();
  const design = buildLearningDesign(plan, input);
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(design.provenance.projection, 'native');
  assert.deepEqual(design.knowledgeStructure.map((item) => item.knowledgePointId), plan.knowledgePoints.map((item) => item.id));
  assert.deepEqual(design.learningObjectives.map((item) => item.objectiveId), plan.goals.map((item) => item.id));
  assert.deepEqual(design.assessmentDesign.map((item) => item.assessmentId), plan.goals.map((item) => `ab.${item.id}`));
  assert.equal(result.stats.graphComponents, 1);
  assert.equal(result.stats.duplicatePairs, 0);
});

test('legacy Learning Plan V2 projects without regenerating ids', () => {
  const data = JSON.parse(fs.readFileSync(new URL('../data/plan-rank-case-review.json', import.meta.url), 'utf8'));
  const design = buildLearningDesign(data.plan, data.input, { model: 'test-projection' });
  const result = validateLearningDesign(design, { plan: data.plan, input: data.input });
  assert.equal(result.ok, true, JSON.stringify(result.errors));
  assert.equal(design.provenance.projection, 'partial');
  assert.deepEqual(design.knowledgeStructure.map((item) => item.knowledgePointId), data.plan.knowledgePoints.map((item) => item.id));
  assert.deepEqual(design.learningObjectives.map((item) => item.objectiveId), data.plan.goals.map((item) => item.id));
});

test('prerequisite cycle is rejected', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.knowledgeStructure[0].prerequisites = ['kp.rank-row-ops'];
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('prerequisite-cycle'), JSON.stringify(result.errors));
});

test('duplicate knowledge points are rejected', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.knowledgeStructure[1].title = design.knowledgeStructure[0].title;
  design.knowledgeStructure[1].explanation = design.knowledgeStructure[0].explanation;
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('duplicate-knowledge-point'), JSON.stringify(result.errors));
});

test('vague objective is rejected', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.learningObjectives[0].description = '理解矩阵行变换的含义。';
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('objective-vague-verb'), JSON.stringify(result.errors));
});

test('fabricated source quote is rejected when material is provided', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  const sourceInput = { ...input, sourceText: '初等行变换包括交换两行、把某一行乘以非零数、把一行的倍数加到另一行。这些变换保持矩阵的行空间不变。' };
  design.knowledgeStructure[0].sourceRefs = ['材料中完全没有出现的一句话'];
  const result = validateLearningDesign(design, { plan, input: sourceInput });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('source-ref-not-found'), JSON.stringify(result.errors));
});

test('source refs are rejected in topic-only mode', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.knowledgeStructure[0].sourceRefs = ['无材料时的伪造引用'];
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('source-refs-without-source'), JSON.stringify(result.errors));
});

test('history design with formulas is warned, not silently accepted', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.basicInformation.subject = '历史学';
  design.basicInformation.subjectArea = 'humanities-history';
  const result = validateLearningDesign(design, { plan, input });
  assert.ok(warningCodes(result).includes('formula-subject-mismatch'), JSON.stringify(result.warnings));
});

test('disconnected knowledge graph is rejected', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.knowledgeStructure[3].prerequisites = [];
  design.knowledgeStructure[3].relationships = [];
  design.teachingContent.connections = design.teachingContent.connections.filter((item) =>
    !item.fromKnowledgePointId.includes('kp.rank-row-ops') && !item.toKnowledgePointId.includes('kp.rank-row-ops'));
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.ok(codes(result).includes('knowledge-disconnected'), JSON.stringify(result.errors));
});

test('assessment without criteria fails schema validation', () => {
  const plan = makePlan();
  const design = structuredClone(buildLearningDesign(plan, input));
  design.assessmentDesign[0].evaluationCriteria = [];
  const result = validateLearningDesign(design, { plan, input });
  assert.equal(result.ok, false);
  assert.equal(result.errors[0].code, 'schema');
});

test('normalizeDesignInput validates and clamps input', () => {
  assert.throws(() => normalizeDesignInput({ topic: '' }), /2–500/);
  const normalized = normalizeDesignInput({ topic: '牛顿运动定律', duration: 5, audience: 'unknown' });
  assert.equal(normalized.duration, 15);
  assert.equal(normalized.audience, 'undergraduate');
});
