import { readFileSync } from 'node:fs';

/**
 * ActivitySpec 合同层（Agent A）。
 *
 * 职责边界：
 * - 只定义“如何执行一个教学活动”的机器可读合同；
 * - 教学正文（知识点、目标、误解、量规）仍由 Learning Plan V2 唯一拥有，
 *   本文件只保存 goalId / knowledgePointIds / misconceptionIds / assessmentId 引用；
 * - 机制是否可用由 Mechanic Registry 唯一判定，ActivitySpec 不保存机制状态。
 */

export const ACTIVITY_SPEC_VERSION = '1.0';
export const ACTIVITY_SPEC_CONTRACT = 'activity-spec';

/** 单一教学模式。secondaryModes 只允许出现在 PedagogicalPlan。 */
export const TEACHING_MODES = Object.freeze(['exploration', 'simulation', 'challenge']);

/** 基础活动格式。 */
export const ACTIVITY_FORMATS = Object.freeze([
  'inspect',
  'classify',
  'compare',
  'sequence',
  'experiment',
  'diagnose',
  'construct',
  'solve',
  'explain',
  'quiz',
]);

/** 机器可读操作原语。机制声明自己支持的动作子集，ActivitySpec 只能使用子集。 */
export const ACTIVITY_ACTIONS = Object.freeze([
  'observe',
  'inspect',
  'select',
  'multi-select',
  'classify',
  'compare',
  'order',
  'predict',
  'set-parameter',
  'run',
  'step',
  'apply-row-op',
  'adjust',
  'construct',
  'diagnose',
  'explain',
  'submit',
  'retry',
]);

export const SCENE_ANCHORS = Object.freeze(['back', 'left', 'right', 'front']);
export const PROGRESSION_GATES = Object.freeze(['none', 'assessment']);

export const ACTIVITY_FORMAT_CATALOG = Object.freeze({
  inspect: {
    label: '观察识别',
    intent: '先看清对象、结构与可观察特征，再作判断。',
    evidence: '能指出决定判断的可观察特征，而不是凭印象作答。',
  },
  classify: {
    label: '分类辨析',
    intent: '按明确标准归类样本，并处理边界情况。',
    evidence: '分类一致，并能说明决定归属的特征。',
  },
  compare: {
    label: '对照比较',
    intent: '在共同维度上对齐两个对象，找出关键差异。',
    evidence: '给出对齐后的差异和一个失效情境。',
  },
  sequence: {
    label: '顺序编排',
    intent: '按依赖关系安排步骤或工序。',
    evidence: '顺序满足依赖，并能指出首个冲突。',
  },
  experiment: {
    label: '变量实验',
    intent: '控制变量、改变输入并解释可观察结果。',
    evidence: '保留对照记录，说明结果对假设的支持程度。',
  },
  diagnose: {
    label: '故障诊断',
    intent: '从症状提出假设，用最小检查定位原因。',
    evidence: '留下关键检查结果与排除理由，并在修复后复测。',
  },
  construct: {
    label: '结构搭建',
    intent: '在约束内组合部件或关系，使系统满足功能。',
    evidence: '结构满足约束，并通过至少两个功能测试。',
  },
  solve: {
    label: '独立求解',
    intent: '在没有逐步支架的情况下完成同类任务。',
    evidence: '独立完成的结果正确，并能报告关键中间量。',
  },
  explain: {
    label: '讲解复述',
    intent: '用自己的话解释关系、条件与适用边界。',
    evidence: '解释覆盖必需关系，并能给出反例。',
  },
  quiz: {
    label: '辨析测验',
    intent: '快速检查概念辨析与单步判断。',
    evidence: '记录首次判断与变式表现，干扰项对应具体误解。',
  },
});

export const ACTIVITY_ACTION_CATALOG = Object.freeze({
  observe: '观察场景',
  inspect: '查看对象',
  select: '单选',
  'multi-select': '多选',
  classify: '归类',
  compare: '对照标记',
  order: '排序',
  predict: '先预测',
  'set-parameter': '设置参数',
  run: '运行',
  step: '推进一步',
  'apply-row-op': '执行行变换',
  adjust: '调整变量',
  construct: '搭建',
  diagnose: '检查定位',
  explain: '口头或文字解释',
  submit: '提交',
  retry: '重试',
});

/**
 * Validator Registry：运行时校验器的唯一索引。
 * status 表示该校验器是否已有可执行实现；ActivitySpec 只引用 id，不复制实现。
 * planned 校验器是集成阶段的预留实现位，不允许被标记为可用。
 */
export const VALIDATORS = Object.freeze({
  'route.order': {
    id: 'route.order',
    version: '1.0.0',
    status: 'available',
    owner: 'runtime/route',
    entry: 'game-vite/src/game/KnowledgeGame.ts',
    evaluates: '实体通行顺序、首次错误与提示使用。',
  },
  'branch.lookup': {
    id: 'branch.lookup',
    version: '1.0.0',
    status: 'available',
    owner: 'runtime/branch',
    entry: 'lib/branch-rules.js',
    evaluates: '每轮叶页选择、目标键落点与首次错误。',
  },
  'cpu.rounds': {
    id: 'cpu.rounds',
    version: '1.0.0',
    status: 'available',
    owner: 'runtime/cpu',
    entry: 'game-vite/src/cpu/engine.ts',
    evaluates: '取指、源寄存器、ALU 运算、写回与证据记录。',
  },
  'matrix.legal-operation': {
    id: 'matrix.legal-operation',
    version: '1.0.0',
    status: 'available',
    owner: 'Agent E（矩阵课堂集成）',
    entry: 'game-vite/src/activities/matrix-board.ts',
    evaluates: '三类初等行变换的合法性判断、边界样本与选择证据。',
  },
  'matrix.row-echelon': {
    id: 'matrix.row-echelon',
    version: '1.0.0',
    status: 'available',
    owner: 'Agent E（矩阵课堂集成）',
    entry: 'game-vite/src/activities/matrix-board.ts',
    evaluates: '行变换合法性、行阶梯形、主元列与所报秩。',
  },
  'matrix.rank-report': {
    id: 'matrix.rank-report',
    version: '1.0.0',
    status: 'available',
    owner: 'Agent E（矩阵课堂集成）',
    entry: 'game-vite/src/activities/matrix-board.ts',
    evaluates: '所报秩与矩阵实际主元个数一致。',
  },
  'classify.labels': {
    id: 'classify.labels',
    version: '0.1.0',
    status: 'planned',
    owner: '集成阶段（分类运行时）',
    entry: 'game-vite/src/activities/inspect-classify.ts',
    evaluates: '分类标签、边界样本与理由。',
  },
  'parameter.target-range': {
    id: 'parameter.target-range',
    version: '0.1.0',
    status: 'planned',
    owner: '集成阶段（参数运行时）',
    entry: 'game-vite/src/activities/parameter-adjustment.ts',
    evaluates: '参数调整轨迹、目标区间与预测记录。',
  },
  'submit.payload': {
    id: 'submit.payload',
    version: '0.1.0',
    status: 'planned',
    owner: '集成阶段（提交校验运行时）',
    entry: 'game-vite/src/activities/submit-validate.ts',
    evaluates: '按 assessment evidenceFields 校验提交负载。',
  },
});

export const VALIDATOR_IDS = Object.freeze(Object.keys(VALIDATORS));

export function getValidator(validatorId) {
  return Object.hasOwn(VALIDATORS, validatorId) ? VALIDATORS[validatorId] : null;
}

export const ACTIVITY_SPEC_SCHEMA = JSON.parse(
  readFileSync(new URL('../content/activity-spec.schema.json', import.meta.url), 'utf8'),
);

// ---------------------------------------------------------------------------
// 结构校验：只覆盖合同实际使用到的 JSON Schema 子集，避免引入第三方依赖。
// ---------------------------------------------------------------------------

function resolveRef(ref, root) {
  if (typeof ref !== 'string' || !ref.startsWith('#/')) throw new Error(`不支持的 schema 引用 ${ref}`);
  return ref.slice(2).split('/').reduce((node, key) => (node == null ? node : node[key]), root);
}

function typeOf(value) {
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return typeof value;
}

function matchesType(value, type) {
  if (type === 'integer') return Number.isInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  return typeOf(value) === type;
}

function validateNode(value, schema, path, errors, root) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.$ref) {
    validateNode(value, resolveRef(schema.$ref, root), path, errors, root);
    return;
  }
  const label = path || 'activitySpec';
  if (schema.type && !matchesType(value, schema.type)) {
    errors.push({ code: 'invalid-type', path: label, message: `${label} 需要 ${schema.type}` });
    return;
  }
  if (schema.const !== undefined && value !== schema.const) {
    errors.push({ code: 'invalid-const', path: label, message: `${label} 必须等于 ${JSON.stringify(schema.const)}` });
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push({ code: 'invalid-enum', path: label, message: `${label} 不在允许的枚举中：${schema.enum.join(', ')}` });
  }
  if (matchesType(value, 'object')) {
    const properties = schema.properties || {};
    for (const key of schema.required || []) {
      if (!Object.hasOwn(value, key)) {
        errors.push({ code: 'missing-field', path: `${label}.${key}`, message: `${label} 缺少 ${key}` });
      }
    }
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(properties, key)) {
        if (schema.additionalProperties === false) {
          errors.push({ code: 'unknown-field', path: `${label}.${key}`, message: `${label} 包含未知字段 ${key}` });
        }
        continue;
      }
      validateNode(value[key], properties[key], `${label}.${key}`, errors, root);
    }
  } else if (matchesType(value, 'array')) {
    if (value.length < (schema.minItems ?? 0)) {
      errors.push({ code: 'too-few-items', path: label, message: `${label} 至少需要 ${schema.minItems} 项` });
    }
    if (value.length > (schema.maxItems ?? Infinity)) {
      errors.push({ code: 'too-many-items', path: label, message: `${label} 最多允许 ${schema.maxItems} 项` });
    }
    value.forEach((item, index) => validateNode(item, schema.items, `${label}[${index}]`, errors, root));
  } else if (typeof value === 'string') {
    if (value.length < (schema.minLength ?? 0)) {
      errors.push({ code: 'too-short', path: label, message: `${label} 至少需要 ${schema.minLength} 个字符` });
    }
    if (value.length > (schema.maxLength ?? Infinity)) {
      errors.push({ code: 'too-long', path: label, message: `${label} 不能超过 ${schema.maxLength} 个字符` });
    }
    if (schema.pattern && !new RegExp(schema.pattern).test(value)) {
      errors.push({ code: 'pattern-mismatch', path: label, message: `${label} 格式不匹配 ${schema.pattern}` });
    }
  } else if (typeof value === 'number') {
    if (value < (schema.minimum ?? -Infinity)) {
      errors.push({ code: 'below-minimum', path: label, message: `${label} 不能小于 ${schema.minimum}` });
    }
    if (value > (schema.maximum ?? Infinity)) {
      errors.push({ code: 'above-maximum', path: label, message: `${label} 不能大于 ${schema.maximum}` });
    }
  }
}

// ---------------------------------------------------------------------------
// 场景索引：ActivitySpec 只引用场景对象 id，不复制场景内容。
// ---------------------------------------------------------------------------

export function sceneObjectIndex(scene, { sceneId } = {}) {
  if (!scene || typeof scene !== 'object' || Array.isArray(scene)) return null;
  const composition = scene.composition && typeof scene.composition === 'object' ? scene.composition : scene;
  const focal = composition.focal && typeof composition.focal === 'object' ? composition.focal : null;
  const props = Array.isArray(composition.props) ? composition.props : [];
  const entities = Array.isArray(scene.entities) ? scene.entities : [];
  const objects = [];
  if (focal) {
    objects.push({
      id: 'scene.focal',
      kind: String(focal.kind || 'diagram-board'),
      role: 'focal',
      title: String(focal.title || ''),
      anchor: focal.placement || 'back',
      data: focal.data && typeof focal.data === 'object' ? focal.data : {},
    });
  }
  props.forEach((prop, index) => {
    if (!prop || typeof prop !== 'object') return;
    objects.push({
      id: `scene.prop.${index + 1}`,
      kind: String(prop.kind || 'board'),
      role: 'prop',
      title: String(prop.title || ''),
      anchor: prop.placement || 'back',
      data: {},
    });
  });
  entities.forEach((entity) => {
    if (!entity || typeof entity.id !== 'string' || !entity.id.trim()) return;
    objects.push({
      id: entity.id,
      kind: 'entity',
      role: String(entity.role || 'interactable'),
      title: String(entity.label || entity.id),
      anchor: null,
      data: {},
    });
  });
  return {
    sceneId: sceneId || scene.id || scene.islandId || scene.sceneId || 'scene.main',
    objects,
    focal: objects.find((object) => object.role === 'focal') || null,
  };
}

export function getSceneObject(sceneIndex, objectId) {
  if (!sceneIndex || typeof objectId !== 'string') return null;
  return sceneIndex.objects.find((object) => object.id === objectId) || null;
}

/**
 * 把机制声明的能力字符串映射到场景事实。
 * 返回 true/false；不认识的能力返回 null（由调用方决定是否忽略）。
 */
export function sceneSupportsCapability(sceneIndex, capability) {
  if (typeof capability !== 'string') return null;
  if (capability.startsWith('scene.focal:')) {
    const kind = capability.slice('scene.focal:'.length);
    return Boolean(sceneIndex?.focal && sceneIndex.focal.kind === kind);
  }
  const entityMinimum = capability.match(/^scene\.entities\.min(\d+)$/);
  if (entityMinimum) {
    if (!sceneIndex) return false;
    const count = sceneIndex.objects.filter((object) => object.kind === 'entity').length;
    return count >= Number(entityMinimum[1]);
  }
  if (capability === 'scene.anchor') return Boolean(sceneIndex?.focal);
  return null;
}

export function describeScene(sceneIndex) {
  if (!sceneIndex) return { sceneId: null, focal: null, entities: [], props: [] };
  return {
    sceneId: sceneIndex.sceneId,
    focal: sceneIndex.focal ? { id: sceneIndex.focal.id, kind: sceneIndex.focal.kind, title: sceneIndex.focal.title } : null,
    entities: sceneIndex.objects.filter((object) => object.kind === 'entity').map(({ id, role, title }) => ({ id, role, title })),
    props: sceneIndex.objects.filter((object) => object.role === 'prop').map(({ id, kind, title }) => ({ id, kind, title })),
  };
}

// ---------------------------------------------------------------------------
// 评估索引：只建立引用，不生成新的评估标准。
// ---------------------------------------------------------------------------

export function buildAssessmentIndex(plan, assessments = []) {
  const index = new Map();
  for (const assessment of assessments || []) {
    if (!assessment || typeof assessment.id !== 'string') continue;
    index.set(assessment.id, {
      id: assessment.id,
      goalId: typeof assessment.goalId === 'string' ? assessment.goalId : null,
      type: assessment.type || null,
      knowledgePointIds: Array.isArray(assessment.knowledgePointIds) ? assessment.knowledgePointIds : [],
    });
  }
  for (const goal of plan?.goals || []) {
    const id = `ab.${goal.id}`;
    if (index.has(id)) continue;
    index.set(id, {
      id,
      goalId: goal.id,
      type: 'performance-task',
      knowledgePointIds: Array.isArray(goal.knowledgePointIds) ? goal.knowledgePointIds : [],
      derived: true,
    });
  }
  return index;
}

// ---------------------------------------------------------------------------
// 语义校验：引用完整性 + 机制/场景/校验器一致性。
// ---------------------------------------------------------------------------

function uniqueValues(values) {
  return new Set(values).size === values.length;
}

/**
 * @param {object} spec ActivitySpec
 * @param {object} [context]
 * @param {object} [context.plan] Learning Plan V2
 * @param {string} [context.planId]
 * @param {object} [context.registry] Mechanic Registry
 * @param {object} [context.scene] 场景对象（world 或 game scene）
 * @param {object} [context.sceneIndex] 已构建的场景索引
 * @param {Iterable<string>} [context.activityIds] 同一教学计划内的活动 id
 * @param {Array} [context.assessments] 原有评估体系（outline.assessments）
 * @param {object} [context.assessmentIndex]
 * @returns {{ ok: boolean, errors: Array<{code: string, path: string, message: string}>, warnings: string[] }}
 */
export function validateActivitySpec(spec, context = {}) {
  const errors = [];
  const warnings = [];
  validateNode(spec, ACTIVITY_SPEC_SCHEMA, 'activitySpec', errors, ACTIVITY_SPEC_SCHEMA);
  if (errors.length) return { ok: false, errors, warnings };

  const add = (code, path, message) => errors.push({ code, path, message });
  const teaching = spec.teaching;
  const interaction = spec.interaction;

  // 1. 教学引用
  let goal = null;
  if (context.plan) {
    const plan = context.plan;
    if (plan.planVersion !== spec.planRef.planVersion) {
      add('plan-mismatch', 'planRef.planVersion', `ActivitySpec 引用 planVersion ${spec.planRef.planVersion}，实际为 ${plan.planVersion}`);
    }
    if (context.planId && context.planId !== spec.planRef.planId) {
      add('plan-mismatch', 'planRef.planId', 'ActivitySpec 的 planId 与当前教学计划不一致');
    }
    const goals = new Map((plan.goals || []).map((item) => [item.id, item]));
    goal = goals.get(teaching.goalId) || null;
    if (!goal) {
      add('unknown-goal', 'teaching.goalId', `教学目标 ${teaching.goalId} 不存在于当前 Learning Plan`);
    }
    const knowledgePoints = new Map((plan.knowledgePoints || []).map((item) => [item.id, item]));
    if (!uniqueValues(teaching.knowledgePointIds)) {
      add('duplicate-reference', 'teaching.knowledgePointIds', 'knowledgePointIds 包含重复 id');
    }
    for (const knowledgePointId of teaching.knowledgePointIds) {
      if (!knowledgePoints.has(knowledgePointId)) {
        add('unknown-knowledge-point', 'teaching.knowledgePointIds', `知识点 ${knowledgePointId} 不存在于当前 Learning Plan`);
      } else if (goal && !goal.knowledgePointIds.includes(knowledgePointId)) {
        add('foreign-knowledge-point', 'teaching.knowledgePointIds', `知识点 ${knowledgePointId} 不属于目标 ${goal.id}`);
      }
    }
    if (goal) {
      const allowedMisconceptions = new Set((goal.misconceptions || []).map((item) => item.id));
      for (const misconceptionId of teaching.misconceptionIds) {
        if (!allowedMisconceptions.has(misconceptionId)) {
          add('foreign-misconception', 'teaching.misconceptionIds', `误解 ${misconceptionId} 不属于目标 ${goal.id}`);
        }
      }
      for (const ref of spec.feedback.misconceptionRefs) {
        if (!allowedMisconceptions.has(ref.misconceptionId)) {
          add('foreign-misconception', 'feedback.misconceptionRefs', `反馈引用了不属于目标 ${goal.id} 的误解 ${ref.misconceptionId}`);
        }
      }
    }
  } else if (!uniqueValues(teaching.knowledgePointIds)) {
    add('duplicate-reference', 'teaching.knowledgePointIds', 'knowledgePointIds 包含重复 id');
  }
  if (!uniqueValues(teaching.misconceptionIds)) {
    add('duplicate-reference', 'teaching.misconceptionIds', 'misconceptionIds 包含重复 id');
  }
  if (!uniqueValues(interaction.actions)) {
    add('duplicate-reference', 'interaction.actions', 'actions 包含重复项');
  }

  // 2. 机制一致性（可用性不在这里判断，由 Registry 与 resolveActivityPlayability 决定）
  const mechanic = context.registry && typeof context.registry.get === 'function'
    ? context.registry.get(spec.mechanic.id)
    : null;
  if (context.registry && !mechanic) {
    add('unknown-mechanic', 'mechanic.id', `机制 ${spec.mechanic.id} 未在 Mechanic Registry 注册`);
  }
  if (mechanic) {
    if (mechanic.version !== spec.mechanic.version) {
      add('mechanic-version-mismatch', 'mechanic.version', `机制 ${mechanic.id} 的注册版本是 ${mechanic.version}，合同写的是 ${spec.mechanic.version}`);
    }
    if (!mechanic.supportedModes.includes(teaching.mode)) {
      add('unsupported-mode', 'teaching.mode', `机制 ${mechanic.id} 不支持模式 ${teaching.mode}`);
    }
    if (!mechanic.supportedFormats.includes(teaching.format)) {
      add('unsupported-format', 'teaching.format', `机制 ${mechanic.id} 不支持活动格式 ${teaching.format}`);
    }
    if (mechanic.validatorId !== interaction.validatorId) {
      add('validator-mismatch', 'interaction.validatorId', `机制 ${mechanic.id} 绑定校验器 ${mechanic.validatorId}`);
    }
    for (const action of interaction.actions) {
      if (!mechanic.actions.includes(action)) {
        add('unsupported-action', 'interaction.actions', `机制 ${mechanic.id} 不支持操作 ${action}`);
      }
    }
    if (!interaction.actions.includes(interaction.submitAction)) {
      add('submit-action-not-declared', 'interaction.submitAction', `提交动作 ${interaction.submitAction} 未出现在 actions 中`);
    }
    for (const step of spec.task.steps) {
      if (!interaction.actions.includes(step.action)) {
        add('step-action-not-declared', `task.steps.${step.id}`, `步骤动作 ${step.action} 未出现在 interaction.actions 中`);
      }
    }
  }

  // 3. 校验器存在性
  const validator = getValidator(interaction.validatorId);
  if (!validator) {
    add('unknown-validator', 'interaction.validatorId', `校验器 ${interaction.validatorId} 不存在`);
  }
  if (spec.task.goalState.validatorId !== interaction.validatorId) {
    add('goal-state-mismatch', 'task.goalState.validatorId', 'task.goalState.validatorId 必须与 interaction.validatorId 一致');
  }
  if (spec.task.goalState.assessmentId !== spec.assessmentRef.assessmentId) {
    add('goal-state-mismatch', 'task.goalState.assessmentId', 'task.goalState.assessmentId 必须与 assessmentRef.assessmentId 一致');
  }

  // 4. 场景绑定
  const sceneIndex = context.sceneIndex || (context.scene ? sceneObjectIndex(context.scene) : null);
  if (sceneIndex) {
    if (spec.sceneBinding.sceneId !== sceneIndex.sceneId) {
      add('scene-id-mismatch', 'sceneBinding.sceneId', `ActivitySpec 绑定场景 ${spec.sceneBinding.sceneId}，实际场景是 ${sceneIndex.sceneId}`);
    }
    const focal = getSceneObject(sceneIndex, spec.sceneBinding.focalRef);
    if (!focal) {
      add('unknown-scene-object', 'sceneBinding.focalRef', `场景对象 ${spec.sceneBinding.focalRef} 不存在`);
    } else if (focal.role !== 'focal') {
      add('scene-role-mismatch', 'sceneBinding.focalRef', `场景对象 ${spec.sceneBinding.focalRef} 不是 focal`);
    } else if (mechanic && Array.isArray(mechanic.sceneFocalKinds) && !mechanic.sceneFocalKinds.includes(focal.kind)) {
      add('scene-kind-mismatch', 'sceneBinding.focalRef', `机制 ${mechanic.id} 不支持 focal 类型 ${focal.kind}`);
    }
    for (const entityRef of spec.sceneBinding.entityRefs) {
      const object = getSceneObject(sceneIndex, entityRef);
      if (!object) add('unknown-scene-object', 'sceneBinding.entityRefs', `场景实体 ${entityRef} 不存在`);
      else if (object.role === 'focal' || object.role === 'prop') {
        add('scene-role-mismatch', 'sceneBinding.entityRefs', `${entityRef} 不是可交互实体`);
      }
    }
    for (const propRef of spec.sceneBinding.propRefs) {
      const object = getSceneObject(sceneIndex, propRef);
      if (!object) add('unknown-scene-object', 'sceneBinding.propRefs', `场景道具 ${propRef} 不存在`);
      else if (object.role !== 'prop') add('scene-role-mismatch', 'sceneBinding.propRefs', `${propRef} 不是场景道具`);
    }
    for (const list of [spec.sceneBinding.entityRefs, spec.sceneBinding.propRefs]) {
      if (!uniqueValues(list)) add('duplicate-reference', 'sceneBinding', 'sceneBinding 包含重复对象引用');
    }
  } else {
    warnings.push('未提供场景，sceneBinding 只能做结构校验，无法验证对象是否存在。');
  }

  // 5. 评估引用
  const assessmentIndex = context.assessmentIndex
    || (context.plan ? buildAssessmentIndex(context.plan, context.assessments) : null);
  if (assessmentIndex) {
    const assessment = assessmentIndex.get(spec.assessmentRef.assessmentId);
    if (!assessment) {
      add('unknown-assessment', 'assessmentRef.assessmentId', `评估 ${spec.assessmentRef.assessmentId} 不存在于当前评估体系`);
    } else if (assessment.goalId && assessment.goalId !== teaching.goalId) {
      add('assessment-goal-mismatch', 'assessmentRef.assessmentId', `评估 ${assessment.id} 属于目标 ${assessment.goalId}，不是 ${teaching.goalId}`);
    }
  }

  // 6. 进度引用
  if (spec.progression.requires.includes(spec.activityId) || spec.progression.unlocks.includes(spec.activityId)) {
    add('self-reference', 'progression', '活动不能 require 或 unlock 自己');
  }
  if (context.activityIds) {
    const known = context.activityIds instanceof Set ? context.activityIds : new Set(context.activityIds);
    for (const ref of [...spec.progression.requires, ...spec.progression.unlocks]) {
      if (!known.has(ref)) add('unknown-activity-ref', 'progression', `进度引用了未知活动 ${ref}`);
    }
  }

  return { ok: errors.length === 0, errors, warnings };
}

export function assertActivitySpec(spec, context = {}) {
  const result = validateActivitySpec(spec, context);
  if (!result.ok) {
    const error = new Error(`ActivitySpec 校验失败：${result.errors.map((item) => item.message).join('；')}`);
    error.code = 'invalid_activity_spec';
    error.errors = result.errors;
    throw error;
  }
  return spec;
}

/**
 * 机制可用性 + 校验器可用性 + 场景能力 三者合成的运行时可玩性判定。
 * ActivitySpec 本身不保存任何“可玩/不可玩”状态，避免与 Registry 冲突。
 */
export function resolveActivityPlayability(spec, { registry, scene, sceneIndex } = {}) {
  const reasons = [];
  const warnings = [];
  const add = (code, message) => reasons.push({ code, message });
  const entry = registry && typeof registry.get === 'function' ? registry.get(spec.mechanic.id) : null;
  if (!entry) add('mechanic-not-registered', `机制 ${spec.mechanic.id} 未注册`);
  if (entry) {
    if (entry.status !== 'available') {
      add('mechanic-not-available', `机制 ${entry.id} 当前状态为 ${entry.status}，不能生成可玩场景`);
    }
    if (entry.version !== spec.mechanic.version) {
      add('mechanic-version-mismatch', `机制版本 ${entry.version} 与合同 ${spec.mechanic.version} 不一致`);
    }
    if (!entry.supportedModes.includes(spec.teaching.mode)) {
      add('mode-not-supported', `机制 ${entry.id} 不支持模式 ${spec.teaching.mode}`);
    }
    if (!entry.supportedFormats.includes(spec.teaching.format)) {
      add('format-not-supported', `机制 ${entry.id} 不支持格式 ${spec.teaching.format}`);
    }
  }
  const validator = getValidator(spec.interaction.validatorId);
  if (!validator) add('validator-not-found', `校验器 ${spec.interaction.validatorId} 不存在`);
  else if (validator.status !== 'available') {
    add('validator-not-available', `校验器 ${validator.id} 当前状态为 ${validator.status}`);
  }
  const index = sceneIndex || (scene ? sceneObjectIndex(scene) : null);
  if (!index) {
    warnings.push('未提供场景，跳过了场景能力核验。');
  } else if (entry) {
    const missing = (entry.requiredCapabilities || [])
      .map((capability) => ({ capability, supported: sceneSupportsCapability(index, capability) }))
      .filter((item) => item.supported === false);
    for (const item of missing) {
      add('scene-capability-missing', `机制 ${entry.id} 需要场景能力 ${item.capability}`);
    }
  }
  return {
    playable: reasons.length === 0,
    status: reasons.length === 0 ? 'playable' : 'teacher-led',
    reasons,
    warnings,
    mechanic: entry,
    validator: validator || null,
  };
}

export function describeActivitySpec(spec) {
  return {
    activityId: spec.activityId,
    goalId: spec.teaching.goalId,
    mode: spec.teaching.mode,
    format: spec.teaching.format,
    mechanic: `${spec.mechanic.id}@${spec.mechanic.version}`,
    scene: `${spec.sceneBinding.sceneId}/${spec.sceneBinding.focalRef}`,
    validatorId: spec.interaction.validatorId,
    order: spec.progression.order,
  };
}
