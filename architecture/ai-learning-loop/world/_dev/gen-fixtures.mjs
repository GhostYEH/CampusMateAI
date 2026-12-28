/**
 * 开发期夹具生成器：产出 6 套小型 CourseSpec + LearningDesign JSON（单元夹具，非端到端 Mock）。
 * 运行：node architecture/ai-learning-loop/world/_dev/gen-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');

function ldId(seed) {
  return 'ld-' + crypto.createHash('sha256').update(seed).digest('hex').slice(0, 12);
}

const DESCRIPTORS = [
  {
    slug: 'literature',
    courseId: 'course.literature.modern-chinese',
    courseName: '现代汉语与文学阅读',
    subject: '语言文学',
    subjectArea: 'literature',
    audience: '高中学习者',
    chapterId: 'chap.lit.reading.rhetoric',
    chapterTitle: '词义修辞与散文叙事',
    summary: '梳理词义、修辞与散文叙事结构，结合文学流派与议论文论证完成阅读理解与评述。',
    topics: [
      { id: 'kp.lit.rhetoric', title: '词义辨析与修辞手法', type: 'memory', kind: 'concept' },
      { id: 'kp.lit.narrative', title: '散文叙事结构', type: 'structure', kind: 'concept' },
      { id: 'kp.lit.school', title: '主要文学流派', type: 'memory', kind: 'concept' },
      { id: 'kp.lit.argument', title: '议论文论证方法', type: 'argument', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.lit.1', statement: '能辨识常见修辞手法并分析其表达效果', level: 'understand', kps: ['kp.lit.rhetoric'] },
      { id: 'goal.lit.2', statement: '能梳理散文的叙事线索与结构安排', level: 'analyze', kps: ['kp.lit.narrative', 'kp.lit.school'] },
      { id: 'goal.lit.3', statement: '能就文本观点撰写有依据的评述', level: 'evaluate', kps: ['kp.lit.argument'] },
    ],
  },
  {
    slug: 'modern-history',
    courseId: 'course.history.modern-china',
    courseName: '中国近现代史专题',
    subject: '历史',
    subjectArea: 'history',
    audience: '高中学习者',
    chapterId: 'chap.history.modern.opening',
    chapterTitle: '条约体系与近代化探索',
    summary: '梳理鸦片战争至新文化运动的关键事件、人物与思潮，理解历史叙事中的因果与立场。',
    topics: [
      { id: 'kp.his.treaty', title: '鸦片战争与条约体系', type: 'memory', kind: 'concept' },
      { id: 'kp.his.self-strengthen', title: '洋务运动', type: 'process', kind: 'concept' },
      { id: 'kp.his.revolution', title: '辛亥革命', type: 'memory', kind: 'concept' },
      { id: 'kp.his.new-culture', title: '新文化运动', type: 'argument', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.his.1', statement: '能按时间线列出近代主要条约及其影响', level: 'remember', kps: ['kp.his.treaty'] },
      { id: 'goal.his.2', statement: '能比较洋务运动与辛亥革命的主张与局限', level: 'analyze', kps: ['kp.his.self-strengthen', 'kp.his.revolution'] },
      { id: 'goal.his.3', statement: '能就新文化运动的历史意义给出有依据的评述', level: 'evaluate', kps: ['kp.his.new-culture'] },
    ],
  },
  {
    slug: 'organic-chemistry',
    courseId: 'course.organic-chemistry',
    courseName: '有机化学',
    subject: '化学',
    subjectArea: 'chemistry',
    audience: '本科学习者',
    chapterId: 'chap.organic.bonding',
    chapterTitle: '化学键与官能团反应',
    summary: '从杂化轨道出发认识官能团结构，通过实验与反应方程式理解亲核取代与同分异构。',
    topics: [
      { id: 'kp.organic.hybrid', title: '杂化轨道与分子构型', type: 'structure', kind: 'concept' },
      { id: 'kp.organic.group', title: '官能团与反应类型', type: 'relation', kind: 'concept' },
      { id: 'kp.organic.sn', title: '亲核取代反应', type: 'procedure', kind: 'experiment' },
      { id: 'kp.organic.isomer', title: '同分异构现象', type: 'structure', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.organic.1', statement: '能区分 sp3/sp2/sp 杂化并预测分子构型', level: 'understand', kps: ['kp.organic.hybrid'] },
      { id: 'goal.organic.2', statement: '能根据官能团判断可能的反应类型并写出反应方程式', level: 'apply', kps: ['kp.organic.group', 'kp.organic.sn'] },
      { id: 'goal.organic.3', statement: '能辨认构造异构与立体异构并说明差异', level: 'analyze', kps: ['kp.organic.isomer'] },
    ],
  },
  {
    slug: 'ecosystem',
    courseId: 'course.biology.ecosystem',
    courseName: '生态系统野外观测',
    subject: '生物',
    subjectArea: 'biology',
    audience: '高中学习者',
    chapterId: 'chap.bio.ecosystem.field',
    chapterTitle: '种群、群落与栖息地观测',
    summary: '在野外样方观测中记录种群与群落数据，理解能量流动、演替与栖息地关系。',
    topics: [
      { id: 'kp.bio.population', title: '种群数量与样方观测', type: 'observation', kind: 'experiment' },
      { id: 'kp.bio.energy', title: '食物链与能量流动', type: 'relation', kind: 'concept' },
      { id: 'kp.bio.succession', title: '群落演替', type: 'process', kind: 'concept' },
      { id: 'kp.bio.habitat', title: '生物栖息地环境', type: 'structure', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.bio.1', statement: '能完成样方观测记录并估算种群密度', level: 'apply', kps: ['kp.bio.population'] },
      { id: 'goal.bio.2', statement: '能解释食物链中能量流动的方向与损耗', level: 'understand', kps: ['kp.bio.energy'] },
      { id: 'goal.bio.3', statement: '能判断群落演替阶段并联系栖息地条件', level: 'analyze', kps: ['kp.bio.succession', 'kp.bio.habitat'] },
    ],
  },
  {
    slug: 'algorithms',
    courseId: 'course.cs.algorithms',
    courseName: '算法与数据结构',
    subject: '计算机科学',
    subjectArea: 'computer-science',
    audience: '本科学习者',
    chapterId: 'chap.cs.algo.core',
    chapterTitle: '复杂度、图遍历与分治',
    summary: '分析排序与图算法的复杂度，掌握递归分治思想与哈希索引的结构原理。',
    topics: [
      { id: 'kp.cs.sort', title: '排序算法与复杂度', type: 'parameter', kind: 'concept' },
      { id: 'kp.cs.graph', title: '图的遍历（BFS/DFS）', type: 'relation', kind: 'concept' },
      { id: 'kp.cs.divide', title: '递归与分治', type: 'process', kind: 'concept' },
      { id: 'kp.cs.hash', title: '哈希与索引结构', type: 'structure', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.cs.1', statement: '能比较排序算法的时间/空间复杂度并选择合适算法', level: 'analyze', kps: ['kp.cs.sort'] },
      { id: 'goal.cs.2', statement: '能用 BFS/DFS 遍历图并描述访问顺序', level: 'apply', kps: ['kp.cs.graph'] },
      { id: 'goal.cs.3', statement: '能用分治思想分解问题并说明哈希索引原理', level: 'create', kps: ['kp.cs.divide', 'kp.cs.hash'] },
    ],
  },
  {
    slug: 'mechatronics',
    courseId: 'course.engineering.mechatronics',
    courseName: '机电装配工序实践',
    subject: '工程技术',
    subjectArea: 'engineering',
    audience: '职业学员',
    chapterId: 'chap.eng.mech.assembly',
    chapterTitle: '装配接线与调试工序',
    summary: '按工序完成传感器接线与机械装配，在调试流程中排查故障并进行工艺选型。',
    topics: [
      { id: 'kp.eng.assembly', title: '机械装配工序', type: 'procedure', kind: 'procedure' },
      { id: 'kp.eng.wiring', title: '传感器接线规范', type: 'procedure', kind: 'procedure' },
      { id: 'kp.eng.debug', title: '调试与故障排查流程', type: 'process', kind: 'procedure' },
      { id: 'kp.eng.selection', title: '元器件工艺选型', type: 'structure', kind: 'concept' },
    ],
    objectives: [
      { id: 'goal.eng.1', statement: '能按工序卡完成机械装配并自检间隙', level: 'apply', kps: ['kp.eng.assembly'] },
      { id: 'goal.eng.2', statement: '能按规范完成传感器接线并通断检查', level: 'apply', kps: ['kp.eng.wiring'] },
      { id: 'goal.eng.3', statement: '能按调试流程定位故障并给出选型理由', level: 'analyze', kps: ['kp.eng.debug', 'kp.eng.selection'] },
    ],
  },
];

function buildCourseSpec(d) {
  return {
    schemaVersion: 'course-spec/1.0',
    courseId: d.courseId,
    courseName: d.courseName,
    subject: d.subject,
    subjectArea: d.subjectArea,
    educationLevel: 'undergraduate',
    description: d.summary,
    language: 'zh-CN',
    chapters: [{
      chapterId: d.chapterId,
      index: 1,
      title: d.chapterTitle,
      summary: d.summary,
      topics: d.topics.map((t) => t.title),
      learningObjectives: d.objectives.map((o) => ({ objectiveId: o.id, statement: o.statement, cognitiveLevel: o.level })),
      prerequisites: [],
      difficulty: 2,
      assessmentRequirements: ['章节目标对应的探针判定'],
      sourceReferences: [],
    }],
    topics: d.topics.map((t) => ({
      knowledgePointId: t.id, title: t.title, chapterId: d.chapterId,
      cognitiveLevel: 'understand', kind: t.kind, sourceReferences: [],
    })),
    learningObjectives: d.objectives.map((o) => ({ objectiveId: o.id, statement: o.statement, cognitiveLevel: o.level, knowledgePointIds: o.kps })),
    prerequisites: [],
    difficulty: 2,
    assessmentRequirements: [],
    sourceReferences: [],
    missingInformation: [],
    parseMetadata: { inputMode: 'fixture', documents: [], deterministic: true, llmUsed: false, warnings: [] },
  };
}

function buildLearningDesign(d) {
  return {
    contract: 'learning-design',
    designId: ldId(d.courseId),
    basicInformation: {
      subject: d.subject,
      subjectArea: d.subjectArea,
      topic: d.chapterTitle,
      targetAudience: d.audience,
      audienceCode: 'general',
      difficulty: 3,
      estimatedDuration: 45,
      language: 'zh-CN',
    },
    learningObjectives: d.objectives.map((o) => ({
      objectiveId: o.id,
      description: o.statement,
      cognitiveLevel: o.level,
      expectedEvidence: `提交与「${o.statement}」对应的可观察证据并通过探针判定。`,
      difficulty: 3,
      knowledgePointIds: o.kps,
      prerequisites: [],
    })),
    knowledgeStructure: d.topics.map((t) => ({
      knowledgePointId: t.id,
      title: t.title,
      type: t.type,
      difficulty: 2,
      keyConcepts: [t.title],
      sourceRefs: [],
    })),
    assessmentDesign: d.objectives.map((o) => ({
      assessmentId: `ab.${o.id}`,
      objectiveId: o.id,
      assessmentType: 'performance-task',
      expectedResult: `依据「${o.statement}」提交证据，达到通过标准。`,
      evaluationCriteria: [{ level: 'meets', criterion: o.statement }],
      knowledgePointIds: o.kps,
    })),
    quality: { ok: true, status: 'review', errors: [], warnings: [] },
    provenance: { deterministic: true, llmUsed: false },
  };
}

fs.mkdirSync(FIXTURE_DIR, { recursive: true });
for (const d of DESCRIPTORS) {
  const dir = path.join(FIXTURE_DIR, d.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'course-spec.json'), JSON.stringify(buildCourseSpec(d), null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(dir, 'learning-design.json'), JSON.stringify(buildLearningDesign(d), null, 2) + '\n', 'utf8');
  console.log(`fixture: ${d.slug} -> ${dir}`);
}
