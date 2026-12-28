/**
 * course-package.mjs — 10 步流程的第 7 步：课包编排。
 *
 * 输入 CourseSpec / LearningDesign / GameDesign / 世界绑定，输出 teaching-lesson/1.0。
 * 硬约束（对应流程图 ⑦）：
 *   - 七段齐全且顺序固定：开场 → 概念 → 原理公式 → 例题 → 理解检查 → 场景实践 → 总结；
 *   - 每个知识点、活动、题目都能回溯到 CourseSpec / LearningDesign；
 *   - 三维 rubric（accuracy / independence / hintEconomy）；
 *   - 固定世界模式只使用已有 anchorId / facilityId / interactableId，不写坐标。
 *
 * 本模块不调用 LLM，不生成几何，不写存档。
 */
import crypto from 'node:crypto';

export const STEP_ORDER = [
  'introduction',
  'concept',
  'explanation',
  'worked_example',
  'knowledge_check',
  'application',
  'summary',
];

const STEP_TITLES = {
  introduction: '开场',
  concept: '概念',
  explanation: '原理与公式',
  worked_example: '例题',
  knowledge_check: '理解检查',
  application: '场景实践',
  summary: '总结',
};

const DEFAULT_RUBRIC = [
  { id: 'accuracy', label: '结果正确', weight: 50 },
  { id: 'independence', label: '独立完成', weight: 30 },
  { id: 'hintEconomy', label: '提示使用', weight: 20 },
];

function slug(value, fallback = 'course') {
  return String(value || fallback)
    .replace(/^course\./, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || fallback;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function cleanText(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

function clip(value, max = 220) {
  const text = cleanText(value);
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function objectiveText(objective) {
  return cleanText(objective?.description || objective?.statement || objective?.title || objective?.objectiveId);
}

function topicQuote(topic) {
  const quote = asArray(topic?.sourceReferences)
    .map((ref) => cleanText(ref?.quote))
    .find((text) => text && text !== topic?.title);
  return quote || cleanText(topic?.summary || topic?.title);
}

function allQuotes(courseSpec) {
  const refs = [
    ...asArray(courseSpec?.sourceReferences),
    ...asArray(courseSpec?.topics).flatMap((topic) => asArray(topic?.sourceReferences)),
    ...asArray(courseSpec?.chapters).flatMap((chapter) => asArray(chapter?.sourceReferences)),
  ];
  return [...new Set(refs.map((ref) => cleanText(ref?.quote)).filter(Boolean))];
}

/** 从课程原文提取形如 v = v0 + at / x = 1/2 a t² 的关系式；提取不到就返回空数组。 */
export function extractFormulas(courseSpec) {
  const candidates = allQuotes(courseSpec)
    .flatMap((quote) => quote.split(/\n+/))
    .flatMap((line) => line.split(/[，,；;]/))
    .map((line) => cleanText(line.replace(/^[-*]\s*/, '').replace(/^[^=：:]*[：:]/, '').replace(/[。.]$/, '')))
    .filter((line) => line.length >= 3 && line.length <= 120)
    .filter((line) => /[=＝]/.test(line))
    .filter((line) => /^[A-Za-z0-9\s\\^_+\-*/=().,²³<>≤≥≈Δθωαβγλμσ]+$/.test(line));
  return [...new Set(candidates)].slice(0, 3).map((line, index) => ({
    id: `f.${index + 1}`,
    latex: line.replace(/＝/g, '=').replace(/²/g, '^2').replace(/³/g, '^3'),
    caption: '课程原文中的关系式',
  }));
}

function primaryTopic(courseSpec) {
  return asArray(courseSpec?.topics)[0] || null;
}

function topicPool(courseSpec, primary) {
  return asArray(courseSpec?.topics).filter((topic) => topic !== primary).slice(0, 3);
}

function chapterCategories(courseSpec) {
  const chapters = asArray(courseSpec?.chapters);
  if (chapters.length >= 2) {
    return chapters.slice(0, 3).map((chapter, index) => ({
      id: `cat-${index + 1}`,
      label: cleanText(chapter.title) || `章节 ${index + 1}`,
      chapterId: chapter.chapterId,
    }));
  }
  return [
    { id: 'cat-concept', label: '概念与定义' },
    { id: 'cat-process', label: '过程与机制' },
    { id: 'cat-structure', label: '结构与影响' },
  ];
}

function categoryForTopic(topic, categories) {
  if (categories[0]?.chapterId) {
    const found = categories.find((category) => category.chapterId === topic.chapterId);
    return found?.id || categories[0].id;
  }
  const kind = String(topic.kind || 'concept');
  if (kind === 'process' || kind === 'procedure') return 'cat-process';
  if (kind === 'structure' || kind === 'relation') return 'cat-structure';
  return 'cat-concept';
}

function rubric() {
  return DEFAULT_RUBRIC.map((item) => ({ ...item }));
}

function buildCheckActivity(courseSpec, primary, activityId) {
  const pool = topicPool(courseSpec, primary);
  const quote = topicQuote(primary);
  const options = [
    { text: cleanText(primary?.title), correct: true },
    ...pool.map((topic) => ({ text: cleanText(topic.title), correct: false })),
  ].sort((a, b) => a.text.localeCompare(b.text, 'zh-CN'));
  return {
    activityId,
    title: `理解检查：${cleanText(primary?.title) || '核心概念'}`,
    type: 'choice',
    knowledgePointId: primary?.knowledgePointId,
    interaction: {
      type: 'choice',
      validator: 'choice',
      params: {
        prompt: `以下材料最直接对应哪个概念？\n${clip(quote, 260)}`,
        options: options.map((option, index) => ({
          id: String.fromCharCode(97 + index),
          text: option.text,
          correct: option.correct,
          diagnosis: option.correct
            ? '正确：材料中的对象、行为或条件与该概念一致。'
            : `材料描述的不是「${option.text}」，请回到概念定义核对对象与条件。`,
          remedy: option.correct ? undefined : '用“对象 → 行为 → 条件”三步对照原文。',
        })),
        success: `正确。这段材料在讲「${cleanText(primary?.title)}」。`,
        failure: '先找材料描述的对象，再核对它发生的行为与条件。',
      },
    },
    evidence: {
      evidenceId: `ev.${activityId}`,
      rubric: rubric(),
    },
  };
}

function buildApplicationActivity(courseSpec, primary, activityId) {
  const categories = chapterCategories(courseSpec);
  const topics = asArray(courseSpec?.topics).slice(0, 6);
  const cards = topics.map((topic, index) => ({
    id: `card-${index + 1}`,
    label: cleanText(topic.title),
  }));
  const answer = Object.fromEntries(
    topics.map((topic, index) => [`card-${index + 1}`, categoryForTopic(topic, categories)]),
  );
  return {
    activityId,
    title: '场景实践：把本节概念放回课程结构',
    type: 'sort',
    knowledgePointId: primary?.knowledgePointId,
    interaction: {
      type: 'sort',
      validator: 'sort',
      params: {
        prompt: '把本节的知识点卡片放回它所属的章节或结构位置。',
        categories: categories.map((category) => ({ id: category.id, label: category.label })),
        cards,
        answer,
        feedback: '先判断这个知识点在回答哪一类问题，再选择对应的章节位置。',
        success: '分类正确。你已经把本节知识点放回课程结构。',
      },
    },
    evidence: {
      evidenceId: `ev.${activityId}`,
      rubric: rubric(),
    },
  };
}

function buildQuest({ courseSpec, lessonId, questId, checkId, appId, objectives }) {
  return {
    questId,
    title: cleanText(courseSpec?.courseName) || '本节课程',
    summary: `完成「${cleanText(courseSpec?.courseName) || '本节课程'}」的理解检查与场景实践。`,
    status: 'available',
    prerequisites: [],
    activityIds: [checkId, appId],
    objectives: [
      {
        objectiveId: 'obj.check',
        title: '通过理解检查',
        activityIds: [checkId],
        required: true,
        knowledgePointIds: [primaryTopic(courseSpec)?.knowledgePointId].filter(Boolean),
      },
      {
        objectiveId: 'obj.apply',
        title: '完成场景实践',
        activityIds: [appId],
        required: true,
        knowledgePointIds: asArray(courseSpec?.topics).slice(0, 3).map((topic) => topic.knowledgePointId).filter(Boolean),
      },
      ...objectives.slice(0, 2).map((objective, index) => ({
        objectiveId: `obj.learning.${index + 1}`,
        title: objectiveText(objective),
        activityIds: [checkId],
        required: false,
        knowledgePointIds: asArray(objective?.knowledgePointIds),
      })),
    ],
    evidence: [],
    rewards: { items: [], unlockQuests: [] },
    lessonId,
  };
}

/**
 * 构建七段课包。
 * @param {object} args
 * @param {object} args.courseSpec
 * @param {object} args.learningDesign
 * @param {object} args.gameDesign
 * @param {'shell'|'template'} args.worldMode
 * @param {object} args.worldSpec
 * @param {object} [args.shellBinding] { anchor, facility, interactableId, stationName }
 */
export function buildCoursePackage({
  courseSpec,
  learningDesign,
  gameDesign,
  worldMode = 'template',
  worldSpec,
  shellBinding = null,
}) {
  const topics = asArray(courseSpec?.topics);
  if (!topics.length) throw new Error('课包编排失败：CourseSpec 没有知识点');
  const primary = topics[0];
  const courseSlug = slug(courseSpec.courseId || courseSpec.courseName);
  const worldId = cleanText(worldSpec?.worldId) || (worldMode === 'shell' ? 'world.shell.hewang' : `world.${courseSlug}`);
  const lessonId = `${worldMode === 'shell' ? 'lesson.shell' : 'lesson.template'}.${courseSlug}`;
  const questId = `quest.${courseSlug}`;
  const checkId = `act.${courseSlug}.check`;
  const appId = `act.${courseSlug}.apply`;
  const objectives = asArray(learningDesign?.learningObjectives);
  const objectiveList = objectives.map(objectiveText).filter(Boolean);
  const formulas = extractFormulas(courseSpec);

  const npc = shellBinding?.anchor || asArray(worldSpec?.npcs)[0] || null;
  const station = shellBinding?.facility || null;
  const stationInteractableId = shellBinding?.interactableId
    || asArray(worldSpec?.interactables).find((item) => item?.activityId)?.interactableId
    || null;
  const stationName = station?.name || asArray(worldSpec?.activities).find((item) => item?.activityId)?.title || '场景实践台';

  const checkActivity = buildCheckActivity(courseSpec, primary, checkId);
  const applicationActivity = buildApplicationActivity(courseSpec, primary, appId);
  const quest = buildQuest({ courseSpec, lessonId, questId, checkId, appId, objectives });

  const steps = [
    {
      stepId: 'intro',
      kind: 'introduction',
      title: `开场：${cleanText(courseSpec.courseName) || '本节课程'}`,
      speaker: npc?.name || '课程导师',
      pages: [
        `欢迎来到「${cleanText(courseSpec.courseName) || '本节课程'}」。`,
        `本节先建立核心概念，再用一条原文材料做例题，最后到${stationName}完成实践。`,
        ...(formulas.length ? ['遇到公式时，先看它描述的是哪个量随哪个量变化，再代入情境。'] : []),
      ],
      objectives: objectiveList.length ? objectiveList : [`理解「${primary.title}」并完成一次可观察的学习证据。`],
    },
    {
      stepId: 'concept',
      kind: 'concept',
      title: `核心概念：${primary.title}`,
      speaker: npc?.name || '课程导师',
      pages: topics.slice(0, 3).map((topic) => `${topic.title}：${clip(topicQuote(topic), 180)}`),
      keyTerms: topics.slice(0, 4).map((topic) => ({
        term: cleanText(topic.title),
        def: clip(topicQuote(topic), 90),
      })),
    },
    {
      stepId: 'explanation',
      kind: 'explanation',
      title: `原理与公式：${primary.title}`,
      speaker: npc?.name || '课程导师',
      pages: [
        clip(asArray(courseSpec?.chapters)[0]?.summary || topicQuote(primary), 260),
        '判断这类问题时，先确认对象与条件，再看得出的关系或结论。',
      ],
      formulas,
    },
    {
      stepId: 'example',
      kind: 'worked_example',
      title: '例题：用原文材料走一遍',
      speaker: npc?.name || '课程导师',
      prompt: `用「${primary.title}」的定义，判断下面这段材料在讲什么。`,
      pages: [clip(topicQuote(primary), 300)],
      takeaway: '先找对象，再找对象发生的行为，最后核对条件；不要只凭关键词。',
    },
    {
      stepId: 'check',
      kind: 'knowledge_check',
      title: STEP_TITLES.knowledge_check,
      speaker: npc?.name || '课程导师',
      activityId: checkId,
      prompt: checkActivity.interaction.params.prompt,
      hints: [
        `先回忆「${primary.title}」的定义。`,
        '把材料中的对象、行为、条件分别圈出来。',
        '如果两个选项都像，回到原文找限定词。',
      ],
      success: checkActivity.interaction.params.success,
      retry: '再选一次。先判断材料描述的对象，再核对条件。',
    },
    {
      stepId: 'apply',
      kind: 'application',
      title: `场景实践：${stationName}`,
      speaker: npc?.name || '课程导师',
      pages: [
        '概念清楚了，去现场动手。',
        `到${stationName}，把本节知识点卡片放回它所属的章节或结构位置。`,
        '完成后回到导师处总结。',
      ],
      activityId: appId,
      guidance: `走到「${stationName}」，按 E 打开活动工作台。`,
    },
    {
      stepId: 'summary',
      kind: 'summary',
      title: '本节总结',
      speaker: npc?.name || '课程导师',
      points: topics.slice(0, 4).map((topic) => `${topic.title}：${clip(topicQuote(topic), 110)}`),
      next: topics[1] ? `下一节可以继续看「${topics[1].title}」。` : '下一节可以换一个章节继续。',
      completion: `你已完成本节：${cleanText(courseSpec.courseName) || '本节课程'}。`,
    },
  ];

  const stationBinding = stationInteractableId ? {
    facilityId: station?.facilityId || null,
    interactableId: stationInteractableId,
    worldActivityId: appId,
    lessonActivityId: appId,
    stationName,
    promptReady: `E 进入${stationName} · 完成本节实践`,
    promptLocked: `${stationName}待机 · 先完成课堂理解检查`,
    promptDone: '实践已完成 · 回导师处听总结',
    promptReview: `E 复习 · ${stationName}`,
  } : null;

  const lesson = {
    schemaVersion: 'teaching-lesson/1.0',
    lessonId,
    worldId,
    title: cleanText(courseSpec.courseName) || '本节课程',
    subtitle: `${worldMode === 'shell' ? '固定世界' : '模板世界'} · ${stationName}`,
    knowledgePoint: {
      id: primary.knowledgePointId,
      title: cleanText(primary.title),
      summary: clip(topicQuote(primary), 180),
    },
    npcId: npc?.npcId || npc?.anchorId || null,
    questId,
    estimatedMinutes: 10,
    steps,
    activities: [checkActivity, applicationActivity],
    quests: [quest],
    ...(stationBinding ? { stationBinding } : {}),
    provenance: {
      mode: 'deterministic-course-package',
      llmGenerated: false,
      source: 'course-spec + learning-design + game-design',
      worldMode,
      generatedAt: new Date().toISOString(),
    },
  };

  return { lesson, formulas };
}

/** 课包验收：七段、顺序、可追溯、rubric、任务、绑定。 */
export function validateCoursePackage(lesson, { courseSpec, learningDesign, shell = null } = {}) {
  const issues = [];
  const warnings = [];
  const steps = asArray(lesson?.steps);
  const kinds = steps.map((step) => step.kind);

  for (const kind of STEP_ORDER) {
    if (!kinds.includes(kind)) issues.push(`缺少步骤：${kind}`);
  }
  const order = kinds.filter((kind) => STEP_ORDER.includes(kind));
  if (order.join('>') !== STEP_ORDER.join('>')) {
    issues.push(`步骤顺序不符：${order.join(' → ')}`);
  }
  if (steps.length !== STEP_ORDER.length) {
    warnings.push(`步骤数为 ${steps.length}，期望 ${STEP_ORDER.length}`);
  }

  const byKind = new Map(steps.map((step) => [step.kind, step]));
  if (!asArray(byKind.get('introduction')?.pages).length) issues.push('开场缺少 pages');
  if (!asArray(byKind.get('concept')?.pages).length) issues.push('概念缺少 pages');
  if (!asArray(byKind.get('explanation')?.pages).length) issues.push('原理缺少 pages');
  if (!asArray(byKind.get('worked_example')?.pages).length) issues.push('例题缺少 pages');
  if (!byKind.get('knowledge_check')?.activityId) issues.push('理解检查缺少 activityId');
  if (!asArray(byKind.get('knowledge_check')?.hints).length) issues.push('理解检查缺少分层提示');
  if (!byKind.get('application')?.activityId) issues.push('场景实践缺少 activityId');
  if (!asArray(byKind.get('summary')?.points).length) issues.push('总结缺少 points');

  const activityIds = new Set(asArray(lesson?.activities).map((activity) => activity.activityId));
  for (const step of steps) {
    if (step.activityId && !activityIds.has(step.activityId)) {
      issues.push(`步骤 ${step.stepId} 引用了不存在的活动 ${step.activityId}`);
    }
  }

  for (const activity of asArray(lesson?.activities)) {
    if (!activity?.interaction?.validator) issues.push(`活动 ${activity?.activityId} 缺少 validator`);
    const rubricDims = asArray(activity?.evidence?.rubric);
    if (rubricDims.length < 3) issues.push(`活动 ${activity?.activityId} 的 rubric 少于三维`);
    const weight = rubricDims.reduce((sum, item) => sum + Number(item.weight || 0), 0);
    if (!(weight > 0)) issues.push(`活动 ${activity?.activityId} 的 rubric 权重无效`);
  }

  const quest = asArray(lesson?.quests)[0];
  if (!quest) issues.push('缺少 quest');
  else {
    if (!asArray(quest.objectives).length) issues.push('quest 缺少 objectives');
    for (const objective of asArray(quest.objectives)) {
      for (const activityId of asArray(objective.activityIds)) {
        if (!activityIds.has(activityId)) issues.push(`quest objective ${objective.objectiveId} 引用了未知活动 ${activityId}`);
      }
    }
  }

  const knownTopics = new Set(asArray(courseSpec?.topics).map((topic) => topic.knowledgePointId));
  if (lesson?.knowledgePoint?.id && knownTopics.size && !knownTopics.has(lesson.knowledgePoint.id)) {
    issues.push(`lesson.knowledgePoint.id 不在 CourseSpec：${lesson.knowledgePoint.id}`);
  }
  const knownObjectives = new Set(asArray(learningDesign?.learningObjectives).map((objective) => objective.objectiveId));
  if (knownObjectives.size) {
    const referenced = asArray(lesson?.quests).flatMap((item) => asArray(item.objectives))
      .map((objective) => objective.objectiveId)
      .filter((id) => String(id).startsWith('goal.'));
    for (const id of referenced) {
      if (!knownObjectives.has(id)) issues.push(`lesson 引用了未知学习目标 ${id}`);
    }
  }

  if (lesson?.provenance?.llmGenerated !== false) {
    warnings.push('provenance.llmGenerated 不是 false；请确认没有把模型内容写成确定性内容');
  }

  if (shell) {
    const anchors = new Set(asArray(shell.npcAnchors).map((anchor) => anchor.anchorId));
    const facilities = new Map(asArray(shell.facilities).map((facility) => [facility.facilityId, facility]));
    const interactables = new Set(asArray(shell.facilities).map((facility) => facility?.interaction?.interactableId));
    if (lesson?.npcId && !anchors.has(lesson.npcId)) issues.push(`lesson.npcId 不是固定锚点：${lesson.npcId}`);
    const stationId = lesson?.stationBinding?.interactableId;
    if (stationId && !interactables.has(stationId)) issues.push(`stationBinding 指向未知设施：${stationId}`);
    if (lesson?.stationBinding?.facilityId && !facilities.has(lesson.stationBinding.facilityId)) {
      issues.push(`stationBinding.facilityId 未知：${lesson.stationBinding.facilityId}`);
    }
  }

  return {
    ok: issues.length === 0,
    issues,
    warnings,
    counts: {
      steps: steps.length,
      kinds: kinds.length,
      activities: asArray(lesson?.activities).length,
      objectives: asArray(quest?.objectives).length,
      formulas: asArray(byKind.get('explanation')?.formulas).length,
    },
  };
}
