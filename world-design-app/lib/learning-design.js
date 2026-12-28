import { createHash } from 'node:crypto';
import { config } from './config.js';
import { chatJSON } from './llm.js';
import { checkShape, goalIds, knowledgeLimit, methods, validateLearningPlan } from './planning.js';
import { LEARNING_DESIGN_PLAN_SCHEMA } from './schemas.js';
import { learningDesignPrompt, lessonFlowRepairPrompt } from './prompts.js';

/**
 * Learning Design 合同层。
 *
 * 数据归属：
 * - 知识点、学习目标、误解正文、课堂节拍由 Learning Plan V2 唯一拥有；
 * - 本模块只补齐 V2 未表达的字段（认知层级、关键概念、公式/规则清单、
 *   语义关系、误解成因、考核类型），并编译出一份引用同一批 ID 的外部合同；
 * - 不会重新生成或复制已有知识点/目标，旧版 V2 教案可以直接投影。
 */

export const LEARNING_DESIGN_VERSION = '1.0';
export const LEARNING_DESIGN_CONTRACT = 'learning-design';

export const COGNITIVE_LEVELS = Object.freeze([
  'remember',
  'understand',
  'apply',
  'analyze',
  'evaluate',
  'create',
]);

export const RELATIONSHIP_TYPES = Object.freeze([
  'prerequisite',
  'part-of',
  'contrast',
  'application',
  'representation',
  'cause-effect',
]);

export const ASSESSMENT_TYPE_BY_FORMAT = Object.freeze({
  quiz: 'quiz',
  'teach-back': 'teach-back',
  project: 'project',
});

const AUDIENCES = new Set([
  'k12-primary',
  'k12-junior',
  'k12-senior',
  'undergraduate',
  'graduate',
  'professional',
  'lifelong',
]);

const AUDIENCE_LABELS = Object.freeze({
  'k12-primary': '小学学习者',
  'k12-junior': '初中学习者',
  'k12-senior': '高中学习者',
  undergraduate: '本科学习者',
  graduate: '研究生',
  professional: '职业学习者',
  lifelong: '终身学习者',
});

const AUDIENCE_DIFFICULTY_CAP = Object.freeze({
  'k12-primary': 3,
  'k12-junior': 4,
  'k12-senior': 4,
  undergraduate: 5,
  graduate: 5,
  professional: 5,
  lifelong: 5,
});

const SUBJECT_LABELS = Object.freeze({
  mathematics: '数学',
  'natural-science': '自然科学',
  engineering: '工程学',
  'computer-science': '计算机科学',
  'medicine-health': '医学与健康',
  'business-economics': '经济与管理',
  'law-politics': '法律与政治',
  'humanities-history': '人文与历史',
  'language-literature': '语言与文学',
  'arts-design': '艺术与设计',
  'education-psychology': '教育与心理',
  'vocational-technical': '职业技术',
  interdisciplinary: '跨学科',
  other: '其他',
});

/**
 * 学科特征词只用于质量审计（跨学科污染、公式适配），不参与内容生成，
 * 也不会把某个学科的知识结构写死。
 */
const FAMILY_TERMS = Object.freeze({
  mathematics: ['矩阵', '向量', '行列式', '线性方程组', '函数', '导数', '积分', '概率', '数列', '几何', '代数', '定理', '证明', '秩', '特征值', '微积分'],
  physics: ['牛顿', '加速度', '摩擦力', '重力', '动量', '动能', '势能', '电场', '磁场', '电路', '电压', '电流', '热力学', '波长', '折射', '受力'],
  chemistry: ['化学反应', '分子', '原子', '离子', '溶液', '浓度', '催化剂', '氧化', '还原', '酸碱', '摩尔', '化学键', '平衡常数', '焓', '熵', '元素周期'],
  biology: ['细胞', 'DNA', '基因', '蛋白质', '光合作用', '呼吸作用', '生态系统', '遗传', '酶', '微生物', '组织', '器官'],
  history: ['历史', '革命', '战争', '王朝', '帝国', '条约', '世纪', '年代', '史料', '改革', '殖民', '贸易', '政权', '起义', '政策'],
  language: ['语法', '从句', '时态', '词汇', '句子', '主语', '谓语', '宾语', '定语', '状语', '修辞', '语义', '语篇', '动词', '名词', '形容词', '介词'],
  'computer-science': ['算法', '数据结构', '复杂度', '指针', '编译', '程序', '函数调用', '数组', '链表', '哈希', '递归'],
  'business-economics': ['供给', '需求', '成本', '利润', '市场', '价格', '利率', '投资', '边际', '均衡', '通胀', 'GDP'],
  'law-politics': ['法律', '权利', '义务', '宪法', '条款', '判决', '立法', '司法', '行政', '责任', '程序'],
  medicine: ['诊断', '症状', '病理', '药物', '剂量', '感染', '免疫', '临床', '护理', '治疗'],
  engineering: ['结构', '载荷', '应力', '材料', '装配', '公差', '电路', '控制系统', '施工', '零件'],
  arts: ['构图', '色彩', '线条', '节奏', '风格', '作品', '创作', '视觉', '声音', '表演'],
  education: ['学习', '教学', '动机', '反馈', '评估', '认知', '课堂', '支架', '迁移'],
});

/**
 * 学科“方法词”与“主题词”分开：主题词可以跨学科出现（例如历史课讨论市场、投资），
 * 方法词才代表某学科的解释方式（例如经济学用弹性、均衡、边际分析）。
 * 污染判定只看方法词，避免把合理的经济史、数理化学等交叉内容误判为学科错位。
 */
const FAMILY_METHOD_TERMS = Object.freeze({
  mathematics: ['证明', '定理', '推导', '当且仅当', '定义域', '充要条件', '恒等变形', '运算律'],
  physics: ['受力分析', '加速度', '矢量分解', '守恒量', '电场', '磁场', '电路', '热力学', '波长', '折射'],
  chemistry: ['化学方程式', '摩尔', '平衡常数', '反应机理', '电子转移', '催化剂', '浓度变化', '化学键', '焓变', '熵变'],
  biology: ['细胞', 'DNA', '基因', '蛋白质', '光合作用', '呼吸作用', '生态系统', '遗传', '酶', '微生物', '种群', '自然选择'],
  history: ['史料', '一手材料', '二手材料', '历史解释', '因果链', '时间线', '世纪', '年代', '革命', '王朝', '帝国', '条约', '战争', '改革', '殖民', '起义', '政策', '历史学家', '考据'],
  language: ['语法规则', '例句', '语境', '语篇', '搭配', '时态', '从句', '词性', '主谓宾', '定语', '状语', '语用'],
  'computer-science': ['算法', '时间复杂度', '空间复杂度', '伪代码', '数据结构', '递归', '测试用例', '哈希', '链表', '编译', '指针'],
  'business-economics': ['均衡', '边际', '弹性', '供给曲线', '需求曲线', '利润最大化', '成本曲线', '机会成本', '激励相容', '市场结构'],
  'law-politics': ['构成要件', '适用范围', '权利义务', '条款', '判决', '立法', '司法', '程序法'],
  medicine: ['诊断', '症状', '病理', '药物', '剂量', '感染', '免疫', '临床', '护理', '治疗'],
  engineering: ['载荷', '应力', '公差', '装配', '施工', '零件', '控制系统', '强度校核'],
  arts: ['构图', '色彩', '线条', '节奏', '旋律', '镜头', '版式', '视觉元素', '表演调度'],
  education: ['学习动机', '教学支架', '形成性评价', '认知负荷', '课堂管理', '迁移设计', '反馈循环'],
});

const FORMULA_FRIENDLY_FAMILIES = new Set([
  'mathematics',
  'physics',
  'chemistry',
  'biology',
  'natural-science',
  'engineering',
  'computer-science',
  'business-economics',
  'medicine',
]);

const SUBJECT_FAMILY_RULES = [
  [/数学|代数|几何|微积分|概率|统计|线性代数/, 'mathematics'],
  [/物理/, 'physics'],
  [/化学/, 'chemistry'],
  [/生物/, 'biology'],
  [/历史|史学|世界史|近代史|古代史/, 'history'],
  [/英语|语文|文学|语言|语法|写作|阅读/, 'language'],
  [/计算机|编程|算法|软件|数据结构|操作系统|网络/, 'computer-science'],
  [/经济|金融|管理|商科|会计|市场/, 'business-economics'],
  [/法律|法学|政治|思政|宪法/, 'law-politics'],
  [/医学|护理|临床|药理/, 'medicine'],
  [/工程|机械|电子|土木|建筑|自动化/, 'engineering'],
  [/艺术|设计|美术|音乐|影视/, 'arts'],
  [/教育|心理|教学/, 'education'],
];

const SUBJECT_AREA_FAMILY = Object.freeze({
  mathematics: 'mathematics',
  'natural-science': 'natural-science',
  engineering: 'engineering',
  'computer-science': 'computer-science',
  'medicine-health': 'medicine',
  'business-economics': 'business-economics',
  'law-politics': 'law-politics',
  'humanities-history': 'history',
  'language-literature': 'language',
  'arts-design': 'arts',
  'education-psychology': 'education',
  'vocational-technical': 'engineering',
  interdisciplinary: 'other',
  other: 'other',
});

const SUBJECT_AREA_INTENT = Object.freeze({
  mathematics: '以定义、判定条件、运算程序、不变量和表征转换组织知识；公式必须写明适用条件。',
  'natural-science': '以现象、变量、机制、守恒量或因果链组织知识；公式与实验结论必须区分观测事实和模型解释。',
  engineering: '以需求、约束、结构、工序和验证标准组织知识；参数和公式必须写明单位与边界。',
  'computer-science': '以数据表示、算法步骤、复杂度和失败模式组织知识；伪代码或公式必须可执行、可验证。',
  'medicine-health': '以症状、机制、诊断依据、处置边界和风险组织知识；不得编造临床结论。',
  'business-economics': '以主体、约束、指标、权衡和情境变化组织知识；数值示例必须说明假设。',
  'law-politics': '以规则、构成要件、适用条件和争议点组织知识；不得把观点写成已决事实。',
  'humanities-history': '以时间、行动者、史料、因果链和解释分歧组织知识；不得编造史料、年代或引文。',
  'language-literature': '以形式、规则、语义、语用和范例组织知识；语法规则要给出正例、反例和例外。',
  'arts-design': '以形式要素、风格、技法、约束和作品分析组织知识；评价标准要可观察。',
  'education-psychology': '以行为、认知过程、条件、证据和伦理边界组织知识。',
  'vocational-technical': '以任务、工序、安全边界、质量标准和排错组织知识。',
  interdisciplinary: '明确各学科各自负责的解释层，避免把一种学科的结论直接套到另一种学科。',
  other: '先说明本主题的知识形态，再选择定义、程序、因果或案例等合适的组织方式。',
});

// ---------------------------------------------------------------------------
// 输入归一化
// ---------------------------------------------------------------------------

function clampInt(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
}

export function normalizeDesignInput(body = {}) {
  const course = String(body.course ?? body.topic ?? '').trim();
  if (course.length < 2 || course.length > 500) throw new Error('学习主题需要 2–500 个字');

  const sourceText = typeof body.sourceText === 'string' ? body.sourceText.trim() : '';
  if (sourceText.length > 12000) throw new Error('参考材料最多 12000 字');

  const background = typeof body.background === 'string' ? body.background.trim() : '';
  if (background.length > 500) throw new Error('学情说明最多 500 字');

  const learningGoals = Array.isArray(body.learningGoals) ? body.learningGoals : [];
  if (learningGoals.length > 6
    || learningGoals.some((goal) => typeof goal !== 'string' || !goal.trim() || goal.length > 300)) {
    throw new Error('最多 6 个学习目标，每个不超过 300 字');
  }

  const subjectHint = typeof body.subject === 'string' ? body.subject.trim().slice(0, 60) : '';
  const difficultyTarget = Number.isInteger(body.difficulty) && body.difficulty >= 1 && body.difficulty <= 5
    ? body.difficulty
    : null;

  return {
    course,
    topic: course,
    sourceText,
    background,
    learningGoals: learningGoals.map((goal) => goal.trim()),
    audience: AUDIENCES.has(body.audience) ? body.audience : 'undergraduate',
    duration: clampInt(body.duration, 60, 15, 600),
    language: body.language === 'en-US' ? 'en-US' : 'zh-CN',
    subjectHint,
    difficultyTarget,
  };
}

export function detectSubjectFamily(subject, subjectArea) {
  const text = `${subject || ''} ${subjectArea || ''}`;
  for (const [pattern, family] of SUBJECT_FAMILY_RULES) {
    if (pattern.test(text)) return family;
  }
  return SUBJECT_AREA_FAMILY[subjectArea] || 'other';
}

function subjectAreaForSubject(subject) {
  for (const [pattern, family] of SUBJECT_FAMILY_RULES) {
    if (pattern.test(subject || '')) {
      if (family === 'physics' || family === 'chemistry' || family === 'biology') return 'natural-science';
      if (family === 'history') return 'humanities-history';
      if (family === 'language') return 'language-literature';
      if (family === 'medicine') return 'medicine-health';
      if (family === 'arts') return 'arts-design';
      if (family === 'education') return 'education-psychology';
      return family;
    }
  }
  return null;
}

function subjectTerms(family) {
  if (family === 'natural-science') {
    return [...FAMILY_TERMS.physics, ...FAMILY_TERMS.chemistry, ...FAMILY_TERMS.biology];
  }
  return FAMILY_TERMS[family] || [];
}

// ---------------------------------------------------------------------------
// LearningDesign JSON Schema（编译后的外部合同）
// ---------------------------------------------------------------------------

const text = (min = 0, max = 1000) => ({ type: 'string', minLength: min, maxLength: max });
const list = (items, min = 0, max = 30) => ({ type: 'array', items, minItems: min, maxItems: max });
const shape = (properties) => ({
  type: 'object',
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
});

const idText = (pattern, max = 120) => ({ type: 'string', pattern, maxLength: max });

const learningScopeSchema = shape({
  includes: list(text(1, 200), 1, 8),
  excludes: list(text(1, 200), 0, 8),
});

const formulaSchema = shape({
  expression: text(1, 200),
  meaning: text(1, 240),
  conditions: text(0, 240),
});

const objectiveSchema = shape({
  objectiveId: idText('^goal\\.[0-9]+$'),
  description: text(1, 500),
  cognitiveLevel: { type: 'string', enum: [...COGNITIVE_LEVELS] },
  expectedEvidence: text(1, 700),
  difficulty: { type: 'integer', minimum: 1, maximum: 5 },
  prerequisites: list(idText('^[a-z][a-z0-9]*(\\.[a-z0-9-]+)+$'), 0, 4),
  knowledgePointIds: list(idText('^kp\\.[a-z0-9][a-z0-9.-]*$'), 1, 3),
  transfer: text(1, 500),
  misconceptionIds: list(idText('^goal\\.[0-9]+\\.m[0-9]+$'), 0, 3),
});

const knowledgePointSchema = shape({
  knowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
  title: text(1, 200),
  explanation: text(1, 600),
  keyConcepts: list(text(1, 40), 0, 6),
  formulas: list(formulaSchema, 0, 4),
  rules: list(text(1, 240), 0, 4),
  prerequisites: list(idText('^kp\\.[a-z0-9][a-z0-9.-]*$'), 0, 8),
  relationships: list(shape({
    targetId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
    type: { type: 'string', enum: [...RELATIONSHIP_TYPES] },
    description: text(1, 260),
  }), 0, 6),
  examples: list(shape({
    kind: { type: 'string', enum: ['worked', 'boundary', 'positive', 'counterexample'] },
    text: text(1, 700),
  }), 1, 4),
  type: { type: 'string', enum: ['structure', 'process', 'relation', 'parameter', 'procedure', 'memory', 'argument', 'affect', 'metacognition'] },
  difficulty: { type: 'integer', minimum: 1, maximum: 5 },
  masteryEvidence: text(1, 500),
  sourceRefs: list(text(0, 180), 0, 4),
});

const misconceptionSchema = shape({
  misconceptionId: idText('^goal\\.[0-9]+\\.m[0-9]+$'),
  objectiveId: idText('^goal\\.[0-9]+$'),
  relatedKnowledgePoint: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
  description: text(1, 300),
  cause: text(1, 320),
  correction: text(1, 500),
  symptom: text(1, 300),
  probe: text(1, 300),
});

const assessmentSchema = shape({
  assessmentId: idText('^ab\\.goal\\.[0-9]+$'),
  objectiveId: idText('^goal\\.[0-9]+$'),
  assessmentType: { type: 'string', enum: ['diagnostic', 'formative-inline', 'gate-check', 'quiz', 'performance-task', 'transfer-task', 'teach-back', 'project', 'reflection', 'self-assessment'] },
  expectedResult: text(1, 700),
  evaluationCriteria: list(shape({
    level: { type: 'string', enum: ['meets', 'approaching', 'needs-support'] },
    criterion: text(1, 400),
  }), 1, 3),
  knowledgePointIds: list(idText('^kp\\.[a-z0-9][a-z0-9.-]*$'), 1, 3),
  misconceptionIds: list(idText('^goal\\.[0-9]+\\.m[0-9]+$'), 0, 3),
  transfer: text(1, 500),
});

export const LEARNING_DESIGN_SCHEMA = shape({
  designVersion: { type: 'string', const: LEARNING_DESIGN_VERSION },
  contract: { type: 'string', const: LEARNING_DESIGN_CONTRACT },
  designId: idText('^ld-[a-f0-9]{12}$'),
  basicInformation: shape({
    subject: text(1, 60),
    subjectArea: { type: 'string', enum: ['mathematics', 'natural-science', 'engineering', 'computer-science', 'medicine-health', 'business-economics', 'law-politics', 'humanities-history', 'language-literature', 'arts-design', 'education-psychology', 'vocational-technical', 'interdisciplinary', 'other'] },
    topic: text(1, 500),
    targetAudience: text(1, 60),
    audienceCode: { type: 'string', enum: [...AUDIENCES] },
    difficulty: { type: 'integer', minimum: 1, maximum: 5 },
    estimatedDuration: { type: 'integer', minimum: 15, maximum: 600 },
    learningScope: learningScopeSchema,
    language: { type: 'string', enum: ['zh-CN', 'en-US'] },
  }),
  prerequisiteGaps: list(shape({
    description: text(1, 300),
    neededFor: text(1, 200),
    suggestion: text(1, 300),
  }), 0, 6),
  learningObjectives: list(objectiveSchema, 1, 6),
  knowledgeStructure: list(knowledgePointSchema, 1, 10),
  misconceptions: list(misconceptionSchema, 0, 18),
  teachingContent: shape({
    conceptExplanations: list(shape({
      knowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
      text: text(1, 600),
    }), 1, 10),
    formulasAndRules: list(shape({
      knowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
      formulas: list(formulaSchema, 0, 4),
      rules: list(text(1, 240), 0, 4),
    }), 0, 10),
    workedExamples: list(shape({
      knowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
      example: text(1, 700),
      boundaryCase: text(0, 400),
    }), 1, 10),
    connections: list(shape({
      fromKnowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
      toKnowledgePointId: idText('^kp\\.[a-z0-9][a-z0-9.-]*$'),
      type: { type: 'string', enum: [...RELATIONSHIP_TYPES] },
      description: text(1, 260),
    }), 0, 40),
    keyTips: list(shape({
      objectiveId: idText('^goal\\.[0-9]+$'),
      text: text(1, 300),
    }), 0, 16),
  }),
  assessmentDesign: list(assessmentSchema, 1, 6),
  quality: shape({
    status: { type: 'string', enum: ['pass', 'review', 'fail'] },
    errors: list(shape({
      code: text(1, 80),
      message: text(1, 800),
      ref: text(0, 160),
    }), 0, 40),
    warnings: list(shape({
      code: text(1, 80),
      message: text(1, 800),
      ref: text(0, 160),
    }), 0, 40),
    checks: list(shape({
      id: text(1, 80),
      status: { type: 'string', enum: ['pass', 'warn', 'fail'] },
      detail: text(0, 600),
    }), 0, 40),
    stats: { type: 'object', additionalProperties: true },
  }),
  provenance: shape({
    sourceMode: { type: 'string', enum: ['material', 'topic-only'] },
    sourceChars: { type: 'integer', minimum: 0, maximum: 12000 },
    generatedAt: text(1, 40),
    model: text(1, 120),
    planVersion: { type: 'integer', const: 2 },
    projection: { type: 'string', enum: ['native', 'partial'] },
    derivedFields: list(text(1, 120), 0, 20),
  }),
  compatibility: shape({
    planVersion: { type: 'integer', const: 2 },
    planSchema: { type: 'string', const: 'learning-plan-v2' },
    idSchemes: shape({
      knowledgePoint: { type: 'string', const: 'kp.*' },
      objective: { type: 'string', const: 'goal.N' },
      assessment: { type: 'string', const: 'ab.goal.N' },
      misconception: { type: 'string', const: 'goal.N.mK' },
    }),
  }),
});

// ---------------------------------------------------------------------------
// 文本工具
// ---------------------------------------------------------------------------

function normalizeText(value) {
  return String(value || '').toLowerCase().replace(/[\s\p{P}\p{S}]/gu, '');
}

function bigrams(value) {
  const textValue = normalizeText(value);
  if (textValue.length < 2) return new Set(textValue ? [textValue] : []);
  const set = new Set();
  for (let index = 0; index < textValue.length - 1; index += 1) {
    set.add(textValue.slice(index, index + 2));
  }
  return set;
}

function jaccard(left, right) {
  const a = bigrams(left);
  const b = bigrams(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / (a.size + b.size - intersection);
}

function containment(left, right) {
  const a = bigrams(left);
  const b = bigrams(right);
  if (!a.size || !b.size) return 0;
  let intersection = 0;
  for (const item of a) if (b.has(item)) intersection += 1;
  return intersection / Math.min(a.size, b.size);
}

// Reuse the final validation rule when requesting missing topic material.
export function isDuplicateKnowledgePoint(a, b) {
  const shortRatio = Math.min(normalizeText(a.title).length, normalizeText(b.title).length)
    / Math.max(1, Math.max(normalizeText(a.title).length, normalizeText(b.title).length));
  return jaccard(a.title, b.title) >= 0.82
    || (shortRatio >= 0.55 && containment(a.title, b.title) >= 0.92)
    || jaccard(a.explanation, b.explanation) >= 0.8;
}

function mentionsAny(value, terms) {
  const normalized = normalizeText(value);
  return terms.some((term) => {
    const candidate = normalizeText(term);
    return candidate.length >= 2 && normalized.includes(candidate);
  });
}

function stableHash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}

function inferCognitiveLevel(...values) {
  const source = values.filter(Boolean).join(' ');
  if (/设计|创作|提出|构建|编写|规划|制定|发明|开发/.test(source)) return 'create';
  if (/评价|评估|论证|辩护|批判|权衡|判断.*合理|选择.*方案/.test(source)) return 'evaluate';
  if (/分析|比较|区分|归因|拆解|定位|诊断|推断|解释.*原因/.test(source)) return 'analyze';
  if (/计算|求解|化简|应用|操作|执行|实现|使用|转换|翻译|改写|测量|绘制|证明|推导/.test(source)) return 'apply';
  if (/解释|说明|概括|举例|分类|归纳|复述|描述|识别|标注/.test(source)) return 'understand';
  if (/列出|写出|默写|指出|背诵|命名|回忆/.test(source)) return 'remember';
  return 'understand';
}

function assessmentTypeForGoal(goal) {
  if (goal.assessmentType) return goal.assessmentType;
  return ASSESSMENT_TYPE_BY_FORMAT[goal.format] || 'performance-task';
}

function average(values) {
  if (!values.length) return 0;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function sourceMatches(sourceText, quote) {
  const needle = normalizeText(quote);
  if (needle.length < 6) return false;
  return normalizeText(sourceText).includes(needle);
}

function bracketBalanced(expression) {
  const pairs = { ')': '(', ']': '[', '}': '{' };
  const stack = [];
  for (const char of expression) {
    if ('([{'.includes(char)) stack.push(char);
    else if (')]}'.includes(char)) {
      if (stack.pop() !== pairs[char]) return false;
    }
  }
  return stack.length === 0;
}

// ---------------------------------------------------------------------------
// 编译：Learning Plan V2 → LearningDesign
// ---------------------------------------------------------------------------

function deriveGoalPrerequisites(goal, plan) {
  const owners = new Map();
  plan.goals.forEach((item) => {
    for (const knowledgePointId of item.knowledgePointIds || []) owners.set(knowledgePointId, item.id);
  });
  const ownersOfPrerequisites = new Set();
  for (const knowledgePointId of goal.knowledgePointIds || []) {
    const point = plan.knowledgePoints.find((item) => item.id === knowledgePointId);
    for (const prerequisiteId of point?.prerequisites || []) {
      const owner = owners.get(prerequisiteId);
      if (owner && owner !== goal.id) ownersOfPrerequisites.add(owner);
    }
  }
  return [...ownersOfPrerequisites];
}

function designCompleteness(plan) {
  const missing = [];
  if (!plan.subject) missing.push('subject');
  if (plan.difficulty == null) missing.push('difficulty');
  if (!plan.learningScope) missing.push('learningScope');
  if (!Array.isArray(plan.prerequisiteGaps)) missing.push('prerequisiteGaps');
  if (plan.knowledgePoints.some((point) => !Array.isArray(point.keyConcepts) || !point.keyConcepts.length)) {
    missing.push('knowledgePoints.keyConcepts');
  }
  if (plan.knowledgePoints.some((point) => !point.content?.explanation)) {
    missing.push('knowledgePoints.content.explanation');
  }
  if (plan.knowledgePoints.some((point) => !Array.isArray(point.relationships))) {
    missing.push('knowledgePoints.relationships');
  }
  if (plan.goals.some((goal) => !goal.cognitiveLevel || goal.difficulty == null || !goal.assessmentType)) {
    missing.push('goals.cognitiveLevel|difficulty|assessmentType');
  }
  if (plan.goals.some((goal) => (goal.misconceptions || []).some((item) => !item.cause || !item.knowledgePointId))) {
    missing.push('goals.misconceptions.cause|knowledgePointId');
  }
  return {
    missing,
    value: Math.max(0, 1 - missing.length / 9),
  };
}

export function buildLearningDesign(plan, input, meta = {}) {
  if (!plan || plan.planVersion !== 2) {
    throw new Error('Learning Design 只支持 planVersion 2 的教学规划');
  }
  const providedInput = input || {};
  const planMinutes = plan.timeBudget
    ? Object.values(plan.timeBudget).reduce((total, value) => total + (Number(value) || 0), 0)
    : 0;
  const normalized = normalizeDesignInput({
    ...providedInput,
    course: providedInput.course || providedInput.topic || plan.title,
    duration: providedInput.duration ?? (planMinutes || 60),
  });
  const knowledgePoints = plan.knowledgePoints || [];
  const goals = plan.goals || [];

  const pointById = new Map(knowledgePoints.map((point) => [point.id, point]));
  const goalById = new Map(goals.map((goal) => [goal.id, goal]));
  const difficultyMean = average(knowledgePoints.map((point) => point.difficulty));
  const completeness = designCompleteness(plan);

  const subject = String(plan.subject || '').trim() || SUBJECT_LABELS[plan.subjectArea] || normalized.subjectHint || plan.subjectArea;
  const designId = meta.designId
    || `ld-${stableHash({
      topic: normalized.course,
      subject,
      audience: normalized.audience,
      duration: normalized.duration,
      points: knowledgePoints.map((point) => point.id),
      goals: goals.map((goal) => goal.id),
    })}`;

  const objectiveEntries = goals.map((goal) => ({
    objectiveId: goal.id,
    description: goal.objective,
    cognitiveLevel: goal.cognitiveLevel || inferCognitiveLevel(goal.objective, goal.learnerAction, goal.evidence),
    expectedEvidence: goal.evidence,
    difficulty: goal.difficulty ?? Math.max(1, ...goal.knowledgePointIds.map((id) => pointById.get(id)?.difficulty || 1)),
    prerequisites: Array.isArray(goal.prerequisites) ? goal.prerequisites : deriveGoalPrerequisites(goal, plan),
    knowledgePointIds: goal.knowledgePointIds,
    transfer: goal.transfer,
    misconceptionIds: (goal.misconceptions || []).map((item) => item.id),
  }));

  const knowledgeStructure = knowledgePoints.map((point) => ({
    knowledgePointId: point.id,
    title: point.title,
    explanation: point.content?.explanation || point.content?.coreClaim || point.why,
    keyConcepts: point.keyConcepts || [],
    formulas: point.formulas || [],
    rules: point.rules || [],
    prerequisites: point.prerequisites || [],
    relationships: (point.relationships || []).filter((relationship) => relationship.targetId !== point.id),
    examples: [
      ...(point.content?.workedExample ? [{ kind: 'worked', text: point.content.workedExample }] : []),
      ...(point.content?.boundaryCase ? [{ kind: 'boundary', text: point.content.boundaryCase }] : []),
    ],
    type: point.type,
    difficulty: point.difficulty,
    masteryEvidence: point.evidence,
    sourceRefs: point.sourceRefs || [],
  }));

  const misconceptionEntries = [];
  for (const goal of goals) {
    for (const item of goal.misconceptions || []) {
      misconceptionEntries.push({
        misconceptionId: item.id,
        objectiveId: goal.id,
        relatedKnowledgePoint: goal.knowledgePointIds.includes(item.knowledgePointId)
          ? item.knowledgePointId
          : goal.knowledgePointIds[0],
        description: item.statement,
        cause: item.cause || '（旧版教案未记录成因）',
        correction: item.remediation,
        symptom: item.symptom,
        probe: item.probe,
      });
    }
  }

  const conceptExplanations = knowledgeStructure.map((point) => ({
    knowledgePointId: point.knowledgePointId,
    text: point.explanation,
  }));

  const formulasAndRules = knowledgeStructure
    .filter((point) => point.formulas.length || point.rules.length)
    .map((point) => ({
      knowledgePointId: point.knowledgePointId,
      formulas: point.formulas,
      rules: point.rules,
    }));

  const workedExamples = knowledgeStructure.map((point) => ({
    knowledgePointId: point.knowledgePointId,
    example: point.examples.find((item) => item.kind === 'worked')?.text || point.examples[0]?.text || point.title,
    boundaryCase: point.examples.find((item) => item.kind === 'boundary')?.text || '',
  }));

  const connectionKeys = new Set();
  const connections = [];
  const pushConnection = (entry) => {
    const key = `${entry.fromKnowledgePointId}|${entry.toKnowledgePointId}|${entry.type}`;
    if (connectionKeys.has(key)) return;
    connectionKeys.add(key);
    connections.push(entry);
  };
  for (const point of knowledgeStructure) {
    for (const prerequisiteId of point.prerequisites) {
      pushConnection({
        fromKnowledgePointId: prerequisiteId,
        toKnowledgePointId: point.knowledgePointId,
        type: 'prerequisite',
        description: `先修知识：${pointById.get(prerequisiteId)?.title || prerequisiteId}`,
      });
    }
    for (const relationship of point.relationships) {
      pushConnection({
        fromKnowledgePointId: point.knowledgePointId,
        toKnowledgePointId: relationship.targetId,
        type: relationship.type,
        description: relationship.description,
      });
    }
  }

  const keyTips = goals.flatMap((goal) => (goal.hintLadder || []).slice(0, 2).map((tip) => ({
    objectiveId: goal.id,
    text: tip,
  })));

  const assessmentDesign = goals.map((goal) => ({
    assessmentId: `ab.${goal.id}`,
    objectiveId: goal.id,
    assessmentType: assessmentTypeForGoal(goal),
    expectedResult: goal.evidence,
    evaluationCriteria: (goal.evidenceRubric || []).map((item) => ({
      level: item.level,
      criterion: item.descriptor,
    })),
    knowledgePointIds: goal.knowledgePointIds,
    misconceptionIds: (goal.misconceptions || []).map((item) => item.id),
    transfer: goal.transfer,
  }));

  const learningScope = plan.learningScope
    ? {
      includes: (plan.learningScope.includes || []).map((item) => String(item).slice(0, 200)),
      excludes: (plan.learningScope.excludes || []).map((item) => String(item).slice(0, 200)),
    }
    : {
      includes: [String(plan.bigIdea || normalized.course).slice(0, 200)],
      excludes: [],
    };

  const design = {
    designVersion: LEARNING_DESIGN_VERSION,
    contract: LEARNING_DESIGN_CONTRACT,
    designId,
    basicInformation: {
      subject,
      subjectArea: plan.subjectArea,
      topic: normalized.course,
      targetAudience: AUDIENCE_LABELS[normalized.audience] || normalized.audience,
      audienceCode: normalized.audience,
      difficulty: plan.difficulty ?? Math.max(1, Math.min(5, Math.round(difficultyMean || 3))),
      estimatedDuration: normalized.duration,
      learningScope,
      language: normalized.language,
    },
    prerequisiteGaps: (plan.prerequisiteGaps || []).map((gap) => ({
      description: String(gap.description || '').slice(0, 300),
      neededFor: String(gap.neededFor || '').slice(0, 200),
      suggestion: String(gap.suggestion || '').slice(0, 300),
    })),
    learningObjectives: objectiveEntries,
    knowledgeStructure,
    misconceptions: misconceptionEntries,
    teachingContent: {
      conceptExplanations,
      formulasAndRules,
      workedExamples,
      connections,
      keyTips,
    },
    assessmentDesign,
    quality: {
      status: 'review',
      errors: [],
      warnings: [],
      checks: [],
      stats: {},
    },
    provenance: {
      sourceMode: normalized.sourceText ? 'material' : 'topic-only',
      sourceChars: normalized.sourceText.length,
      generatedAt: meta.generatedAt || new Date().toISOString(),
      model: meta.model || 'plan-projection',
      planVersion: plan.planVersion,
      projection: completeness.missing.length ? 'partial' : 'native',
      derivedFields: completeness.missing,
    },
    compatibility: {
      planVersion: 2,
      planSchema: 'learning-plan-v2',
      idSchemes: {
        knowledgePoint: 'kp.*',
        objective: 'goal.N',
        assessment: 'ab.goal.N',
        misconception: 'goal.N.mK',
      },
    },
  };

  const audit = auditLearningDesign(plan, design, normalized);
  design.quality = {
    status: audit.status,
    errors: audit.errors,
    warnings: audit.warnings,
    checks: audit.checks,
    stats: audit.stats,
  };
  return design;
}

// ---------------------------------------------------------------------------
// 质量审计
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
    const status = errors.length > before ? 'fail' : warnings.length > before ? 'warn' : 'pass';
    checks.push({ id, status, detail: String(detail).slice(0, 600) });
  };
  return {
    errors,
    warnings,
    checks,
    check,
    fail: (code, message, ref = '') => errors.push({ code, message, ref }),
    warn: (code, message, ref = '') => warnings.push({ code, message, ref }),
  };
}

function componentCount(ids, edges) {
  const parent = new Map(ids.map((id) => [id, id]));
  const find = (id) => {
    let current = id;
    while (parent.get(current) !== current) current = parent.get(current);
    while (parent.get(id) !== id) {
      const next = parent.get(id);
      parent.set(id, current);
      id = next;
    }
    return current;
  };
  for (const [left, right] of edges) {
    if (!parent.has(left) || !parent.has(right)) continue;
    const a = find(left);
    const b = find(right);
    if (a !== b) parent.set(a, b);
  }
  return new Set(ids.map((id) => find(id))).size;
}

function hasCycle(ids, prerequisites) {
  const state = new Map(ids.map((id) => [id, 0]));
  const visit = (id) => {
    if (state.get(id) === 1) return true;
    if (state.get(id) === 2) return false;
    state.set(id, 1);
    for (const next of prerequisites.get(id) || []) {
      if (state.has(next) && visit(next)) return true;
    }
    state.set(id, 2);
    return false;
  };
  return ids.some((id) => visit(id));
}

function familyScore(design, family, terms = subjectTerms(family)) {
  let documents = 0;
  const distinct = new Set();
  for (const point of design.knowledgeStructure) {
    const value = [
      point.title,
      point.explanation,
      ...(point.keyConcepts || []),
      ...(point.rules || []),
      ...(point.formulas || []).map((formula) => `${formula.expression} ${formula.meaning}`),
    ].join(' ');
    const hits = terms.filter((term) => value.includes(term));
    if (hits.length) documents += 1;
    for (const hit of hits) distinct.add(hit);
  }
  return { documents, distinct: distinct.size, score: documents + distinct.size * 0.5 };
}

export function auditLearningDesign(plan, design, input) {
  const { errors, warnings, checks, check, fail, warn } = makeCollector();
  const points = design.knowledgeStructure || [];
  const objectives = design.learningObjectives || [];
  const misconceptions = design.misconceptions || [];
  const assessments = design.assessmentDesign || [];
  const pointById = new Map(points.map((point) => [point.knowledgePointId, point]));
  const objectiveById = new Map(objectives.map((objective) => [objective.objectiveId, objective]));
  const pointIds = points.map((point) => point.knowledgePointId);
  const objectiveIds = objectives.map((objective) => objective.objectiveId);
  const subjectFamily = detectSubjectFamily(design.basicInformation?.subject, design.basicInformation?.subjectArea);

  let duplicatePairs = 0;
  let graphComponents = 0;
  let sourceCoverage = 0;

  check('identity', () => {
    if (design.designVersion !== LEARNING_DESIGN_VERSION) fail('version', `designVersion 应为 ${LEARNING_DESIGN_VERSION}`);
    if (design.contract !== LEARNING_DESIGN_CONTRACT) fail('contract', `contract 应为 ${LEARNING_DESIGN_CONTRACT}`);
    if (!/^ld-[a-f0-9]{12}$/.test(design.designId || '')) fail('design-id', 'designId 必须形如 ld-<12 位十六进制>');
    return `designId=${design.designId}`;
  });

  check('ids.unique', () => {
    if (new Set(pointIds).size !== pointIds.length) fail('duplicate-kp-id', '知识点 ID 重复');
    if (new Set(objectiveIds).size !== objectiveIds.length) fail('duplicate-objective-id', '学习目标 ID 重复');
    if (new Set(misconceptions.map((item) => item.misconceptionId)).size !== misconceptions.length) {
      fail('duplicate-misconception-id', '误解 ID 重复');
    }
    if (new Set(assessments.map((item) => item.assessmentId)).size !== assessments.length) {
      fail('duplicate-assessment-id', '考核 ID 重复');
    }
    for (const id of pointIds) {
      if (!/^kp\.[a-z0-9][a-z0-9.-]*$/.test(id)) fail('unstable-kp-id', `知识点 ID 不稳定：${id}`, id);
    }
    for (const id of objectiveIds) {
      if (!/^goal\.[0-9]+$/.test(id)) fail('unstable-objective-id', `目标 ID 不稳定：${id}`, id);
    }
    return `${pointIds.length} 个知识点、${objectiveIds.length} 个目标`;
  });

  check('refs.integrity', () => {
    for (const objective of objectives) {
      for (const id of objective.knowledgePointIds) {
        if (!pointById.has(id)) fail('unknown-kp', `${objective.objectiveId} 引用了不存在的知识点 ${id}`, objective.objectiveId);
      }
      for (const id of objective.prerequisites) {
        if (!objectiveById.has(id)) fail('unknown-goal-prerequisite', `${objective.objectiveId} 的先修目标 ${id} 不存在`, objective.objectiveId);
      }
    }
    for (const point of points) {
      for (const id of point.prerequisites) {
        if (!pointById.has(id)) fail('unknown-prerequisite', `${point.knowledgePointId} 的先修知识点 ${id} 不存在`, point.knowledgePointId);
      }
      for (const relationship of point.relationships) {
        if (!pointById.has(relationship.targetId)) {
          fail('unknown-relationship', `${point.knowledgePointId} 的关系目标 ${relationship.targetId} 不存在`, point.knowledgePointId);
        }
        if (relationship.targetId === point.knowledgePointId) {
          fail('self-relationship', `${point.knowledgePointId} 不能与自己建立关系`, point.knowledgePointId);
        }
      }
    }
    for (const item of misconceptions) {
      if (!objectiveById.has(item.objectiveId)) fail('unknown-misconception-goal', `${item.misconceptionId} 的目标不存在`, item.misconceptionId);
      const objective = objectiveById.get(item.objectiveId);
      if (!pointById.has(item.relatedKnowledgePoint)) {
        fail('unknown-misconception-kp', `${item.misconceptionId} 关联知识点不存在`, item.misconceptionId);
      } else if (objective && !objective.knowledgePointIds.includes(item.relatedKnowledgePoint)) {
        fail('foreign-misconception-kp', `${item.misconceptionId} 关联了不属于目标 ${objective.objectiveId} 的知识点`, item.misconceptionId);
      }
    }
    for (const item of assessments) {
      if (!objectiveById.has(item.objectiveId)) fail('unknown-assessment-goal', `${item.assessmentId} 的目标不存在`, item.assessmentId);
      for (const id of item.knowledgePointIds) {
        if (!pointById.has(id)) fail('unknown-assessment-kp', `${item.assessmentId} 的知识点 ${id} 不存在`, item.assessmentId);
      }
    }
    for (const tip of design.teachingContent?.keyTips || []) {
      if (!objectiveById.has(tip.objectiveId)) fail('unknown-tip-goal', `关键提示引用了未知目标 ${tip.objectiveId}`, tip.objectiveId);
    }
    return '引用完整';
  });

  check('prerequisites.dag', () => {
    const prerequisites = new Map(points.map((point) => [point.knowledgePointId, point.prerequisites]));
    if (hasCycle(pointIds, prerequisites)) fail('prerequisite-cycle', '知识点先修关系存在环');
    const indexOf = new Map(pointIds.map((id, index) => [id, index]));
    for (const point of points) {
      for (const id of point.prerequisites) {
        if (indexOf.has(id) && indexOf.get(id) >= indexOf.get(point.knowledgePointId)) {
          fail('prerequisite-order', `${point.knowledgePointId} 的先修 ${id} 排在其后`, point.knowledgePointId);
        }
      }
    }
    return '先修关系无环且顺序合理';
  });

  check('objectives.prerequisites', () => {
    const indexOf = new Map(objectiveIds.map((id, index) => [id, index]));
    const prerequisites = new Map(objectives.map((objective) => [objective.objectiveId, objective.prerequisites]));
    if (hasCycle(objectiveIds, prerequisites)) fail('objective-prerequisite-cycle', '目标先修关系存在环');
    for (const objective of objectives) {
      for (const id of objective.prerequisites) {
        if (indexOf.has(id) && indexOf.get(id) >= indexOf.get(objective.objectiveId)) {
          fail('objective-prerequisite-order', `${objective.objectiveId} 的先修目标 ${id} 排在其后`, objective.objectiveId);
        }
      }
    }
    return '目标先修顺序合理';
  });

  const vagueStart = /^(了解|理解|掌握|熟悉|知道|认识|体会|培养|提高|感受|领悟|初步了解|进一步理解)/;
  const observableVerb = /计算|求解|化简|证明|推导|判断|分类|比较|对照|分析|解释|说明|预测|设计|构建|标注|指出|写出|列出|绘制|翻译|改写|识别|测量|诊断|评价|论证|定位|复述|概括|归纳|应用|操作|执行|实现|选择|排序|匹配|修复|搭建|化为|圈出|报告|判定|核对|验证|分解|合并|提取|填写|补全|修改|纠正|提出/;
  const evidenceVerb = /提交|写出|记录|标注|报告|说明|列出|画出|绘制|演示|回答|完成|给出|复述|解释|证明|翻译|改写|呈现|上传|填写|操作记录/;

  check('objectives.verifiable', () => {
    for (const objective of objectives) {
      const description = objective.description || '';
      if (description.length < 20) fail('objective-too-short', `${objective.objectiveId} 的目标描述过短`, objective.objectiveId);
      if (vagueStart.test(description.trim())) fail('objective-vague-verb', `${objective.objectiveId} 以“${description.trim().slice(0, 6)}”开头，不可观察`, objective.objectiveId);
      if (!observableVerb.test(description)) fail('objective-no-observable-verb', `${objective.objectiveId} 缺少可观察动作`, objective.objectiveId);
      if (!evidenceVerb.test(objective.expectedEvidence || '')) {
        fail('objective-evidence-vague', `${objective.objectiveId} 的学习证据不可提交或不可观察`, objective.objectiveId);
      }
      if (!COGNITIVE_LEVELS.includes(objective.cognitiveLevel)) {
        fail('objective-cognitive-level', `${objective.objectiveId} 的认知层级不合法`, objective.objectiveId);
      }
      if (!(objective.difficulty >= 1 && objective.difficulty <= 5)) {
        fail('objective-difficulty', `${objective.objectiveId} 的难度不合法`, objective.objectiveId);
      }
      const declared = objective.cognitiveLevel;
      const inferred = inferCognitiveLevel(description);
      const rank = { remember: 1, understand: 2, apply: 3, analyze: 4, evaluate: 5, create: 6 };
      if (rank[inferred] - rank[declared] >= 2) {
        warn('objective-level-mismatch', `${objective.objectiveId} 声明 ${declared}，但动作更像 ${inferred}`, objective.objectiveId);
      }
    }
    return `${objectives.length} 个目标均含可观察动作与证据要求`;
  });

  check('knowledge.fields', () => {
    for (const point of points) {
      if (point.keyConcepts.length < 2) {
        warn('key-concepts-missing', `${point.knowledgePointId} 的关键概念少于 2 个（旧版教案投影常见）`, point.knowledgePointId);
      }
      if (!point.masteryEvidence || point.masteryEvidence.length < 10) {
        warn('mastery-evidence-short', `${point.knowledgePointId} 的掌握证据过短`, point.knowledgePointId);
      }
    }
    return '关键概念与掌握证据已检查';
  });

  check('knowledge.connected', () => {
    const edges = [];
    for (const point of points) {
      for (const id of point.prerequisites) edges.push([id, point.knowledgePointId]);
    }
    for (const connection of design.teachingContent?.connections || []) {
      edges.push([connection.fromKnowledgePointId, connection.toKnowledgePointId]);
    }
    graphComponents = componentCount(pointIds, edges);
    if (points.length > 1 && graphComponents > 1) {
      fail('knowledge-disconnected', `知识点图分成 ${graphComponents} 个互不关联的部分`, 'knowledgeStructure');
    }
    const relationshipCount = points.reduce((total, point) => total + point.relationships.length, 0);
    if (relationshipCount === 0) warn('relationships-empty', '知识点之间没有声明语义关系，仅有先修链');
    return `${points.length} 个节点、${edges.length} 条边、${graphComponents} 个连通分量`;
  });

  check('knowledge.duplicates', () => {
    for (let left = 0; left < points.length; left += 1) {
      for (let right = left + 1; right < points.length; right += 1) {
        const a = points[left];
        const b = points[right];
        if (isDuplicateKnowledgePoint(a, b)) {
          duplicatePairs += 1;
          fail('duplicate-knowledge-point', `${a.knowledgePointId} 与 ${b.knowledgePointId} 内容重复`, `${a.knowledgePointId},${b.knowledgePointId}`);
        }
      }
    }
    return `重复对：${duplicatePairs}`;
  });

  check('knowledge.count', () => {
    const duration = design.basicInformation?.estimatedDuration || 0;
    let range;
    if (duration <= 20) range = [3, 4];
    else if (duration <= 45) range = [4, 6];
    else if (duration <= 60) range = [6, 7];
    else if (duration <= 90) range = [6, 8];
    else if (duration <= 120) range = [7, 9];
    else range = [8, 10];
    if (points.length < range[0] || points.length > range[1]) {
      fail('knowledge-count', `${duration} 分钟课程应有 ${range[0]}–${range[1]} 个知识点，当前 ${points.length} 个`);
    }
    const minutesPerPoint = duration / Math.max(1, points.length);
    if (minutesPerPoint < 5) warn('knowledge-fragmented', `平均每个知识点只有 ${round1(minutesPerPoint)} 分钟，存在碎片化风险`);
    return `${points.length} 个知识点，平均 ${round1(minutesPerPoint)} 分钟/个`;
  });

  check('knowledge.depth-fit', () => {
    const audience = design.basicInformation?.audienceCode;
    const cap = AUDIENCE_DIFFICULTY_CAP[audience] || 5;
    const max = Math.max(...points.map((point) => point.difficulty));
    const mean = average(points.map((point) => point.difficulty));
    if (mean > cap) fail('difficulty-exceeds-audience', `平均难度 ${round1(mean)} 超过目标学习者上限 ${cap}`);
    else if (max > cap) warn('difficulty-peak', `最高难度 ${max} 超过目标学习者常规上限 ${cap}`);
    return `平均 ${round1(mean)} / 最高 ${max}，上限 ${cap}`;
  });

  check('misconceptions.quality', () => {
    const generic = /^(学生|学习者)?(容易|常常|经常)?(混淆|概念不清|粗心|不认真|理解不深|基础不牢|做题不仔细)/;
    const seen = new Set();
    for (const item of misconceptions) {
      if ((item.cause || '').length < 10) fail('misconception-cause-short', `${item.misconceptionId} 的成因过短`, item.misconceptionId);
      if ((item.correction || '').length < 10) fail('misconception-correction-short', `${item.misconceptionId} 的纠正建议过短`, item.misconceptionId);
      if (generic.test(item.cause || '')) {
        const point = pointById.get(item.relatedKnowledgePoint);
        const terms = [point?.title, ...(point?.keyConcepts || [])].filter(Boolean);
        if (!mentionsAny(item.cause, terms)) {
          warn('misconception-generic', `${item.misconceptionId} 的成因像通用模板，未指向具体知识点`, item.misconceptionId);
        }
      }
      const key = normalizeText(item.description);
      if (seen.has(key)) fail('misconception-duplicate', `${item.misconceptionId} 与其他目标下的误解重复`, item.misconceptionId);
      seen.add(key);
    }
    for (const objective of objectives) {
      const count = misconceptions.filter((item) => item.objectiveId === objective.objectiveId).length;
      if (count < 2) fail('misconception-count', `${objective.objectiveId} 只有 ${count} 条误解，至少需要 2 条`, objective.objectiveId);
    }
    return `${misconceptions.length} 条误解`;
  });

  check('assessment.aligned', () => {
    for (const objective of objectives) {
      const matches = assessments.filter((item) => item.objectiveId === objective.objectiveId);
      if (matches.length !== 1) {
        fail('assessment-count', `${objective.objectiveId} 需要且只需要 1 个考核，当前 ${matches.length} 个`, objective.objectiveId);
        continue;
      }
      const assessment = matches[0];
      if (assessment.assessmentId !== `ab.${objective.objectiveId}`) {
        fail('assessment-id', `${assessment.assessmentId} 应为 ab.${objective.objectiveId}`, assessment.assessmentId);
      }
      if (!assessment.expectedResult || assessment.expectedResult.length < 10) {
        fail('assessment-result', `${assessment.assessmentId} 缺少可验证的预期结果`, assessment.assessmentId);
      }
      const levels = new Set(assessment.evaluationCriteria.map((item) => item.level));
      if (levels.size !== 3 || !['meets', 'approaching', 'needs-support'].every((level) => levels.has(level))) {
        fail('assessment-criteria-levels', `${assessment.assessmentId} 的评分标准必须覆盖 meets/approaching/needs-support`, assessment.assessmentId);
      }
      for (const id of assessment.knowledgePointIds) {
        if (!objective.knowledgePointIds.includes(id)) {
          fail('assessment-foreign-kp', `${assessment.assessmentId} 考核了目标之外的知识点 ${id}`, assessment.assessmentId);
        }
      }
    }
    const covered = new Set(objectives.flatMap((objective) => objective.knowledgePointIds));
    for (const id of pointIds) {
      if (!covered.has(id)) fail('knowledge-not-assessed', `知识点 ${id} 没有被任何学习目标覆盖`, id);
    }
    return `${assessments.length} 个考核与 ${objectives.length} 个目标一一对应`;
  });

  check('teaching.complete', () => {
    const content = design.teachingContent || {};
    if ((content.conceptExplanations || []).length !== points.length) {
      fail('teaching-explanations', '核心概念解释没有覆盖全部知识点');
    }
    for (const point of points) {
      if ((point.explanation || '').length < 20) fail('explanation-short', `${point.knowledgePointId} 的解释过短`, point.knowledgePointId);
      if (!point.examples.length) fail('example-missing', `${point.knowledgePointId} 缺少示例`, point.knowledgePointId);
    }
    for (const objective of objectives) {
      if (!(content.keyTips || []).some((tip) => tip.objectiveId === objective.objectiveId)) {
        warn('tips-missing', `${objective.objectiveId} 没有学习过程提示`, objective.objectiveId);
      }
    }
    if (!(content.connections || []).length) fail('connections-missing', '知识点之间没有联系');
    return `${content.conceptExplanations?.length || 0} 条概念解释、${content.workedExamples?.length || 0} 组示例、${content.connections?.length || 0} 条联系`;
  });

  check('subject.consistency', () => {
    const subject = design.basicInformation?.subject || '';
    const area = design.basicInformation?.subjectArea;
    const mapped = subjectAreaForSubject(subject);
    if (mapped && area && mapped !== area) {
      fail('subject-area-mismatch', `学科“${subject}”与 subjectArea=${area} 不一致`, 'basicInformation.subject');
    }
    const ownMethod = familyScore(design, subjectFamily, FAMILY_METHOD_TERMS[subjectFamily] || subjectTerms(subjectFamily));
    let strongestForeign = { family: null, score: 0, documents: 0, distinct: 0 };
    let strongestMethod = { family: null, score: 0, documents: 0, distinct: 0 };
    for (const family of Object.keys(FAMILY_TERMS)) {
      if (family === subjectFamily) continue;
      const topicScore = familyScore(design, family);
      if (topicScore.score > strongestForeign.score) strongestForeign = { family, ...topicScore };
      const methodScore = familyScore(design, family, FAMILY_METHOD_TERMS[family] || subjectTerms(family));
      if (methodScore.score > strongestMethod.score) strongestMethod = { family, ...methodScore };
    }
    const total = Math.max(1, points.length);
    // 只有“外部学科的方法词”在同一批知识点中占主导，才判污染；
    // 单纯出现市场、投资、成本等主题词，可能只是历史/地理/工程情境中的合理借用。
    if (strongestMethod.documents >= Math.ceil(total * 0.4)
      && strongestMethod.distinct >= 2
      && strongestMethod.score > ownMethod.score * 1.1) {
      fail('subject-contamination', `内容更像 ${strongestMethod.family} 的学科方法，与声明学科 ${subjectFamily} 不符`, 'knowledgeStructure');
    } else if (strongestForeign.documents >= 2 && strongestForeign.distinct >= 2) {
      warn('subject-mixed-examples', `检测到 ${strongestForeign.family} 主题词出现在 ${strongestForeign.documents} 个知识点中；若只是情境或例子可忽略`, 'knowledgeStructure');
    }
    return `本学科方法命中 ${ownMethod.documents} 个知识点；最强外部学科 ${strongestForeign.family} 主题词命中 ${strongestForeign.documents} 个`;

  });

  check('formulas.fit', () => {
    const formulas = points.flatMap((point) => point.formulas);
    if (formulas.length && !FORMULA_FRIENDLY_FAMILIES.has(subjectFamily)) {
      warn('formula-subject-mismatch', `${subjectFamily} 学科出现 ${formulas.length} 条公式，请确认不是套用其他学科结构`);
    }
    for (const point of points) {
      for (const formula of point.formulas) {
        if (!bracketBalanced(formula.expression)) {
          fail('formula-brackets', `${point.knowledgePointId} 的公式括号不配对：${formula.expression}`, point.knowledgePointId);
        }
        if (/\.{3}|…|TODO|待补|某某/.test(formula.expression)) {
          fail('formula-placeholder', `${point.knowledgePointId} 的公式含占位符：${formula.expression}`, point.knowledgePointId);
        }
        if (formula.expression.includes('=')) {
          const [left, right] = formula.expression.split('=');
          if (!left?.trim() || !right?.trim()) fail('formula-empty-side', `${point.knowledgePointId} 的等式缺一边`, point.knowledgePointId);
        }
      }
    }
    return `${formulas.length} 条公式通过结构检查`;
  });

  check('source.grounding', () => {
    const sourceText = input?.sourceText || '';
    const refs = points.flatMap((point) => point.sourceRefs.map((quote) => ({ id: point.knowledgePointId, quote })));
    if (!input) {
      if (refs.length && design.provenance?.sourceMode === 'topic-only') {
        fail('source-refs-without-source', 'provenance 声明无材料，却出现了 sourceRefs 引用');
      } else if (refs.length) {
        warn('source-not-provided', '校验时未提供原始材料，sourceRefs 只能保留，无法逐条回查');
      }
      return '未提供材料上下文，跳过原文回查';
    }
    if (!sourceText) {
      if (refs.length) fail('source-refs-without-source', '未提供材料，却出现了 sourceRefs 引用');
      return '主题生成模式，未引用外部材料';
    }
    const invalid = refs.filter((item) => !sourceMatches(sourceText, item.quote));
    if (invalid.length) {
      for (const item of invalid) fail('source-ref-not-found', `${item.id} 引用的原文在材料中找不到：${item.quote.slice(0, 40)}`, item.id);
    }
    const covered = points.filter((point) => point.sourceRefs.some((quote) => sourceMatches(sourceText, quote))).length;
    sourceCoverage = points.length ? covered / points.length : 0;
    if (sourceCoverage < 0.5) {
      fail('source-coverage-low', `只有 ${Math.round(sourceCoverage * 100)}% 的知识点能追溯到材料原文`, 'knowledgeStructure');
    } else if (sourceCoverage < 0.8) {
      warn('source-coverage-partial', `${Math.round(sourceCoverage * 100)}% 的知识点能追溯到材料原文，其余为补充解释`);
    }
    return `${covered}/${points.length} 个知识点可追溯到原文`;
  });

  check('scope.present', () => {
    const scope = design.basicInformation?.learningScope;
    if (!scope?.includes?.length) fail('scope-missing', '缺少 learningScope.includes');
    if ((scope?.includes || []).length < 2) {
      warn('scope-narrow', '学习范围只有 1 项，建议拆成“覆盖内容/不覆盖内容”');
    }
    for (const item of scope?.includes || []) {
      if (String(item).trim().length < 4) fail('scope-too-short', `学习范围描述过短：${item}`);
    }
    return `包含 ${scope?.includes?.length || 0} 项，排除 ${scope?.excludes?.length || 0} 项`;
  });

  check('prerequisite.gaps', () => {
    const gaps = Array.isArray(plan?.prerequisiteGaps) ? plan.prerequisiteGaps : [];
    for (const gap of gaps) {
      if (!objectiveById.has(gap.neededFor) && !pointById.has(gap.neededFor)) {
        fail('gap-target', `先修缺口指向未知目标/知识点 ${gap.neededFor}`, gap.neededFor);
      }
      if (/^(无|没有|不需要|暂无)/.test(gap.description || '')) {
        warn('gap-placeholder', `先修缺口描述可能是占位：${gap.description}`, gap.neededFor);
      }
    }
    if (gaps.length > 2 && (design.basicInformation?.audienceCode || '').startsWith('k12')) {
      warn('gap-too-many', `面向基础教育的学习者存在 ${gaps.length} 项先修缺口，建议补前置课`);
    }
    return gaps.length ? `${gaps.length} 项先修缺口` : '未发现外部先修缺口';
  });

  check('audience.fit', () => {
    const info = design.basicInformation || {};
    if (input && info.audienceCode !== input.audience) fail('audience-mismatch', '目标学习者与输入不一致');
    if (input && info.estimatedDuration !== input.duration) fail('duration-mismatch', '预计学习时间与输入不一致');
    if (input && info.topic !== input.course) fail('topic-mismatch', '学习主题与输入不一致');
    return `${info.targetAudience} / ${info.estimatedDuration} 分钟`;
  });

  check('compatibility.plan-v2', () => {
    if (!plan) {
      warn('plan-not-provided', '未提供原始 Learning Plan V2，只能校验设计内部一致性，无法核对实体归属');
      return '未提供原始教案，跳过 ID 对照';
    }
    if (plan.planVersion !== 2) fail('plan-version', '缺少 planVersion 2 的原始教学规划');
    const planPointIds = (plan?.knowledgePoints || []).map((point) => point.id);
    const planGoalIds = (plan?.goals || []).map((goal) => goal.id);
    if (planPointIds.length !== pointIds.length || planPointIds.some((id) => !pointIds.includes(id))) {
      fail('plan-kp-mismatch', 'LearningDesign 的知识点与 Learning Plan V2 不一致（不得重复生成或丢弃知识点）');
    }
    if (planGoalIds.length !== objectiveIds.length || planGoalIds.some((id) => !objectiveIds.includes(id))) {
      fail('plan-goal-mismatch', 'LearningDesign 的目标与 Learning Plan V2 不一致');
    }
    if (design.compatibility?.planVersion !== 2 || design.provenance?.planVersion !== 2) {
      fail('compat-version', '兼容性字段未声明 planVersion 2');
    }
    if (design.provenance?.projection === 'native' && (design.provenance?.derivedFields || []).length) {
      fail('projection-inconsistent', 'projection=native 但存在推导字段');
    }
    return `${planPointIds.length} 个知识点、${planGoalIds.length} 个目标与 V2 完全一致`;
  });

  const status = errors.length ? 'fail' : warnings.length ? 'review' : 'pass';
  return {
    status,
    errors,
    warnings,
    checks,
    stats: {
      subjectFamily,
      knowledgePoints: points.length,
      objectives: objectives.length,
      misconceptions: misconceptions.length,
      assessments: assessments.length,
      formulas: points.reduce((total, point) => total + point.formulas.length, 0),
      rules: points.reduce((total, point) => total + point.rules.length, 0),
      relationships: points.reduce((total, point) => total + point.relationships.length, 0),
      prerequisiteEdges: points.reduce((total, point) => total + point.prerequisites.length, 0),
      connections: design.teachingContent?.connections?.length || 0,
      sourceRefs: points.reduce((total, point) => total + point.sourceRefs.length, 0),
      sourceCoverage: round1(sourceCoverage * 100) / 100,
      graphComponents,
      duplicatePairs,
      difficultyMean: round1(average(points.map((point) => point.difficulty))),
      difficultyMax: points.length ? Math.max(...points.map((point) => point.difficulty)) : 0,
    },
  };
}

export function validateLearningDesign(design, context = {}) {
  try {
    checkShape(design, LEARNING_DESIGN_SCHEMA, 'learningDesign');
  } catch (error) {
    return {
      ok: false,
      status: 'fail',
      errors: [{ code: 'schema', message: error.message, ref: '' }],
      warnings: [],
      checks: [],
      stats: {},
    };
  }
  const audit = auditLearningDesign(context.plan || null, design, context.input || null);
  return { ok: audit.errors.length === 0, ...audit };
}

/**
 * 生成前的设计字段校验。它复用 Learning Plan V2 的既有权衡检查，并额外
 * 检查只有 Learning Design 才携带的字段，避免模型输出“结构合法但教学无效”。
 */
export function validateDesignPlanFields(plan, input) {
  checkShape(plan, LEARNING_DESIGN_PLAN_SCHEMA, 'learningDesignPlan');
  validateLearningPlan(plan, input);

  const normalized = normalizeDesignInput(input);
  const pointById = new Map(plan.knowledgePoints.map((point) => [point.id, point]));
  const goalById = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const goalIndex = new Map(plan.goals.map((goal, index) => [goal.id, index]));

  if (!plan.subject.trim()) throw new Error('缺少具体学科 subject');
  if (plan.learningScope.includes.length < 2) throw new Error('learningScope.includes 至少需要 2 项，写清覆盖与不覆盖');

  for (const goal of plan.goals) {
    if (!goal.cognitiveLevel || !goal.assessmentType) throw new Error(`${goal.id} 缺少认知层级或考核类型`);
    for (const id of goal.prerequisites) {
      if (!goalById.has(id)) throw new Error(`${goal.id} 的先修目标 ${id} 不存在`);
      if (goalIndex.get(id) >= goalIndex.get(goal.id)) throw new Error(`${goal.id} 的先修目标 ${id} 必须排在前面`);
    }
    for (const item of goal.misconceptions) {
      if (!goal.knowledgePointIds.includes(item.knowledgePointId)) {
        throw new Error(`${item.id} 关联的知识点不属于 ${goal.id}`);
      }
      if (item.cause.trim().length < 10) throw new Error(`${item.id} 的成因过短`);
    }
  }

  for (const point of plan.knowledgePoints) {
    if (point.keyConcepts.length < 2) throw new Error(`${point.id} 至少需要 2 个关键概念`);
    if (!point.content.explanation || point.content.explanation.length < 20) {
      throw new Error(`${point.id} 缺少有效的概念解释`);
    }
    for (const relationship of point.relationships) {
      if (!pointById.has(relationship.targetId)) throw new Error(`${point.id} 的关系目标 ${relationship.targetId} 不存在`);
      if (relationship.targetId === point.id) throw new Error(`${point.id} 不能与自己建立关系`);
    }
    for (const quote of point.sourceRefs) {
      if (normalized.sourceText) {
        if (!sourceMatches(normalized.sourceText, quote)) {
          throw new Error(`${point.id} 的 sourceRefs 在教师材料中找不到：${quote.slice(0, 30)}`);
        }
      } else if (quote.trim()) {
        throw new Error(`${point.id} 在无材料模式下不应输出 sourceRefs`);
      }
    }
  }

  const design = buildLearningDesign(plan, normalized, { model: 'validation' });
  if (design.quality.errors.length) {
    throw new Error(`LearningDesign 质量校验失败：${design.quality.errors.map((item) => item.message).join('；')}`);
  }
  return design;
}

// ---------------------------------------------------------------------------
// LLM 生成入口
// ---------------------------------------------------------------------------

const LESSON_FLOW_REPAIR_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['lessonFlow', 'timeBudget'],
  properties: {
    lessonFlow: LEARNING_DESIGN_PLAN_SCHEMA.properties.lessonFlow,
    timeBudget: LEARNING_DESIGN_PLAN_SCHEMA.properties.timeBudget,
  },
};

async function repairLessonFlow(plan, input, options) {
  const result = await chatJSON({
    ...lessonFlowRepairPrompt({ input, plan }),
    temperature: 0.3,
    maxTokens: 32000,
    schema: LESSON_FLOW_REPAIR_SCHEMA,
    schemaName: 'learning_design_lesson_flow',
    reasoningEffort: 'low',
    maxMode: true,
    preferJsonObject: true,
    timeoutMs: options.timeoutMs,
  });
  plan.lessonFlow = result.data.lessonFlow;
  if (result.data.timeBudget) plan.timeBudget = result.data.timeBudget;
  return result;
}

/**
 * 只补结构字段，不改写教学内容。所有补全都会写入 warnings，保证可追溯。
 */
function normalizeGeneratedPlan(plan, input) {
  if (!plan || typeof plan !== 'object' || Array.isArray(plan)) return plan;
  const normalizedFields = [];
  const note = (field, value) => {
    normalizedFields.push(field);
    if (!Array.isArray(plan.warnings)) plan.warnings = [];
    if (plan.warnings.length < 8) {
      plan.warnings.push(`生成结果缺少 ${field}，系统按“${value}”补全；请复核该项。`);
    }
  };

  if (!plan.subject && plan.subjectArea) {
    plan.subject = SUBJECT_LABELS[plan.subjectArea] || input.subjectHint || plan.subjectArea;
    note('subject', plan.subject);
  }
  if (plan.difficulty == null && Array.isArray(plan.knowledgePoints) && plan.knowledgePoints.length) {
    const values = plan.knowledgePoints.map((point) => Number(point.difficulty)).filter(Number.isFinite);
    plan.difficulty = Math.max(1, Math.min(5, Math.round(average(values) || 3)));
    note('difficulty', plan.difficulty);
  }
  if (!plan.primaryMethodId && plan.goals?.[0]?.methodId) {
    plan.primaryMethodId = plan.goals[0].methodId;
    note('primaryMethodId', plan.primaryMethodId);
  }
  if (!Array.isArray(plan.warnings)) {
    plan.warnings = [];
    normalizedFields.push('warnings');
  }
  if (!Array.isArray(plan.prerequisiteGaps)) {
    plan.prerequisiteGaps = [];
    note('prerequisiteGaps', '未发现外部先修缺口');
  }
  if (!plan.timeBudget && Array.isArray(plan.lessonFlow) && plan.lessonFlow.length) {
    const sum = (phases) => plan.lessonFlow
      .filter((beat) => phases.includes(beat.phase))
      .reduce((total, beat) => total + (Number(beat.minutes) || 0), 0);
    const values = {
      intro: sum(['launch', 'model']),
      practice: sum(['practice']),
      feedback: sum(['feedback', 'consolidate']),
      transfer: sum(['transfer']),
    };
    if (Object.values(values).every((value) => value > 0)) {
      plan.timeBudget = values;
      note('timeBudget', JSON.stringify(values));
    }
  }
  return plan;
}

export async function generateLearningDesign(input, options = {}) {
  const normalized = normalizeDesignInput(input);
  const chat = options.chat || chatJSON;
  const prompt = learningDesignPrompt({
    input: normalized,
    methods,
    requestedGoals: normalized.learningGoals.length ? goalIds(normalized) : null,
    pointLimit: knowledgeLimit(normalized.duration),
  });
  const contract = `${prompt.user}\n\n输出 JSON Schema：\n${JSON.stringify(LEARNING_DESIGN_PLAN_SCHEMA)}`;
  const chatOptions = {
    temperature: options.temperature ?? 0.4,
    maxTokens: options.maxTokens ?? Math.max(config.maxTokens, 64000),
    schema: LEARNING_DESIGN_PLAN_SCHEMA,
    schemaName: 'learning_design_plan',
    reasoningEffort: 'low',
    maxMode: true,
    preferJsonObject: true,
    timeoutMs: options.timeoutMs ?? 300000,
  };

  let user = contract;
  let lastError = null;
  const attempts = [];
  const maxAttempts = options.maxAttempts ?? 2;

  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const result = await chat({ system: prompt.system, user, ...chatOptions });
    attempts.push({
      model: result.model,
      usage: result.usage,
      finishReason: result.finishReason || '',
    });
    let data = null;
    try {
      data = normalizeGeneratedPlan(result.data, normalized);
      checkShape(data, LEARNING_DESIGN_PLAN_SCHEMA, 'learningDesignPlan');
      validateLearningPlan(data, normalized);
      validateDesignPlanFields(data, normalized);
      const design = buildLearningDesign(data, normalized, {
        model: result.model,
        generatedAt: new Date().toISOString(),
      });
      return {
        design,
        plan: data,
        quality: design.quality,
        meta: {
          model: result.model,
          usage: result.usage,
          attempts: attempt + 1,
          normalizedFields: data?.warnings?.filter((warning) => warning.includes('系统按')) || [],
          input: normalized,
        },
      };
    } catch (error) {
      error.generated = result.data;
      lastError = error;
      const message = error.message || '未知错误';
      if (/缺少 lessonFlow/.test(message) && data?.planVersion === 2) {
        try {
          await repairLessonFlow(data, normalized, chatOptions);
          validateLearningPlan(data, normalized);
          validateDesignPlanFields(data, normalized);
          const design = buildLearningDesign(data, normalized, {
            model: result.model,
            generatedAt: new Date().toISOString(),
          });
          return {
            design,
            plan: data,
            quality: design.quality,
            meta: {
              model: result.model,
              usage: result.usage,
              attempts: attempt + 1,
              repaired: 'lessonFlow',
              input: normalized,
            },
          };
        } catch (repairError) {
          repairError.generated = data;
          lastError = repairError;
        }
      }
      if (attempt < maxAttempts - 1) {
        const previous = JSON.stringify(result.data).slice(0, 28000);
        user = `${contract}\n\n上一次输出（可能字段不全或结构有误）如下：\n${previous}\n\n本次必须修复的校验错误：${lastError.message}\n请输出修正后的完整 JSON，保留所有正确字段，补齐缺失字段；不要只输出被修改的片段，不要解释。`;
      }
    }
  }

  const error = new Error(`LearningDesign 生成未通过校验：${lastError?.message || '未知错误'}`);
  error.code = 'invalid_learning_design';
  error.details = { attempts, cause: lastError?.message || String(lastError) };
  error.generated = lastError?.generated || null;
  throw error;
}

export function describeLearningDesign(design) {
  return {
    designId: design.designId,
    subject: design.basicInformation.subject,
    topic: design.basicInformation.topic,
    audience: design.basicInformation.targetAudience,
    duration: design.basicInformation.estimatedDuration,
    knowledgePoints: design.knowledgeStructure.length,
    objectives: design.learningObjectives.length,
    assessments: design.assessmentDesign.length,
    misconceptions: design.misconceptions.length,
    status: design.quality.status,
  };
}
