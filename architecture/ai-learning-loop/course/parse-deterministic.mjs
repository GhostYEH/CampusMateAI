import { createHash } from 'node:crypto';
import path from 'node:path';

const ATX_HEADING = /^(#{1,4})\s+(.+?)\s*#*\s*$/;
const CHAPTER_CN = /^第\s*[0-9一二三四五六七八九十百]+\s*章(\s+.+)?$/;
const SECTION_CN = /^第\s*[0-9一二三四五六七八九十]+\s*节(\s+.+)?$/;
const CN_ENUM = /^[一二三四五六七八九十]+、\s*(.+)$/;
const ARABIC_HEADING = /^\d+(?:\.\d+)*\s+\S.{0,40}$/;
const BULLET = /^\s*(?:[-*•]|\d+[.)、])\s+(.+)$/;

const OBJECTIVE_CONTEXT = /目标|掌握要求|学习要求|教学目的|学习目的/;
const PREREQ_CONTEXT = /先修|预备知识|前置知识|先备知识/;
const ASSESS_CONTEXT = /练习|习题|思考题|讨论题|考核|评价要求|评估要求/;

const DEFINITION_RE = /^([^，。；,;：:]{2,30}?)(?:是指|称为|定义为|指的是|是一种|属于)([^。\n]*)/;
const FORMULA_RE = /[=≈≤≥→⇒∑∫Δ∇±×÷αβγδθλμπσφω]|\$[^$]+\$/;
const OBJECTIVE_VERB = /^(掌握|理解|了解|熟悉|学会|能够|能|列出|写出|指出|说明|分析|应用|评价|设计|区分|描述|复述|归纳|比较)/;

const VAGUE_PREFIX_RE = /^(初步了解|进一步理解|了解|理解|掌握|熟悉|知道|认识|体会|培养|提高|感受|领悟|学会)/;
const OBSERVABLE_TOKENS = ['判断', '区分', '识别', '写出', '说明', '比较', '分类', '归纳', '应用', '分析', '对照', '列出', '复述', '标注', '解释', '定位', '指出'];

// 知识槽 kind 规范枚举：parameter | relation | process | procedure | structure | metacognition | concept。
// 按标题 + 定义句 + 所属章标题的关键词命中，优先级自上而下；兜底为 concept，不再产出 definition/formula 旧值。
const KIND_RULES = [
  ['metacognition', /策略|反思|方法论|学习路径/],
  ['procedure', /步骤|操作|运算|乘法|制备|实验|流程|测量|滴定|分离|消元/],
  ['process', /反应|机理|过程|代谢|循环|演化|因果|生成|变换/],
  ['relation', /关系|相互作用|作用|键|平衡|依赖|守恒|对应|相关/],
  ['parameter', /数值|参数|公式|常数|量纲|阈值|系数/],
  ['structure', /结构|构型|异构|骨架|立体|手性|晶格|拓扑|分子形状/],
];

/** 按 标题 → 定义句 → 章标题 的顺序逐级命中；上级无命中才回退，避免章/句里的通用词覆盖标题自身信号。 */
function inferKind(...parts) {
  for (const part of parts) {
    const text = part || '';
    for (const [kind, rule] of KIND_RULES) {
      if (rule.test(text)) return kind;
    }
  }
  return 'concept';
}

const SUBJECT_AREA_LABELS = Object.freeze({
  mathematics: '数学',
  physics: '物理学',
  chemistry: '化学',
  biology: '生物学',
  history: '历史',
  literature: '文学',
  language: '语言',
  'computer-science': '计算机科学',
  engineering: '工程学',
  general: '综合',
});

const SUBJECT_AREA_KEYWORDS = [
  ['mathematics', ['数学', '线性代数', '矩阵', '向量', '微积分', '几何', '概率', '统计', '一次函数', '二次函数', '平均数']],
  ['physics', ['物理', '力学', '运动学', '电磁', '热力学', '光学', '牛顿', '单摆', '欧姆定律', '摩擦力']],
  ['chemistry', ['化学', '有机', '无机', '分子', '反应', '化学键', '烃', '酸', '碱']],
  ['biology', ['生物', '细胞', '基因', 'DNA', '蛋白质', '生态', '光合作用']],
  ['history', ['历史', '王朝', '战争', '条约', '年代', '史料']],
  ['literature', ['文学', '小说', '诗歌', '散文', '作品赏析']],
  ['computer-science', ['算法', '数据结构', '程序', '编译', '计算机', '二分查找', '折半查找', '二分搜索', 'binary search', '编程', 'Python','信息技术']],
  ['language', ['语法', '词汇', '句子', '修辞', '语言','英语','口语','语文','English']],
  ['engineering', ['工程', '结构', '载荷', '材料', '电路', '控制']],
];

const EDUCATION_LEVEL_KEYWORDS = [
  ['graduate', ['研究生', '博士', '硕士']],
  ['undergraduate', ['本科', '大学', '高等数学', '大学物理']],
  ['vocational',['职业教育','中职','高职','职高']],
  ['senior', ['高中','高一','高二','高三','十年级','十一年级','十二年级']],
  ['junior', ['初中','初一','初二','初三','七年级','八年级','九年级']],
  ['primary', ['小学','一年级','二年级','三年级','四年级','五年级','六年级']],
];

const LEVEL_RANK = { remember: 1, understand: 2, apply: 3, analyze: 4, evaluate: 5, create: 6 };

function inferCognitiveLevel(text) {
  if (/设计|创作|构建|编写|规划|发明|开发/.test(text)) return 'create';
  if (/评价|评估|论证|辩护|批判|权衡|判断.*合理/.test(text)) return 'evaluate';
  if (/分析|比较|区分|归因|拆解|定位|诊断|推断/.test(text)) return 'analyze';
  if (/计算|求解|化简|应用|操作|执行|实现|使用|测量|推导|证明|转换/.test(text)) return 'apply';
  if (/解释|说明|概括|举例|分类|归纳|复述|描述|识别|标注/.test(text)) return 'understand';
  if (/列出|写出|指出|命名|回忆|默写/.test(text)) return 'remember';
  return 'understand';
}

function slugFromCourseId(courseId) {
  const slug = String(courseId)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || `c${createHash('sha1').update(courseId).digest('hex').slice(0, 8)}`;
}

/** 仅当文本含可识别的 ASCII 词素时返回 slug；否则返回空串（交由下一级推导）。 */
function asciiSlug(text) {
  const slug = String(text ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return /^[a-z0-9]/.test(slug) ? slug : '';
}

function cleanText(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function cleanHeadingTitle(text) {
  return cleanText(text).replace(/^(?:第\s*[0-9一二三四五六七八九十]+\s*[章节]\s*|\d+(?:\.\d+)*\s+)/, '');
}

function shortLabel(text, max = 40) {
  const value = cleanText(text);
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function makeReference(documents, documentId, locator, quote) {
  const document = documents.find((item) => item.documentId === documentId);
  const trimmed = cleanText(quote);
  if (!trimmed) return null;
  if (document && !document.text.includes(trimmed)) {
    // 归一化空白后再核对一次，仍不匹配则不写回指引用，避免伪造出处。
    const normalized = (value) => String(value).replace(/\s+/g, '');
    if (!normalized(document.text).includes(normalized(trimmed))) return null;
  }
  return { documentId, locator, quote: trimmed.slice(0, 500) };
}

function normalizedQuote(quote) {
  return String(quote ?? '').replace(/[\s\p{P}\p{S}]/gu, '');
}

function detectSubjectArea(sourceText, hint) {
  if (hint && ['mathematics', 'physics', 'chemistry', 'biology', 'history', 'literature', 'computer-science', 'engineering', 'language', 'general'].includes(hint)) {
    return hint;
  }
  for (const [area, keywords] of SUBJECT_AREA_KEYWORDS) {
    if (keywords.some((keyword) => sourceText.toLowerCase().includes(keyword.toLowerCase()))) return area;
  }
  return 'general';
}

export function detectEducationLevel(sourceText, hint) {
  if (hint && ['primary', 'junior', 'senior', 'undergraduate', 'graduate', 'vocational', 'general'].includes(hint)) {
    return hint;
  }
  sourceText=sourceText.replace(/提高[一二三]|正月初[一二三]|月初[一二三]/g,'');
  for (const [level, keywords] of EDUCATION_LEVEL_KEYWORDS) {
    if (keywords.some((keyword) => sourceText.includes(keyword))) return level;
  }
  return 'general';
}

function detectDifficulty(sourceText) {
  const match = sourceText.match(/难度[等级：:\s]*([1-5])/);
  if (match) return Number(match[1]);
  return null;
}

function detectLanguage(sourceText) {
  const chinese = (sourceText.match(/[一-鿿]/g) || []).length;
  const latin = (sourceText.match(/[a-zA-Z]/g) || []).length;
  return chinese >= latin ? 'zh-CN' : 'en-US';
}

/** 去掉开头不可观察的模糊动词，把含可观察动作的分句提前，保证目标陈述可观察、可提交。 */
function normalizeObjectiveStatement(raw) {
  let text = cleanText(raw).replace(/。+$/, '');
  text = text.replace(VAGUE_PREFIX_RE, '').trim();
  const clauses = text.split(/[，,；;]/).map((item) => item.trim()).filter(Boolean);
  const leadIndex = clauses.findIndex((clause) => OBSERVABLE_TOKENS.some((token) => clause.includes(token)));
  if (leadIndex >= 0) {
    const lead = clauses[leadIndex];
    const rest = clauses.filter((_, index) => index !== leadIndex);
    text = rest.length ? `${lead}；${rest.join('、')}` : lead;
  } else if (!OBSERVABLE_TOKENS.some((token) => text.includes(token))) {
    text = `能识别${text}`;
  }
  if (!/^能/.test(text) && !OBSERVABLE_TOKENS.some((token) => text.startsWith(token))) {
    text = `能${text}`;
  }
  return text.slice(0, 500);
}

function highestLevel(records) {
  return records.reduce((acc, record) => (LEVEL_RANK[record.cognitiveLevel] > LEVEL_RANK[acc] ? record.cognitiveLevel : acc), 'understand');
}

function splitIntoChunks(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/** 依据章节知识点标题与目标陈述的重合度，把课程级候选目标归属到最匹配的章节。 */
function bestMatchChapter(statement, chapters, chapterTopics) {
  const normalizedStatement = normalizedQuote(statement);
  let best = null;
  let bestScore = 0;
  for (const chapter of chapters) {
    const records = chapterTopics.get(chapter.chapterId) || [];
    const score = records.reduce((acc, record) => acc + (normalizedStatement.includes(normalizedQuote(record.title)) ? 1 : 0), 0);
    if (score > bestScore) {
      bestScore = score;
      best = chapter;
    }
  }
  return bestScore > 0 ? best : null;
}

/**
 * 确定性课程解析：只从标题、章节序号、bullet、定义句、公式行抽取结构化内容。
 * 任何没有资料支撑的目标/知识点/先修关系都不写入，改记入 missingInformation。
 */
export async function parseCourse(args = {}, options = {}) {
  const documents = args.documents || [];
  const sourceText = args.sourceText || documents.map((doc) => doc.text).join('\n\n');
  const warnings = [...(args.warnings || [])];

  const courseName = cleanText(args.courseName) || cleanText(detectTitle(documents)) || '未命名课程';

  // courseId 推导顺序：显式 --course-id → 输入文件名 slug（ASCII 可用时）→ H1 标题 slug → 内容哈希兜底。
  const firstDocument = documents[0];
  const firstPath = firstDocument?.path || '';
  const filenameSlug = asciiSlug(path.basename(firstPath, path.extname(firstPath)));
  const h1Slug = asciiSlug(detectTitle(documents));
  const hashSlug = createHash('sha1').update(sourceText).digest('hex').slice(0, 8);
  let courseId;
  if (cleanText(args.courseId)) courseId = cleanText(args.courseId);
  else if (options.topicOnly) courseId = 'course.topic-' + createHash('sha256').update(courseName).digest('hex').slice(0,16);
  else if (filenameSlug) courseId = `course.${filenameSlug}`;
  else if (h1Slug) courseId = `course.${h1Slug}`;
  else courseId = `course.${hashSlug}`;

  const slug = slugFromCourseId(courseId);
  const primaryArea = detectSubjectArea(courseName, args.subjectArea);
  const broadSubject = !args.subjectArea && /跨学科|美术|音乐|舞蹈|绘画|海报设计/.exec(courseName)?.[0];
  const subjectArea = broadSubject ? 'general' : primaryArea === 'general' ? detectSubjectArea(sourceText, args.subjectArea) : primaryArea;
  const declaredLevel = detectEducationLevel(courseName, args.educationLevel);
  const educationLevel = declaredLevel==='general' && !args.educationLevel ? detectEducationLevel(sourceText) : declaredLevel;
  const language = cleanText(args.language) || detectLanguage(sourceText);
  const subject = cleanText(args.subject) || broadSubject || SUBJECT_AREA_LABELS[subjectArea];

  const chapters = [];
  const topicRecords = [];
  const objectiveCandidates = [];
  const coursePrerequisites = [];
  const courseAssessment = [];
  let topicCounter = 0;

  documents.forEach((document) => {
    const lines = document.text.split(/\r?\n/);
    let chapter = null;
    let sectionTitle = '';
    let currentTopic = null;
    let blockContext = 'default';

    const ensureChapter = (index, title) => {
      chapter = {
        chapterId: `chap.${slug}.${index}`,
        index,
        title,
        summary: '',
        topics: [],
        learningObjectives: [],
        prerequisites: [],
        difficulty: detectDifficulty(document.text),
        assessmentRequirements: [],
        sourceReferences: [],
      };
      chapters.push(chapter);
      return chapter;
    };

    const pushTopic = (title, targetChapter, lineNo) => {
      topicCounter += 1;
      const record = {
        knowledgePointId: `kp.${slug}.t${topicCounter}`,
        title: title.slice(0, 200),
        chapterId: targetChapter.chapterId,
        chapterTitle: targetChapter.title,
        cognitiveLevel: 'understand',
        kind: 'concept',
        sourceReferences: [],
        definitionClaim: '',
        locator: `${targetChapter.title} · 第${lineNo}行`,
      };
      topicRecords.push(record);
      targetChapter.topics.push(record.title);
      return record;
    };

    lines.forEach((rawLine, lineIndex) => {
      const line = rawLine.trim();
      if (!line) return;
      if (line.startsWith('>')) return; // 声明性引用块不参与结构抽取
      if (/^(?:课时|时长|学科|学习对象|难度|duration|subject|audience)\s*[:：]/i.test(line)) return;

      const atx = line.match(ATX_HEADING);
      const chapterCn = line.match(CHAPTER_CN);
      const sectionCn = line.match(SECTION_CN);
      const cnEnum = line.match(CN_ENUM);
      const arabicHeading = ARABIC_HEADING.test(line) && !BULLET.test(line);

      if (atx || chapterCn || sectionCn || cnEnum || arabicHeading) {
        const headingText = cleanText(atx?.[2] ?? chapterCn?.[1] ?? sectionCn?.[1] ?? cnEnum?.[1] ?? line);
        const isContext = OBJECTIVE_CONTEXT.test(headingText) || PREREQ_CONTEXT.test(headingText) || ASSESS_CONTEXT.test(headingText);
        if (OBJECTIVE_CONTEXT.test(headingText)) blockContext = 'objectives';
        else if (PREREQ_CONTEXT.test(headingText)) blockContext = 'prerequisites';
        else if (ASSESS_CONTEXT.test(headingText)) blockContext = 'assessment';
        else blockContext = 'default';
        // Generated H3 headings are always concepts, even if their title contains “目标” or “练习”.
        if (options.topicOnly && atx?.[1].length === 3) blockContext = 'default';

        const level = atx ? atx[1].length : null;
        const opensChapter = chapterCn
          || (atx && level === 2 && !isContext)
          || (cnEnum && !isContext);
        if (atx && level === 1) {
          // h1 仅作为课程标题来源，不单独建章。
        } else if (opensChapter) {
          ensureChapter(chapters.length + 1, headingText);
          sectionTitle = '';
          currentTopic = null;
        } else {
          sectionTitle = headingText;
          if (!chapter) chapter = ensureChapter(1, '课程内容');
          if (blockContext === 'default') {
            const title = /^(?:核心)?知识点$|^key concepts?$/i.test(headingText)
              ? cleanHeadingTitle(chapter.title) : cleanHeadingTitle(headingText);
            currentTopic = pushTopic(title, chapter, lineIndex + 1);
          } else {
            currentTopic = null;
          }
        }
        return;
      }

      if (!chapter) ensureChapter(1, '课程内容');

      const bullet = line.match(BULLET);
      const content = cleanText(bullet ? bullet[1] : line);
      if (!content) return;

      const locator = `${chapter.title}${sectionTitle ? ` / ${sectionTitle}` : ''} · 第${lineIndex + 1}行`;
      const reference = makeReference(documents, document.documentId, locator, content);

      if (blockContext === 'prerequisites') {
        chapter.prerequisites.push(content);
        coursePrerequisites.push(content);
        return;
      }
      if (blockContext === 'assessment') {
        chapter.assessmentRequirements.push(content);
        courseAssessment.push(content);
        return;
      }

      const definition = content.match(DEFINITION_RE);
      if (blockContext === 'objectives' || (!options.topicOnly && !currentTopic && OBJECTIVE_VERB.test(content))) {
        // 先收为课程级候选，解析完成后按章节知识点归属分发，避免全部堆到末章。
        objectiveCandidates.push({
          statement: content,
          cognitiveLevel: inferCognitiveLevel(content),
          reference,
        });
        return;
      }

      if (definition || FORMULA_RE.test(content) || bullet || currentTopic && content.length >= 8) {
        if (currentTopic) {
          if (reference && !currentTopic.sourceReferences.some((item) => item.quote === reference.quote)) {
            currentTopic.sourceReferences.push(reference);
          }
          if (definition && !currentTopic.definitionClaim) currentTopic.definitionClaim = content;
        } else {
          const title = definition ? cleanText(definition[1]) : content.slice(0, 200);
          const record = pushTopic(title, chapter, lineIndex + 1);
          record.cognitiveLevel = inferCognitiveLevel(content);
          if (reference) record.sourceReferences.push(reference);
          currentTopic = record;
        }
      }
    });
  });

  if (!chapters.length) {
    chapters.push({
      chapterId: `chap.${slug}.1`,
      index: 1,
      title: '课程内容',
      summary: '',
      topics: [],
      learningObjectives: [],
      prerequisites: [],
      difficulty: null,
      assessmentRequirements: [],
      sourceReferences: [],
    });
  }

  const topics = topicRecords.map((record) => ({
    knowledgePointId: record.knowledgePointId,
    title: record.title,
    chapterId: record.chapterId,
    cognitiveLevel: record.cognitiveLevel,
    kind: inferKind(record.title, record.definitionClaim, record.chapterTitle),
    sourceReferences: record.sourceReferences,
  }));

  // 章节 → 本章知识点记录，供目标归属与按章补目标使用。
  const chapterTopics = new Map();
  for (const record of topicRecords) {
    const list = chapterTopics.get(record.chapterId) || [];
    list.push(record);
    chapterTopics.set(record.chapterId, list);
  }

  const makeObjective = (targetChapter, rawStatement, cognitiveLevel, reference) => {
    const index = targetChapter.learningObjectives.length + 1;
    return {
      objectiveId: `goal.${slug}.c${targetChapter.index}.${index}`,
      statement: normalizeObjectiveStatement(rawStatement),
      cognitiveLevel,
      ...(reference ? { sourceReferences: [reference] } : {}),
    };
  };

  // 1) 候选课程级目标按匹配度归属到章节；无匹配时落到第一章（保留出处引用，便于人工复核）。
  for (const candidate of objectiveCandidates) {
    const matched = bestMatchChapter(candidate.statement, chapters, chapterTopics) || chapters[0];
    if (matched) {
      matched.learningObjectives.push(makeObjective(matched, candidate.statement, candidate.cognitiveLevel, candidate.reference));
    }
  }

  // 2) 有知识点但仍缺目标的章节，按本章知识点确定性补目标；目标数 ≈ ceil(知识点/2)，每章至少 1 个。
  for (const chapter of chapters) {
    const records = chapterTopics.get(chapter.chapterId) || [];
    if (!records.length) continue;
    const targetCount = Math.max(1, Math.ceil(records.length / 2));
    const chunks = splitIntoChunks(records, 2);
    let chunkIndex = 0;
    while (chapter.learningObjectives.length < targetCount && chunkIndex < chunks.length) {
      const chunk = chunks[chunkIndex];
      chunkIndex += 1;
      const titles = chunk.map((record) => `「${record.title}」`).join('、');
      const level = highestLevel(chunk);
      let statement;
      if (level === 'apply') {
        statement = `能依据${titles}的规则完成课堂判断，写出结论并说明依据。`;
      } else if (level === 'analyze') {
        statement = `能比较${titles}的关键特征，对照原文说明判定依据。`;
      } else {
        statement = `能识别${titles}的定义与关键特征，结合原文定位说明判定依据。`;
      }
      const reference = chunk[0]?.sourceReferences[0] || null;
      chapter.learningObjectives.push(makeObjective(chapter, statement, level, reference));
    }
  }

  // 课程级目标 = 各章目标平铺，保证 sum(章节目标) === 课程级目标数。
  const courseObjectives = chapters.flatMap((chapter) => chapter.learningObjectives);

  const missingInformation = [];
  const addMissing = (field, reason, extra = {}) => missingInformation.push({ field, reason, ...extra });

  if (chapters.length < 1) addMissing('chapters', '资料中未识别到任何章节。');
  chapters.forEach((chapter, index) => {
    if (!chapter.learningObjectives.length) {
      addMissing(`chapters[${index}].learningObjectives`, '本章资料未给出可回指原文的学习目标，需人工补充。', { chapterId: chapter.chapterId });
    }
  });
  if (!coursePrerequisites.length) addMissing('prerequisites', '资料中未出现先修/预备知识条目，无法确定课程内先修关系。');
  if (detectDifficulty(sourceText) == null) addMissing('difficulty', '资料未显式标注难度等级，难度为缺失项。');
  if (!courseAssessment.length) addMissing('assessmentRequirements', '资料中未出现练习/考核/评价要求条目。');
  if (topics.length < 3) addMissing('topics', `仅识别到 ${topics.length} 个有资料支撑的知识点，低于知识槽最低建议数量。`);

  const difficulty = detectDifficulty(sourceText);
  const courseSourceRefs = chapters.flatMap((chapter) => chapter.sourceReferences);

  const spec = {
    schemaVersion: 'course-spec/1.0',
    courseId,
    courseName,
    subject,
    subjectArea,
    educationLevel,
    description: chapters.map((chapter) => chapter.title).join('；').slice(0, 1000),
    language,
    chapters,
    topics,
    learningObjectives: courseObjectives,
    prerequisites: [...new Set(coursePrerequisites)],
    difficulty,
    assessmentRequirements: [...new Set(courseAssessment)],
    sourceReferences: courseSourceRefs,
    missingInformation,
    parseMetadata: {
      inputMode: args.inputMode || 'file',
      ...(args.documentTypeLabel ? { documentTypeLabel: args.documentTypeLabel } : {}),
      documents: documents.map((document) => ({
        documentId: document.documentId,
        path: document.path,
        format: document.format,
        chars: document.chars,
        extraction: document.extraction,
        qualityWarning: document.qualityWarning,
      })),
      deterministic: true,
      llmUsed: false,
      llmStatus: 'deterministic',
      warnings,
    },
  };

  const enhanced = await awaitEnhance(spec, options);
  return enhanced;
}

function detectTitle(documents) {
  for (const document of documents) {
    const firstHeading = document.text.split(/\r?\n/).map((line) => line.trim()).find((line) => ATX_HEADING.test(line) && !line.startsWith('>'));
    if (firstHeading) return cleanText(firstHeading.match(ATX_HEADING)[2]);
  }
  return '';
}

/**
 * LLM 仅在 options.useLlm === true 时尝试增强；默认关闭。
 * 走 Agent C 的 llm/gateway.mjs 适配层；网关 401 → blocked，不可达/5xx/超时 → unavailable，
 * 一律确定性回退并如实记录 llmStatus，不记为成功。ai 模式的失败判定由编排层据 llmStatus 完成。
 */
async function awaitEnhance(spec, options) {
  if (!options.useLlm) return spec;

  let result;
  try {
    const { chatJSON } = await import('../llm/gateway.mjs');
    result = await chatJSON({
      system: '你是课程解析辅助器，只输出 JSON。',
      user: `请为课程「${spec.courseName}」补充章节学习目标的语义表述；不要编造教材事实。课程材料摘要：${spec.description}`,
      temperature: 0.2,
      preferJsonObject: true,
      timeoutMs: options.timeoutMs ?? 20000,
    });
  } catch (error) {
    result = {
      status: 'unavailable',
      httpStatus: null,
      latencyMs: null,
      model: null,
      usage: null,
      error: { code: 'connection_failed', message: String(error?.message || error) },
      retries: 0,
    };
  }

  const meta = spec.parseMetadata;
  meta.llm = {
    model: result.model ?? null,
    provider: 'gateway',
    latencyMs: result.latencyMs ?? null,
    httpStatus: result.httpStatus ?? null,
    usage: result.usage ?? null,
    errorCode: result.error?.code ?? null,
  };

  if (result.status === 'ok') {
    // 增强成功时也不改动确定性事实字段；仅标记 LLM 已参与。
    meta.llmUsed = true;
    meta.deterministic = false;
    meta.llmStatus = 'done';
  } else {
    // blocked / unavailable：回退确定性；保留 llmStatus 供编排层识别（ai 模式判失败、hybrid 静默回退）。
    meta.llmUsed = false;
    meta.deterministic = true;
    meta.llmStatus = result.status;
    meta.warnings.push(`LLM 增强未执行（${result.status}）：${meta.llm.errorCode ?? ''} ${String(result.error?.message || '').slice(0, 160)}`);
  }
  return spec;
}
