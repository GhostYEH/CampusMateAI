/**
 * template-selector.mjs — 六模板七维评分选择器（确定性，不调 LLM，不读密钥）。
 *
 * 七维：subjectFit / activityFit / experimentNeed / spatialExpression /
 *      interactionFit / capacityFit / assetAvailability，各 0–1，加权求和。
 * 选择依据来自课程字段：subjectArea、章节标题/摘要/topics、知识点 kind、
 * 学习目标陈述、评估要求；不能只看课程名称。
 */
import fs from 'node:fs';
import path from 'node:path';
import { readJson, clamp, hashString } from '../../world-generation/tools/lib/util.mjs';
import { BASE_WORLDS_DIR, ASSET_INDEX } from './internal/paths.mjs';

/** 七维权重（和为 1）。 */
export const WEIGHTS = Object.freeze({
  subjectFit: 0.25,
  activityFit: 0.15,
  experimentNeed: 0.15,
  spatialExpression: 0.12,
  interactionFit: 0.13,
  capacityFit: 0.10,
  assetAvailability: 0.10,
});

/** CourseSpec.subjectArea → 模板 subjectAreas 标签。 */
const SUBJECT_TAG_MAP = {
  mathematics: ['mathematics'],
  physics: ['natural-science'],
  chemistry: ['natural-science'],
  biology: ['natural-science'],
  history: ['humanities-history'],
  literature: ['language-literature'],
  language: ['language-literature'],
  'computer-science': ['computer-science'],
  engineering: ['engineering'],
  general: ['other', 'interdisciplinary'],
};

/** 学科标签邻近关系（非精确命中时的部分匹配）。 */
const TAG_RELATIONS = [
  ['natural-science', 'engineering', 0.55],
  ['natural-science', 'interdisciplinary', 0.5],
  ['engineering', 'interdisciplinary', 0.55],
  ['mathematics', 'interdisciplinary', 0.6],
  ['mathematics', 'computer-science', 0.5],
  ['humanities-history', 'language-literature', 0.55],
  ['language-literature', 'law-politics', 0.4],
  ['computer-science', 'engineering', 0.45],
];

/** 活动类型关键词（在课程文本中计数推断活动结构）。 */
const ACTIVITY_KEYWORDS = {
  experiment: ['实验', '试验', '测量', '检验', '合成', '配方', '反应', '滴定', '解剖', '试剂', '测试台', '动手实验'],
  observation: ['观测', '观察', '野外', '自然', '生态', '地质', '标本', '调研', '考察', '物种', '环境'],
  build: ['制作', '设计', '搭建', '加工', '工艺', '维修', '装配', '焊接', '建造', '编程实现', '开发', '创作'],
  algorithm: ['算法', '数据结构', '推导', '证明', '抽象', '逻辑', '模型', '代码', '程序', '计算', '定理', '公式'],
  narrative: ['历史', '事件', '年代', '人物', '文献', '故事', '流派', '著作', '文明', '传记', '史料'],
  discourse: ['论证', '讨论', '评价', '立场', '辩论', '评述', '批判', '观点', '商榷'],
};

const SPATIAL_KEYWORDS = {
  campus: ['理论', '概念', '文献', '课堂', '数学', '语言', '阅读', '记忆'],
  oldtown: ['历史', '年代', '文物', '街巷', '史料', '文明', '古迹'],
  lab: ['实验室', '试剂', '仪器', '测试台', '实验', '滴定', '合成', '反应釜'],
  field: ['野外', '自然', '生态', '河谷', '湿地', '林地', '地质', '物种', '考察'],
  abstract: ['算法', '数据', '节点', '抽象', '模型', '符号', '逻辑网络', '代码'],
  workshop: ['工序', '加工', '工位', '工艺', '装配', '产线', '维修', '制造'],
};

const INTERACTION_KEYWORDS = {
  dialogue: ['讨论', '对话', '评述', '叙事', '陈述', '汇报'],
  inspect: ['查阅', '识别', '记忆', '概念', '识记', '辨认', '资料'],
  simulation: ['实验', '参数', '反应', '测量', '对照', '变量', '仿真'],
  field: ['野外', '观测', '考察', '采样', '标本'],
  sequencing: ['工序', '步骤', '流程', '排序', '依次', '操作顺序'],
  classification: ['分类', '关系', '结构', '辨析', '归类', '对比'],
  decision: ['评价', '决策', '立场', '选择', '判断取舍'],
  construction: ['设计', '搭建', '创作', '实现', '组装', '建模'],
};

/**
 * 模板侧画像：活动强度、实验适配、空间倾向、交互倾向（均 0–1）。
 * 画像依据六模板既有槽位 kind/accepts、主题域与 playableLoop 归纳。
 */
const TEMPLATE_PROFILES = {
  'tpl.academy': {
    activities: { lecture: 0.9, discourse: 0.7, narrative: 0.5, algorithm: 0.4, experiment: 0.2, observation: 0.3, build: 0.2 },
    experimentFit: 0.25,
    spatial: { campus: 1, oldtown: 0.3, lab: 0.3, field: 0.3, abstract: 0.3, workshop: 0.3 },
    interaction: { dialogue: 0.9, inspect: 0.8, classification: 0.5, decision: 0.5, simulation: 0.2, field: 0.2, sequencing: 0.3, construction: 0.2 },
  },
  'tpl.historic': {
    activities: { narrative: 0.9, discourse: 0.7, lecture: 0.6, algorithm: 0.3, experiment: 0.15, observation: 0.4, build: 0.15 },
    experimentFit: 0.15,
    spatial: { oldtown: 1, campus: 0.4, field: 0.4, lab: 0.2, abstract: 0.2, workshop: 0.2 },
    interaction: { dialogue: 0.8, inspect: 0.7, decision: 0.6, classification: 0.5, simulation: 0.15, field: 0.4, sequencing: 0.3, construction: 0.15 },
  },
  'tpl.laboratory': {
    activities: { experiment: 1, observation: 0.6, algorithm: 0.5, build: 0.4, lecture: 0.4, narrative: 0.15, discourse: 0.2 },
    experimentFit: 1,
    spatial: { lab: 1, field: 0.5, campus: 0.4, workshop: 0.5, oldtown: 0.15, abstract: 0.4 },
    interaction: { simulation: 0.95, inspect: 0.6, sequencing: 0.5, classification: 0.5, dialogue: 0.4, field: 0.5, decision: 0.3, construction: 0.3 },
  },
  'tpl.nature': {
    activities: { observation: 0.95, experiment: 0.5, narrative: 0.3, build: 0.3, algorithm: 0.3, lecture: 0.4, discourse: 0.2 },
    experimentFit: 0.55,
    spatial: { field: 1, lab: 0.4, campus: 0.3, oldtown: 0.3, workshop: 0.3, abstract: 0.2 },
    interaction: { field: 0.95, inspect: 0.7, simulation: 0.5, dialogue: 0.4, sequencing: 0.4, classification: 0.5, decision: 0.3, construction: 0.2 },
  },
  'tpl.nexus': {
    activities: { algorithm: 0.95, lecture: 0.6, discourse: 0.3, experiment: 0.3, observation: 0.2, build: 0.4, narrative: 0.15 },
    experimentFit: 0.3,
    spatial: { abstract: 1, lab: 0.4, campus: 0.5, field: 0.2, oldtown: 0.15, workshop: 0.2 },
    interaction: { classification: 0.85, sequencing: 0.8, decision: 0.6, inspect: 0.6, simulation: 0.5, dialogue: 0.3, construction: 0.5, field: 0.15 },
  },
  'tpl.workshop': {
    activities: { build: 0.95, algorithm: 0.4, experiment: 0.45, observation: 0.3, lecture: 0.3, narrative: 0.15, discourse: 0.2 },
    experimentFit: 0.5,
    spatial: { workshop: 1, lab: 0.6, field: 0.3, campus: 0.3, oldtown: 0.2, abstract: 0.2 },
    interaction: { construction: 0.9, sequencing: 0.85, inspect: 0.5, simulation: 0.5, classification: 0.5, dialogue: 0.3, field: 0.3, decision: 0.3 },
  },
};

const TEMPLATE_DIR_BY_ID = {
  'tpl.academy': 'academy',
  'tpl.historic': 'historic',
  'tpl.laboratory': 'lab',
  'tpl.nature': 'nature',
  'tpl.nexus': 'nexus',
  'tpl.workshop': 'workshop',
};

let templateCache = null;
let assetIndexCache = null;

function loadAssetIndex() {
  if (assetIndexCache) return assetIndexCache;
  const doc = readJson(ASSET_INDEX);
  const map = new Map();
  (doc.assets || []).forEach((a) => map.set(a.assetId, a));
  assetIndexCache = map;
  return map;
}

/** 扫描六模板源（只读），返回模板元数据 + 槽位 + 资产引用。 */
export function listTemplates() {
  if (templateCache) return templateCache;
  const out = [];
  for (const [templateId, dirName] of Object.entries(TEMPLATE_DIR_BY_ID)) {
    const dir = path.join(BASE_WORLDS_DIR, dirName);
    const meta = readJson(path.join(dir, 'template.json'));
    const spec = readJson(path.join(dir, 'world-spec.json'));
    const slots = spec.extensions?.knowledgeSlots || [];
    const assetIds = (spec.assetReferences || [])
      .map((r) => (typeof r === 'string' ? r : r?.assetId))
      .filter(Boolean);
    out.push({
      templateId,
      dirName,
      meta,
      slots,
      assetIds,
      profile: TEMPLATE_PROFILES[templateId],
      sourceSpecPath: path.join(dir, 'world-spec.json'),
    });
  }
  templateCache = out;
  return out;
}

/** 汇总课程文本（章节标题/摘要/topics/目标陈述/评估要求/知识点标题与 kind）。 */
function collectCourseTexts(courseSpec) {
  const texts = [];
  const push = (v) => { if (typeof v === 'string' && v.trim()) texts.push(v.trim()); };
  push(courseSpec.courseName);
  push(courseSpec.description);
  push(courseSpec.subject);
  for (const ch of courseSpec.chapters || []) {
    push(ch.title);
    push(ch.summary);
    (ch.topics || []).forEach(push);
    (ch.learningObjectives || []).forEach((o) => { push(o.statement); push(o.description); });
    (ch.assessmentRequirements || []).forEach(push);
  }
  for (const t of courseSpec.topics || []) { push(t.title); push(t.kind); }
  for (const o of courseSpec.learningObjectives || []) { push(o.statement || o.description); }
  return texts.join(' ');
}

function countKeywords(text, table) {
  const counts = {};
  for (const [key, words] of Object.entries(table)) {
    counts[key] = words.reduce((acc, w) => acc + (text.includes(w) ? 1 : 0), 0);
  }
  return counts;
}

function normalizeWeights(counts) {
  const entries = Object.entries(counts);
  const total = entries.reduce((a, [, v]) => a + v, 0);
  const out = {};
  for (const [k, v] of entries) out[k] = total > 0 ? v / total : 1 / entries.length;
  return out;
}

function dotMatch(courseWeights, templateStrength) {
  const keys = new Set([...Object.keys(courseWeights), ...Object.keys(templateStrength)]);
  let dot = 0;
  let tplMax = 0;
  for (const k of keys) {
    dot += (courseWeights[k] || 0) * (templateStrength[k] || 0);
    tplMax += (courseWeights[k] || 0) * Math.max(...Object.values(templateStrength), 1);
  }
  return tplMax > 0 ? clamp(dot / tplMax, 0, 1) : 0.3;
}

function topicCount(courseSpec) {
  if (Array.isArray(courseSpec.topics) && courseSpec.topics.length) return courseSpec.topics.length;
  return (courseSpec.chapters || []).reduce((acc, ch) => acc + (ch.topics || []).length, 0);
}

function subjectFit(courseTags, templateTags) {
  let best = 0.15;
  for (const c of courseTags) {
    if (templateTags.includes(c)) best = Math.max(best, 1);
    for (const [a, b, rel] of TAG_RELATIONS) {
      if ((a === c && templateTags.includes(b)) || (b === c && templateTags.includes(a))) best = Math.max(best, rel);
    }
  }
  return best;
}

function assetAvailability(template) {
  const index = loadAssetIndex();
  const refs = template.assetIds;
  if (!refs.length) return { score: 0.8, resolved: 0, total: 0, missing: [] };
  const missing = refs.filter((id) => !index.has(id));
  const resolved = refs.length - missing.length;
  const score = clamp(resolved / refs.length, 0, 1);
  return { score, resolved, total: refs.length, missing };
}

/**
 * 主入口：对六模板逐一评分。
 * @param {object} courseSpec CourseSpec 1.0
 * @param {{templateId?:string}} context 可强制指定模板（调试用）
 */
export function selectTemplate(courseSpec, context = {}) {
  const text = collectCourseTexts(courseSpec);
  const subjectArea = courseSpec.subjectArea || 'general';
  const courseTags = SUBJECT_TAG_MAP[subjectArea] || ['other', 'interdisciplinary'];

  const activityCounts = countKeywords(text, ACTIVITY_KEYWORDS);
  const activityWeights = normalizeWeights(activityCounts);
  const spatialCounts = countKeywords(text, SPATIAL_KEYWORDS);
  const spatialWeights = normalizeWeights(spatialCounts);
  const interactionCounts = countKeywords(text, INTERACTION_KEYWORDS);
  const interactionWeights = normalizeWeights(interactionCounts);

  const experimentHits = activityCounts.experiment + activityCounts.observation;
  const experimentNeed = clamp(experimentHits / Math.max(1, Object.values(activityCounts).reduce((a, b) => a + b, 0)), 0, 1);

  const requiredPoints = topicCount(courseSpec);
  const templates = listTemplates();

  const scores = templates.map((tpl) => {
    const p = tpl.profile;
    const totalCapacity = tpl.slots.reduce((acc, s) => acc + (s.capacity ?? 2), 0);
    const dimensions = {
      subjectFit: subjectFit(courseTags, tpl.meta.subjectAreas || []),
      activityFit: dotMatch(activityWeights, p.activities),
      experimentNeed: 1 - Math.abs(experimentNeed - p.experimentFit),
      spatialExpression: dotMatch(spatialWeights, p.spatial),
      interactionFit: dotMatch(interactionWeights, p.interaction),
      capacityFit: requiredPoints <= totalCapacity ? 1 : requiredPoints <= totalCapacity + 2 ? 0.6 : 0.3,
      assetAvailability: assetAvailability(tpl).score,
    };
    const total = clamp(
      Object.entries(WEIGHTS).reduce((acc, [k, w]) => acc + dimensions[k] * w, 0),
      0,
      1,
    );
    const notes = [
      `subjectArea=${subjectArea} → 标签 [${courseTags.join('/')}]；模板主题域 [${(tpl.meta.subjectAreas || []).join('/')}]`,
      `活动信号命中：实验 ${activityCounts.experiment}、观测 ${activityCounts.observation}、制作 ${activityCounts.build}、算法 ${activityCounts.algorithm}、叙事 ${activityCounts.narrative}、论辩 ${activityCounts.discourse}`,
      `实验实践需求强度=${experimentNeed.toFixed(2)}；模板实验适配=${p.experimentFit.toFixed(2)}`,
    ];
    return { templateId: tpl.templateId, total: Number(total.toFixed(4)), dimensions, notes, slots: tpl.slots, totalCapacity };
  });

  scores.sort((a, b) => b.total - a.total);
  const top = scores[0];
  const second = scores[1];
  const margin = top.total - (second ? second.total : 0);
  // 置信度 = 0.55 × 首选绝对分 + 0.45 × 间隔分（间隔 ≥0.25 视为拉开差距）。
  const marginScore = clamp(margin / 0.25, 0, 1);
  const confidence = clamp(0.55 * top.total + 0.45 * marginScore, 0, 1);

  const totalCapacity = top.totalCapacity;
  const overflowPoints = Math.max(0, requiredPoints - totalCapacity);
  const capacity = {
    knowledgeSlots: top.slots.length,
    slotCapacity: 2,
    totalCapacity,
    requiredSlots: Math.ceil(requiredPoints / 2),
    requiredPoints,
    overflowPoints,
  };
  const overflow = overflowPoints > 0;

  const rationale = [
    `置信度公式：confidence = 0.55×top1.total(${top.total.toFixed(4)}) + 0.45×min((top1-top2)/0.25,1)；top1-top2=${margin.toFixed(4)} → confidence=${confidence.toFixed(4)}`,
    `学科匹配：subjectArea=${subjectArea}，课程标签 [${courseTags.join('/')}]；首选模板主题域 [${(templates.find((t) => t.templateId === top.templateId).meta.subjectAreas || []).join('/')}]，subjectFit=${top.dimensions.subjectFit.toFixed(2)}`,
    `活动类型：章节/主题文本命中 实验=${activityCounts.experiment}、观测=${activityCounts.observation}、制作=${activityCounts.build}、算法=${activityCounts.algorithm}、叙事=${activityCounts.narrative}、论辩=${activityCounts.discourse}；activityFit=${top.dimensions.activityFit.toFixed(2)}`,
    `实验实践需求：由实验/观测关键词计数得强度=${experimentNeed.toFixed(2)}；experimentNeed 维度得分=${top.dimensions.experimentNeed.toFixed(2)}`,
    `空间表达：空间倾向权重见评分明细；spatialExpression=${top.dimensions.spatialExpression.toFixed(2)}`,
    `交互类型：交互信号命中见评分明细；interactionFit=${top.dimensions.interactionFit.toFixed(2)}`,
    `容量：知识点 ${requiredPoints} 个 / 模板总容量 ${totalCapacity}（${capacity.knowledgeSlots} 槽，教学槽各 2、终审槽 1）；capacityFit=${top.dimensions.capacityFit.toFixed(2)}，${overflow ? `溢出 ${overflowPoints} 个知识点` : '容量可容纳'}`,
    `资产可用性：模板引用 ${assetAvailability(templates.find((t) => t.templateId === top.templateId)).total} 件资产，目录解析 ${assetAvailability(templates.find((t) => t.templateId === top.templateId)).resolved} 件；assetAvailability=${top.dimensions.assetAvailability.toFixed(2)}`,
  ];

  const selected = context.templateId && context.templateId.startsWith('tpl.') ? context.templateId : top.templateId;
  return {
    selected,
    scores,
    rationale,
    confidence: Number(confidence.toFixed(4)),
    capacity,
    overflow,
    needsUserConfirmation: confidence < 0.55,
    weights: WEIGHTS,
    courseProfile: {
      subjectArea,
      courseTags,
      activityCounts,
      spatialCounts,
      interactionCounts,
      experimentNeed: Number(experimentNeed.toFixed(4)),
      requiredPoints,
    },
  };
}

/** 供 CLI list-templates 使用：模板静态清单。 */
export function templateCatalog() {
  return listTemplates().map((t) => ({
    templateId: t.templateId,
    title: t.meta.title,
    englishTitle: t.meta.englishTitle,
    subjectAreas: t.meta.subjectAreas,
    counts: t.meta.counts,
    slots: t.slots.map((s) => ({ key: s.key, kind: s.kind, capacity: s.capacity, accepts: s.accepts })),
  }));
}

export { hashString };
