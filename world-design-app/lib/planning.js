import { randomUUID } from 'node:crypto';
import { LEARNING_PLAN_SCHEMA, LEARNING_PLAN_V2_SCHEMA, PLANNED_WORLD_SCHEMA, WORLD_CANDIDATES_SCHEMA } from './schemas.js';
import { allKitAssets, assetCandidates, promptAssets, publicAssets } from './asset-catalog.js';
import { isBranchLookup } from './lesson-design.js';
import { CPU_STATIONS, isCpuDatapathTopic } from './cpu-spec.js';
import { formatRules, gameplayRules, routeTargets } from './gameplay-rules.js';

const assessmentByFormat = {
  quiz: 'quiz',
  'teach-back': 'teach-back',
  project: 'project',
};

export const methods = [
  ['lecture-style', '系统讲解', '概念建模、比较案例、解释原理'],
  ['workshop-style', '动手工作坊', '跟随示范，独立完成任务或作品'],
  ['deep-interactive', '深度交互', '改变变量、结构或输入，预测并解释结果'],
  ['vocational', '职业任务', '按照工序操作，依据条件决定继续或停下'],
  ['deep-research', '研究与取证', '追溯来源、比较证据，解释结论的适用范围'],
  ['feynman-learning', '费曼学习法', '用自己的话解释，定位遗漏并重新表述'],
  ['spiral-curriculum', '螺旋式课程', '有先前学习记录时，在更复杂的情境重访概念'],
  ['understanding-by-design', '理解本位设计', '通过新情境检验迁移，反推练习'],
  ['zone-of-proximal-development', '诊断与支架', '独立诊断，分级练习，再独立检查'],
  ['k12-core-literacy-planning', '核心素养任务', '根据课标完成真实情境中的表现任务'],
  ['social-emotional-learning', '社会情绪学习', '识别观点与情绪，解释对话或协作选择'],
  ['learning-to-learn', '学习策略', '预测、检索、自我解释与复盘'],
].map(([key, name, use]) => ({ id: `method.${key}`, name, use }));

export const layouts = {
  focus: '优先显示目标和主操作，桌面收起路线侧栏。手机采用单列反馈。',
  overview: '桌面显示操作区与路线进度，手机把路线进度折叠为紧凑状态。',
};

const localResources = [
  { id: 'resource.workshop', title: '程序化工坊', kind: 'scene', grammar: 'workshop', use: '流程、工序、部件操作' },
  { id: 'resource.laboratory', title: '程序化实验室', kind: 'scene', grammar: 'laboratory', use: '围绕可观察对象组织比较与验证' },
  { id: 'resource.archive', title: '程序化档案馆', kind: 'scene', grammar: 'archive', use: '资料展陈与证据阅读' },
  { id: 'resource.district', title: '程序化街区', kind: 'scene', grammar: 'district', use: '区域关系、行进路线和空间叙事' },
  { id: 'resource.theater', title: '程序化剧场', kind: 'scene', grammar: 'theater', use: '角色、事件与分幕叙事' },
  { id: 'resource.museum', title: '程序化博物馆', kind: 'scene', grammar: 'museum', use: '导览、展项对比和概念讲解' },
  { id: 'resource.training-ground', title: '程序化训练场', kind: 'scene', grammar: 'training-ground', use: '重复练习、分级挑战与技能巩固' },
  { id: 'resource.job-site', title: '程序化施工现场', kind: 'scene', grammar: 'job-site', use: '职业工序、安全边界与施工进度' },
  { id: 'resource.debate-hall', title: '程序化议事厅', kind: 'scene', grammar: 'debate-hall', use: '立场陈述、证据辩论与表决' },
  { id: 'resource.studio', title: '程序化演播工位', kind: 'scene', grammar: 'studio', use: '创作、排演、录制与作品展示' },
  { id: 'resource.observatory', title: '程序化天文台', kind: 'scene', grammar: 'observatory', use: '观测、记录、假设与验证' },
  { id: 'resource.memory-palace', title: '程序化记忆宫殿', kind: 'scene', grammar: 'memory-palace', use: '空间记忆、提取练习与复述' },
  { id: 'resource.spiral-tower', title: '程序化螺旋塔', kind: 'scene', grammar: 'spiral-tower', use: '逐层递进、累积复习与升级' },
  { id: 'resource.bazaar', title: '程序化集市', kind: 'scene', grammar: 'bazaar', use: '交易、分类、议价与资源交换' },
  { id: 'resource.archipelago', title: '程序化群岛', kind: 'scene', grammar: 'archipelago', use: '岛屿之间的航线、区域关系与探索路线' },
];

export function planningResources(input, plan) {
  const assets = assetCandidates({
    island: { title: input.course, oneLine: plan.knowledgePoints.map((point) => point.title).join(' ') },
  });
  const fixedKit = plan.goals.some((goal) => goal.format === 'cpu-datapath')
    ? CPU_STATIONS.map(({ assetId }) => publicAssets().find(({ id }) => id === assetId)).filter(Boolean)
    : [];
  const kits = promptAssets(allKitAssets(), { limit: 400, compact: true });
  const items = [
    ...localResources,
    ...promptAssets(fixedKit),
    ...kits,
    ...promptAssets(assets),
    ...(input.sourceText ? [{ id: 'source.teacher', title: '教师提供的材料', kind: 'source', excerpt: input.sourceText }] : []),
  ];
  return [...new Map(items.map((item) => [item.id, item])).values()];
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

// The provider can fall back to plain JSON. Check the subset used by our output contracts locally.
export function checkShape(value, schema, field = 'output') {
  check(!schema.enum || schema.enum.includes(value), `${field} 不在允许的值中`);
  check(schema.const === undefined || value === schema.const, `${field} 与约定值不一致`);
  if (schema.type === 'object') {
    const properties = schema.properties || {};
    check(value && typeof value === 'object' && !Array.isArray(value), `${field} 需要对象`);
    for (const key of schema.required || []) check(Object.hasOwn(value, key), `${field} 缺少 ${key}`);
    for (const key of Object.keys(value)) {
      const property = properties[key];
      check(Object.hasOwn(properties, key) || schema.additionalProperties !== false, `${field} 包含未知字段 ${key}`);
      if (Object.hasOwn(properties, key)) checkShape(value[key], property, `${field}.${key}`);
    }
  } else if (schema.type === 'array') {
    check(Array.isArray(value) && value.length >= (schema.minItems ?? 0)
      && value.length <= (schema.maxItems ?? Infinity), `${field} 数量超出范围`);
    value.forEach((item, index) => checkShape(item, schema.items, `${field}[${index}]`));
  } else if (schema.type === 'string') {
    check(typeof value === 'string' && value.trim().length >= (schema.minLength ?? 0)
      && value.length <= (schema.maxLength ?? Infinity)
      && (!schema.pattern || new RegExp(schema.pattern).test(value)), `${field} 文本或 ID 格式错误`);
  } else if (schema.type === 'integer' || schema.type === 'number') {
    check((schema.type === 'integer' ? Number.isInteger(value) : Number.isFinite(value))
      && value >= (schema.minimum ?? -Infinity) && value <= (schema.maximum ?? Infinity), `${field} 数值超出范围`);
  } else if (schema.type === 'boolean') {
    check(typeof value === 'boolean', `${field} 需要布尔值`);
  }
}

function unique(values, label) {
  const set = new Set(values);
  check(set.size === values.length, `${label} 包含重复 ID`);
  return set;
}

function exactIds(actual, expected, label) {
  const ids = unique(actual, label);
  check(ids.size === expected.length && expected.every((id) => ids.has(id)), `${label} 与上一步的 ID 不一致`);
}

export function goalIds(input) {
  return Array.from({ length: input.learningGoals.length || 1 }, (_, index) => `goal.${index + 1}`);
}

export function knowledgeLimit(duration) {
  return duration <= 20 ? 3 : duration <= 45 ? 6 : 10;
}

function knowledgeFloor(duration) {
  if (duration <= 20) return 3;
  if (duration <= 45) return 4;
  if (duration <= 90) return 6;
  return 7;
}

function sceneFloor(duration) {
  if (duration <= 45) return 1;
  if (duration <= 120) return 2;
  return 3;
}

function validatePlanDepth(plan, input) {
  check(plan.knowledgePoints.length >= knowledgeFloor(input.duration),
    `知识点只有 ${plan.knowledgePoints.length} 个，${input.duration} 分钟课程至少需要 ${knowledgeFloor(input.duration)} 个`);
  check(plan.knowledgePoints.length <= knowledgeLimit(input.duration), '知识点数量超出当前课时建议上限');

  const misconceptionOwner = new Map();
  for (const goal of plan.goals) {
    const goalMisconceptions = new Set();
    for (const item of goal.misconceptions) {
      check(!misconceptionOwner.has(item.id), `误解 ID ${item.id} 在多个目标中重复`);
      misconceptionOwner.set(item.id, goal.id);
      goalMisconceptions.add(item.id);
    }
    check(goal.worldAffordance.manipulable.trim().length > 0
      && goal.worldAffordance.observable.trim().length > 0
      && goal.worldAffordance.invariant.trim().length > 0, `${goal.id} 的世界化三件套不完整`);
    for (const mode of goal.failureModes) {
      check(goalMisconceptions.has(mode.misconceptionId),
        `${goal.id} 的失败模式引用了不属于本目标的误解 ${mode.misconceptionId}`);
    }
    const levels = goal.evidenceRubric.map((item) => item.level);
    check(levels.length === 3 && new Set(levels).size === 3
      && ['meets', 'approaching', 'needs-support'].every((level) => levels.includes(level)),
      `${goal.id} 的证据量规必须正好包含 meets、approaching、needs-support 三档`);
  }

  const flowTotal = plan.lessonFlow.reduce((total, beat) => total + beat.minutes, 0);
  const budgetTotal = Object.values(plan.timeBudget).reduce((total, value) => total + value, 0);
  check(flowTotal === budgetTotal,
    `课时流程合计 ${flowTotal} 分钟与时间预算 ${budgetTotal} 分钟不一致`);
  check(flowTotal <= input.duration, '课时流程超过总时长');
  check(flowTotal >= Math.round(input.duration * 0.8),
    `课时流程只安排了 ${flowTotal}/${input.duration} 分钟，至少应安排 ${Math.round(input.duration * 0.8)} 分钟`);
  const phases = new Set(plan.lessonFlow.map((beat) => beat.phase));
  for (const phase of ['launch', 'practice', 'transfer']) {
    check(phases.has(phase), `课时流程缺少 ${phase} 环节`);
  }
  const goalIds = new Set(plan.goals.map((goal) => goal.id));
  for (const beat of plan.lessonFlow) {
    for (const id of unique(beat.goalIds, `${beat.id} 的目标`)) {
      check(goalIds.has(id), `${beat.id} 引用了未知目标 ${id}`);
    }
  }
  for (const goal of plan.goals) {
    check(plan.lessonFlow.some((beat) => beat.goalIds.includes(goal.id)), `目标 ${goal.id} 没有被任何课时流程引用`);
  }
}

export function validateLearningPlan(plan, input) {
  const v2 = plan?.planVersion === 2;
  checkShape(plan, v2 ? LEARNING_PLAN_V2_SCHEMA : LEARNING_PLAN_SCHEMA, 'learningPlan');
  if (input.learningGoals.length) {
    exactIds(plan.goals.map((goal) => goal.id), goalIds(input), '学习目标');
  } else {
    check(plan.goals.length >= 1 && plan.goals.length <= 4, '场景数量应为 1–4');
    check(plan.goals.every((goal, index) => goal.id === `goal.${index + 1}`), '场景目标 ID 需按 goal.1、goal.2 顺序连续编号');
    check(plan.goals.length >= sceneFloor(input.duration),
      `${input.duration} 分钟课程至少需要 ${sceneFloor(input.duration)} 个场景，当前只有 ${plan.goals.length} 个`);
  }
  const methodIds = new Set(methods.map((method) => method.id));
  for (const methodId of [plan.primaryMethodId, ...plan.goals.map((goal) => goal.methodId)]) {
    check(methodIds.has(methodId), `教学法 ${methodId} 不在方法库中`);
  }
  check(plan.goals.some((goal) => goal.methodId === plan.primaryMethodId), '至少一个目标需要使用章节主方法');
  check(plan.knowledgePoints.length <= knowledgeLimit(input.duration), '知识点数量超出当前课时建议上限');
  const kpIds = unique(plan.knowledgePoints.map((point) => point.id), '知识点');
  const assigned = new Set();
  const sceneOf = new Map();
  for (const goal of plan.goals) {
    if (goal.format === 'branch') {
      check(isBranchLookup(`${input.course} ${goal.objective}`) && isBranchLookup(`B+ 树 ${goal.learnerAction} ${goal.evidence}`),
        'branch 仅适用于用 B+ 树分隔键定位叶页的目标');
    }
    if (goal.format === 'cpu-datapath') {
      check(isCpuDatapathTopic(`${input.course} ${goal.objective} ${goal.learnerAction}`),
        '指令调试台适用于 ADD/SUB、寄存器读取、ALU 运算与写回目标');
    }
    for (const id of unique(goal.knowledgePointIds, goal.id)) {
      check(kpIds.has(id), `${goal.id} 引用了未知知识点 ${id}`);
      check(!sceneOf.has(id), `知识点 ${id} 跨场景重复出现，场景之间应各用独立知识点`);
      sceneOf.set(id, goal.id);
      assigned.add(id);
    }
  }
  check(assigned.size === kpIds.size, '存在未关联学习目标的知识点');
  if (plan.goals.length > 1) {
    const sceneIndex = new Map(plan.goals.map((goal, index) => [goal.id, index]));
    for (const point of plan.knowledgePoints) {
      const pointScene = sceneIndex.get(sceneOf.get(point.id));
      check(point.prerequisites.every((id) => sceneIndex.get(sceneOf.get(id)) <= pointScene),
        `知识点 ${point.id} 的先修出现在后面的场景，场景顺序不符合知识依赖`);
    }
  }
  const pending = new Map(plan.knowledgePoints.map((point) => [point.id, point.prerequisites]));
  const visited = new Set();
  while (pending.size) {
    const ready = [...pending].filter(([, prerequisites]) => prerequisites.every((id) => visited.has(id)));
    check(ready.length > 0, '知识点前置关系有环或引用了未知 ID');
    for (const [id] of ready) {
      pending.delete(id);
      visited.add(id);
    }
  }
  check(Object.values(plan.timeBudget).reduce((total, value) => total + value, 0) <= input.duration, '活动时间之和超过总课时');
  if (v2) validatePlanDepth(plan, input);
}

export function validateWorldCandidates(result, plan, resources) {
  checkShape(result, WORLD_CANDIDATES_SCHEMA, 'worldPlans');
  unique(result.candidates.map((candidate) => candidate.approach), '候选的任务组织方式');
  unique(result.candidates.map((candidate) => candidate.islands.map(({ grammar, oneLine }) =>
    `${grammar}:${oneLine.trim()}`).join('|')), '候选的站点与任务');
  for (const candidate of result.candidates) validateWorldCandidate(candidate, plan, resources);
}

export function validateWorldCandidate(candidate, plan, resources) {
  checkShape(candidate, WORLD_CANDIDATES_SCHEMA.properties.candidates.items, 'worldPlan');
  const islandIds = unique(candidate.islands.map((island) => island.id), candidate.title);
  exactIds(candidate.islands.flatMap((island) => island.goalIds), plan.goals.map((goal) => goal.id), '世界方案的目标覆盖');
  exactIds(candidate.islands.flatMap((island) => island.knowledgePointIds), plan.knowledgePoints.map((point) => point.id), '知识点归属');
  const visited = new Set([candidate.islands[0].id]);
  const edges = new Set();
  for (const { from, to } of candidate.paths) {
    const edge = `${from}→${to}`;
    check(islandIds.has(from) && islandIds.has(to) && from !== to && !edges.has(edge), `无效或重复的岛屿路径 ${edge}`);
    edges.add(edge);
  }
  for (let pass = 0; pass < islandIds.size; pass += 1) {
    for (const { from, to } of candidate.paths) if (visited.has(from)) visited.add(to);
  }
  check(visited.size === islandIds.size, `${candidate.title} 存在从起点无法到达的岛`);
  const islandIndex = new Map(candidate.islands.flatMap((island, index) =>
    island.knowledgePointIds.map((id) => [id, index])));
  for (const point of plan.knowledgePoints) {
    check(point.prerequisites.every((id) => islandIndex.get(id) <= islandIndex.get(point.id)),
      `${candidate.title} 把 ${point.id} 排在了先修知识之前`);
  }
  for (const island of candidate.islands) {
    for (const id of unique(island.resourceIds, island.id)) {
      const resource = resources.find((item) => item.id === id);
      const kitGrammar = resource?.tags?.find((tag) => tag.startsWith('kit.'))?.slice(4);
      const resourceGrammar = resource?.grammar || kitGrammar;
      check(resource && (!resourceGrammar || resourceGrammar === island.grammar), `${island.id} 引用不适用的资源 ${id}`);
    }
    for (const goal of plan.goals.filter((item) => island.goalIds.includes(item.id))) {
      check(goal.knowledgePointIds.every((id) => island.knowledgePointIds.includes(id)), `${island.id} 缺少 ${goal.id} 对应的知识点`);
    }
  }
}

export function compileOutline(plan, candidate, input) {
  return {
    planId: randomUUID(),
    input,
    title: candidate.title,
    subtitle: candidate.premise,
    subjectArea: plan.subjectArea,
    audience: input.audience,
    estimatedMinutes: input.duration,
    bigIdea: plan.bigIdea,
    essentialQuestions: plan.essentialQuestions,
    teachingPlan: plan,
    formats: formatRules(plan.goals.map((goal) => goal.format)),
    methodNames: Object.fromEntries(methods.filter((method) =>
      plan.goals.some((goal) => goal.methodId === method.id)).map((method) => [method.id, method.name])),
    worldPlan: { approach: candidate.approach, resourceGaps: candidate.resourceGaps },
    knowledgePoints: plan.knowledgePoints,
    islands: candidate.islands.map((island, index) => ({
      ...island,
      position: { x: 26 + (index % 2) * 48, y: 29 + Math.floor(index / 2) * 42 },
      radius: 11,
    })),
    paths: candidate.paths,
    acts: [{ id: 'act.1', title: candidate.title, goal: plan.bigIdea, islandIds: candidate.islands.map((island) => island.id) }],
    assessments: plan.goals.map((goal) => {
      const meets = (goal.evidenceRubric || []).find((item) => item.level === 'meets')?.descriptor;
      const criteria = [meets || goal.evidence];
      if (goal.evidence && goal.evidence !== meets) criteria.push(goal.evidence);
      return {
        id: `ab.${goal.id}`,
        goalId: goal.id,
        type: assessmentByFormat[goal.format] || 'performance-task',
        gate: false,
        knowledgePointIds: goal.knowledgePointIds,
        description: goal.evidence,
        criteria,
        misconceptionIds: (goal.misconceptions || []).map((item) => item.id),
        transfer: goal.transfer,
      };
    }),
    warnings: plan.warnings,
  };
}

export function islandContext(outline, island) {
  const plan = outline.teachingPlan;
  const goals = plan.goals.filter((goal) => island.goalIds.includes(goal.id));
  const goalIds = new Set(goals.map((goal) => goal.id));
  const pointIds = new Set(goals.flatMap((goal) => goal.knowledgePointIds));
  return {
    goals,
    rules: formatRules(goals.map((goal) => goal.format), true),
    blueprints: outline.assessments.filter((assessment) => island.goalIds.includes(assessment.goalId)),
    resources: planningResources(outline.input, plan).filter((item) => island.resourceIds.includes(item.id)),
    premise: outline.subtitle,
    layout: { id: island.layout, description: layouts[island.layout] },
    playableGoalIds: goals.filter((goal) => gameplayRules[goal.format].playable).map((goal) => goal.id),
    knowledgePoints: plan.knowledgePoints.filter((point) => pointIds.has(point.id)),
    lessonFlow: (plan.lessonFlow || []).filter((beat) => beat.goalIds.some((id) => goalIds.has(id))),
  };
}

export function validatePlannedWorld(world, island, context) {
  checkShape(world, PLANNED_WORLD_SCHEMA, 'world');
  check(world.islandId === island.id && world.grammar === island.grammar && world.interface.layout === island.layout, '单岛 ID、场景形态或布局与已选方案不一致');
  const entities = unique(world.entities.map((entity) => entity.id), '实体');
  const interactions = unique(world.interactions.map((interaction) => interaction.id), '交互');
  const assessments = unique(world.assessments.map((assessment) => assessment.id), '单岛评估');
  const assets = new Set(context.resources.filter((item) => ['image', 'model'].includes(item.kind)).map((item) => item.id));
  for (const entity of world.entities) {
    check(!entity.assetId || assets.has(entity.assetId), `实体 ${entity.id} 引用了本岛清单外的媒体文件`);
  }
  for (const item of world.interactions) check(entities.has(item.target), `${item.id} 引用了未知实体 ${item.target}`);
  exactIds(world.assessments.map((item) => item.blueprintId), context.blueprints.map((item) => item.id), '单岛评估蓝图');
  for (const assessment of world.assessments) {
    const blueprint = context.blueprints.find((item) => item.id === assessment.blueprintId);
    check(assessment.type === blueprint.type && assessment.gate === blueprint.gate, `${assessment.id} 更改了蓝图评估类型或门禁策略`);
  }
  exactIds(world.coverage.map((entry) => entry.goalId), context.goals.map((goal) => goal.id), '单岛学习目标');
  const routeGoalIds = new Set(context.goals.filter((goal) => goal.format === 'route').map((goal) => goal.id));
  const supportedRouteTargets = routeGoalIds.size ? routeTargets(world) : new Set();
  check(!routeGoalIds.size || supportedRouteTargets.size >= 3, '路线目标需要至少 3 个具有交互的路线实体');
  for (const entry of world.coverage) {
    check(interactions.has(entry.interactionId) && assessments.has(entry.assessmentId), `${entry.goalId} 缺少有效交互或评估引用`);
    const assessment = world.assessments.find((item) => item.id === entry.assessmentId);
    check(context.blueprints.some((item) => item.id === assessment.blueprintId && item.goalId === entry.goalId), `${entry.goalId} 的评估绑定到了其他目标`);
    if (routeGoalIds.has(entry.goalId)) {
      const interaction = world.interactions.find((item) => item.id === entry.interactionId);
      check(supportedRouteTargets.has(interaction.target), `${entry.goalId} 的评估必须覆盖实际可操作的路线实体`);
    }
  }
}
