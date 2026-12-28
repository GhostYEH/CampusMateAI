/**
 * knowledge-binder.mjs — 模板知识槽 → 课程知识点绑定器（确定性，不调 LLM，不写回源模板）。
 *
 * 输入：模板 WorldSpec 副本（extensions.knowledgeSlots 4 槽）+ 课程知识点列表。
 * 输出：bindings.json，并把 learningMappings / assessmentPlan / knowledgePointCoverage
 *       合并进传入的 spec 副本（源模板文件字节不变）。
 *
 * 用法（库）：
 *   import { bindKnowledge, loadLearningKnowledge } from './knowledge-binder.mjs';
 * 用法（CLI）：
 *   node knowledge-binder.mjs --spec <spec-copy.json> [--ld <design.json>]
 *     [--chapter-id <id>] --out <bindings.json> [--apply]
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  readJson, writeJson, deepClone, slugFromId, repoRoot, parseArgs,
} from './lib/util.mjs';

/** 从 LD 产物读取知识点列表（knowledgeStructure）。 */
export function loadLearningKnowledge(ldPath) {
  const ld = readJson(ldPath);
  return (ld.knowledgeStructure || []).map((k) => ({
    knowledgePointId: k.knowledgePointId,
    title: k.title || k.knowledgePointId,
    cognitiveLevel: k.cognitiveLevel || '',
  }));
}

function inferPrefix(spec) {
  const tpl = spec.extensions?.template || {};
  if (tpl.prefix) return tpl.prefix;
  const m = String(spec.worldId || '').match(/world\.template\.([a-z0-9]+)/);
  return m ? m[1] : 'template';
}

/**
 * 把课程知识点绑定到模板知识槽。就地修改传入的 spec 副本。
 * @returns {{bindings, mappings, assessments, coverage}}
 */
export function bindKnowledge(spec, { kps = [], chapterId = 'chap.template.base' } = {}) {
  const prefix = inferPrefix(spec);
  const slots = spec.extensions?.knowledgeSlots || [];
  const activityMap = new Map((spec.activities || []).map((a) => [a.activityId, a]));
  const mappings = [];
  const assessments = [];
  const coverage = [];
  const bindings = [];

  slots.forEach((slot, idx) => {
    const actId = `act.${prefix}.${slot.key}`;
    const activity = activityMap.get(actId);
    const base = kps[idx % Math.max(kps.length, 1)];
    const kpIds = base ? [base.knowledgePointId] : [];
    // 终槽综合收口：带上后半段知识点，保证综合槽覆盖全局。
    if (slot.key === 'slot-climax') {
      kps.slice(3).forEach((k) => { if (!kpIds.includes(k.knowledgePointId)) kpIds.push(k.knowledgePointId); });
    }
    const objectiveId = `obj.${actId}`;
    const assessId = `assess.${slugFromId(objectiveId)}`;
    const evidenceId = `ev.${slugFromId(objectiveId)}`;
    const questIds = (spec.quests || [])
      .filter((q) => (q.activityIds || []).includes(actId))
      .map((q) => q.questId);
    const regionIds = [slot.regionId].filter(Boolean);
    const interactableIds = [slot.consoleInteractableId].filter(Boolean);
    const title = activity?.title || slot.label || slot.slotId;

    const assessment = {
      assessmentId: assessId,
      objectiveId,
      evidenceId,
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
    };

    const mapping = {
      objectiveId,
      objectiveSummary: `${slot.label || slot.slotId}：${slot.purpose || ''}`,
      knowledgePointIds: kpIds,
      questIds,
      activityIds: activity ? [actId] : [],
      regionIds,
      npcIds: [],
      interactableIds,
      assessmentId: assessId,
      evidenceId,
      gameDesignTaskIds: [],
      evidenceDescription: `${title} 的探针记录。`,
      chapterId,
      revision: { introducedIn: 0, stability: 'stable' },
    };

    assessments.push(assessment);
    mappings.push(mapping);
    kpIds.forEach((kpId) => coverage.push({
      knowledgePointId: kpId,
      activityIds: activity ? [actId] : [],
      regionIds,
      assessmentId: assessId,
      chapterId,
      revision: { introducedIn: 0, stability: 'stable' },
    }));

    if (activity) {
      activity.assessmentId = assessId;
      activity.objectiveIds = [objectiveId];
      activity.knowledgePointIds = [...new Set([...(activity.knowledgePointIds || []), ...kpIds])];
    }

    bindings.push({
      slotKey: slot.key,
      slotId: slot.slotId,
      regionId: slot.regionId,
      interactableId: slot.consoleInteractableId,
      activityId: actId,
      objectiveId,
      assessmentId: assessId,
      evidenceId,
      knowledgePointIds: kpIds,
      sourceKpIds: kpIds,
    });
  });

  spec.learningMappings = mappings;
  spec.assessmentPlan = assessments;
  spec.knowledgePointCoverage = coverage;
  return { bindings, mappings, assessments, coverage };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.spec || !args.out) {
    console.error('用法: knowledge-binder.mjs --spec <spec-copy.json> [--ld <design.json>] [--chapter-id <id>] --out <bindings.json> [--apply]');
    process.exit(2);
  }
  const root = repoRoot();
  const specPath = path.resolve(args.spec);
  const spec = readJson(specPath);
  const ldPath = args.ld || path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'learning-design.json');
  const kps = loadLearningKnowledge(ldPath);
  const chapterId = args['chapter-id'] || spec.chapterId || 'chap.template.base';
  const result = bindKnowledge(spec, { kps, chapterId });
  writeJson(path.resolve(args.out), {
    templateId: spec.extensions?.template?.templateId || spec.worldId,
    chapterId,
    knowledgeSource: path.relative(root, ldPath).replace(/\\/g, '/'),
    slots: result.bindings,
    counts: {
      bindings: result.bindings.length,
      mappings: result.mappings.length,
      assessments: result.assessments.length,
      coverage: result.coverage.length,
    },
  });
  if (args.apply) writeJson(specPath, spec);
  console.log(`[knowledge-binder] mappings=${result.mappings.length} assessments=${result.assessments.length} coverage=${result.coverage.length} -> ${args.out}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();