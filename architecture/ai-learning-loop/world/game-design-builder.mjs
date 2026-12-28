/**
 * game-design-builder.mjs — 复用 world-design-app/lib/game-design.js 产出 GameDesign 1.0。
 *
 * 路径：确定性 draft（按 LearningDesign 目标逐关）→ compileGameDesign →
 *      auditGameDesign → validateGameDesign。LLM 不可用时不调用网关，
 *      直接走确定性兜底；token 状态记 deterministic，不伪造 usage。
 *
 * 硬要求：每个 task 的 objectiveId 必须能在 LD.learningObjectives 中找到；
 * 每个落到世界活动上的条目带 purpose / playerAction / completionCriteria / learningEvidence。
 */
import { deepClone, hashString } from '../../world-generation/tools/lib/util.mjs';
import {
  compileGameDesign, auditGameDesign, validateGameDesign,
} from '../../../world-design-app/lib/game-design.js';

function ensureDesignId(courseSpec, design) {
  if (design.designId && /^ld-[a-f0-9]{12}$/.test(design.designId)) return design.designId;
  const seed = `${courseSpec.courseId || 'course'}:${design.basicInformation?.topic || ''}`;
  return `ld-${hashString(seed).toString(16).padStart(12, '0').slice(0, 12)}`;
}

/** 补齐 LD 合同字段（Agent A 产物已合规时基本为直通）。 */
export function normalizeLearningDesign(courseSpec, learningDesign) {
  const design = deepClone(learningDesign || {});
  design.contract = 'learning-design';
  design.designId = ensureDesignId(courseSpec, design);
  design.basicInformation = design.basicInformation || {};
  design.basicInformation.topic = design.basicInformation.topic || courseSpec.courseName || '未命名主题';
  design.basicInformation.subject = design.basicInformation.subject || courseSpec.subject || '综合';
  design.basicInformation.subjectArea = design.basicInformation.subjectArea || courseSpec.subjectArea || 'general';
  design.basicInformation.language = design.basicInformation.language || courseSpec.language || 'zh-CN';
  design.learningObjectives = Array.isArray(design.learningObjectives) ? design.learningObjectives : [];
  design.knowledgeStructure = Array.isArray(design.knowledgeStructure) ? design.knowledgeStructure : [];
  design.assessmentDesign = Array.isArray(design.assessmentDesign) ? design.assessmentDesign : [];
  for (const o of design.learningObjectives) {
    o.description = o.description || o.statement || o.objectiveId;
    o.cognitiveLevel = o.cognitiveLevel || 'understand';
    o.knowledgePointIds = o.knowledgePointIds || [];
  }
  return design;
}

/**
 * 构建 GameDesign。
 * @returns {{design, quality, validation, designRef, unknownObjectiveTasks, llmUsed, tokenStatus}}
 */
export function buildGameDesign(courseSpec, learningDesign, options = {}) {
  const design = normalizeLearningDesign(courseSpec, learningDesign);
  if (!design.learningObjectives.length) {
    throw new Error('GameDesign 构建失败：LearningDesign 缺少 learningObjectives');
  }

  const draft = {
    levels: design.learningObjectives.map((o) => ({
      objectiveIds: [o.objectiveId],
      knowledgePointIds: o.knowledgePointIds || [],
      difficulty: o.difficulty || 3,
      tasks: [{}],
    })),
  };

  let spec;
  let generationMode = 'fallback';
  try {
    spec = compileGameDesign(draft, design, null, { generationMode, maxTasksPerLevel: 2 });
  } catch (firstError) {
    // 确定性 draft 编译未过 → 走库内 buildFallbackDraft 兜底（draft=null），仍不调 LLM。
    generationMode = 'fallback';
    spec = compileGameDesign(null, design, null, { generationMode, maxTasksPerLevel: 2 });
  }

  const quality = auditGameDesign(spec, design, null);
  spec.quality = quality;
  const validation = validateGameDesign(spec, { design, plan: null });

  const objectiveIds = new Set(design.learningObjectives.map((o) => o.objectiveId));
  const unknownObjectiveTasks = (spec.gameTasks || [])
    .filter((t) => !objectiveIds.has(t.objectiveId))
    .map((t) => t.taskId);

  return {
    design: spec,
    quality,
    validation,
    designRef: design,
    unknownObjectiveTasks,
    llmUsed: false,
    tokenStatus: 'deterministic',
  };
}

/** 槽位活动 → 目标的映射顺序（与模板 slot-a/b/c/climax 对应）。 */
const SLOT_ORDER = ['slot-a', 'slot-b', 'slot-c', 'slot-climax'];

function objectiveIndexForActivity(activityId, objectiveCount) {
  const suffix = String(activityId || '').split('.').pop();
  const slotIdx = SLOT_ORDER.indexOf(suffix);
  if (slotIdx >= 0) return Math.min(slotIdx, Math.max(objectiveCount - 1, 0));
  return 0;
}

/**
 * 把 GD 任务证据回填到世界 spec 的活动上：
 * purpose / playerAction / completionCriteria / learningEvidence / gameDesignTaskIds。
 * 不改动活动的几何、validator、区域与交互配置。
 */
export function enrichActivitiesWithGameDesign(spec, gdResult) {
  const design = gdResult.designRef;
  const objectivesById = new Map(design.learningObjectives.map((o) => [o.objectiveId, o]));
  const assessmentsByObjective = new Map(design.assessmentDesign.map((a) => [a.objectiveId, a]));
  const tasksByObjective = new Map();
  for (const task of gdResult.design.gameTasks || []) {
    const list = tasksByObjective.get(task.objectiveId) || [];
    list.push(task);
    tasksByObjective.set(task.objectiveId, list);
  }

  const objectiveCount = design.learningObjectives.length;
  for (const act of spec.activities || []) {
    const idx = objectiveIndexForActivity(act.activityId, objectiveCount);
    const objective = design.learningObjectives[idx];
    if (!objective) continue;
    const tasks = tasksByObjective.get(objective.objectiveId) || [];
    const task = tasks[0];
    const assessment = assessmentsByObjective.get(objective.objectiveId);
    act.gameDesignTaskIds = tasks.map((t) => t.taskId);
    act.purpose = task?.description || objective.description || '';
    act.playerAction = (task?.requiredActions || []).join('、') || '完成对应学习交互并提交证据。';
    act.completionCriteria = task?.expectedResult
      || task?.validationRule?.passCriteria?.join('；')
      || assessment?.expectedResult
      || objective.expectedEvidence
      || '提交可核对的学习证据并达到通过标准。';
    act.learningEvidence = objective.expectedEvidence || assessment?.expectedResult || '';
  }
  return spec;
}
