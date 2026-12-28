import { createHash } from 'node:crypto';
import { chatJSON } from './llm.js';
import { validateLearningDesign } from './learning-design.js';
import { gameDesignPrompt } from './prompts.js';
import { ACTIVITY_ACTIONS, TEACHING_MODES, getValidator } from './activity-spec.js';
import { checkShape } from './planning.js';

/**
 * Game Design 合同层。
 *
 * 职责边界：
 * - LearningDesign 已冻结知识点、目标、误解和评估；本模块只决定“学生玩什么、做什么、交什么证据”。
 * - 游戏对象只定义语义职责和场景类别，不写坐标、尺寸、模型或 Three.js。
 * - 每个任务都带机器可读 interaction；执行状态由 Validator Registry 判定，不把 planned 冒充 playable。
 */

export const GAME_DESIGN_VERSION = '1.0';
export const GAME_DESIGN_CONTRACT = 'game-design';

export const GAME_TASK_TYPES = Object.freeze([
  'exploration',
  'inspection',
  'classification',
  'matching',
  'sequencing',
  'puzzle-solving',
  'experiment',
  'simulation',
  'decision-making',
  'construction',
  'diagnosis',
  'challenge',
]);

export const OBJECT_ROLES = Object.freeze([
  'target',
  'tool',
  'evidence',
  'obstacle',
  'representation',
  'character',
  'environment',
  'reward',
  'feedback',
  'measurement',
]);

export const ASSET_CATEGORIES = Object.freeze([
  'board',
  'document',
  'instrument',
  'specimen',
  'character',
  'terrain',
  'marker',
  'device',
  'structure',
  'token',
  'obstacle',
]);

export const OBJECT_STATES = Object.freeze([
  'hidden',
  'visible',
  'locked',
  'unlocked',
  'ready',
  'active',
  'completed',
  'damaged',
  'highlighted',
]);

export const REWARD_TYPES = Object.freeze([
  'unlock',
  'evidence',
  'insight',
  'repair',
  'mastery',
  'access',
]);

const MECHANIC_DEFS = {
  exploration: {
    label: '探索发现',
    fit: '先浏览空间或材料，找出可观察线索，再形成初步判断。',
    modes: ['exploration'],
    actions: ['observe', 'inspect', 'select'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'evidence'],
    defaultReward: 'insight',
    rule: 'visitedObjectIds 覆盖任务要求的最少对象；observation 必须引用一个可观察特征，并说明它如何支持或修正判断。',
  },
  inspection: {
    label: '观察辨认',
    fit: '对准一个对象或表征，辨认决定判断的关键特征。',
    modes: ['exploration'],
    actions: ['inspect', 'select', 'compare'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'evidence'],
    defaultReward: 'insight',
    rule: 'inspectedObjectIds 包含关键对象；findings 必须指出决定判断的特征，不能只复述对象名称。',
  },
  classification: {
    label: '分类辨析',
    fit: '按明确标准归类样本，并处理边界样本。',
    modes: ['exploration', 'challenge'],
    actions: ['classify', 'multi-select'],
    validatorId: 'classify.labels',
    objectRoles: ['target', 'target', 'evidence'],
    defaultReward: 'evidence',
    rule: '每个 item 的 label 符合判定标准；reason 必须引用一个关键概念；边界样本要说明为何不按表面特征归类。',
  },
  matching: {
    label: '配对连接',
    fit: '把表示、条件、证据或步骤与对应对象连接起来。',
    modes: ['exploration', 'simulation'],
    actions: ['compare', 'select'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'target', 'evidence'],
    defaultReward: 'evidence',
    rule: 'pairs 中每个 leftId/rightId 的对应关系成立；rationale 说明共同判定条件，不能只靠名称相似。',
  },
  sequencing: {
    label: '顺序编排',
    fit: '按依赖、时间或因果关系安排步骤、事件或工序。',
    modes: ['exploration', 'challenge'],
    actions: ['order', 'compare'],
    validatorId: 'route.order',
    objectRoles: ['target', 'target', 'target', 'evidence'],
    defaultReward: 'evidence',
    rule: 'orderedIds 满足依赖/时间顺序；rationale 指出首个关键依赖，并说明互换后会在哪里失败。',
  },
  'puzzle-solving': {
    label: '谜题求解',
    fit: '在约束下组合线索或规则，求出唯一或可辩护的解。',
    modes: ['challenge'],
    actions: ['select', 'submit'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'tool', 'evidence'],
    defaultReward: 'mastery',
    rule: 'solution 满足全部显式约束；rationale 说明排除其他候选的依据，不能只报答案。',
  },
  experiment: {
    label: '变量实验',
    fit: '提出假设、控制变量、改变输入并解释可观察结果。',
    modes: ['simulation'],
    actions: ['predict', 'set-parameter', 'run', 'submit'],
    validatorId: 'parameter.target-range',
    objectRoles: ['tool', 'target', 'measurement'],
    defaultReward: 'evidence',
    rule: 'hypothesis 可检验；controls 固定了干扰变量；measurements 与 conclusion 一致，并说明证据支持的边界。',
  },
  simulation: {
    label: '过程模拟',
    fit: '操作对象或参数，执行过程并观察状态变化。',
    modes: ['simulation'],
    actions: ['set-parameter', 'run', 'adjust', 'predict'],
    validatorId: 'parameter.target-range',
    objectRoles: ['tool', 'target', 'feedback'],
    defaultReward: 'evidence',
    rule: 'parameterValues 在允许范围内；prediction 与 observation 的差异被记录；结论必须解释哪个变量导致了变化。',
  },
  'decision-making': {
    label: '情境决策',
    fit: '在多个可辩护方案之间做选择，并用证据说明取舍。',
    modes: ['challenge'],
    actions: ['select', 'explain', 'submit'],
    validatorId: 'submit.payload',
    objectRoles: ['character', 'evidence', 'target'],
    defaultReward: 'access',
    rule: 'choiceId 与证据一致；rationale 说明取舍和被放弃方案的代价；不能只写“我觉得”。',
  },
  construction: {
    label: '约束搭建',
    fit: '在约束内组合部件、关系或论证结构，使系统满足功能。',
    modes: ['simulation', 'challenge'],
    actions: ['construct', 'submit'],
    validatorId: 'submit.payload',
    objectRoles: ['tool', 'target', 'obstacle'],
    defaultReward: 'mastery',
    rule: 'parts/connections 满足全部约束；tests 至少覆盖两个功能情形；说明一处失败尝试及修正依据。',
  },
  diagnosis: {
    label: '故障诊断',
    fit: '从症状提出假设，用最小检查定位原因并复测。',
    modes: ['simulation', 'challenge'],
    actions: ['diagnose', 'select', 'submit'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'tool', 'evidence'],
    defaultReward: 'repair',
    rule: 'hypothesisId 与 checks 能区分至少两个候选原因；fix 后 retest 通过；说明排除依据，不能靠试错堆叠。',
  },
  challenge: {
    label: '综合挑战',
    fit: '在没有逐步支架的情况下独立应用、推理或迁移。',
    modes: ['challenge'],
    actions: ['submit', 'explain'],
    validatorId: 'submit.payload',
    objectRoles: ['target', 'tool', 'evidence'],
    defaultReward: 'mastery',
    rule: 'answer 正确或可辩护；work 展示关键中间步骤；explanation 说明适用条件和一处容易失效的边界。',
  },
};

export const GAME_MECHANICS = Object.freeze(Object.fromEntries(
  Object.entries(MECHANIC_DEFS).map(([id, definition]) => {
    const validator = getValidator(definition.validatorId);
    return [id, Object.freeze({
      id,
      taskType: id,
      ...definition,
      validatorStatus: validator?.status || 'missing',
    })];
  }),
));

export const GAME_MECHANIC_LIST = Object.freeze(Object.values(GAME_MECHANICS));

const FALLBACK_MECHANIC = Object.freeze({
  exploration: 'inspection',
  inspection: 'exploration',
  classification: 'inspection',
  matching: 'classification',
  sequencing: 'inspection',
  'puzzle-solving': 'challenge',
  experiment: 'simulation',
  simulation: 'experiment',
  'decision-making': 'challenge',
  construction: 'challenge',
  diagnosis: 'challenge',
  challenge: 'decision-making',
});

const COGNITIVE_MECHANICS = Object.freeze({
  remember: new Set(['exploration', 'inspection', 'matching']),
  understand: new Set(['exploration', 'inspection', 'classification', 'matching']),
  apply: new Set(['simulation', 'experiment', 'sequencing', 'construction', 'challenge', 'diagnosis', 'puzzle-solving', 'decision-making']),
  analyze: new Set(['classification', 'matching', 'sequencing', 'construction', 'diagnosis', 'decision-making', 'challenge', 'puzzle-solving']),
  evaluate: new Set(['decision-making', 'challenge', 'diagnosis', 'construction', 'puzzle-solving']),
  create: new Set(['construction', 'challenge', 'decision-making', 'puzzle-solving']),
});

const ROLE_LABELS = Object.freeze({
  target: '目标对象',
  tool: '操作工具',
  evidence: '证据材料',
  obstacle: '干扰/障碍',
  representation: '概念表征',
  character: '角色',
  environment: '环境',
  reward: '奖励物',
  feedback: '反馈装置',
  measurement: '测量装置',
});

const ASSET_BY_ROLE = Object.freeze({
  target: 'specimen',
  tool: 'instrument',
  evidence: 'document',
  obstacle: 'obstacle',
  representation: 'board',
  character: 'character',
  environment: 'terrain',
  reward: 'token',
  feedback: 'marker',
  measurement: 'instrument',
});

const ASSET_BY_POINT_TYPE = Object.freeze({
  structure: 'structure',
  process: 'device',
  relation: 'board',
  parameter: 'instrument',
  procedure: 'device',
  memory: 'document',
  argument: 'document',
  affect: 'character',
  metacognition: 'marker',
});

const STATE_BY_ROLE = Object.freeze({
  target: 'ready',
  tool: 'ready',
  evidence: 'visible',
  obstacle: 'active',
  representation: 'visible',
  character: 'visible',
  environment: 'visible',
  reward: 'hidden',
  feedback: 'hidden',
  measurement: 'ready',
});

const REQUIRED_STATE_BY_ROLE = Object.freeze({
  target: 'visible',
  tool: 'unlocked',
  evidence: 'visible',
  obstacle: 'active',
  representation: 'visible',
  character: 'visible',
  environment: 'visible',
  reward: 'hidden',
  feedback: 'hidden',
  measurement: 'unlocked',
});

const INPUT_SCHEMAS = Object.freeze({
  exploration: {
    type: 'object',
    additionalProperties: false,
    required: ['visitedObjectIds', 'observation'],
    properties: {
      visitedObjectIds: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, minItems: 1, maxItems: 8 },
      observation: { type: 'string', minLength: 10, maxLength: 500 },
    },
  },
  inspection: {
    type: 'object',
    additionalProperties: false,
    required: ['inspectedObjectIds', 'findings'],
    properties: {
      inspectedObjectIds: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, minItems: 1, maxItems: 6 },
      findings: { type: 'string', minLength: 10, maxLength: 500 },
    },
  },
  classification: {
    type: 'object',
    additionalProperties: false,
    required: ['labels', 'summary'],
    properties: {
      labels: {
        type: 'array',
        minItems: 1,
        maxItems: 8,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['itemId', 'label', 'reason'],
          properties: {
            itemId: { type: 'string', minLength: 1, maxLength: 80 },
            label: { type: 'string', minLength: 1, maxLength: 80 },
            reason: { type: 'string', minLength: 8, maxLength: 300 },
          },
        },
      },
      summary: { type: 'string', minLength: 8, maxLength: 400 },
    },
  },
  matching: {
    type: 'object',
    additionalProperties: false,
    required: ['pairs', 'rationale'],
    properties: {
      pairs: {
        type: 'array',
        minItems: 1,
        maxItems: 8,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['leftId', 'rightId'],
          properties: {
            leftId: { type: 'string', minLength: 1, maxLength: 80 },
            rightId: { type: 'string', minLength: 1, maxLength: 80 },
          },
        },
      },
      rationale: { type: 'string', minLength: 10, maxLength: 400 },
    },
  },
  sequencing: {
    type: 'object',
    additionalProperties: false,
    required: ['orderedIds', 'rationale'],
    properties: {
      orderedIds: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, minItems: 2, maxItems: 8 },
      rationale: { type: 'string', minLength: 10, maxLength: 400 },
    },
  },
  'puzzle-solving': {
    type: 'object',
    additionalProperties: false,
    required: ['solution', 'rationale'],
    properties: {
      solution: { type: 'string', minLength: 1, maxLength: 500 },
      rationale: { type: 'string', minLength: 10, maxLength: 500 },
    },
  },
  experiment: {
    type: 'object',
    additionalProperties: false,
    required: ['hypothesis', 'controls', 'measurements', 'conclusion'],
    properties: {
      hypothesis: { type: 'string', minLength: 10, maxLength: 300 },
      controls: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 120 }, minItems: 1, maxItems: 6 },
      measurements: { type: 'string', minLength: 10, maxLength: 500 },
      conclusion: { type: 'string', minLength: 10, maxLength: 400 },
    },
  },
  simulation: {
    type: 'object',
    additionalProperties: false,
    required: ['parameterValues', 'prediction', 'observation'],
    properties: {
      parameterValues: { type: 'object', additionalProperties: true },
      prediction: { type: 'string', minLength: 8, maxLength: 300 },
      observation: { type: 'string', minLength: 8, maxLength: 400 },
    },
  },
  'decision-making': {
    type: 'object',
    additionalProperties: false,
    required: ['choiceId', 'evidenceIds', 'rationale'],
    properties: {
      choiceId: { type: 'string', minLength: 1, maxLength: 80 },
      evidenceIds: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, minItems: 1, maxItems: 6 },
      rationale: { type: 'string', minLength: 10, maxLength: 500 },
    },
  },
  construction: {
    type: 'object',
    additionalProperties: false,
    required: ['parts', 'connections', 'tests'],
    properties: {
      parts: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 80 }, minItems: 2, maxItems: 10 },
      connections: { type: 'array', items: { type: 'string', minLength: 1, maxLength: 120 }, minItems: 1, maxItems: 12 },
      tests: { type: 'array', items: { type: 'string', minLength: 8, maxLength: 300 }, minItems: 2, maxItems: 5 },
    },
  },
  diagnosis: {
    type: 'object',
    additionalProperties: false,
    required: ['hypothesisId', 'checks', 'fix', 'retest'],
    properties: {
      hypothesisId: { type: 'string', minLength: 1, maxLength: 80 },
      checks: { type: 'array', items: { type: 'string', minLength: 8, maxLength: 300 }, minItems: 1, maxItems: 5 },
      fix: { type: 'string', minLength: 8, maxLength: 300 },
      retest: { type: 'string', minLength: 8, maxLength: 300 },
    },
  },
  challenge: {
    type: 'object',
    additionalProperties: false,
    required: ['answer', 'work', 'explanation'],
    properties: {
      answer: { type: 'string', minLength: 1, maxLength: 500 },
      work: { type: 'string', minLength: 10, maxLength: 800 },
      explanation: { type: 'string', minLength: 10, maxLength: 500 },
    },
  },
});

const text = (min = 0, max = 1000) => ({ type: 'string', minLength: min, maxLength: max });
const integer = (min, max) => ({ type: 'integer', minimum: min, maximum: max });
const list = (items, min = 0, max = 30) => ({ type: 'array', items, minItems: min, maxItems: max });
const shape = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const idText = (pattern, max = 120) => ({ type: 'string', pattern, maxLength: max });
const idList = (pattern, min = 0, max = 12) => list(idText(pattern), min, max);

const interactionSchema = shape({
  interactionType: { type: 'string', enum: [...GAME_TASK_TYPES] },
  inputSchema: { type: 'object' },
  action: { type: 'string', enum: [...ACTIVITY_ACTIONS] },
  actions: list({ type: 'string', enum: [...ACTIVITY_ACTIONS] }, 1, 8),
  submitAction: { type: 'string', enum: [...ACTIVITY_ACTIONS] },
  validationRef: text(1, 120),
  stateTransition: shape({
    initial: text(1, 40),
    onSuccess: text(1, 40),
    onFailure: text(1, 40),
  }),
  feedbackRef: text(1, 120),
  evidenceFields: list(text(1, 80), 1, 8),
});

const validationRuleSchema = shape({
  validatorId: text(1, 120),
  rule: text(10, 600),
  evidenceFields: list(text(1, 80), 1, 8),
});

const executionSchema = shape({
  status: { type: 'string', enum: ['playable', 'planned', 'unsupported'] },
  validator: shape({
    id: text(1, 120),
    status: text(1, 40),
    owner: text(1, 160),
    entry: text(1, 240),
  }),
  note: text(0, 300),
});

const taskSchema = shape({
  taskId: idText('^task\\.[0-9]+$'),
  levelId: idText('^level\\.[0-9]+$'),
  missionId: idText('^mission\\.[0-9]+$'),
  sequence: integer(1, 99),
  taskType: { type: 'string', enum: [...GAME_TASK_TYPES] },
  mode: { type: 'string', enum: [...TEACHING_MODES] },
  description: text(10, 500),
  relatedKnowledgePoints: idList('^kp\\.[a-z0-9][a-z0-9.-]*$', 1, 3),
  objectiveId: idText('^goal\\.[0-9]+$'),
  misconceptionIds: idList('^goal\\.[0-9]+\\.m[0-9]+$', 0, 3),
  assessmentId: idText('^ab\\.goal\\.[0-9]+$'),
  requiredActions: list({ type: 'string', enum: [...ACTIVITY_ACTIONS] }, 2, 8),
  expectedResult: text(8, 500),
  validationRule: validationRuleSchema,
  successFeedback: text(6, 300),
  failureFeedback: text(6, 300),
  interaction: interactionSchema,
  execution: executionSchema,
});

const levelSchema = shape({
  levelId: idText('^level\\.[0-9]+$'),
  missionId: idText('^mission\\.[0-9]+$'),
  sequence: integer(1, 99),
  title: text(2, 80),
  relatedKnowledgePoints: idList('^kp\\.[a-z0-9][a-z0-9.-]*$', 1, 4),
  objectiveIds: idList('^goal\\.[0-9]+$', 1, 2),
  difficulty: integer(1, 5),
  unlockCondition: text(1, 200),
  unlockRule: shape({
    type: { type: 'string', enum: ['start', 'level-complete', 'task-complete', 'assessment-pass'] },
    refs: list(text(1, 80), 0, 6),
  }),
  taskIds: idList('^task\\.[0-9]+$', 1, 6),
});

const missionSchema = shape({
  missionId: idText('^mission\\.[0-9]+$'),
  title: text(2, 80),
  description: text(10, 500),
  relatedObjectives: idList('^goal\\.[0-9]+$', 1, 4),
  completionCondition: text(6, 300),
  completionRule: shape({
    type: { type: 'string', enum: ['all-tasks', 'required-tasks', 'assessment'] },
    taskIds: idList('^task\\.[0-9]+$', 1, 12),
    minTasks: integer(1, 12),
  }),
  levelIds: idList('^level\\.[0-9]+$', 1, 8),
  taskIds: idList('^task\\.[0-9]+$', 1, 12),
});

const gameObjectSchema = shape({
  objectId: idText('^obj\\.[a-z0-9][a-z0-9.-]*$'),
  label: text(1, 80),
  semanticRole: { type: 'string', enum: [...OBJECT_ROLES] },
  relatedConceptId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
  objectiveId: idText('^goal\\.[0-9]+$'),
  interactionId: idText('^task\\.[0-9]+$'),
  initialState: { type: 'string', enum: [...OBJECT_STATES] },
  availableActions: list({ type: 'string', enum: [...ACTIVITY_ACTIONS] }, 1, 8),
  assetCategory: { type: 'string', enum: [...ASSET_CATEGORIES] },
  requiredState: { type: 'string', enum: [...OBJECT_STATES] },
  unlockCondition: text(1, 200),
});

const rewardSchema = shape({
  rewardId: idText('^reward\\.[0-9]+$'),
  rewardType: { type: 'string', enum: [...REWARD_TYPES] },
  rewardCondition: shape({
    type: { type: 'string', enum: ['task-complete', 'evidence-submitted', 'misconception-repaired'] },
    taskId: idText('^task\\.[0-9]+$'),
    evidenceFields: list(text(1, 80), 1, 8),
  }),
  rewardValue: text(1, 200),
  relatedTaskId: idText('^task\\.[0-9]+$'),
  objectiveId: idText('^goal\\.[0-9]+$'),
});

const sceneObjectSchema = shape({
  objectId: idText('^obj\\.[a-z0-9][a-z0-9.-]*$'),
  conceptId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
  objectiveId: idText('^goal\\.[0-9]+$'),
  interactionId: idText('^task\\.[0-9]+$'),
  semanticRole: { type: 'string', enum: [...OBJECT_ROLES] },
  assetCategory: { type: 'string', enum: [...ASSET_CATEGORIES] },
  requiredState: { type: 'string', enum: [...OBJECT_STATES] },
  unlockCondition: text(1, 200),
});

const interfaceTaskSchema = shape({
  taskId: idText('^task\\.[0-9]+$'),
  interactionType: { type: 'string', enum: [...GAME_TASK_TYPES] },
  inputSchema: { type: 'object' },
  action: { type: 'string', enum: [...ACTIVITY_ACTIONS] },
  validationRef: text(1, 120),
  stateTransition: shape({
    initial: text(1, 40),
    onSuccess: text(1, 40),
    onFailure: text(1, 40),
  }),
  feedbackRef: text(1, 120),
});

export const GAME_DESIGN_SCHEMA = shape({
  gameDesignVersion: { type: 'string', const: GAME_DESIGN_VERSION },
  contract: { type: 'string', const: GAME_DESIGN_CONTRACT },
  gameDesignId: idText('^gd-[a-f0-9]{12}$'),
  learningDesignRef: shape({
    designId: idText('^ld-[a-f0-9]{12}$'),
    designVersion: text(1, 20),
    contract: { type: 'string', const: 'learning-design' },
    planVersion: integer(1, 2),
    planProvided: { type: 'boolean' },
  }),
  basicInformation: shape({
    subject: text(1, 60),
    subjectArea: text(1, 40),
    topic: text(1, 500),
    targetAudience: text(1, 60),
    audienceCode: text(1, 40),
    difficulty: integer(1, 5),
    estimatedDuration: integer(5, 600),
    language: { type: 'string', enum: ['zh-CN', 'en-US'] },
  }),
  gameSetting: shape({
    gameTitle: text(2, 80),
    narrative: text(20, 1200),
    theme: text(2, 60),
    worldContext: text(10, 600),
  }),
  missions: list(missionSchema, 1, 3),
  levels: list(levelSchema, 1, 6),
  gameTasks: list(taskSchema, 1, 12),
  gameObjects: list(gameObjectSchema, 1, 60),
  rewards: list(rewardSchema, 1, 12),
  mechanicPlan: list(shape({
    objectiveId: idText('^goal\\.[0-9]+$'),
    modes: list({ type: 'string', enum: [...TEACHING_MODES] }, 1, 3),
    mechanicIds: list({ type: 'string', enum: [...GAME_TASK_TYPES] }, 1, 6),
    rationale: text(10, 400),
  }), 1, 6),
  sceneInterface: shape({
    objects: list(sceneObjectSchema, 0, 60),
  }),
  interactionInterface: shape({
    tasks: list(interfaceTaskSchema, 1, 12),
  }),
  quality: shape({
    ok: { type: 'boolean' },
    status: { type: 'string', enum: ['pass', 'review', 'fail'] },
    errors: list(shape({ code: text(1, 80), message: text(1, 500), ref: text(0, 120) }), 0, 40),
    warnings: list(shape({ code: text(1, 80), message: text(1, 500), ref: text(0, 120) }), 0, 40),
    checks: list(shape({
      id: text(1, 80),
      status: { type: 'string', enum: ['pass', 'warn', 'fail'] },
      detail: text(0, 500),
    }), 0, 40),
    stats: { type: 'object' },
  }),
  provenance: shape({
    generatedAt: text(1, 40),
    model: text(1, 120),
    sourceDesignId: text(1, 40),
    planVersion: integer(1, 2),
    generationMode: { type: 'string', enum: ['llm', 'fallback', 'manual'] },
    attempts: integer(1, 5),
    usage: { type: 'object' },
  }),
  compatibility: shape({
    learningDesignVersion: text(1, 20),
    learningDesignContract: { type: 'string', const: 'learning-design' },
    planVersion: integer(1, 2),
    idSchemes: shape({
      mission: text(1, 40),
      level: text(1, 40),
      task: text(1, 40),
      object: text(1, 40),
      reward: text(1, 40),
    }),
  }),
});

export const GAME_DESIGN_DRAFT_SCHEMA = shape({
  gameSetting: shape({
    gameTitle: text(2, 80),
    narrative: text(20, 1200),
    theme: text(2, 60),
    worldContext: text(10, 600),
  }),
  missions: list(shape({
    title: text(2, 80),
    description: text(10, 500),
    objectiveIds: idList('^goal\\.[0-9]+$', 1, 4),
    completionCondition: text(6, 300),
  }), 1, 3),
  levels: list(shape({
    objectiveIds: idList('^goal\\.[0-9]+$', 1, 2),
    knowledgePointIds: idList('^kp\\.[a-z0-9][a-z0-9.-]*$', 1, 4),
    difficulty: integer(1, 5),
    tasks: list(shape({
      mechanicId: { type: 'string', enum: [...GAME_TASK_TYPES] },
      mode: { type: 'string', enum: [...TEACHING_MODES] },
      description: text(10, 500),
      requiredActions: list({ type: 'string', enum: [...ACTIVITY_ACTIONS] }, 2, 8),
      expectedResult: text(8, 500),
      successFeedback: text(6, 300),
      failureFeedback: text(6, 300),
      objectRoles: list({ type: 'string', enum: [...OBJECT_ROLES] }, 1, 5),
      rewardType: { type: 'string', enum: [...REWARD_TYPES] },
      misconceptionIds: idList('^goal\\.[0-9]+\\.m[0-9]+$', 0, 3),
    }), 1, 2),
  }), 1, 6),
  rationale: text(10, 500),
});

// ---------------------------------------------------------------------------
// 输入与通用小工具
// ---------------------------------------------------------------------------

function fail(message, code = 'invalid_game_design') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function cleanText(value, max = 500) {
  return String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
}

function unique(values) {
  return [...new Set(values)];
}

function stableHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}

function slug(value) {
  return String(value || '')
    .replace(/^kp\./, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'item';
}

function average(values) {
  const list = values.filter((value) => Number.isFinite(value));
  return list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 3;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function asArray(value, max = 20) {
  return Array.isArray(value) ? value.slice(0, max) : [];
}

export function normalizeGameDesignInput(body = {}) {
  const design = body.design || body.learningDesign;
  if (!design || typeof design !== 'object' || Array.isArray(design)) {
    fail('Game Design 需要一份已生成的 LearningDesign（design 或 learningDesign）', 'missing_learning_design');
  }
  if (design.contract !== 'learning-design' || !/^ld-[a-f0-9]{12}$/.test(design.designId || '')) {
    fail('传入的 design 不是合法的 LearningDesign 合同', 'invalid_learning_design');
  }
  if (!Array.isArray(design.learningObjectives) || !design.learningObjectives.length) {
    fail('传入的 design 不是合法的 LearningDesign：缺少 learningObjectives', 'invalid_learning_design');
  }
  if (!Array.isArray(design.knowledgeStructure) || !design.knowledgeStructure.length) {
    fail('传入的 design 不是合法的 LearningDesign：缺少 knowledgeStructure', 'invalid_learning_design');
  }
  const plan = body.plan && body.plan.planVersion === 2 ? body.plan : null;
  const language = body.language === 'en-US' || design.basicInformation?.language === 'en-US' ? 'en-US' : 'zh-CN';
  const modeHints = asArray(body.modeHints).filter((mode) => TEACHING_MODES.includes(mode)).slice(0, 3);
  const maxTasksPerLevel = Math.max(1, Math.min(2, Number(body.maxTasksPerLevel) || 2));
  return {
    design,
    plan,
    language,
    themeHint: cleanText(body.themeHint, 120),
    modeHints,
    maxTasksPerLevel,
  };
}

function designValidationInput(design) {
  return {
    course: design.basicInformation?.topic,
    audience: design.basicInformation?.audienceCode,
    duration: design.basicInformation?.estimatedDuration,
    language: design.basicInformation?.language || 'zh-CN',
  };
}

// ---------------------------------------------------------------------------
// 机制、校验器和交互合同
// ---------------------------------------------------------------------------

function mechanicFor(id) {
  return GAME_MECHANICS[id] || null;
}

function fallbackMechanicFor(objective, pointById) {
  const types = (objective.knowledgePointIds || []).map((id) => pointById.get(id)?.type).filter(Boolean);
  const level = objective.cognitiveLevel;
  if (level === 'remember' || level === 'understand') {
    const ordinal = Number.parseInt(String(objective.objectiveId || '').split('.').pop(), 10) || 1;
    const variants = types.includes('argument') || types.includes('memory')
      ? ['inspection', 'exploration', 'classification']
      : ['exploration', 'inspection', 'classification'];
    return variants[(ordinal - 1) % variants.length];
  }
  if (level === 'apply') {
    if (types.includes('procedure')) return 'sequencing';
    if (types.includes('process') || types.includes('parameter')) return 'simulation';
    return 'challenge';
  }
  if (level === 'analyze') {
    if (types.includes('relation')) return 'classification';
    if (types.includes('argument')) return 'diagnosis';
    return 'matching';
  }
  if (level === 'evaluate') return 'decision-making';
  return 'construction';
}

function validatorIdFor(mechanicId, objective, pointById) {
  if (mechanicId === 'sequencing') return 'route.order';
  if (mechanicId === 'classification') return 'classify.labels';
  const text = [
    objective?.description,
    objective?.expectedEvidence,
    ...(objective?.knowledgePointIds || []).map((id) => pointById.get(id)?.title || ''),
    ...(objective?.knowledgePointIds || []).flatMap((id) => (pointById.get(id)?.keyConcepts || [])),
  ].join(' ');
  if (mechanicId === 'simulation' || mechanicId === 'experiment') {
    if (/矩阵|行变换|row\s*echelon|matrix/i.test(text)) return 'matrix.row-echelon';
    return 'parameter.target-range';
  }
  if (mechanicId === 'decision-making' || mechanicId === 'challenge' || mechanicId === 'puzzle-solving') {
    if (/B\+|B树|分支|叶页|索引|查找树/i.test(text)) return 'branch.lookup';
    if (/CPU|寄存器|ALU|指令|写回/i.test(text)) return 'cpu.rounds';
  }
  return 'submit.payload';
}

function resolveValidator(mechanicId, objective, pointById) {
  let id = validatorIdFor(mechanicId, objective, pointById);
  let validator = getValidator(id);
  if (!validator) {
    id = 'submit.payload';
    validator = getValidator(id);
  }
  if (!validator) {
    return {
      id: 'unsupported',
      status: 'unsupported',
      owner: 'unassigned',
      entry: 'none',
    };
  }
  return {
    id,
    status: validator.status,
    owner: validator.owner,
    entry: validator.entry,
  };
}

function executionFor(validator) {
  const status = validator.status === 'available'
    ? 'playable'
    : validator.status === 'planned'
      ? 'planned'
      : 'unsupported';
  return {
    status,
    validator: {
      id: validator.id,
      status: validator.status,
      owner: validator.owner,
      entry: validator.entry,
    },
    note: status === 'playable'
      ? '运行时有已登记的校验器，可进入试玩。'
      : status === 'planned'
        ? '合同已定义，运行时尚无执行器；不得标记为可玩。'
        : '没有可用的校验器；不得生成可玩承诺。',
  };
}

function interactionFor(mechanic, validator, taskId, requiredActions) {
  const inputSchema = INPUT_SCHEMAS[mechanic.id] || INPUT_SCHEMAS.challenge;
  const evidenceFields = Object.keys(inputSchema.properties || {});
  return {
    interactionType: mechanic.id,
    inputSchema,
    action: mechanic.actions[0],
    actions: requiredActions,
    submitAction: 'submit',
    validationRef: validator.id,
    stateTransition: {
      initial: 'ready',
      onSuccess: 'completed',
      onFailure: 'retry',
    },
    feedbackRef: `feedback.${taskId}`,
    evidenceFields,
  };
}

function validationRuleFor(mechanic, validator, inputSchema) {
  return {
    validatorId: validator.id,
    rule: mechanic.rule,
    evidenceFields: Object.keys(inputSchema.properties || {}),
  };
}

// ---------------------------------------------------------------------------
// 编译
// ---------------------------------------------------------------------------

function fallbackSetting(design) {
  const topic = design.basicInformation?.topic || '学习主题';
  return {
    gameTitle: `${topic.slice(0, 36)}：证据任务`,
    narrative: `你进入一个围绕“${topic}”搭建的任务空间。这里不要求背下所有结论，而是要求你观察、操作并提交可核对的学习证据；每完成一个任务，场景会记录你真正做成的事情。`,
    theme: '概念与证据',
    worldContext: '一座由知识点表征、证据卡和可操作对象组成的语义工作空间；场景只负责摆放对象，不替学生给出答案。',
  };
}

function pickText(value, fallback, min, max) {
  const text = cleanText(value, max);
  return text.length >= min ? text : fallback;
}

function normalizeSetting(raw, design) {
  const fallback = fallbackSetting(design);
  const value = raw && typeof raw === 'object' ? raw : {};
  return {
    gameTitle: pickText(value.gameTitle || value.title, fallback.gameTitle, 2, 80),
    narrative: pickText(value.narrative, fallback.narrative, 20, 1200),
    theme: pickText(value.theme, fallback.theme, 2, 60),
    worldContext: pickText(value.worldContext || value.context, fallback.worldContext, 10, 600),
  };
}

function levelTitle(objective) {
  const first = String(objective.description || '')
    .split(/[。；;，,：:]/)
    .map((part) => part.trim())
    .find((part) => part.length >= 4);
  return (first || objective.objectiveId).slice(0, 60);
}

function normalizeRoleList(rawRoles, mechanic) {
  const roles = asArray(rawRoles, 5).filter((role) => OBJECT_ROLES.includes(role));
  return roles.length ? roles : [...mechanic.objectRoles];
}

function normalizeTaskDraft(raw, objective, design, pointById) {
  const value = raw && typeof raw === 'object' ? raw : {};
  let mechanic = mechanicFor(value.mechanicId || value.taskType || value.mechanic);
  if (!mechanic) mechanic = mechanicFor(fallbackMechanicFor(objective, pointById)) || GAME_MECHANICS.exploration;
  const objectiveOrdinal = Number.parseInt(String(objective.objectiveId || '').split('.').pop(), 10) || 1;
  const preferredModes = mechanic.modes;
  const mode = preferredModes.includes(value.mode)
    ? value.mode
    : preferredModes[(objectiveOrdinal - 1) % preferredModes.length] || preferredModes[0];
  let actions = unique(asArray(value.requiredActions, 8)
    .filter((action) => ACTIVITY_ACTIONS.includes(action) && mechanic.actions.includes(action)));
  if (actions.length < 2) actions = mechanic.actions.slice(0, 3);
  const relatedIds = (objective.knowledgePointIds || []).filter((id) => pointById.has(id));
  const fallbackDescription = `围绕“${levelTitle(objective)}”，先${mechanic.label}，记录你的判断依据并提交可核对证据。`;
  const description = cleanText(value.description, 500);
  const expectedResult = cleanText(value.expectedResult, 500) || cleanText(objective.expectedEvidence, 500);
  const successFeedback = cleanText(value.successFeedback, 300) || '证据已记录，任务完成。';
  const failureFeedback = cleanText(value.failureFeedback, 300) || '先对照关键概念，定位失败发生在哪一步，再重试。';
  let misconceptionIds = unique(asArray(value.misconceptionIds, 3)
    .filter((id) => (objective.misconceptionIds || []).includes(id)));
  if (!misconceptionIds.length && objective.misconceptionIds?.length) {
    misconceptionIds = [objective.misconceptionIds[0]];
  }
  return {
    mechanic,
    mode,
    actions,
    description: description.length >= 10 ? description : fallbackDescription,
    expectedResult: expectedResult.length >= 8 ? expectedResult : '提交可观察的操作记录或作答证据。',
    successFeedback: successFeedback.length >= 6 ? successFeedback : '证据已记录，任务完成。',
    failureFeedback: failureFeedback.length >= 6 ? failureFeedback : '定位失败步骤后重试。',
    objectRoles: normalizeRoleList(value.objectRoles, mechanic),
    rewardType: REWARD_TYPES.includes(value.rewardType) ? value.rewardType : mechanic.defaultReward,
    relatedIds: relatedIds.length ? relatedIds : (objective.knowledgePointIds || []).slice(0, 1),
    misconceptionIds,
  };
}

function clampDifficulty(value, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.max(1, Math.min(5, Math.round(number)));
}

function rewardValueFor(type, task, design, nextLevel) {
  const point = design.knowledgeStructure?.find((item) => item.knowledgePointId === task.relatedKnowledgePoints[0]);
  const misconception = design.misconceptions?.find((item) => item.misconceptionId === task.misconceptionIds[0]);
  if (type === 'unlock') return nextLevel ? `解锁 ${nextLevel.levelId}：${nextLevel.title}` : '解锁后续任务与场景区域';
  if (type === 'insight') return `解锁提示：${(point?.keyConcepts?.[0] || point?.title || '关键概念').slice(0, 80)}`;
  if (type === 'repair') return `获得误解对照：${(misconception?.correction || '对照反例并修正判断').slice(0, 100)}`;
  if (type === 'mastery') return `记录为可独立完成：${task.expectedResult.slice(0, 100)}`;
  if (type === 'access') return '开放后续工具、证据卡或场景对象';
  return `获得评估证据：${task.expectedResult.slice(0, 100)}`;
}

function objectActionsForRole(role, task) {
  if (role === 'tool') return unique(task.requiredActions.slice(0, 4));
  if (role === 'character') return ['select', 'explain'];
  if (role === 'environment') return ['observe', 'inspect'];
  if (role === 'feedback') return ['inspect'];
  if (role === 'reward') return ['select'];
  return ['inspect', 'select'];
}

function objectAssetForRole(role, point) {
  if (role === 'representation') return ASSET_BY_POINT_TYPE[point?.type] || 'board';
  return ASSET_BY_ROLE[role] || 'token';
}

function buildGameObjects(design, levels, tasks) {
  const points = design.knowledgeStructure || [];
  const pointById = new Map(points.map((point) => [point.knowledgePointId, point]));
  const pointObjective = new Map();
  for (const objective of design.learningObjectives || []) {
    for (const id of objective.knowledgePointIds || []) {
      if (!pointObjective.has(id)) pointObjective.set(id, objective.objectiveId);
    }
  }
  const pointTask = new Map();
  for (const task of tasks) {
    for (const id of task.relatedKnowledgePoints) {
      if (!pointTask.has(id)) pointTask.set(id, task.taskId);
    }
  }
  const pointLevel = new Map();
  for (const level of levels) {
    for (const id of level.relatedKnowledgePoints) {
      if (!pointLevel.has(id)) pointLevel.set(id, level);
    }
  }
  const firstLevel = levels[0];
  const objects = [];
  for (const point of points) {
    const objectiveId = pointObjective.get(point.knowledgePointId) || design.learningObjectives?.[0]?.objectiveId;
    const interactionId = pointTask.get(point.knowledgePointId) || tasks[0]?.taskId;
    if (!objectiveId || !interactionId) continue;
    objects.push({
      objectId: `obj.kp.${slug(point.knowledgePointId)}`,
      label: point.title,
      semanticRole: 'representation',
      relatedConceptId: point.knowledgePointId,
      objectiveId,
      interactionId,
      initialState: 'visible',
      availableActions: ['inspect'],
      assetCategory: objectAssetForRole('representation', point),
      requiredState: 'visible',
      unlockCondition: pointLevel.get(point.knowledgePointId)?.unlockCondition || firstLevel?.unlockCondition || 'start',
    });
  }
  for (const task of tasks) {
    const roles = task.objectRoles.slice(0, 4);
    roles.forEach((role, index) => {
      const pointId = task.relatedKnowledgePoints[index % task.relatedKnowledgePoints.length];
      const point = pointById.get(pointId);
      if (!point) return;
      objects.push({
        objectId: `obj.${task.taskId.replace('.', '-')}.${role}.${index + 1}`,
        label: `${ROLE_LABELS[role] || role}：${point.title}`,
        semanticRole: role,
        relatedConceptId: point.knowledgePointId,
        objectiveId: task.objectiveId,
        interactionId: task.taskId,
        initialState: STATE_BY_ROLE[role] || 'visible',
        availableActions: objectActionsForRole(role, task),
        assetCategory: objectAssetForRole(role, point),
        requiredState: REQUIRED_STATE_BY_ROLE[role] || 'visible',
        unlockCondition: levels.find((level) => level.levelId === task.levelId)?.unlockCondition || 'start',
      });
    });
  }
  return objects;
}

function sceneObjectsFrom(gameObjects) {
  return gameObjects.map((object) => ({
    objectId: object.objectId,
    conceptId: object.relatedConceptId,
    objectiveId: object.objectiveId,
    interactionId: object.interactionId,
    semanticRole: object.semanticRole,
    assetCategory: object.assetCategory,
    requiredState: object.requiredState,
    unlockCondition: object.unlockCondition,
  }));
}

function interactionTasksFrom(tasks) {
  return tasks.map((task) => ({
    taskId: task.taskId,
    interactionType: task.interaction.interactionType,
    inputSchema: task.interaction.inputSchema,
    action: task.interaction.action,
    validationRef: task.interaction.validationRef,
    stateTransition: task.interaction.stateTransition,
    feedbackRef: task.interaction.feedbackRef,
  }));
}

function buildFallbackDraft(design) {
  const objectives = design.learningObjectives || [];
  return {
    gameSetting: fallbackSetting(design),
    missions: [{
      title: `${design.basicInformation?.topic || '学习'}：证据任务`,
      description: '按学习目标完成一组可观察任务，并提交能支持判断的证据。',
      objectiveIds: objectives.map((objective) => objective.objectiveId),
      completionCondition: '完成全部任务并提交对应证据。',
    }],
    levels: objectives.map((objective) => ({
      objectiveIds: [objective.objectiveId],
      knowledgePointIds: objective.knowledgePointIds,
      difficulty: objective.difficulty || design.basicInformation?.difficulty || 3,
      tasks: [{}],
    })),
    rationale: '按目标认知层级和知识点类型选择观察、模拟或挑战任务，不使用固定学科模板。',
  };
}

export function compileGameDesign(draft, design, plan = null, meta = {}) {
  if (!design || design.contract !== 'learning-design') fail('compileGameDesign 需要合法的 LearningDesign');
  const objectives = design.learningObjectives || [];
  if (!objectives.length) fail('LearningDesign 没有学习目标');
  const pointById = new Map((design.knowledgeStructure || []).map((point) => [point.knowledgePointId, point]));
  const objectiveById = new Map(objectives.map((objective) => [objective.objectiveId, objective]));
  const assessmentByObjective = new Map((design.assessmentDesign || []).map((item) => [item.objectiveId, item]));
  const source = draft && typeof draft === 'object' ? draft : buildFallbackDraft(design);
  const setting = normalizeSetting(source.gameSetting || source.setting, design);

  const rawLevels = asArray(source.levels, 8);
  const maxTasks = Math.max(1, Math.min(2, Number(meta.maxTasksPerLevel) || 2));
  const usedObjectives = new Set();
  const levelPlans = [];
  for (const raw of rawLevels) {
    const ids = unique(asArray(raw?.objectiveIds, 2).filter((id) => objectiveById.has(id)));
    const fresh = ids.filter((id) => !usedObjectives.has(id));
    if (!fresh.length) continue;
    const objectiveId = fresh[0];
    usedObjectives.add(objectiveId);
    const objective = objectiveById.get(objectiveId);
    const kpIds = unique(asArray(raw?.knowledgePointIds, 4)
      .filter((id) => (objective.knowledgePointIds || []).includes(id)));
    const relatedIds = kpIds.length ? kpIds : (objective.knowledgePointIds || []).slice(0, 4);
    const rawTasks = asArray(raw?.tasks, maxTasks);
    const taskDrafts = (rawTasks.length ? rawTasks : [{}]).map((task) =>
      normalizeTaskDraft(task, objective, design, pointById));
    levelPlans.push({
      objective,
      relatedIds,
      difficulty: clampDifficulty(raw?.difficulty, Math.round(average((objective.knowledgePointIds || []).map((id) => pointById.get(id)?.difficulty)))),
      taskDrafts,
    });
  }
  for (const objective of objectives) {
    if (usedObjectives.has(objective.objectiveId)) continue;
    usedObjectives.add(objective.objectiveId);
    levelPlans.push({
      objective,
      relatedIds: (objective.knowledgePointIds || []).slice(0, 4),
      difficulty: clampDifficulty(objective.difficulty, 3),
      taskDrafts: [normalizeTaskDraft({}, objective, design, pointById)],
    });
  }

  const rawMissions = asArray(source.missions, 3);
  const missions = [];
  for (const raw of rawMissions) {
    const related = unique(asArray(raw?.objectiveIds, 4).filter((id) => objectiveById.has(id)));
    if (!related.length) continue;
    missions.push({
      missionId: `mission.${missions.length + 1}`,
      title: cleanText(raw?.title, 80) || `任务链 ${missions.length + 1}`,
      description: cleanText(raw?.description, 500) || '完成一组互相依赖的任务，并提交可核对证据。',
      relatedObjectives: related,
      completionCondition: cleanText(raw?.completionCondition, 300) || '完成本任务链的全部任务并提交证据。',
      completionRule: { type: 'all-tasks', taskIds: [], minTasks: 1 },
      levelIds: [],
      taskIds: [],
    });
  }
  if (!missions.length) {
    missions.push({
      missionId: 'mission.1',
      title: `${design.basicInformation?.topic || '学习'}：证据任务`,
      description: '按学习目标完成一组可观察任务，并提交能支持判断的证据。',
      relatedObjectives: objectives.map((objective) => objective.objectiveId),
      completionCondition: '完成本任务链的全部任务并提交证据。',
      completionRule: { type: 'all-tasks', taskIds: [], minTasks: 1 },
      levelIds: [],
      taskIds: [],
    });
  }
  const missionIndexByObjective = new Map();
  missions.forEach((mission, index) => {
    for (const objectiveId of mission.relatedObjectives) {
      if (!missionIndexByObjective.has(objectiveId)) missionIndexByObjective.set(objectiveId, index);
    }
  });
  for (const objective of objectives) {
    if (missionIndexByObjective.has(objective.objectiveId)) continue;
    missions[0].relatedObjectives.push(objective.objectiveId);
    missionIndexByObjective.set(objective.objectiveId, 0);
  }

  const levels = [];
  const tasks = [];
  let taskSequence = 0;
  for (const planLevel of levelPlans) {
    const levelId = `level.${levels.length + 1}`;
    const missionIndex = missionIndexByObjective.get(planLevel.objective.objectiveId) ?? 0;
    const mission = missions[missionIndex];
    const previous = levels[levels.length - 1];
    const unlockRule = previous
      ? { type: 'level-complete', refs: [previous.levelId] }
      : { type: 'start', refs: [] };
    const levelTasks = planLevel.taskDrafts.map((draftTask) => {
      const taskId = `task.${++taskSequence}`;
      const validator = resolveValidator(draftTask.mechanic.id, planLevel.objective, pointById);
      const interaction = interactionFor(draftTask.mechanic, validator, taskId, draftTask.actions);
      const assessment = assessmentByObjective.get(planLevel.objective.objectiveId);
      return {
        taskId,
        levelId,
        missionId: mission.missionId,
        sequence: taskSequence,
        taskType: draftTask.mechanic.id,
        mode: draftTask.mode,
        description: draftTask.description,
        relatedKnowledgePoints: draftTask.relatedIds,
        objectiveId: planLevel.objective.objectiveId,
        misconceptionIds: draftTask.misconceptionIds,
        assessmentId: assessment?.assessmentId || `ab.${planLevel.objective.objectiveId}`,
        requiredActions: draftTask.actions,
        expectedResult: draftTask.expectedResult,
        validationRule: validationRuleFor(draftTask.mechanic, validator, interaction.inputSchema),
        successFeedback: draftTask.successFeedback,
        failureFeedback: draftTask.failureFeedback,
        interaction,
        execution: executionFor(validator),
        objectRoles: draftTask.objectRoles,
        rewardType: draftTask.rewardType,
      };
    });
    levels.push({
      levelId,
      missionId: mission.missionId,
      sequence: levels.length + 1,
      title: levelTitle(planLevel.objective),
      relatedKnowledgePoints: planLevel.relatedIds,
      objectiveIds: [planLevel.objective.objectiveId],
      difficulty: planLevel.difficulty,
      unlockCondition: previous ? `完成 ${previous.levelId} 后解锁` : '进入任务空间即可开始',
      unlockRule,
      taskIds: levelTasks.map((task) => task.taskId),
    });
    tasks.push(...levelTasks);
  }

  for (const mission of missions) {
    mission.levelIds = levels.filter((level) => level.missionId === mission.missionId).map((level) => level.levelId);
    mission.taskIds = tasks.filter((task) => task.missionId === mission.missionId).map((task) => task.taskId);
    mission.completionRule = {
      type: 'all-tasks',
      taskIds: mission.taskIds,
      minTasks: Math.max(1, mission.taskIds.length),
    };
  }
  const activeMissions = missions.filter((mission) => mission.taskIds.length);
  if (!activeMissions.length) fail('没有生成任何可归属的任务');

  const gameObjects = buildGameObjects(design, levels, tasks);
  const rewards = tasks.map((task, index) => {
    const nextLevel = levels.find((level) => level.sequence === (levels.find((item) => item.levelId === task.levelId)?.sequence || 0) + 1);
    const rewardCondition = task.misconceptionIds.length
      ? {
        type: 'misconception-repaired',
        taskId: task.taskId,
        evidenceFields: task.validationRule.evidenceFields.slice(0, 4),
      }
      : {
        type: 'task-complete',
        taskId: task.taskId,
        evidenceFields: task.validationRule.evidenceFields.slice(0, 4),
      };
    return {
      rewardId: `reward.${index + 1}`,
      rewardType: task.rewardType,
      rewardCondition,
      rewardValue: rewardValueFor(task.rewardType, task, design, nextLevel),
      relatedTaskId: task.taskId,
      objectiveId: task.objectiveId,
    };
  });

  const mechanicPlan = objectives.map((objective) => {
    const objectiveTasks = tasks.filter((task) => task.objectiveId === objective.objectiveId);
    return {
      objectiveId: objective.objectiveId,
      modes: unique(objectiveTasks.map((task) => task.mode)),
      mechanicIds: unique(objectiveTasks.map((task) => task.taskType)),
      rationale: cleanText(
        source.rationale,
        400,
      ) || `依据目标“${levelTitle(objective)}”的认知层级和可提交证据，选择${unique(objectiveTasks.map((task) => task.taskType)).join('、') || '观察'}任务。`,
    };
  });

  const signature = {
    designId: design.designId,
    levels: levels.map((level) => ({ objectiveIds: level.objectiveIds, taskIds: level.taskIds })),
    tasks: tasks.map((task) => ({ objectiveId: task.objectiveId, taskType: task.taskType, mode: task.mode })),
  };
  const gameDesignId = meta.gameDesignId || `gd-${stableHash(signature)}`;
  const publicTasks = tasks.map(({ objectRoles, rewardType, ...task }) => task);

  return {
    gameDesignVersion: GAME_DESIGN_VERSION,
    contract: GAME_DESIGN_CONTRACT,
    gameDesignId,
    learningDesignRef: {
      designId: design.designId,
      designVersion: design.designVersion || '1.0',
      contract: 'learning-design',
      planVersion: 2,
      planProvided: Boolean(plan),
    },
    basicInformation: {
      subject: cleanText(design.basicInformation?.subject, 60) || '综合',
      subjectArea: cleanText(design.basicInformation?.subjectArea, 40) || 'general',
      topic: cleanText(design.basicInformation?.topic, 500) || '未命名主题',
      targetAudience: cleanText(design.basicInformation?.targetAudience, 60) || '学习者',
      audienceCode: cleanText(design.basicInformation?.audienceCode, 40) || 'unknown',
      difficulty: clampDifficulty(design.basicInformation?.difficulty, 3),
      estimatedDuration: Math.max(5, Math.min(600, Number(design.basicInformation?.estimatedDuration) || 60)),
      language: design.basicInformation?.language === 'en-US' ? 'en-US' : 'zh-CN',
    },
    gameSetting: setting,
    missions: activeMissions,
    levels,
    gameTasks: publicTasks,
    gameObjects,
    rewards,
    mechanicPlan,
    sceneInterface: { objects: sceneObjectsFrom(gameObjects) },
    interactionInterface: { tasks: interactionTasksFrom(publicTasks) },
    quality: { ok: true, status: 'review', errors: [], warnings: [], checks: [], stats: {} },
    provenance: {
      generatedAt: meta.generatedAt || new Date().toISOString(),
      model: cleanText(meta.model, 120) || 'unknown',
      sourceDesignId: design.designId,
      planVersion: 2,
      generationMode: meta.generationMode || 'llm',
      attempts: Math.max(1, Math.min(5, Number(meta.attempts) || 1)),
      usage: meta.usage && typeof meta.usage === 'object' ? meta.usage : {},
    },
    compatibility: {
      learningDesignVersion: design.designVersion || '1.0',
      learningDesignContract: 'learning-design',
      planVersion: 2,
      idSchemes: {
        mission: 'mission.N',
        level: 'level.N',
        task: 'task.N',
        object: 'obj.*',
        reward: 'reward.N',
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 审计
// ---------------------------------------------------------------------------

function makeCollector() {
  const errors = [];
  const warnings = [];
  const checks = [];
  const check = (id, fn) => {
    const before = errors.length + warnings.length;
    let detail = '';
    try {
      detail = fn() || '';
    } catch (error) {
      errors.push({ code: `${id}.exception`, message: error.message, ref: '' });
    }
    checks.push({
      id,
      status: errors.length > before ? 'fail' : warnings.length > before ? 'warn' : 'pass',
      detail: String(detail).slice(0, 500),
    });
  };
  const fail = (code, message, ref = '') => errors.push({ code, message, ref });
  const warn = (code, message, ref = '') => warnings.push({ code, message, ref });
  return { errors, warnings, checks, check, fail, warn };
}

export function auditGameDesign(spec, design, plan = null) {
  const { errors, warnings, checks, check, fail, warn } = makeCollector();
  const objectives = design?.learningObjectives || [];
  const points = design?.knowledgeStructure || [];
  const objectiveIds = new Set(objectives.map((objective) => objective.objectiveId));
  const pointIds = new Set(points.map((point) => point.knowledgePointId));
  const tasks = Array.isArray(spec.gameTasks) ? spec.gameTasks : [];
  const levels = Array.isArray(spec.levels) ? spec.levels : [];
  const missions = Array.isArray(spec.missions) ? spec.missions : [];
  const objects = Array.isArray(spec.gameObjects) ? spec.gameObjects : [];
  const rewards = Array.isArray(spec.rewards) ? spec.rewards : [];
  const taskById = new Map(tasks.map((task) => [task.taskId, task]));
  const levelById = new Map(levels.map((level) => [level.levelId, level]));
  const missionById = new Map(missions.map((mission) => [mission.missionId, mission]));
  const objectById = new Map(objects.map((object) => [object.objectId, object]));
  const assessmentByObjective = new Map((design?.assessmentDesign || []).map((item) => [item.objectiveId, item]));

  check('identity', () => {
    if (spec.gameDesignVersion !== GAME_DESIGN_VERSION) fail('version', `gameDesignVersion 应为 ${GAME_DESIGN_VERSION}`);
    if (spec.contract !== GAME_DESIGN_CONTRACT) fail('contract', 'contract 应为 game-design');
    if (!/^gd-[a-f0-9]{12}$/.test(spec.gameDesignId || '')) fail('design-id', 'gameDesignId 必须形如 gd-<12 位十六进制>');
    return spec.gameDesignId;
  });

  check('learningDesign.ref', () => {
    if (spec.learningDesignRef?.designId !== design?.designId) fail('design-id-mismatch', 'gameDesign 引用的 designId 与输入不一致');
    if (spec.learningDesignRef?.contract !== 'learning-design') fail('design-contract', 'learningDesignRef.contract 必须是 learning-design');
    if (spec.learningDesignRef?.planVersion !== 2) fail('plan-version', 'learningDesignRef.planVersion 必须是 2');
    if (plan && spec.learningDesignRef?.planProvided !== true) fail('plan-missing', '传入了 plan，但 learningDesignRef.planProvided 为 false');
    return `引用了 ${design?.designId || 'unknown'}`;
  });

  check('objectives.coverage', () => {
    for (const objective of objectives) {
      if (!levels.some((level) => level.objectiveIds.includes(objective.objectiveId))) {
        fail('objective-uncovered', `目标 ${objective.objectiveId} 没有被任何 level 覆盖`, objective.objectiveId);
      }
      if (!tasks.some((task) => task.objectiveId === objective.objectiveId)) {
        fail('objective-task-missing', `目标 ${objective.objectiveId} 没有任务`, objective.objectiveId);
      }
    }
    for (const level of levels) {
      for (const id of level.objectiveIds) {
        if (!objectiveIds.has(id)) fail('unknown-objective', `${level.levelId} 引用了未知目标 ${id}`, level.levelId);
      }
    }
    return `${objectives.length} 个目标均被覆盖`;
  });

  check('knowledge.coverage', () => {
    const used = new Set();
    for (const level of levels) level.relatedKnowledgePoints.forEach((id) => used.add(id));
    for (const task of tasks) task.relatedKnowledgePoints.forEach((id) => used.add(id));
    for (const object of objects) used.add(object.relatedConceptId);
    for (const id of pointIds) {
      if (!used.has(id)) fail('knowledge-uncovered', `知识点 ${id} 没有进入任何关卡、任务或对象`, id);
    }
    for (const id of used) {
      if (!pointIds.has(id)) fail('unknown-knowledge', `引用了未知知识点 ${id}`, id);
    }
    return `${used.size}/${pointIds.size} 个知识点进入游戏层`;
  });

  check('missions.integrity', () => {
    if (new Set(missions.map((mission) => mission.missionId)).size !== missions.length) fail('duplicate-mission-id', 'missionId 重复');
    for (const mission of missions) {
      if (!mission.relatedObjectives.length) fail('mission-objectives', `${mission.missionId} 没有关联目标`, mission.missionId);
      for (const id of mission.relatedObjectives) {
        if (!objectiveIds.has(id)) fail('mission-unknown-objective', `${mission.missionId} 引用了未知目标 ${id}`, mission.missionId);
      }
      for (const id of mission.levelIds) {
        if (!levelById.has(id)) fail('mission-unknown-level', `${mission.missionId} 引用了未知关卡 ${id}`, mission.missionId);
        else if (levelById.get(id).missionId !== mission.missionId) fail('mission-level-mismatch', `${id} 不属于 ${mission.missionId}`, mission.missionId);
      }
      for (const id of mission.taskIds) {
        if (!taskById.has(id)) fail('mission-unknown-task', `${mission.missionId} 引用了未知任务 ${id}`, mission.missionId);
        else if (taskById.get(id).missionId !== mission.missionId) fail('mission-task-mismatch', `${id} 不属于 ${mission.missionId}`, mission.missionId);
      }
      const ruleIds = mission.completionRule?.taskIds || [];
      if (ruleIds.length !== mission.taskIds.length || ruleIds.some((id) => !mission.taskIds.includes(id))) {
        fail('mission-completion-rule', `${mission.missionId} 的 completionRule 与 taskIds 不一致`, mission.missionId);
      }
      if (mission.completionRule?.minTasks > mission.taskIds.length) fail('mission-min-tasks', `${mission.missionId} 的 minTasks 超过任务数`, mission.missionId);
    }
    for (const level of levels) {
      if (!missionById.has(level.missionId)) fail('level-unknown-mission', `${level.levelId} 引用了未知 mission`, level.levelId);
    }
    for (const task of tasks) {
      if (!missionById.has(task.missionId)) fail('task-unknown-mission', `${task.taskId} 引用了未知 mission`, task.taskId);
    }
    return `${missions.length} 条任务链引用完整`;
  });

  check('levels.integrity', () => {
    if (new Set(levels.map((level) => level.levelId)).size !== levels.length) fail('duplicate-level-id', 'levelId 重复');
    const sequences = levels.map((level) => level.sequence).sort((a, b) => a - b);
    if (sequences.some((value, index) => value !== index + 1)) fail('level-sequence', `level sequence 必须从 1 连续编号，当前 ${sequences.join(',')}`);
    for (const level of levels) {
      if (!level.objectiveIds.length) fail('level-objectives', `${level.levelId} 没有目标`, level.levelId);
      if (!level.relatedKnowledgePoints.length) fail('level-knowledge', `${level.levelId} 没有知识点`, level.levelId);
      for (const id of level.relatedKnowledgePoints) {
        if (!pointIds.has(id)) fail('level-unknown-knowledge', `${level.levelId} 引用了未知知识点 ${id}`, level.levelId);
      }
      for (const id of level.taskIds) {
        const task = taskById.get(id);
        if (!task) fail('level-unknown-task', `${level.levelId} 引用了未知任务 ${id}`, level.levelId);
        else if (task.levelId !== level.levelId) fail('level-task-mismatch', `${id} 不属于 ${level.levelId}`, level.levelId);
      }
      if (level.unlockRule?.type === 'start' && level.sequence !== 1) fail('unlock-start', '只有第一关可以从 start 解锁', level.levelId);
      for (const ref of level.unlockRule?.refs || []) {
        if (!levelById.has(ref) && !taskById.has(ref)) fail('unlock-unknown-ref', `${level.levelId} 的解锁条件引用了未知对象 ${ref}`, level.levelId);
      }
    }
    const assigned = tasks.filter((task) => levelById.has(task.levelId));
    if (assigned.length !== tasks.length) fail('task-level-unassigned', '有任务没有归属到关卡');
    return `${levels.length} 个关卡顺序与解锁链完整`;
  });

  check('tasks.refs', () => {
    if (new Set(tasks.map((task) => task.taskId)).size !== tasks.length) fail('duplicate-task-id', 'taskId 重复');
    for (const task of tasks) {
      if (!objectiveIds.has(task.objectiveId)) fail('task-unknown-objective', `${task.taskId} 引用了未知目标 ${task.objectiveId}`, task.taskId);
      const objective = objectives.find((item) => item.objectiveId === task.objectiveId);
      for (const id of task.relatedKnowledgePoints) {
        if (!pointIds.has(id)) fail('task-unknown-knowledge', `${task.taskId} 引用了未知知识点 ${id}`, task.taskId);
        if (objective && !objective.knowledgePointIds.includes(id)) fail('task-knowledge-outside-objective', `${task.taskId} 的知识点 ${id} 不属于目标 ${task.objectiveId}`, task.taskId);
      }
      for (const id of task.misconceptionIds) {
        if (!(objective?.misconceptionIds || []).includes(id)) fail('task-unknown-misconception', `${task.taskId} 引用了不属于本目标的误解 ${id}`, task.taskId);
      }
      const assessment = assessmentByObjective.get(task.objectiveId);
      const expectedAssessment = assessment?.assessmentId || `ab.${task.objectiveId}`;
      if (task.assessmentId !== expectedAssessment) fail('task-assessment-mismatch', `${task.taskId} 的考核 ${task.assessmentId} 与目标不匹配`, task.taskId);
    }
    return `${tasks.length} 个任务引用完整`;
  });

  check('tasks.execution', () => {
    for (const task of tasks) {
      const interaction = task.interaction || {};
      if (!interaction.interactionType || !interaction.validationRef || !interaction.action) {
        fail('interaction-missing', `${task.taskId} 缺少 interactionType/validationRef/action`, task.taskId);
        continue;
      }
      if (interaction.interactionType !== task.taskType) fail('interaction-type-mismatch', `${task.taskId} 的 interactionType 与 taskType 不一致`, task.taskId);
      if (!interaction.inputSchema || interaction.inputSchema.type !== 'object' || !interaction.inputSchema.properties) {
        fail('input-schema-missing', `${task.taskId} 的 inputSchema 不是对象 schema`, task.taskId);
      }
      const required = interaction.inputSchema?.required || [];
      const evidence = task.validationRule?.evidenceFields || [];
      for (const field of evidence) {
        if (!Object.hasOwn(interaction.inputSchema?.properties || {}, field)) fail('evidence-field-unknown', `${task.taskId} 的证据字段 ${field} 不在 inputSchema 中`, task.taskId);
      }
      for (const field of required) {
        if (!evidence.includes(field)) fail('evidence-field-missing', `${task.taskId} 的 required 字段 ${field} 未列入证据`, task.taskId);
      }
      const validator = getValidator(interaction.validationRef);
      if (!validator) {
        if (task.execution?.status === 'unsupported' && interaction.validationRef === 'unsupported') {
          warn('unsupported-task', `${task.taskId} 没有可执行校验器，已明确标记 unsupported`, task.taskId);
          continue;
        }
        fail('validator-missing', `${task.taskId} 的校验器 ${interaction.validationRef} 不在注册表`, task.taskId);
        continue;
      }
      const expectedStatus = validator.status === 'available' ? 'playable' : validator.status === 'planned' ? 'planned' : 'unsupported';
      if (task.execution?.status !== expectedStatus) fail('execution-status-mismatch', `${task.taskId} 的 execution.status=${task.execution?.status}，注册表为 ${validator.status}`, task.taskId);
      if (task.execution?.validator?.id !== validator.id) fail('execution-validator-mismatch', `${task.taskId} 的 execution.validator 与 validationRef 不一致`, task.taskId);
      if (task.execution?.status === 'playable' && validator.status !== 'available') fail('fake-playable', `${task.taskId} 把未实现的校验器标成 playable`, task.taskId);
      if (task.execution?.status === 'unsupported') warn('unsupported-task', `${task.taskId} 没有可执行校验器，已明确标记 unsupported`, task.taskId);
    }
    return `${tasks.length} 个任务有机器可读 interaction`;
  });

  check('mechanics.fit', () => {
    for (const task of tasks) {
      const mechanic = GAME_MECHANICS[task.taskType];
      if (!mechanic) {
        fail('mechanic-unknown', `${task.taskId} 使用了未知机制 ${task.taskType}`, task.taskId);
        continue;
      }
      if (!mechanic.modes.includes(task.mode)) fail('mode-mismatch', `${task.taskId} 的模式 ${task.mode} 不属于 ${task.taskType}`, task.taskId);
      for (const action of task.requiredActions) {
        if (!mechanic.actions.includes(action)) fail('action-mismatch', `${task.taskId} 的动作 ${action} 不属于 ${task.taskType}`, task.taskId);
      }
      if (task.requiredActions.length < 2) fail('actions-too-few', `${task.taskId} 至少需要两个真实动作`, task.taskId);
    }
    return `${tasks.length} 个任务的机制、模式、动作匹配`;
  });

  check('mechanics.cognitive-fit', () => {
    for (const objective of objectives) {
      const allowed = COGNITIVE_MECHANICS[objective.cognitiveLevel];
      if (!allowed) continue;
      const objectiveTasks = tasks.filter((task) => task.objectiveId === objective.objectiveId);
      if (!objectiveTasks.some((task) => allowed.has(task.taskType))) {
        fail(
          'cognitive-mechanic-missing',
          `目标 ${objective.objectiveId} 的认知层级是 ${objective.cognitiveLevel}，但任务只用了 ${unique(objectiveTasks.map((task) => task.taskType)).join('、') || '无'}，没有匹配“做/分析/判断”的机制`,
          objective.objectiveId,
        );
      }
    }
    return '任务机制与目标认知层级匹配';
  });

  check('mechanics.procedural-fit', () => {
    const actionMechanics = new Set(['simulation', 'experiment', 'sequencing', 'construction']);
    for (const objective of objectives) {
      if (objective.cognitiveLevel !== 'apply') continue;
      const types = (objective.knowledgePointIds || []).map((id) => points.find((point) => point.knowledgePointId === id)?.type).filter(Boolean);
      if (!types.some((type) => ['procedure', 'process', 'parameter'].includes(type))) continue;
      const objectiveTasks = tasks.filter((task) => task.objectiveId === objective.objectiveId);
      if (!objectiveTasks.some((task) => actionMechanics.has(task.taskType))) {
        fail(
          'procedural-mechanic-missing',
          `目标 ${objective.objectiveId} 涉及 procedure/process/parameter，必须至少有一个执行、排序、搭建或调参任务，而不是只看/归类`,
          objective.objectiveId,
        );
      }
    }
    return '程序性/过程性目标包含真实操作任务';
  });

  check('mechanics.diversity', () => {
    const types = unique(tasks.map((task) => task.taskType));
    if (tasks.length >= 2 && types.length < 2) fail('task-type-monotony', '整份设计至少需要两种不同机制');
    const challengeLike = tasks.filter((task) => ['challenge', 'puzzle-solving'].includes(task.taskType)).length;
    if (tasks.length >= 3 && challengeLike / tasks.length > 0.6) warn('challenge-heavy', `挑战型任务占 ${challengeLike}/${tasks.length}，需确认不是统一选择题`);
    if (tasks.length >= 2 && tasks.every((task) => task.taskType === 'challenge')) fail('all-challenge', '所有任务都是 challenge，缺少探索或模拟');
    return `机制：${types.join('、')}`;
  });

  check('objects.scene', () => {
    if (new Set(objects.map((object) => object.objectId)).size !== objects.length) fail('duplicate-object-id', 'objectId 重复');
    for (const object of objects) {
      if (!OBJECT_ROLES.includes(object.semanticRole)) fail('object-role', `${object.objectId} 的 semanticRole 非法`, object.objectId);
      if (!pointIds.has(object.relatedConceptId)) fail('object-concept', `${object.objectId} 引用了未知知识点`, object.objectId);
      if (!objectiveIds.has(object.objectiveId)) fail('object-objective', `${object.objectId} 引用了未知目标`, object.objectId);
      if (!taskById.has(object.interactionId)) fail('object-interaction', `${object.objectId} 引用了未知任务`, object.objectId);
      if (!ASSET_CATEGORIES.includes(object.assetCategory)) fail('object-asset', `${object.objectId} 的 assetCategory 非法`, object.objectId);
      if (!OBJECT_STATES.includes(object.requiredState)) fail('object-state', `${object.objectId} 的 requiredState 非法`, object.objectId);
      if (!object.unlockCondition) fail('object-unlock', `${object.objectId} 缺少 unlockCondition`, object.objectId);
      if (!object.availableActions?.length) fail('object-actions', `${object.objectId} 没有可用动作`, object.objectId);
      for (const action of object.availableActions) {
        if (!ACTIVITY_ACTIONS.includes(action)) fail('object-action', `${object.objectId} 的动作 ${action} 非法`, object.objectId);
      }
      for (const key of ['x', 'y', 'z', 'position', 'rotation', 'scale', 'modelUrl']) {
        if (Object.hasOwn(object, key)) fail('object-coordinate', `${object.objectId} 不应包含 ${key}；坐标和模型由 Scene Design 负责`, object.objectId);
      }
    }
    return `${objects.length} 个语义对象引用完整`;
  });

  check('rewards.tied', () => {
    if (new Set(rewards.map((reward) => reward.rewardId)).size !== rewards.length) fail('duplicate-reward-id', 'rewardId 重复');
    for (const reward of rewards) {
      if (!REWARD_TYPES.includes(reward.rewardType)) fail('reward-type', `${reward.rewardId} 的奖励类型非法`, reward.rewardId);
      const task = taskById.get(reward.rewardCondition?.taskId);
      if (!task) {
        fail('reward-task', `${reward.rewardId} 没有绑定真实任务`, reward.rewardId);
        continue;
      }
      if (reward.relatedTaskId !== task.taskId) fail('reward-task-mismatch', `${reward.rewardId} 的 relatedTaskId 不一致`, reward.rewardId);
      if (reward.objectiveId !== task.objectiveId) fail('reward-objective-mismatch', `${reward.rewardId} 的 objectiveId 与任务不一致`, reward.rewardId);
      if (!reward.rewardValue || /^\d+$/.test(String(reward.rewardValue).trim())) {
        fail('reward-value', `${reward.rewardId} 的 rewardValue 不能只是分数`, reward.rewardId);
      }
      for (const key of ['points', 'score', 'coins', 'xp']) {
        if (Object.hasOwn(reward, key)) fail('reward-score', `${reward.rewardId} 不应包含 ${key}`, reward.rewardId);
      }
    }
    return `${rewards.length} 个奖励均绑定学习行为`;
  });

  check('feedback.refs', () => {
    for (const task of tasks) {
      if (task.interaction?.feedbackRef !== `feedback.${task.taskId}`) fail('feedback-ref', `${task.taskId} 的 feedbackRef 不匹配`, task.taskId);
      if (!task.successFeedback || !task.failureFeedback) fail('feedback-text', `${task.taskId} 缺少成功/失败反馈`, task.taskId);
    }
    return '反馈引用完整';
  });

  check('interaction.schema', () => {
    for (const task of tasks) {
      if (!task.interaction?.actions?.length) fail('interaction-actions', `${task.taskId} 的 actions 为空`, task.taskId);
      if (!task.interaction.actions.includes(task.interaction.action)) fail('interaction-action', `${task.taskId} 的 action 不在 actions 中`, task.taskId);
      if (!task.interaction.stateTransition?.onSuccess || !task.interaction.stateTransition?.onFailure) {
        fail('state-transition', `${task.taskId} 缺少状态迁移`, task.taskId);
      }
    }
    return '交互合同字段齐全';
  });

  check('scene.interface', () => {
    const sceneObjects = spec.sceneInterface?.objects || [];
    if (sceneObjects.length !== objects.length) fail('scene-object-count', `sceneInterface 有 ${sceneObjects.length} 个对象，gameObjects 有 ${objects.length} 个`);
    const sceneById = new Map(sceneObjects.map((object) => [object.objectId, object]));
    for (const object of objects) {
      const scene = sceneById.get(object.objectId);
      if (!scene) {
        fail('scene-object-missing', `场景接口缺少 ${object.objectId}`, object.objectId);
        continue;
      }
      if (scene.conceptId !== object.relatedConceptId
        || scene.objectiveId !== object.objectiveId
        || scene.interactionId !== object.interactionId
        || scene.semanticRole !== object.semanticRole
        || scene.assetCategory !== object.assetCategory
        || scene.requiredState !== object.requiredState
        || scene.unlockCondition !== object.unlockCondition) {
        fail('scene-object-mismatch', `${object.objectId} 的场景投影与设计对象不一致`, object.objectId);
      }
    }
    return `${sceneObjects.length} 个场景语义引用一致`;
  });

  check('interaction.interface', () => {
    const interfaceTasks = spec.interactionInterface?.tasks || [];
    if (interfaceTasks.length !== tasks.length) fail('interface-task-count', `interactionInterface 有 ${interfaceTasks.length} 个任务，gameTasks 有 ${tasks.length} 个`);
    const byId = new Map(interfaceTasks.map((task) => [task.taskId, task]));
    for (const task of tasks) {
      const item = byId.get(task.taskId);
      if (!item) {
        fail('interface-task-missing', `交互接口缺少 ${task.taskId}`, task.taskId);
        continue;
      }
      if (item.interactionType !== task.interaction.interactionType
        || item.validationRef !== task.interaction.validationRef
        || item.action !== task.interaction.action
        || item.feedbackRef !== task.interaction.feedbackRef
        || JSON.stringify(item.inputSchema) !== JSON.stringify(task.interaction.inputSchema)) {
        fail('interface-task-mismatch', `${task.taskId} 的交互投影与任务不一致`, task.taskId);
      }
    }
    return `${interfaceTasks.length} 个交互任务投影一致`;
  });

  check('tasks.nontrivial', () => {
    for (const task of tasks) {
      if (task.description.length < 20) warn('task-description-short', `${task.taskId} 的任务描述过短`, task.taskId);
      if (task.expectedResult.length < 12) warn('task-result-short', `${task.taskId} 的预期结果过短`, task.taskId);
      if (task.successFeedback.length < 8 || task.failureFeedback.length < 8) warn('task-feedback-short', `${task.taskId} 的反馈过短`, task.taskId);
    }
    return '任务描述、结果和反馈均非空';
  });

  check('modes.valid', () => {
    const modes = unique(tasks.map((task) => task.mode));
    for (const mode of modes) {
      if (!TEACHING_MODES.includes(mode)) fail('mode-unknown', `未知教学模式 ${mode}`);
    }
    if (modes.length > 3) fail('too-many-modes', '主要教学模式不能超过 3 种');
    return `模式：${modes.join('、')}`;
  });

  check('misconceptions.coverage', () => {
    const used = new Set(tasks.flatMap((task) => task.misconceptionIds));
    const total = design?.misconceptions?.length || 0;
    if (total && used.size < total) warn('misconceptions-unused', `${total} 条误解中只有 ${used.size} 条进入任务`);
    return `${used.size}/${total} 条误解被任务使用`;
  });

  check('execution.honesty', () => {
    const playable = tasks.filter((task) => task.execution?.status === 'playable');
    for (const task of playable) {
      const validator = getValidator(task.interaction?.validationRef);
      if (validator?.status !== 'available') fail('fake-playable', `${task.taskId} 标记 playable 但校验器未实现`, task.taskId);
    }
    if (!playable.length) warn('all-planned', '当前所有任务都没有可用执行器，全部标记为 planned/unsupported');
    return `可玩 ${playable.length} 个，合同态 ${tasks.length - playable.length} 个`;
  });

  const stats = {
    objectives: objectives.length,
    levels: levels.length,
    tasks: tasks.length,
    objects: objects.length,
    rewards: rewards.length,
    modes: unique(tasks.map((task) => task.mode)),
    taskTypes: unique(tasks.map((task) => task.taskType)),
    playableTasks: tasks.filter((task) => task.execution?.status === 'playable').length,
    plannedTasks: tasks.filter((task) => task.execution?.status === 'planned').length,
    unsupportedTasks: tasks.filter((task) => task.execution?.status === 'unsupported').length,
    misconceptionCoverage: design?.misconceptions?.length
      ? round1(new Set(tasks.flatMap((task) => task.misconceptionIds)).size / design.misconceptions.length)
      : 1,
  };
  const status = errors.length ? 'fail' : warnings.length ? 'review' : 'pass';
  return { ok: errors.length === 0, status, errors, warnings, checks, stats };
}

export function validateGameDesign(spec, context = {}) {
  try {
    checkShape(spec, GAME_DESIGN_SCHEMA, 'gameDesign');
  } catch (error) {
    return {
      ok: false,
      status: 'fail',
      errors: [{ code: 'schema', message: error.message, ref: '' }],
      warnings: [],
      checks: [{ id: 'schema', status: 'fail', detail: error.message }],
      stats: {},
    };
  }
  if (!context.design) {
    return {
      ok: true,
      status: 'review',
      errors: [],
      warnings: [{ code: 'design-not-provided', message: '未提供 LearningDesign，只完成了结构校验，无法核对教学引用', ref: '' }],
      checks: [{ id: 'schema', status: 'pass', detail: '结构合法' }],
      stats: {},
    };
  }
  return auditGameDesign(spec, context.design, context.plan || null);
}

export function describeGameDesign(spec) {
  const stats = spec.quality?.stats || {};
  return {
    gameDesignId: spec.gameDesignId,
    gameTitle: spec.gameSetting?.gameTitle,
    subject: spec.basicInformation?.subject,
    topic: spec.basicInformation?.topic,
    missions: spec.missions?.length || 0,
    levels: spec.levels?.length || 0,
    tasks: spec.gameTasks?.length || 0,
    objects: spec.gameObjects?.length || 0,
    rewards: spec.rewards?.length || 0,
    modes: stats.modes || [],
    taskTypes: stats.taskTypes || [],
    playableTasks: stats.playableTasks || 0,
    status: spec.quality?.status || 'review',
  };
}

// ---------------------------------------------------------------------------
// 生成
// ---------------------------------------------------------------------------

export async function generateGameDesign(input, options = {}) {
  const normalized = normalizeGameDesignInput(input);
  const { design, plan } = normalized;
  const designQuality = validateLearningDesign(design, plan
    ? { plan, input: designValidationInput(design) }
    : {});
  if (!designQuality.ok) {
    const error = new Error(`LearningDesign 未通过校验：${designQuality.errors.map((item) => item.message).join('；')}`);
    error.code = 'invalid_learning_design';
    error.details = designQuality;
    throw error;
  }
  const prompt = gameDesignPrompt({
    design,
    plan,
    mechanics: GAME_MECHANIC_LIST,
    language: normalized.language,
    themeHint: normalized.themeHint,
    modeHints: normalized.modeHints,
  });
  const maxAttempts = Math.max(1, Math.min(4, Number(options.maxAttempts) || 2));
  const maxTokens = Number(options.maxTokens) || 32000;
  const timeoutMs = Number(options.timeoutMs) || 300000;
  const chat = options.chat || chatJSON;
  let lastDraft = null;
  let lastError = null;
  let lastMeta = null;

  if (options.draft) {
    const spec = compileGameDesign(options.draft, design, plan, {
      ...options,
      generationMode: 'manual',
      attempts: 1,
      maxTasksPerLevel: normalized.maxTasksPerLevel,
    });
    const quality = auditGameDesign(spec, design, plan);
    spec.quality = quality;
    if (!quality.ok) {
      const error = new Error(`GameDesign 未通过校验：${quality.errors.map((item) => item.message).join('；')}`);
      error.code = 'invalid_game_design';
      error.details = quality;
      throw error;
    }
    return { design: spec, quality, meta: { ...spec.provenance, input: normalized } };
  }

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const result = await chat({
        system: prompt.system,
        user: lastError
          ? `${prompt.user}\n\n上一次草稿（结构可能不完整）：\n${String(lastDraft).slice(0, 18000)}\n\n本次必须修复的校验错误：${lastError}\n请输出修正后的完整 JSON，保留已经正确的任务，补齐缺失字段；不要只输出片段，不要解释。`
          : prompt.user,
        schema: GAME_DESIGN_DRAFT_SCHEMA,
        schemaName: 'game_design_draft',
        temperature: 0.55,
        maxTokens,
        timeoutMs,
      });
      lastMeta = { model: result.model, usage: result.usage, attempts: attempt };
      const spec = compileGameDesign(result.data, design, plan, {
        ...lastMeta,
        generationMode: 'llm',
        maxTasksPerLevel: normalized.maxTasksPerLevel,
      });
      const quality = auditGameDesign(spec, design, plan);
      spec.quality = quality;
      if (quality.ok) {
        return { design: spec, quality, meta: { ...spec.provenance, input: normalized } };
      }
      lastDraft = JSON.stringify(result.data);
      lastError = quality.errors.map((item) => `${item.code}: ${item.message}`).join('；');
    } catch (error) {
      lastError = error.message;
      if (error.code === 'invalid_learning_design') throw error;
    }
  }

  const fallbackDraft = buildFallbackDraft(design);
  const spec = compileGameDesign(fallbackDraft, design, plan, {
    ...(lastMeta || {}),
    generationMode: 'fallback',
    attempts: Math.max(1, lastMeta?.attempts || maxAttempts),
    maxTasksPerLevel: normalized.maxTasksPerLevel,
  });
  const quality = auditGameDesign(spec, design, plan);
  if (!quality.ok) {
    const error = new Error(`Game Design 生成失败：${quality.errors.map((item) => item.message).join('；')}`);
    error.code = 'invalid_game_design';
    error.details = quality;
    throw error;
  }
  quality.warnings.push({
    code: 'llm-fallback',
    message: `模型草稿未通过校验，已用确定性教学设计兜底${lastError ? `：${String(lastError).slice(0, 200)}` : ''}`,
    ref: '',
  });
  quality.status = 'review';
  spec.quality = quality;
  return { design: spec, quality, meta: { ...spec.provenance, input: normalized } };
}
