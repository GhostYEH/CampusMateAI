/**
 * specializer.mjs — 模板 WorldSpec 课程特化器（确定性，不调 LLM）。
 *
 * 特化边界（CONTRACT §3）：只改写语义文本；position/rotation/scale/bounds/
 * assetRef/assetId/geometry/path 一律从模板原样继承。特化前后对剥离语义字段
 * 的副本做深度比较，产出 geometryInvariant 证明与差异明细。
 */
import { deepClone, clamp } from '../../world-generation/tools/lib/util.mjs';

const WORLD_SEMANTIC = [
  'title', 'englishTitle', 'worldTheme', 'worldPremise', 'worldIdentity',
  'mainStory', 'playerRole', 'mainConflict', 'learningMotivation', 'targetAudience',
];
const REGION_SEMANTIC = ['name', 'teachingPurpose', 'gamePurpose', 'entryCondition', 'exitCondition'];
const NPC_SEMANTIC = ['name', 'title', 'role', 'dialogueTopics', 'barks'];
const QUEST_SEMANTIC = ['title', 'completion'];
const ACTIVITY_SEMANTIC = ['title', 'note'];
const INTERACTABLE_SEMANTIC = ['name'];
const SLOT_SEMANTIC = ['label', 'purpose'];
const DIALOGUE_SEMANTIC = ['speaker', 'line', 'text', 'title', 'content'];

export const SEMANTIC_FIELDS = {
  world: WORLD_SEMANTIC,
  regions: REGION_SEMANTIC,
  npcs: NPC_SEMANTIC,
  quests: QUEST_SEMANTIC,
  activities: ACTIVITY_SEMANTIC,
  interactables: INTERACTABLE_SEMANTIC,
  knowledgeSlots: SLOT_SEMANTIC,
  dialogues: DIALOGUE_SEMANTIC,
};

const EDUCATION_LABELS = {
  primary: '小学学习者', junior: '初中学习者', senior: '高中学习者',
  undergraduate: '本科学习者', graduate: '研究生学习者', vocational: '职业学员', general: '通用学习者',
};

function slugFromCourseId(courseId) {
  return String(courseId || 'course.general').replace(/^course\./, '');
}

function pickChapters(courseSpec) {
  return Array.isArray(courseSpec.chapters) ? courseSpec.chapters : [];
}

function pickTopics(courseSpec) {
  if (Array.isArray(courseSpec.topics) && courseSpec.topics.length) {
    return courseSpec.topics.map((t) => t.title || t.knowledgePointId);
  }
  return pickChapters(courseSpec).flatMap((c) => c.topics || []);
}

function pickObjectives(courseSpec) {
  const direct = Array.isArray(courseSpec.learningObjectives) ? courseSpec.learningObjectives : [];
  if (direct.length) return direct.map((o) => o.statement || o.description || o.objectiveId);
  return pickChapters(courseSpec).flatMap((c) => (c.learningObjectives || []).map((o) => o.statement || o.description || o.objectiveId));
}

/** 身份字段：允许在特化时覆盖，不属于几何，不参与零漂移比较。 */
export const IDENTITY_FIELDS = ['worldId', 'courseId', 'chapterId'];

/** 剥离全部语义字段与身份字段，得到仅含几何/引用结构的可比副本。 */
export function stripSemantic(spec) {
  const out = deepClone(spec);
  const strip = (obj, keys) => { if (obj && typeof obj === 'object') for (const k of keys) delete obj[k]; };
  strip(out, WORLD_SEMANTIC);
  strip(out, IDENTITY_FIELDS);
  for (const r of out.regions || []) strip(r, REGION_SEMANTIC);
  for (const n of out.npcs || []) {
    strip(n, NPC_SEMANTIC);
    if (n.extensions && typeof n.extensions === 'object') delete n.extensions.intro;
  }
  for (const q of out.quests || []) strip(q, QUEST_SEMANTIC);
  for (const a of out.activities || []) strip(a, ACTIVITY_SEMANTIC);
  for (const x of out.interactables || []) {
    strip(x, INTERACTABLE_SEMANTIC);
    if (x.extensions && typeof x.extensions === 'object') delete x.extensions.purpose;
  }
  for (const s of out.extensions?.knowledgeSlots || []) strip(s, SLOT_SEMANTIC);
  if (Array.isArray(out.dialogues)) for (const d of out.dialogues) strip(d, DIALOGUE_SEMANTIC);
  return out;
}

/** 深度比较两个结构，收集差异路径；返回 { geometryInvariant, comparedFieldCount, differences }。 */
export function compareGeometry(before, after) {
  const a = stripSemantic(before);
  const b = stripSemantic(after);
  const differences = [];
  let comparedFieldCount = 0;

  function walk(x, y, path) {
    comparedFieldCount += 1;
    if (Array.isArray(x) || Array.isArray(y)) {
      const ax = Array.isArray(x) ? x : [];
      const ay = Array.isArray(y) ? y : [];
      if (ax.length !== ay.length) {
        differences.push({ path, before: `array[${ax.length}]`, after: `array[${ay.length}]` });
        return;
      }
      ax.forEach((item, i) => walk(item, ay[i], `${path}[${i}]`));
      return;
    }
    if (x && typeof x === 'object' && y && typeof y === 'object') {
      const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
      for (const k of keys) walk(x[k], y[k], `${path}.${k}`);
      return;
    }
    if (JSON.stringify(x) !== JSON.stringify(y)) {
      differences.push({ path, before: x, after: y });
    }
  }
  walk(a, b, '$');
  return {
    geometryInvariant: differences.length === 0,
    comparedFieldCount,
    differences,
  };
}

const NPC_ROLES = ['引导员', '学科顾问', '实践助手', '讨论对手', '终审员'];

/** 世界设定（premise）：场所 / 馆藏缘由 / 玩家身份 / 待解目标；由课程主题与学科模板生成，不拼接标题或目标串。 */
function buildPremise(opts) {
  const courseName = opts.courseName, subject = opts.subject, topics = opts.topics || [];
  const lead = topics[0] || courseName;
  const leadSentence = lead ? '首个要面对的条目是「' + lead + '」。' : '';
  return '这里是为「' + courseName + '」搭建的可步行研习馆，馆藏以' + subject + '领域的核心脉络为线索，把分散的知识点整理成可进入、可操作的展区与终端。你作为前来探究的学习者，需要沿展区逐一核对馆藏条目，弄清每一项知识从何而来、如何判别，最终把零散认识汇集成可提交的学习证据。' + leadSentence;
}

/** 主线剧情（mainStory）：冲突与目标链；不直接复述章节标题或学习目标陈述。 */
function buildMainStory(opts) {
  const courseName = opts.courseName, topics = opts.topics || [];
  const first = topics[0], rest = topics.slice(1);
  const lead = first || courseName;
  const tail = rest.length ? '，依次梳理' + rest.slice(0, 2).join('、') + (rest.length > 2 ? ' 等' : '') + '关键条目' : '';
  return '研习馆深处的终审终端需要一份完整核验记录：从认识' + lead + '起步' + tail + '，找出条目之间的联系与判别依据。途中你会在引导员与实践助手处获得提示，也需要自己完成探针与证据提交；当所有知识槽被点亮、证据彼此印证，主线任务即告完成。';
}

/**
 * 特化模板副本。
 * @param {object} templateSpec 模板 WorldSpec（只读传入，内部深拷贝）
 * @param {object} courseSpec CourseSpec 1.0
 * @param {object} [learningDesign] Learning Design（可选，补充目标证据文本）
 * @param {{worldId?:string, chapterId?:string}} options
 * @returns {{ spec:object, report:object }}
 */
export function specializeWorldSpec(templateSpec, courseSpec, learningDesign = null, options = {}) {
  const spec = deepClone(templateSpec);
  const chapters = pickChapters(courseSpec);
  const topics = pickTopics(courseSpec);
  const objectives = pickObjectives(courseSpec);
  const chapter = chapters[0] || {};
  const courseName = courseSpec.courseName || courseSpec.subject || '新课程';
  const subject = courseSpec.subject || courseSpec.subjectArea || '通用';
  const slug = slugFromCourseId(courseSpec.courseId || 'course.general');
  const chapterId = options.chapterId || chapter.chapterId || 'chap.template.base';
  const worldId = options.worldId || `world.${slug}`;

  const topic = (i) => topics[i % Math.max(topics.length, 1)] || `知识点 ${i + 1}`;
  const objective = (i) => objectives[i % Math.max(objectives.length, 1)] || '完成可观察的学习证据。';

  // —— 顶层语义文本（身份字段 worldId/courseId/chapterId 不属于几何，允许覆盖）——
  spec.worldId = worldId;
  spec.courseId = courseSpec.courseId || 'course.general';
  spec.chapterId = chapterId;
  spec.title = `${courseName}·${spec.title || '课程世界'}`;
  if (spec.englishTitle) spec.englishTitle = `${spec.englishTitle} · ${courseName}`;
  spec.worldTheme = `${courseName}（${subject}）：${topics.slice(0, 3).join('、') || '课程核心知识点'}`;
  spec.worldPremise = buildPremise({ courseName, subject, topics });
  spec.worldIdentity = `承接「${courseName}」课程的研习世界，把核心知识点推进为可观察证据。`;
  spec.mainStory = buildMainStory({ courseName, topics });
  spec.playerRole = EDUCATION_LABELS[courseSpec.educationLevel] || '课程学习者';
  spec.mainConflict = `将「${topic(0)}」从概念认识推进为可核对的学习证据。`;
  spec.learningMotivation = chapter.summary || `掌握 ${topics.slice(0, 3).join('、') || courseName}。`;
  if (courseSpec.language) spec.language = courseSpec.language;

  // —— 区域语义：教学区域挂接知识点主题；几何 bounds/polygon/connections 原样保留 ——
  let teachingIdx = 0;
  for (const region of spec.regions || []) {
    if (region.type === 'teaching') {
      const t = topic(teachingIdx);
      region.name = `${t}展区`;
      region.teachingPurpose = `承载「${t}」相关的学习活动与知识探针。`;
      region.gamePurpose = `玩家在此区域完成「${t}」对应的交互并点亮知识槽。`;
      teachingIdx += 1;
    } else if (region.type === 'story') {
      region.gamePurpose = `新章节入口；引导玩家进入「${courseName}」课程世界。`;
    } else if (region.type === 'climax') {
      region.name = `${courseName}终审庭`;
      region.gamePurpose = `综合调用全部已点亮知识槽，完成章节终审校准。`;
    }
  }

  // —— NPC 语义：角色/称谓/对话话题与 bark 改为课程语境；position/facing/appearance 原样保留 ——
  (spec.npcs || []).forEach((npc, i) => {
    const role = NPC_ROLES[i] || `角色 ${i + 1}`;
    npc.title = role;
    npc.role = role;
    npc.name = `${role}·${courseName.slice(0, 4)}`;
    npc.dialogueTopics = [topic(0), topic(1), chapter.title || chapterId].filter(Boolean);
    npc.barks = [
      `先理清「${topic(0)}」，再去对应展区完成探针。`,
      `本章围绕 ${topics.slice(0, 3).join('、') || courseName} 展开。`,
    ];
    if (npc.extensions && typeof npc.extensions === 'object') {
      npc.extensions.intro = `欢迎进入「${courseName}」课程世界。${chapter.summary || `本章主题：${topic(0)}。`}`;
    }
  });

  // —— 任务语义：标题/完成条件挂接章节目标；activityIds/区域/奖励引用原样保留 ——
  (spec.quests || []).forEach((quest, i) => {
    if (i === 0) {
      quest.title = `初识${courseName}`;
      quest.completion = `${chapter.summary || `了解「${topic(0)}」。`}完成基础移动、对话与查看地图。`;
    } else {
      quest.title = `${courseName}综合校准`;
      quest.completion = `点亮三处教学知识槽，结合「${objective(objectives.length - 1)}」完成终审终端校准。`;
    }
  });

  // —— 活动语义：标题/备注挂接目标与知识点；validator/交互配置原样保留 ——
  (spec.activities || []).forEach((act, i) => {
    const t = topic(i);
    act.title = `${t}·学习活动`;
    act.note = `对应目标：${objective(i)}；知识点：${t}。`;
  });

  // —— 交互物语义：名称挂接课程语境；location/assetRefs 原样保留 ——
  (spec.interactables || []).forEach((int, i) => {
    int.name = `${topic(i)}${String(int.kind || '终端')}`;
    if (int.extensions && typeof int.extensions === 'object') {
      int.extensions.purpose = `接入「${topic(i)}」的知识探针与证据提交。`;
    }
  });

  // —— 知识槽语义：label/purpose 挂接主题；position/accepts/capacity/interactableId 原样保留 ——
  (spec.extensions?.knowledgeSlots || []).forEach((slot, i) => {
    const t = topic(i);
    slot.purpose = `承载「${t}」相关的${slot.kind || '知识'}型知识点。`;
  });

  const report = compareGeometry(templateSpec, spec);
  return { spec, report };
}
