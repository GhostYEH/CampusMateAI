import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import {
  ACTIVITY_ACTIONS, VALIDATORS, assertActivitySpec, validateActivitySpec,
} from './activity-spec.js';
import { buildMatrixClassroomCase } from './matrix-classroom.js';

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(moduleDir, '..');
const baseSpecPath = path.join(appDir, 'data/game-spec-rank-case-review-sceneDesign.json');
const defaultTemplate = JSON.parse(fs.readFileSync(baseSpecPath, 'utf8')).gameSpec;
const ACTION_SET = new Set(ACTIVITY_ACTIONS);

export const CLASSROOM_PIPELINE_VERSION = '1.0';
export const CLASSROOM_SPEC_VERSION = '1.0';

const COLORS = {
  educational: '#69e6d4',
  interactive: '#f2a93b',
  feedback: '#ff6b6b',
  environment: '#6d8fb5',
  decoration: '#5b667a',
};
const PALETTES = {
  industrial: ['#3b4248', '#2c7a7b', '#d08a2e', '#a33b2f', '#e7dcc3'],
  historical: ['#2b2119', '#7d5533', '#c59a58', '#7d3c2e', '#efe0c2'],
  interior: ['#17232d', '#356274', '#c99752', '#874838', '#e6dfcf'],
  laboratory: ['#07131b', '#223b4b', '#45d6c8', '#f4b860', '#dffbff'],
  workshop: ['#071317', '#30474b', '#2fb7b3', '#f2a93b', '#d9fff8'],
  archive: ['#160f0a', '#3f2d20', '#c59b5b', '#8fb7c7', '#f4e4c1'],
  studio: ['#0b0b18', '#29304f', '#7f7cff', '#f2a93b', '#e8e6ff'],
  theater: ['#140b12', '#3c2439', '#d98a5f', '#e6c76f', '#ffe9d6'],
};

const FORMAT_BY_INTERACTION = {
  inspection: 'inspect',
  simulation: 'experiment',
  sequencing: 'sequence',
  diagnosis: 'diagnose',
  'decision-making': 'quiz',
  challenge: 'solve',
  classification: 'classify',
  matching: 'compare',
  construction: 'construct',
};

export function buildTeachingPlan(learningDesign) {
  if (!learningDesign?.designId) throw new Error('缺少 LearningDesign designId');
  return {
    planVersion: 2,
    planId: learningDesign.designId,
    goals: (learningDesign.learningObjectives || []).map((goal) => ({
      id: goal.objectiveId,
      knowledgePointIds: goal.knowledgePointIds || [],
      misconceptions: (goal.misconceptionIds || []).map((id) => ({ id })),
    })),
    knowledgePoints: (learningDesign.knowledgeStructure || []).map((point) => ({
      id: point.knowledgePointId,
      title: point.title,
      type: point.type,
    })),
    assessments: (learningDesign.assessmentDesign || []).map((assessment) => ({
      id: assessment.assessmentId,
      goalId: assessment.objectiveId,
      type: assessment.assessmentType,
      knowledgePointIds: assessment.knowledgePointIds || [],
    })),
  };
}

export function compileActivitySpecs({ learningDesign, gameDesign, sceneDesign }) {
  assertSameCourse({ learningDesign, gameDesign, sceneDesign });
  const plan = buildTeachingPlan(learningDesign);
  const sceneIndex = buildSceneIndex(sceneDesign);
  const taskIds = (gameDesign.gameTasks || []).map((task) => task.taskId);
  const activityIds = taskIds.map((taskId) => activityIdForTask(taskId));
  const activities = [];
  const validations = [];

  (gameDesign.gameTasks || []).forEach((task, index) => {
    const activityId = activityIds[index];
    const interaction = task.interaction || {};
    const actions = uniqueActions(interaction.actions, interaction.submitAction);
    const validatorId = task.validationRule?.validatorId || 'submit.payload';
    const format = FORMAT_BY_INTERACTION[task.taskType] || 'quiz';
    const mode = ['exploration', 'simulation', 'challenge'].includes(task.mode) ? task.mode : 'challenge';
    const sceneObjectIds = Array.isArray(task.sceneObjectIds) ? task.sceneObjectIds : [];
    const entityRefs = sceneObjectIds
      .filter((id) => sceneIndex.objects.some((object) => object.id === id && object.role === 'interactable'))
      .slice(0, 8);
    const propRefs = (sceneDesign.props || []).slice(0, 2).map((_, propIndex) => `scene.prop.${propIndex + 1}`);
    const evidenceFields = (task.validationRule?.evidenceFields || ['submitted']).slice(0, 8);
    const spec = {
      activitySpecVersion: '1.0',
      activityId,
      planRef: { planId: learningDesign.designId, planVersion: 2 },
      teaching: {
        goalId: task.objectiveId,
        knowledgePointIds: (task.relatedKnowledgePoints || []).slice(0, 3),
        misconceptionIds: (task.misconceptionIds || []).slice(0, 3),
        mode,
        format,
        rationale: truncate(task.description || '按任务证据组织的课堂活动。', 600, 12),
      },
      mechanic: {
        id: validatorId.startsWith('matrix.') ? 'matrix-row-ops' : `generic-${format}`,
        version: '1.0.0',
        config: {
          sourceTaskId: task.taskId,
          requiredActions: interaction.actions || [],
          validationRef: validatorId,
        },
      },
      sceneBinding: {
        sceneId: sceneDesign.sceneDesignId,
        focalRef: sceneIndex.focalRef,
        entityRefs,
        propRefs,
        anchor: 'back',
      },
      interaction: {
        actions,
        inputSchema: interaction.inputSchema || { type: 'object', additionalProperties: true },
        validatorId,
        submitAction: 'submit',
      },
      task: {
        initialState: { status: 'ready', taskId: task.taskId },
        goalState: {
          validatorId,
          assessmentId: task.assessmentId,
          evidenceFields,
        },
        constraints: constraintsForTask(task),
        steps: buildSteps(task, actions),
      },
      feedback: {
        success: truncate(task.successFeedback || '任务完成，证据已记录。', 300),
        failure: truncate(task.failureFeedback || '未满足任务条件，请根据反馈重试。', 300),
        misconceptionRefs: (task.misconceptionIds || []).slice(0, 3).map((id) => ({ misconceptionId: id })),
      },
      assessmentRef: {
        assessmentId: task.assessmentId,
        evidenceFields,
      },
      progression: {
        order: index + 1,
        requires: index > 0 ? [activityIds[index - 1]] : [],
        unlocks: index < activityIds.length - 1 ? [activityIds[index + 1]] : [],
        gate: mode === 'challenge' ? 'assessment' : 'none',
      },
      copy: {
        title: truncate(task.title || `任务 ${index + 1}`, 60),
        instruction: truncate(task.description || '完成当前课堂任务。', 300),
        hint: truncate(task.failureFeedback || '回到本关规则卡，检查当前任务条件。', 300),
        success: truncate(task.successFeedback || '任务完成，证据已记录。', 300),
        failure: truncate(task.failureFeedback || '未满足任务条件，请重试。', 300),
      },
      telemetry: {
        events: ['activity.start', 'activity.submit', 'activity.complete'],
        metrics: ['correctOperations', 'incorrectOperations', 'hintsUsed', 'finalRank'],
      },
    };
    const validation = validateActivitySpec(spec, {
      plan,
      planId: learningDesign.designId,
      sceneIndex,
      activityIds,
      assessments: plan.assessments,
    });
    activities.push(validation.ok ? assertActivitySpec(spec, {
      plan,
      planId: learningDesign.designId,
      sceneIndex,
      activityIds,
      assessments: plan.assessments,
    }) : spec);
    validations.push({ activityId, ...validation });
  });

  return {
    plan,
    sceneIndex,
    activities,
    validations,
    summary: {
      total: activities.length,
      valid: validations.filter((item) => item.ok).length,
      invalid: validations.filter((item) => !item.ok).length,
      availableValidators: [...new Set(activities.map((item) => item.interaction.validatorId))]
        .filter((id) => VALIDATORS[id]?.status === 'available'),
      plannedValidators: [...new Set(activities.map((item) => item.interaction.validatorId))]
        .filter((id) => VALIDATORS[id]?.status === 'planned'),
    },
  };
}

export function compileClassroom({
  learningDesign,
  gameDesign,
  sceneDesign,
  template = defaultTemplate,
  caseSpec = null,
  write = null,
}) {
  assertSameCourse({ learningDesign, gameDesign, sceneDesign });
  const activityCompilation = compileActivitySpecs({ learningDesign, gameDesign, sceneDesign });
  const resolvedCase = caseSpec || resolveClassroomCase({ learningDesign, gameDesign, sceneDesign });
  const courseVersion = makeCourseVersion({
    learningDesign,
    gameDesign,
    sceneDesign,
    caseSpec: resolvedCase,
    activities: activityCompilation.activities,
  });
  const classroom = {
    classroomVersion: CLASSROOM_SPEC_VERSION,
    courseVersion,
    pipelineVersion: CLASSROOM_PIPELINE_VERSION,
    case: resolvedCase,
    activitySpecIds: activityCompilation.activities.map((activity) => activity.activityId),
  };
  const gameSpec = buildClassroomGameSpec({
    learningDesign,
    gameDesign,
    sceneDesign,
    template,
    classroom,
    caseSpec: resolvedCase,
    courseVersion,
  });
  const runtime = classifyRuntime({ caseSpec: resolvedCase, activityCompilation });
  const payload = {
    ok: true,
    contract: 'classroom-pipeline',
    pipelineVersion: CLASSROOM_PIPELINE_VERSION,
    courseVersion,
    references: {
      learningDesignId: learningDesign.designId,
      gameDesignId: gameDesign.gameDesignId,
      sceneDesignId: sceneDesign.sceneDesignId,
    },
    learningDesign,
    gameDesign,
    sceneDesign,
    teachingPlan: activityCompilation.plan,
    activities: activityCompilation.activities,
    activityValidation: activityCompilation.validations,
    activitySummary: activityCompilation.summary,
    classroom: resolvedCase,
    gameSpec,
    runtime,
  };
  if (write) {
    const specPath = writeGameSpec(gameSpec, write);
    payload.runtime.url = `/game/?spec=${encodeURIComponent(`./specs/${path.basename(specPath)}`)}`;
    payload.runtime.entry = payload.runtime.url;
    payload.runtime.specPath = specPath;
  }
  return payload;
}

export function resolveClassroomCase({ learningDesign, gameDesign, sceneDesign }) {
  const matrixTask = (gameDesign.gameTasks || []).find((task) => task.validationRule?.validatorId === 'matrix.row-echelon');
  if (matrixTask) return buildMatrixClassroomCase({ learningDesign, gameDesign, sceneDesign });
  return {
    contract: 'classroom-case',
    caseVersion: '1.0',
    activityId: `act.${gameDesign.gameDesignId}`,
    activityType: 'route-fallback',
    runtime: 'game-vite',
    title: sceneDesign.focal?.title || gameDesign.basicInformation?.title || learningDesign.basicInformation?.topic,
    subtitle: sceneDesign.focal?.subtitle || '使用现有路线课堂作为降级活动。',
    sceneRef: sceneDesign.sceneDesignId,
    learningDesignRef: learningDesign.designId,
    gameDesignRef: gameDesign.gameDesignId,
    teaching: {
      objective: learningDesign.learningObjectives?.[0]?.description || '',
      misconception: learningDesign.misconceptions?.[0]?.description || '',
      evidence: learningDesign.learningObjectives?.[0]?.expectedEvidence || '',
      transfer: learningDesign.learningObjectives?.[0]?.transfer || '',
    },
    conceptCards: [],
    levels: [],
    matrix: null,
    activityTasks: (gameDesign.gameTasks || []).slice(0, 4).map((task) => ({
      taskId: task.taskId,
      objectiveId: task.objectiveId,
      mode: task.mode,
      validatorId: task.validationRule?.validatorId || '',
    })),
    evaluation: {
      endpoint: '/api/learning-evaluation',
      contract: 'learning-evaluation',
      evidenceFields: ['taskCompletion', 'hintsUsed', 'finalResult'],
      objectives: (learningDesign.learningObjectives || []).map((goal) => ({
        objectiveId: goal.objectiveId,
        title: goal.description,
        levelId: 'route-fallback',
      })),
    },
    degradation: {
      mode: 'route-fallback',
      reason: '该学科没有已注册的专用交互 Mechanic；沿用现有 2.5D 路线课堂，不伪造专用实验或计算。',
      supported: ['场景生成', '路线观察与任务排序', '学习结果记录'],
      unsupported: ['参数化实验操作', '自动判题（除已注册 validator 外）'],
    },
  };
}

export function buildClassroomGameSpec({
  learningDesign, gameDesign, sceneDesign, template = defaultTemplate, classroom, caseSpec, courseVersion,
}) {
  const spec = structuredClone(template);
  const nodeById = new Map((sceneDesign.layout?.nodes || []).map((node) => [node.entityId, node]));
  const entityBySceneId = new Map((sceneDesign.entities || []).map((entity) => [entity.entityId, entity]));
  const routeIds = (sceneDesign.layout?.route?.nodeIds || []).filter((id) => nodeById.has(id));
  const nodeIds = routeIds.length ? routeIds : (sceneDesign.layout?.nodes || []).slice(0, 6).map((node) => node.entityId);
  const routeNodes = nodeIds.map((id) => {
    const node = nodeById.get(id);
    const entity = entityBySceneId.get(id);
    return {
      entityId: id,
      position: node?.position || [0, 0, 0],
      color: COLORS[node?.category] || COLORS[entity?.category] || '#d08a2e',
      clue: entity?.label || '观察并操作这个教学对象。',
    };
  });
  const title = caseSpec?.title || sceneDesign.focal?.title || spec.title;
  const teaching = {
    objective: caseSpec?.teaching?.objective || sceneDesign.focal?.subtitle || spec.lessonDesign.teaching.objective,
    misconception: caseSpec?.teaching?.misconception || spec.lessonDesign.teaching.misconception,
    evidence: caseSpec?.teaching?.evidence || spec.lessonDesign.teaching.evidence,
    transfer: caseSpec?.teaching?.transfer || spec.lessonDesign.teaching.transfer,
  };
  spec.islandId = `classroom.${learningDesign.designId}.${sceneDesign.sceneDesignId}`;
  spec.title = title;
  spec.courseVersion = courseVersion;
  spec.learningObjectives = (sceneDesign.entities || []).slice(0, 4).map((entity) => entity.label);
  spec.scene.grammar = sceneDesign.grammar;
  spec.scene.biome = sceneDesign.biome;
  spec.scene.palette = PALETTES[sceneDesign.grammar] || PALETTES[sceneDesign.biome] || PALETTES.industrial;
  spec.scene.materials = (sceneDesign.assets || []).filter((asset) => asset.kit).slice(0, 4).map((asset) => asset.label || asset.assetId);
  spec.scene.props = (sceneDesign.props || []).map((prop) => prop.title);
  spec.scene.beats = Math.max(3, Math.min(8, nodeIds.length));
  spec.scene.composition = sceneDesign.composition;
  spec.scene.ambientEntities = [];
  spec.lessonDesign = {
    ...(spec.lessonDesign || {}),
    teaching,
    gameplay: {
      ...(spec.lessonDesign?.gameplay || {}),
      title,
      verb: caseSpec?.activityType === 'matrix-row-ops' ? 'apply-row-op' : 'route',
      goal: caseSpec?.subtitle || sceneDesign.focal?.subtitle || teaching.objective,
      success: caseSpec?.levels?.[0]?.success || '完成教学操作并看到场景反馈。',
      failure: caseSpec?.levels?.[0]?.failure || '操作未满足当前任务的验证条件。',
      retry: '重置当前交互状态，保留已完成的步骤，重新尝试。',
      instruction: caseSpec?.teaching?.objective || teaching.objective,
      learningObjectives: (sceneDesign.entities || []).slice(0, 4).map((entity) => entity.label),
    },
    interface: {
      ...(spec.lessonDesign?.interface || {}),
      heading: title,
      primaryAction: caseSpec?.activityType === 'matrix-row-ops' ? '进入操作台' : '进入课堂',
      layout: 'focus',
      feedbackPlacement: 'sidebar',
    },
  };
  // Keep the legacy route contract valid while classroom mode uses the same
  // scene. The runtime branches to the classroom activity and never awards
  // route points in this mode.
  spec.entities = routeNodes.map((node) => {
    const entity = entityBySceneId.get(node.entityId);
    return {
      id: node.entityId,
      label: node.clue || entity?.label || node.entityId,
      role: entity?.category === 'interactive' ? 'interactable' : 'gate',
      interaction: entity?.interactionId || 'inspect',
    };
  });
  spec.mechanic = {
    type: 'route',
    instruction: caseSpec?.activityType === 'matrix-row-ops'
      ? '进入课堂后使用矩阵操作台；场景中的路线节点仅作为任务锚点，不参与计分。'
      : `按任务顺序探索「${title}」：观察 focal，靠近教学对象，完成课堂任务。`,
    nodes: routeNodes,
    correctOrder: nodeIds,
  };
  spec.coreLoop = {
    verb: caseSpec?.activityType === 'matrix-row-ops' ? 'apply-row-op' : 'route',
    goal: caseSpec?.subtitle || sceneDesign.focal?.subtitle || '在场景中完成本关的教学操作。',
    success: caseSpec?.levels?.at(-1)?.success || '完成教学操作并看到场景反馈。',
    failure: caseSpec?.levels?.at(-1)?.failure || '操作未满足当前验证条件，场景会保留现场并给出提示。',
    retry: '重置当前交互状态，保留已完成的步骤，重新尝试。',
  };
  spec.assessment = {
    ...(spec.assessment || {}),
    prompt: caseSpec?.teaching?.evidence || sceneDesign.focal?.subtitle || '完成场景中的教学任务。',
    successCriteria: (caseSpec?.evaluation?.objectives || []).slice(0, 3).map((item) => item.title),
  };
  spec.classroom = classroom;
  return spec;
}

export function makeCourseVersion({ learningDesign, gameDesign, sceneDesign, caseSpec, activities }) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify({
    pipeline: CLASSROOM_PIPELINE_VERSION,
    learningDesign: [learningDesign?.designId, learningDesign?.designVersion],
    gameDesign: [gameDesign?.gameDesignId, gameDesign?.gameDesignVersion],
    sceneDesign: [sceneDesign?.sceneDesignId, sceneDesign?.sceneDesignVersion],
    case: caseSpec ? {
      activityId: caseSpec.activityId,
      caseVersion: caseSpec.caseVersion,
      title: caseSpec.title,
      subtitle: caseSpec.subtitle,
      teaching: caseSpec.teaching,
      levels: caseSpec.levels,
      matrix: caseSpec.matrix,
    } : null,
    activities: (activities || []).map((activity) => [activity.activityId, activity.interaction.validatorId]),
  }));
  return `course-${hash.digest('hex').slice(0, 16)}`;
}

export function writeGameSpec(gameSpec, { directory, filename }) {
  fs.mkdirSync(directory, { recursive: true });
  const target = path.join(directory, filename);
  fs.writeFileSync(target, `${JSON.stringify(gameSpec, null, 2)}\n`);
  return target;
}

export function assertSameCourse({ learningDesign, gameDesign, sceneDesign }) {
  if (!learningDesign?.designId || !gameDesign?.gameDesignId || !sceneDesign?.sceneDesignId) {
    throw new Error('课堂 pipeline 需要 LearningDesign、GameDesign 与 SceneDesign 三个已生成版本');
  }
  if (gameDesign.learningDesignRef?.designId !== learningDesign.designId) {
    throw new Error('版本不一致：GameDesign 引用的 LearningDesign 与当前 LearningDesign 不一致');
  }
  if (sceneDesign.learningDesignRef?.designId !== learningDesign.designId) {
    throw new Error('版本不一致：SceneDesign 引用的 LearningDesign 与当前 LearningDesign 不一致');
  }
  if (sceneDesign.gameDesignRef?.gameDesignId !== gameDesign.gameDesignId) {
    throw new Error('版本不一致：SceneDesign 引用的 GameDesign 与当前 GameDesign 不一致');
  }
}

function buildSceneIndex(sceneDesign) {
  const composition = sceneDesign.composition || {};
  const focal = composition.focal || sceneDesign.focal || {};
  const objects = [{
    id: 'scene.focal',
    kind: focal.kind || 'matrix-board',
    role: 'focal',
    title: focal.title || '',
    anchor: focal.placement || 'back',
    data: focal.data || {},
  }];
  (composition.props || sceneDesign.props || []).forEach((prop, index) => {
    objects.push({
      id: `scene.prop.${index + 1}`,
      kind: prop.kind || 'board',
      role: 'prop',
      title: prop.title || '',
      anchor: prop.placement || 'back',
      data: {},
    });
  });
  for (const entity of sceneDesign.entities || []) {
    if (!entity?.entityId || entity.isFocal) continue;
    objects.push({
      id: entity.entityId,
      kind: 'entity',
      role: 'interactable',
      title: entity.label || entity.entityId,
      anchor: null,
      data: {},
    });
  }
  return {
    sceneId: sceneDesign.sceneDesignId,
    objects,
    focal: objects[0],
    focalRef: 'scene.focal',
  };
}

function uniqueActions(actions, submitAction) {
  const result = [];
  for (const action of [...(Array.isArray(actions) ? actions : []), submitAction || 'submit', 'submit']) {
    if (!ACTION_SET.has(action) || result.includes(action)) continue;
    result.push(action);
  }
  return result.length ? result : ['submit'];
}

function buildSteps(task, actions) {
  const required = Array.isArray(task.requiredActions) ? task.requiredActions : [];
  const chosen = [...new Set([...required, 'submit'].filter((action) => actions.includes(action)))].slice(0, 8);
  return chosen.map((action, index) => ({
    id: `step-${index + 1}`,
    action,
    prompt: truncate(`${action}：${task.description || '完成当前任务步骤。'}`, 200),
  }));
}

function constraintsForTask(task) {
  if (task.validationRule?.validatorId?.startsWith('matrix.')) {
    return [
      '每次操作必须是交换、非零倍乘或行倍加中的一种。',
      '执行前核对目标行、参照行与倍数，整行参与运算。',
      '提交前检查最终矩阵与所报秩一致。',
    ];
  }
  return [
    '只使用当前任务声明的交互动作。',
    '提交前核对证据字段是否完整。',
  ];
}

function classifyRuntime({ caseSpec, activityCompilation }) {
  if (caseSpec?.activityType === 'matrix-row-ops') {
    return {
      mode: 'native-activity',
      entry: '/game/?spec=./specs/classroom-matrix.json',
      activityType: 'matrix-row-ops',
      playable: true,
      reason: '矩阵活动由专用 Interaction Engine 执行；矩阵计算由确定性程序验证。',
    };
  }
  return {
    mode: 'route-fallback',
    entry: '/game/?spec=./specs/classroom-fallback.json',
    activityType: 'route',
    playable: activityCompilation.validations.every((item) => item.ok),
    reason: caseSpec?.degradation?.reason || '没有专用 Mechanic，使用现有路线交互。',
  };
}

function truncate(value, max, min = 1) {
  const text = String(value || '').trim();
  if (text.length >= min && text.length <= max) return text;
  if (text.length > max) return text.slice(0, max);
  return text.padEnd(min, '。');
}

export function activityIdForTask(taskId) {
  return `act.${String(taskId).replace(/[^a-z0-9-]/gi, '-').toLowerCase()}`;
}
