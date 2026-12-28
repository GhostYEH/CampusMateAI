/**
 * knowledge-slot-binder.mjs — 扩展版知识槽绑定器（确定性，不调 LLM，不写回源模板）。
 *
 * 在旧版轮转绑定基础上补齐：
 *  - 容量检测：每槽 capacity（教学槽标称 2，终审槽 1），超出计入溢出；
 *  - 兼容检测：规范化后的知识点类型命中 slot.accepts（或 accepts 含 "any"）；
 *    concept 与任何槽位兼容，但优先级最低（明确类型先占位，最后由 concept 填充）；
 *  - 章节顺序：先修章节/先修知识点排在前面，再做槽位分配；
 *  - 评估绑定：每槽生成 assessment + evidence 并回写活动；
 *  - 溢出处理：无法容纳的知识点进入 overflow，产出 expansionSuggestions；
 *  - 可追溯回填：quest/activity 的 objectiveIds、knowledgePointIds 与学习映射对齐。
 *
 * 旧版 knowledge-binder.mjs 保持原样可用，本文件为并行扩展，不改其导出行为。
 *
 * 用法（库）：
 *   import { bindKnowledgeSlots, normalizeKind } from './knowledge-slot-binder.mjs';
 * 用法（CLI）：
 *   node knowledge-slot-binder.mjs --spec <spec-copy.json> [--ld <design.json>]
 *     [--course-spec <course-spec.json>] [--chapter-id <id>] --out <bindings.json> [--apply]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readJson, writeJson, deepClone, slugFromId, repoRoot, parseArgs,
} from './lib/util.mjs';

/** 规范知识点类型枚举。 */
export const CANONICAL_KINDS = ['parameter', 'relation', 'process', 'procedure', 'structure', 'metacognition', 'concept'];

/** 关键词 → 规范类型映射（按优先级排序，可自增）。 */
const KIND_KEYWORDS = [
  ['structure', ['结构', '构型', '异构', '骨架', '立体', '手性', '晶格', '拓扑', '碳链', '构象', '官能团']],
  ['process', ['反应', '机理', '过程', '代谢', '循环', '演化', '因果', '加成', '取代', '消去', '氧化', '还原', '聚合']],
  ['procedure', ['步骤', '操作', '制备', '实验', '流程', '测量', '滴定', '合成', '分离', '检验', '装置']],
  ['relation', ['关系', '键', '相互作用', '平衡', '依赖', '函数关系', '守恒', '极性', '电负性', '作用力']],
  ['parameter', ['数值', '参数', '公式', '常数', '量纲', '阈值', '计算', '单位']],
  ['metacognition', ['策略', '反思', '方法论', '学习路径', '归纳', '总结', '迁移']],
];

/**
 * 把任意输入 kind 映射到规范类型。无法识别（含 concept / definition / 空串）→ concept。
 * @param {string} kind 原始 kind/type
 * @param {string} title 知识点标题（关键词兜底判定用）
 * @param {string} chapterTitle 所属章节标题
 * @returns {('parameter'|'relation'|'process'|'procedure'|'structure'|'metacognition'|'concept')}
 */
export function normalizeKind(kind, title = '', chapterTitle = '') {
  const raw = String(kind || '').trim().toLowerCase();
  if (CANONICAL_KINDS.includes(raw)) return raw;
  const hay = `${title || ''} ${chapterTitle || ''}`;
  for (const [canon, words] of KIND_KEYWORDS) {
    if (words.some((w) => hay.includes(w))) return canon;
  }
  return 'concept';
}

/** 从 LD 产物读取知识点列表（与旧版 loadLearningKnowledge 字段对齐）。 */
export function loadLearningKnowledge(ldPath) {
  const ld = readJson(ldPath);
  return (ld.knowledgeStructure || []).map((k) => ({
    knowledgePointId: k.knowledgePointId,
    title: k.title || k.knowledgePointId,
    kind: k.type || k.kind,
    type: k.type || k.kind,
    chapterId: k.chapterId || null,
    prerequisites: k.prerequisiteKpIds || k.prerequisites || [],
    cognitiveLevel: k.cognitiveLevel || '',
  }));
}

/** 从 CourseSpec.topics 读取知识点。 */
export function loadCourseSpecKnowledge(courseSpec) {
  const chapters = new Map((courseSpec.chapters || []).map((c) => [c.chapterId, c]));
  const topics = Array.isArray(courseSpec.topics) && courseSpec.topics.length
    ? courseSpec.topics
    : (courseSpec.chapters || []).flatMap((ch) => (ch.topics || []).map((t) => ({ ...t, chapterId: ch.chapterId })));
  return topics.map((t) => ({
    knowledgePointId: t.knowledgePointId,
    title: t.title || t.knowledgePointId,
    kind: t.kind,
    type: t.kind,
    chapterId: t.chapterId || null,
    prerequisites: t.prerequisites || [],
    cognitiveLevel: t.cognitiveLevel || '',
    chapterIndex: t.chapterId ? (chapters.get(t.chapterId)?.index ?? 99) : 0,
    optional: t.optional === true || t.required === false || (t.tags || []).some((x) => /optional|extension|拓展|选学/i.test(String(x))),
    tags: t.tags || [],
  }));
}

/**
 * 章节/先修排序：先按章节 index，再按先修依赖拓扑排序（无环保护）。
 */
export function orderKnowledge(kps) {
  const byId = new Map(kps.map((k) => [k.knowledgePointId, k]));
  const visited = new Set();
  const ordered = [];
  const visit = (kp, stack = new Set()) => {
    if (visited.has(kp.knowledgePointId)) return;
    if (stack.has(kp.knowledgePointId)) return; // 环保护：跳过循环依赖
    stack.add(kp.knowledgePointId);
    for (const depId of kp.prerequisites || []) {
      const dep = byId.get(depId);
      if (dep) visit(dep, stack);
    }
    stack.delete(kp.knowledgePointId);
    visited.add(kp.knowledgePointId);
    ordered.push(kp);
  };
  const byChapter = [...kps].sort((a, b) => (a.chapterIndex ?? 0) - (b.chapterIndex ?? 0));
  for (const kp of byChapter) visit(kp);
  return ordered;
}

function slotAccepts(slot, kpType) {
  const accepts = slot.accepts || [];
  // concept 与任何槽位兼容（优先级最低，由分配顺序保证明确类型先占位）。
  return accepts.includes('any') || accepts.includes(kpType) || kpType === 'concept';
}

function inferPrefix(spec) {
  const tpl = spec.extensions?.template || {};
  if (tpl.prefix) return tpl.prefix;
  const m = String(spec.worldId || '').match(/world\.template\.([a-z0-9]+)/);
  return m ? m[1] : 'template';
}

/** 认知层级中文标签兜底。 */
function cogLabel(level) {
  const map = {
    remember: '记忆', understand: '理解', apply: '应用', analyze: '分析', evaluate: '评价', create: '创造',
  };
  return map[level] || '理解';
}

const UNBOUND_ACTION = { dialogue: '对话问询与要点记录', inspection: '观察核验与证据登记', matching: '配对辨析与依据记录' };

function topicFromTitle(title) {
  return String(title || '').replace(/[·•]\s*学习活动\s*$/u, '').trim();
}

/** 未绑定知识槽的模板活动：按标题主题 + 角色类型生成差异化语义，避免全世界同一句模板。 */
function fillUnboundActivitySemantics(spec) {
  for (const act of spec.activities || []) {
    if ((act.knowledgePointIds || []).length) continue;
    const topic = topicFromTitle(act.title) || '本环节';
    const action = UNBOUND_ACTION[act.type] || '完成对应学习交互并记录证据';
    act.purpose = `围绕「${topic}」展开：在本环节中${action}，说清关键判别依据并提交可核对证据。`;
    act.completionCriteria = act.completionCriteria || `能够就「${topic}」给出可核对的判断依据，完成${action}。`;
    act.learningEvidence = act.learningEvidence || `形成「${topic}」对应的观察或对话记录与证据条目。`;
  }
}

/** 解析模板扩建区 ID（优先扩展策略声明，其次类型为 extension 的区域）。 */
function spareRegionId(spec) {
  const declared = spec.extensions?.map?.extensionRegionId;
  if (declared) return declared;
  const extRegion = (spec.regions || []).find((r) => r.type === 'extension');
  return extRegion?.regionId || null;
}

/**
 * 自动扩容：在扩建区追加知识槽 + 控制台交互物 + 承载活动，吸收既有槽位放不下的知识点。
 * 纯追加（add 语义）：不移动/改写既有区域几何、NPC 坐标与任务链；既有实体 ID 不变。
 */
function expandOverflowSlots(spec, ctx) {
  const { slots, teachingSlots, assignment, capacityLeft, ordered, placedIds, overflowedKps, prefix, chapterId, expandCoverage } = ctx;
  const addedSlots = [];
  const addedActivities = [];
  const addedInteractables = [];
  let addedRegion = false;
  const baseRegionId = spareRegionId(spec);
  let regionId = baseRegionId;

  if (expandCoverage === 'off' || !overflowedKps.length) {
    return { enabled: expandCoverage !== 'off', addedSlots, addedActivities, addedInteractables, addedRegion, regionId, placed: 0 };
  }

  let bounds = (spec.regions || []).find((r) => r.regionId === regionId)?.bounds || null;
  // 模板无扩建区时，允许新增 1 个扩建区域（仍属 add，不重排既有区域）。
  if (!regionId) {
    regionId = `region.${prefix}.expansion`;
    bounds = { x: [16, 28], y: [0, 7], z: [-18, -4] };
    spec.regions = spec.regions || [];
    spec.regions.push({
      regionId, name: '课程扩展展区', type: 'extension', chapterId,
      bounds, polygon: [[16, -18], [28, -18], [28, -4], [16, -4]],
      buildings: [], npcs: [], interactables: [], connections: [],
      teachingPurpose: '承载自动扩容的知识槽与学习活动。',
    });
    addedRegion = true;
  }

  const byType = new Map();
  for (const kp of overflowedKps) {
    const list = byType.get(kp.type) || [];
    list.push(kp);
    byType.set(kp.type, list);
  }

  let slotIdx = slots.length;
  let placed = 0;
  for (const [type, list] of byType) {
    const needed = Math.ceil(list.length / 2);
    for (let n = 0; n < needed; n++) {
      slotIdx += 1;
      const key = `exp-${slotIdx}`;
      const slotId = `slot.${prefix}.${key}`;
      const actId = `act.${prefix}.${key}`;
      const intId = `int.${prefix}.slot.${key}`;
      let position = [0, 0, 0.2];
      if (bounds) {
        const cx = (bounds.x[0] + bounds.x[1]) / 2;
        const cz = (bounds.z[0] + bounds.z[1]) / 2;
        position = [cx + ((n % 2) * 6 - 3), 0.2, cz + (Math.floor(n / 2) * 6 - 3)];
      }
      const probe = {
        prompt: `扩展槽 ${slotIdx}：判别「${list[0].title}」。`,
        options: ['观察记录并提交证据', '仅浏览不记录', '跳过该知识点'],
        answer: 0,
        success: '扩展知识槽已点亮。',
        failure: '对照知识点完成探针判定。',
      };
      const slot = {
        key, slotId, label: `扩展知识槽 ${slotIdx}`, kind: 'extension',
        accepts: [type, 'concept'],
        purpose: `自动扩容：承载「${type}」型溢出知识点。`,
        regionId, position, capacity: 2,
        interactionKind: 'inspect-activate',
        consoleInteractableId: intId,
        status: 'empty', probe,
        extensions: {
          templateId: spec.extensions?.template?.templateId || null,
          bindingSchema: 'knowledge-binding/1.0',
          patchPolicy: 'expand-region-first',
          autoExpanded: true,
        },
      };
      const activity = {
        activityId: actId, title: slot.label, type: 'inspection', mode: 'exploration',
        regionId, interactableId: intId, objectiveIds: [], knowledgePointIds: [],
        gameDesignTaskIds: [], required: true,
        interaction: { type: 'inspection', actions: ['inspect', 'activate-slot'], validator: 'template.slot-probe' },
        assessmentId: null, note: slot.purpose, autoExpanded: true,
      };
      const interactable = {
        interactableId: intId, name: `${slot.label}控制台`, kind: 'knowledge-slot-console',
        location: { scene: regionId, position },
        assetRefs: ['int.interactive-pedestal-01', 'eq.display-screen-01'],
        interaction: 'inspect', activityId: actId, state: 'available',
        extensions: { slotId, probe, unlockRule: 'always', autoExpanded: true },
      };
      slots.push(slot); teachingSlots.push(slot);
      assignment.set(slotId, []); capacityLeft.set(slotId, 2);
      spec.activities = spec.activities || []; spec.activities.push(activity);
      spec.interactables = spec.interactables || []; spec.interactables.push(interactable);
      addedSlots.push(slotId); addedActivities.push(actId); addedInteractables.push(intId);
      const batch = list.splice(0, 2);
      for (const kp of batch) {
        assignment.get(slotId).push(kp.knowledgePointId);
        capacityLeft.set(slotId, capacityLeft.get(slotId) - 1);
        placedIds.add(kp.knowledgePointId);
        placed += 1;
      }
    }
  }

  overflowedKps.length = 0;
  for (const kp of ordered) {
    if (!placedIds.has(kp.knowledgePointId)) {
      overflowedKps.push({ knowledgePointId: kp.knowledgePointId, title: kp.title, type: kp._canonical, reason: '既有槽位与自动扩容槽位容量仍不足' });
    }
  }
  return { enabled: true, addedSlots, addedActivities, addedInteractables, addedRegion, regionId, placed };
}

/**
 * 绑定知识点到知识槽。就地修改传入的 spec 副本；源模板文件不被写入。
 * @param {object} spec 模板 WorldSpec 副本
 * @param {{kps?:object[], chapterId?:string, objectives?:object[], assessments?:object[]}} options
 */
export function bindKnowledgeSlots(spec, { kps = [], chapterId = 'chap.template.base', objectives = [], assessments = [], expandCoverage = 'auto', courseTopics = null } = {}) {
  const prefix = inferPrefix(spec);
  const slots = deepClone(spec.extensions?.knowledgeSlots || []);
  const activityMap = new Map((spec.activities || []).map((a) => [a.activityId, a]));
  const objectivesById = new Map(objectives.map((o) => [o.objectiveId, o]));
  const assessmentsByObjective = new Map(assessments.map((a) => [a.objectiveId, a]));

  const ordered = orderKnowledge(kps);
  for (const kp of ordered) {
    const rawKind = String(kp.kind || '').trim().toLowerCase();
    kp._canonical = normalizeKind(kp.kind, kp.title, chapterId);
    // 原始 kind 不属于规范枚举时，标记为经规范化兜底（含 concept / definition / 空串）。
    kp.kindNormalized = !CANONICAL_KINDS.includes(rawKind);
  }
  const teachingSlots = slots.filter((s) => s.kind !== 'synthesis');
  const climaxSlot = slots.find((s) => s.kind === 'synthesis') || null;

  // 目标 → 知识点反向索引（用于回填 objectiveIds）。
  const kpToObjectives = new Map();
  for (const o of objectives) {
    for (const kpId of o.knowledgePointIds || []) {
      const list = kpToObjectives.get(kpId) || [];
      list.push(o.objectiveId);
      kpToObjectives.set(kpId, list);
    }
  }

  const assignment = new Map(slots.map((s) => [s.slotId, []]));
  const capacityLeft = new Map(slots.map((s) => [s.slotId, s.capacity ?? 2]));
  const placedIds = new Set();
  const overflowedKps = [];

  function placeInSlot(kp, slotList) {
    for (const slot of slotList) {
      if (capacityLeft.get(slot.slotId) > 0 && slotAccepts(slot, kp._canonical)) {
        assignment.get(slot.slotId).push(kp.knowledgePointId);
        capacityLeft.set(slot.slotId, capacityLeft.get(slot.slotId) - 1);
        placedIds.add(kp.knowledgePointId);
        return true;
      }
    }
    return false;
  }

  // 第一轮：明确类型优先进入兼容教学槽；第二轮：concept 兜底剩余教学槽；终审槽 any 收口。
  for (const kp of ordered) if (kp._canonical !== 'concept') placeInSlot(kp, teachingSlots);
  for (const kp of ordered) if (kp._canonical === 'concept') placeInSlot(kp, teachingSlots);
  for (const kp of ordered) {
    if (!placedIds.has(kp.knowledgePointId) && climaxSlot && capacityLeft.get(climaxSlot.slotId) > 0) {
      assignment.get(climaxSlot.slotId).push(kp.knowledgePointId);
      capacityLeft.set(climaxSlot.slotId, capacityLeft.get(climaxSlot.slotId) - 1);
      placedIds.add(kp.knowledgePointId);
    }
  }
  // 最后兜底：明确类型与 concept 都未放下时，任何有余量的教学槽都可承接，确保容量不被浪费。
  for (const kp of ordered) {
    if (placedIds.has(kp.knowledgePointId)) continue;
    for (const slot of teachingSlots) {
      if (capacityLeft.get(slot.slotId) > 0) {
        assignment.get(slot.slotId).push(kp.knowledgePointId);
        capacityLeft.set(slot.slotId, capacityLeft.get(slot.slotId) - 1);
        placedIds.add(kp.knowledgePointId);
        break;
      }
    }
  }
  for (const kp of ordered) {
    if (!placedIds.has(kp.knowledgePointId)) {
      overflowedKps.push({ knowledgePointId: kp.knowledgePointId, title: kp.title, type: kp._canonical, reason: '既有槽位容量已满' });
    }
  }

  // 自动扩容（--expand-coverage auto）：扩建区追加槽位/活动/交互物吸收溢出知识点；off 时保留 pending 降级路径。
  const expansionPlan = expandOverflowSlots(spec, {
    slots, teachingSlots, assignment, capacityLeft, ordered, placedIds,
    overflowedKps, prefix, chapterId, expandCoverage,
  });
  fillUnboundActivitySemantics(spec);

  function objectivesForKps(kpIds) {
    const ids = [];
    for (const kpId of kpIds) {
      for (const oid of kpToObjectives.get(kpId) || []) if (!ids.includes(oid)) ids.push(oid);
    }
    if (ids.length) return ids;
    const boundKp = ordered.find((k) => kpIds.includes(k.knowledgePointId));
    const sameChapter = objectives.filter((o) => o.chapterId && boundKp?.chapterId && o.chapterId === boundKp.chapterId);
    if (sameChapter.length) return sameChapter.map((o) => o.objectiveId);
    return objectives.length ? [objectives[0].objectiveId] : [];
  }

  const bindings = [];
  const mappings = [];
  const assessmentsOut = [];
  const coverage = [];
  const kpTraces = [];

  slots.forEach((slot) => {
    const actId = `act.${prefix}.${slot.key}`;
    const activity = activityMap.get(actId) || (spec.activities || []).find((a) => a.activityId === actId);
    const kpIds = assignment.get(slot.slotId) || [];
    const boundKps = ordered.filter((k) => kpIds.includes(k.knowledgePointId));
    const objectiveIds = objectivesForKps(kpIds);
    const primaryObjectiveId = objectiveIds[0] || `obj.${actId}`;
    const primaryAssessId = `assess.${slugFromId(primaryObjectiveId)}.${slugFromId(slot.key)}`;
    const primaryEvidenceId = `ev.${slugFromId(primaryObjectiveId)}.${slugFromId(slot.key)}`;
    const questIds = (spec.quests || [])
      .filter((q) => (q.activityIds || []).includes(actId))
      .map((q) => q.questId);
    const regionIds = [slot.regionId].filter(Boolean);
    const interactableIds = [slot.consoleInteractableId].filter(Boolean);
    const title = activity?.title || slot.label || slot.slotId;

    // 每个关联目标各出一条评估记录，保证任务/活动引用的目标都在 assessmentPlan 中可追溯。
    const assessmentRecords = objectiveIds.map((oid) => {
      const linked = assessmentsByObjective.get(oid);
      return {
        assessmentId: `assess.${slugFromId(oid)}.${slugFromId(slot.key)}`,
        objectiveId: oid,
        evidenceId: `ev.${slugFromId(oid)}.${slugFromId(slot.key)}`,
        validator: activity?.interaction?.validator || 'template.slot-probe',
        required: true,
        passCriteria: [`完成「${title}」探针并达到通过标准。`],
        feedback: {
          success: '知识槽已点亮，证据已入库。',
          failure: '再对照知识点完成探针判定。',
          partial: '部分正确，补全后重新提交。',
        },
        weight: 25,
        scoring: { maxScore: 100, passingScore: 60, attempts: 3 },
        chapterId,
        revision: { introducedIn: 0, stability: 'stable' },
        ...(linked ? { sourceAssessmentId: linked.assessmentId } : {}),
      };
    });

    const mapping = {
      slotId: slot.slotId,
      objectiveId: primaryObjectiveId,
      objectiveIds,
      objectiveSummary: `${slot.label || slot.slotId}：${slot.purpose || ''}`,
      knowledgePointIds: kpIds,
      questIds,
      activityIds: activity ? [actId] : [],
      regionIds,
      npcIds: [],
      interactableIds,
      assessmentId: primaryAssessId,
      evidenceId: primaryEvidenceId,
      gameDesignTaskIds: [],
      evidenceDescription: `${title} 的探针记录。`,
      chapterId,
      revision: { introducedIn: 0, stability: 'stable' },
    };

    assessmentsOut.push(...assessmentRecords);
    mappings.push(mapping);
    // 为每个关联目标补一条学习映射，避免评估目标缺少映射告警（TEACH-001）。
    for (const oid of objectiveIds.slice(1)) {
      mappings.push({
        ...mapping,
        objectiveId: oid,
        assessmentId: `assess.${slugFromId(oid)}.${slugFromId(slot.key)}`,
        evidenceId: `ev.${slugFromId(oid)}.${slugFromId(slot.key)}`,
      });
    }    kpIds.forEach((kpId) => coverage.push({
      knowledgePointId: kpId,
      activityIds: activity ? [actId] : [],
      regionIds,
      assessmentId: primaryAssessId,
      chapterId,
      revision: { introducedIn: 0, stability: 'stable' },
    }));

    if (activity) {
      activity.assessmentId = primaryAssessId;
      activity.objectiveIds = objectiveIds;
      activity.knowledgePointIds = [...new Set([...(activity.knowledgePointIds || []), ...kpIds])];
      // 按绑定知识点生成差异化活动语义，避免同一世界内活动目的雷同。
      if (boundKps.length) {
        const kpTitles = boundKps.map((k) => k.title);
        const cogs = [...new Set(boundKps.map((k) => k.cognitiveLevel).filter(Boolean))];
        const levelLabel = cogLabel(cogs[0]);
        activity.purpose = `围绕「${kpTitles.join('、')}」展开探究：按${levelLabel}层级要求，在对应展区完成观察、判别与证据记录。`;
        activity.completionCriteria = `能够说清「${kpTitles.join('、')}」的关键特征与判别依据，并提交达到${levelLabel}层级的可核对记录。`;
        activity.learningEvidence = `形成「${kpTitles.join('、')}」对应的观察记录、判断理由与证据条目。`;
      }
    }

    const traceLevel = cogLabel(boundKps[0]?.cognitiveLevel);
    for (const kp of boundKps) {
      kpTraces.push({
        knowledgePointId: kp.knowledgePointId,
        title: kp.title,
        activityId: actId,
        purpose: `围绕「${kp.title}」展开探究：按${traceLevel}层级要求，在对应展区完成观察、判别与证据记录。`,
      });
    }
    bindings.push({
      slotKey: slot.key,
      slotId: slot.slotId,
      regionId: slot.regionId,
      interactableId: slot.consoleInteractableId,
      activityId: actId,
      objectiveId: primaryObjectiveId,
      objectiveIds,
      assessmentId: primaryAssessId,
      evidenceId: primaryEvidenceId,
      knowledgePointIds: kpIds,
      sourceKpIds: kpIds,
      capacity: slot.capacity ?? 2,
      accepts: slot.accepts || [],
    });
  });

  // 任务可追溯：把活动绑定到的目标回填到所属任务。
  const activityObjectiveIds = new Map((spec.activities || []).map((a) => [a.activityId, a.objectiveIds || []]));
  for (const quest of spec.quests || []) {
    const ids = [];
    for (const actId of quest.activityIds || []) {
      for (const oid of activityObjectiveIds.get(actId) || []) if (!ids.includes(oid)) ids.push(oid);
    }
    quest.objectiveIds = ids;
  }

  const totalCapacity = slots.reduce((acc, s) => acc + (s.capacity ?? 2), 0);
  const requiredPoints = ordered.length;
  const capacity = {
    knowledgeSlots: slots.length,
    slotCapacity: 2,
    totalCapacity,
    requiredSlots: Math.ceil(requiredPoints / 2),
    requiredPoints,
    boundPoints: placedIds.size,
    overflowPoints: overflowedKps.length,
  };

  const expansionSuggestions = buildExpansionSuggestions(spec, overflowedKps);

  // ---- 覆盖率归类：对每一个课程 topic 给出且仅给出一种状态，守恒校验 ----
  const coverageTopics = (courseTopics && courseTopics.length ? courseTopics : ordered);
  const kpBoundInfo = new Map();
  for (const bd of bindings) for (const kpId of bd.knowledgePointIds || []) kpBoundInfo.set(kpId, bd);
  const coverageEntries = [];
  let nBound = 0, nPending = 0, nOptional = 0, nExcluded = 0;
  for (const topic of coverageTopics) {
    const id = topic.knowledgePointId;
    const canonical = normalizeKind(topic.kind, topic.title, chapterId);
    const isOptional = topic.optional === true || topic.required === false || (topic.tags || []).some((x) => /optional|extension|拓展|选学/i.test(String(x)));
    const info = kpBoundInfo.get(id);
    if (info) {
      nBound += 1;
      coverageEntries.push({ knowledgePointId: id, title: topic.title, kind: canonical, status: 'bound',
        slotId: info.slotId, activityId: info.activityId, objectiveId: info.objectiveId,
        assessmentId: info.assessmentId, evidenceId: info.evidenceId, chapterId: topic.chapterId || null });
    } else if (isOptional) {
      nOptional += 1;
      coverageEntries.push({ knowledgePointId: id, title: topic.title, kind: canonical, status: 'optional-skipped',
        reason: '课程标注为选学/拓展，本轮首发世界不强制承载。', chapterId: topic.chapterId || null });
    } else {
      nPending += 1;
      coverageEntries.push({ knowledgePointId: id, title: topic.title, kind: canonical, status: 'pending-expansion',
        reason: `既有知识槽与自动扩容槽位容量不足；建议在扩建区 ${expansionPlan.regionId || '（待规划）'} 新增 ${canonical} 型槽位。`,
        targetRegionId: expansionPlan.regionId || null, targetSlotAccepts: [canonical], chapterId: topic.chapterId || null });
    }
  }
  const coverageTotal = coverageEntries.length;
  if (nBound + nPending + nOptional + nExcluded !== coverageTotal) {
    throw new Error(`coverage 归类不守恒：bound=${nBound} pending=${nPending} optional=${nOptional} excluded=${nExcluded} != total=${coverageTotal}`);
  }
  const coverageReport = {
    total: coverageTotal, bound: nBound, pendingExpansion: nPending, optionalSkipped: nOptional, excluded: nExcluded,
    complete: coverageEntries.every((e) => e.status === 'bound' || e.status === 'excluded' || e.status === 'optional-skipped' || (e.status === 'pending-expansion' && e.targetRegionId)),
    entries: coverageEntries,
  };

  // 把（含自动扩容槽位的）槽位表回写 worldSpec，保证新增槽位在知识槽清单中可追溯。
  spec.extensions = spec.extensions || {};
  spec.extensions.knowledgeSlots = slots;
  spec.learningMappings = mappings;
  spec.assessmentPlan = assessmentsOut;
  spec.knowledgePointCoverage = coverage;
  spec.coverageReport = coverageReport;

  return {
    bindings, mappings, assessments: assessmentsOut, coverage, kpTraces,
    capacity, overflow: overflowedKps.length > 0, overflowedKps, expansionSuggestions,
    coverageReport, expansionPlan,
  };
}

/** 依据溢出知识点类型生成扩展建议（只建议，不改地图）。 */
function buildExpansionSuggestions(spec, overflowedKps) {
  if (!overflowedKps.length) return [];
  const padRegionId = spec.extensionPolicy?.padRegionId || spec.extensions?.map?.extensionRegionId || null;
  const suggestions = [];

  suggestions.push({
    kind: 'add-region',
    targetRegionId: padRegionId,
    reason: `有 ${overflowedKps.length} 个知识点无法纳入既有知识槽；建议在扩建区新增承载区域，不改动现有区域几何。`,
  });

  const byType = new Map();
  for (const kp of overflowedKps) {
    const list = byType.get(kp.type) || [];
    list.push(kp);
    byType.set(kp.type, list);
  }
  for (const [type, list] of byType) {
    suggestions.push({
      kind: 'add-knowledge-slot',
      suggestedKind: type,
      accepts: [type],
      capacity: 2,
      regionId: padRegionId,
      reason: `类型「${type}」的 ${list.length} 个知识点（${list.map((k) => k.title).join('、')}）无兼容空槽；建议在扩建区新增同类型知识槽，每槽容量 2。`,
    });
  }
  return suggestions;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.spec || !args.out) {
    console.error('用法: knowledge-slot-binder.mjs --spec <spec-copy.json> [--ld <design.json>] [--course-spec <course-spec.json>] [--chapter-id <id>] --out <bindings.json> [--apply]');
    process.exit(2);
  }
  const root = repoRoot();
  const specPath = path.resolve(args.spec);
  const spec = readJson(specPath);

  let kps = [];
  if (args['course-spec']) {
    const courseSpec = readJson(path.resolve(args['course-spec']));
    kps = loadCourseSpecKnowledge(courseSpec);
  } else if (args.ld) {
    kps = loadLearningKnowledge(path.resolve(args.ld));
  } else {
    const ldPath = path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'learning-design.json');
    if (fs.existsSync(ldPath)) kps = loadLearningKnowledge(ldPath);
  }

  const chapterId = args['chapter-id'] || spec.chapterId || 'chap.template.base';
  const result = bindKnowledgeSlots(spec, { kps, chapterId });

  writeJson(path.resolve(args.out), {
    templateId: spec.extensions?.template?.templateId || spec.worldId,
    worldId: spec.worldId,
    chapterId,
    capacity: result.capacity,
    overflow: result.overflow,
    overflowedKps: result.overflowedKps,
    expansionSuggestions: result.expansionSuggestions,
    slots: result.bindings,
    counts: {
      bindings: result.bindings.length,
      mappings: result.mappings.length,
      assessments: result.assessments.length,
      coverage: result.coverage.length,
    },
  });
  if (args.apply) writeJson(specPath, spec);
  console.log(`[knowledge-slot-binder] mappings=${result.mappings.length} assessments=${result.assessments.length} coverage=${result.coverage.length} bound=${result.capacity.boundPoints} overflow=${result.overflowedKps.length} -> ${args.out}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();