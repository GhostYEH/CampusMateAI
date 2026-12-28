import {
  normalizeDesignInput,
  buildLearningDesign,
  auditLearningDesign,
  validateDesignPlanFields,
} from '../../../world-design-app/lib/learning-design.js';
import { checkShape, validateLearningPlan } from '../../../world-design-app/lib/planning.js';
import { LEARNING_PLAN_V2_SCHEMA } from '../../../world-design-app/lib/schemas.js';
import { approachFor, buildSequence, courseScope, localWork, modelIsPrimary, pointText, selectApproach, simulationWork } from './lesson-planning.mjs';
import { experimentFor,labFor } from './simulations.mjs';

/**
 * CourseSpec 1.0 → Learning Plan V2 投影适配层。
 * 只做字段投影，不新建第二套 Learning Design / Plan Schema；
 * 事实性内容（标题、目标、解释、出处）来自 CourseSpec，脚手架字段（误解、量规、
 * 世界化三件套）由本层确定性补全并写入 plan.warnings，需人工复核。
 */

const PLAN_SUBJECT_AREA = Object.freeze({
  mathematics: 'mathematics',
  physics: 'natural-science',
  chemistry: 'natural-science',
  biology: 'natural-science',
  history: 'humanities-history',
  literature: 'language-literature',
  language: 'language-literature',
  'computer-science': 'computer-science',
  engineering: 'engineering',
  general: 'other',
});

const AUDIENCE_BY_LEVEL = Object.freeze({
  primary: 'k12-primary',
  junior: 'k12-junior',
  senior: 'k12-senior',
  undergraduate: 'undergraduate',
  graduate: 'graduate',
  vocational: 'professional',
  general: 'lifelong',
});

const TYPE_BY_KIND = Object.freeze({
  parameter: 'parameter',
  relation: 'relation',
  process: 'process',
  procedure: 'procedure',
  structure: 'structure',
  metacognition: 'metacognition',
  concept: 'structure',
});

const SUBJECT_LABELS = Object.freeze({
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

function shortLabel(text, max = 40) {
  const value = String(text ?? '').replace(/\s+/g, ' ').trim();
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

function normalizedQuote(quote) {
  return String(quote ?? '').replace(/[\s\p{P}\p{S}]/gu, '');
}

function splitIntoChunks(items, size) {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

export function projectCourseSpecToPlan(courseSpec, options = {}) {
  const normalized = normalizeDesignInput({
    course: courseSpec.courseName,
    sourceText: String(options.sourceText ?? '').slice(0, 12000),
    subject: courseSpec.subject,
    language: courseSpec.language,
    audience: AUDIENCE_BY_LEVEL[courseSpec.educationLevel] || 'undergraduate',
    duration: options.duration ?? 60,
    learningGoals: [],
  });

  const chapterMap = new Map(courseSpec.chapters.map((chapter) => [chapter.chapterId, chapter]));

  const {core,extra}=courseScope(courseSpec,normalized.duration);
  const studio=options.teaching?.studio, schedule=studio?.plan, direction=schedule?.direction;
  const lab=labFor(courseSpec.courseName,experimentFor(courseSpec.courseName));
  const model=lab?.model;
  const selection=schedule?.selection || selectApproach(courseSpec,model);
  const kind=schedule?.kind || selection.kind;
  const a=approachFor(kind,courseSpec.courseName), methodId='method.'+a.method;
  const kps = core.map((topic) => {
    const chapter = chapterMap.get(topic.chapterId);
    const quote = pointText(topic);
    const explanation = quote ? (quote.length<20 ? `${topic.title}。${quote}` : quote)
      : `资料列出「${topic.title}」，解释需结合章节「${chapter?.title || '未标注章节'}」补充。`;
    return {
      id: topic.knowledgePointId,
      title: topic.title,
      type: TYPE_BY_KIND[topic.kind] || 'structure',
      difficulty: chapter?.difficulty ?? courseSpec.difficulty ?? 3,
      why: quote || `资料将「${topic.title}」列为${chapter?.title || '本课程'}的知识点，依据见来源引用。`,
      prerequisites: [],
      evidence: direction ? studio.stationChecks[topic.knowledgePointId]?.prompt || direction.mission
        : `在${a.work}中说明「${topic.title}」与结论的关系。${a.action}`,
      keyConcepts: [...new Set([shortLabel(topic.title), shortLabel(chapter?.title || courseSpec.courseName),shortLabel(courseSpec.courseName),a.work])].slice(0,2),
      formulas: [],
      rules: [],
      relationships: [],
      sourceRefs: topic.sourceReferences
        .map((ref) => ref.quote?.slice(0,180))
        .filter((item) => normalizedQuote(item).length >= 6)
        .slice(0, 4),
      content: {
        coreClaim: quote || `「${topic.title}」的核心结论以教材原文为准。`,
        workedExample: studio?.narration?.[topic.knowledgePointId]?.speech || studio?.example || '资料未提供完整例题，需人工补充课堂示例。',
        boundaryCase: schedule?.focusId===topic.knowledgePointId ? schedule.misstep : a.misstep,
        explanation,
      },
    };
  });

  // Reading order connects the material without asserting a prerequisite.
  kps.forEach((kp, index) => {
    kp.relationships = index < kps.length - 1
      ? [{ targetId: kps[index + 1].id, type: 'part-of', description: `${shortLabel(kps[index + 1].title)} 与 ${shortLabel(kp.title)} 同属本课程学习链` }]
      : [];
  });

  // 按章节分组知识点，再拆成每个目标 1–3 个知识点；知识点必须全部归属到目标。
  const topicChapter = new Map(courseSpec.topics.map((topic) => [topic.knowledgePointId, topic.chapterId]));
  const byChapter = new Map();
  for (const kp of kps) {
    const chapterId = topicChapter.get(kp.id);
    const list = byChapter.get(chapterId) || [];
    list.push(kp);
    byChapter.set(chapterId, list);
  }
  const orderedChapters = courseSpec.chapters.map((chapter) => chapter.chapterId).filter((id) => byChapter.has(id));
  const groups = [];
  for (const chapterId of orderedChapters) {
    for (const chunk of splitIntoChunks(byChapter.get(chapterId), 3)) groups.push({ chapterId, kps: chunk });
  }
  // Preserve all selected points, including when more than four chapters fit.
  if (groups.length > 4) {
    groups.length=0;
    for (const chunk of splitIntoChunks(kps,3)) groups.push({chapterId:topicChapter.get(chunk[0].id),kps:chunk});
  }

  const focus=kps.find(kp=>kp.id===schedule?.focusId) || kps[0];
  const work=schedule?.work || (modelIsPrimary(kind,model) && simulationWork(lab)) || localWork(courseSpec,focus?[focus]:[],kind,lab);
  const goal=studio?.goal || a.action;
  const stages=schedule?.stages || buildSequence({kind,topic:courseSpec.courseName,duration:normalized.duration,facts:kps,focus,goal,misstep:a.misstep,model,work});
  const goals = [];
  groups.forEach((group, groupIndex) => {
    const chapter = chapterMap.get(group.chapterId);
    const kpList = group.kps;
    const goalNo = groupIndex + 1;
    const primary=kpList.includes(focus);
    const point=primary?focus:kpList[0];
    const title=shortLabel(point.title);
    const titles=kpList.map(k=>`「${shortLabel(k.title,55)}」`).join('、');
    const station=studio?.stationChecks?.[point.id];
    const misstep=primary && schedule ? schedule.misstep : direction && station ? station.options[1-station.answer] : a.misstep;
    const rescue=primary && schedule ? schedule.rescue : direction && station ? station.feedback[station.answer] : a.rescue;
    const action=direction ? (!primary && station ? station.prompt : direction.mission) : a.action;
    const artifact=direction ? (primary ? schedule.fieldPlan.title : '站点判断') : a.work;
    const primitive=direction ? (primary ? {simulation:'set-parameter',binary:'trace',order:'order',pairs:'match',sort:'classify',rounds:'dialogue-choice',rhythm:'assemble'}[schedule.fieldPlan.mode] : 'dialogue-choice') : a.primitive;
    const checks=work.criteria.join('、');
    const requirement=chapter?.assessmentRequirements?.[0];
    const misconceptions=[
      {statement:`在判断「${title}」时，${misstep}`,symptom:misstep,probe:studio?.stationChecks?.[point.id]?.prompt?.slice(0,300) || `「${title}」在本题中有哪些条件？`,
        cause:`处理「${title}」时没有核对关键条件与例子间的关系。`,remediation:`回看「${title}」。${rescue}`},
      {statement:`遇到新情境直接照搬「${title}」的示例，遗漏${artifact}中的依据。`,
        symptom:`只能复述「${title}」的示例，无法独立说明理由。`,
        probe:`新情境与「${title}」的例子有什么差别？`,cause:`记住了「${title}」的示例结论，未能分辨结论依赖的条件。`,
        remediation:`重新比较题目与示例。${work.hint}`},
    ].map((m,i)=>({...m,id:`goal.${goalNo}.m${i+1}`,knowledgePointId:point.id}));
    goals.push({
      id:`goal.${goalNo}`,
      objective:`结合${titles}，说明判断依据。${primary ? goal : action}`.slice(0,500),
      methodId,knowledgePointIds:kpList.map(k=>k.id),
      learnerAction:direction ? action : `结合${titles}，${a.action}`,
      evidence:direction ? `${artifact}的验证记录。回访时结合记录解释「${title}」。` :
        `提交${a.work}，写出与「${title}」有关的依据。${requirement || checks}`.slice(0,700),
      transfer:direction?.review || work.prompt,format:a.format,cognitiveLevel:a.level,difficulty:chapter?.difficulty ?? 3,
      prerequisites:[],assessmentType:a.format==='project'?'project':a.format==='teach-back'?'teach-back':'performance-task',
      misconceptions,
      worldAffordance:{manipulable:direction ? action : `围绕「${title}」开展${stages.find(s=>s.tab==='lab')?.title || a.lab}。${a.action}`,
        observable:direction ? `查看${artifact}的验证结果。 ${direction.review}` : `比较操作前后的记录并说明「${title}」的作用。`,
        invariant:`情境变化时仍按相同的要求核对：${work.criteria[0]}`,primitive,grammar:a.grammar},
      evidenceRubric:[
        {level:'meets',descriptor:direction ? `独立完成${artifact}，${goal}` : `能够独立提交${a.work}，并做到${checks}`},
        {level:'approaching',descriptor:direction ? `已完成${artifact}，回访时还需提示。` : `已完成初稿，仍需核对以下要求：${work.criteria.at(-1)}`},
        {level:'needs-support',descriptor:`尚未说明「${title}」的依据，需要借助例题再尝试。`},
      ],
      hintLadder:[direction ? (primary ? studio.encounters[0].clue : station?.prompt || work.hint) : work.hint,rescue],
      failureModes:misconceptions.map(m=>({symptom:m.symptom,misconceptionId:m.id,nextMove:m.remediation})),
    });
  });

  const questions=direction ? [studio.hook,direction.review,...studio.encounters.slice(1).map(s=>s.question)] :
    [studio?.hook,focus && `怎样用「${shortLabel(focus.title)}」解释这道题的关键条件？`,
    `如何检查你的${a.work}是否达到了要求？`,...courseSpec.learningObjectives
      .filter(o=>o.sourceReferences?.length && !o.statement.includes('结合原文定位')).map(o=>o.statement)];
  const uniqueQuestions=[...new Set(questions.filter(Boolean))].slice(0,6).map(q=>q.slice(0,300));
  const includes=[...new Set(kps.map(k=>k.title))].slice(0,8).map(title=>title.length<4?`「${title}」的含义和应用`:title);
  const lessonFlow=stages.filter(s=>!s.optional).map((s,index)=>({
    id:'beat.'+(index+1),phase:s.phase,minutes:s.minutes,title:s.title,
    teacherMove:s.teacher,studentMove:s.action,artifact:s.tab==='work'?(direction?'回访记录':a.work):s.title+'记录',
    checkpoint:s.checkpoint,goalIds:goals.filter(g=>g.knowledgePointIds.some(id=>s.pointIds.includes(id))).map(g=>g.id),
  }));
  const sum=(...phases)=>lessonFlow.reduce((n,r)=>n+(phases.includes(r.phase)?r.minutes:0),0);
  const intro=sum('launch','model'),practice=sum('practice'),feedback=sum('feedback'),transfer=sum('transfer','consolidate');

  const plan = {
    planVersion: 2,
    title: courseSpec.courseName,
    subject: courseSpec.subject || SUBJECT_LABELS[courseSpec.subjectArea] || '综合',
    subjectArea: /跨学科/.test(courseSpec.courseName) ? 'interdisciplinary'
      : /美术|绘画|音乐|舞蹈|海报设计/.test(courseSpec.subject) ? 'arts-design'
      : PLAN_SUBJECT_AREA[courseSpec.subjectArea] || 'other',
    bigIdea: studio?.goal || courseSpec.description || a.action,
    essentialQuestions: uniqueQuestions,
    primaryMethodId: methodId,
    methodRationale: direction?.reason || `采用${a.label}。${selection.reason}${stages.find(s=>s.tab==='demo')?.teacher || a.demo}对照${work.criteria.length}项标准修改。`,
    difficulty: courseSpec.difficulty ?? 3,
    learningScope: { includes, excludes:extra.slice(0,8).map(t=>shortLabel('延伸阅读 · '+t.title,200)) },
    prerequisiteGaps: [],
    knowledgePoints: kps,
    goals,
    lessonFlow,
    timeBudget: { intro, practice, feedback, transfer },
    warnings: ['误区、示例和自查标准供备课参考，使用前应核对事实与适用条件。'],
  };

  const validation = {
    schemaOk: true,
    designPlanOk: true,
    schemaErrors: [],
    validationErrors: [],
  };

  try {
    checkShape(plan, LEARNING_PLAN_V2_SCHEMA, 'learningPlanV2');
  } catch (error) {
    validation.schemaOk = false;
    validation.schemaErrors.push(error.message);
  }

  try {
    validateLearningPlan(plan, normalized);
    validateDesignPlanFields(plan, normalized);
  } catch (error) {
    validation.designPlanOk = false;
    validation.validationErrors.push(error.message);
  }

  const design = buildLearningDesign(plan, normalized, {
    model: 'plan-projection',
    generatedAt: new Date().toISOString(),
  });
  const audit = auditLearningDesign(plan, design, normalized);

  return {
    plan,
    design,
    audit,
    deterministic: courseSpec.parseMetadata?.llmUsed !== true,
    validation,
  };
}

export { PLAN_SUBJECT_AREA, AUDIENCE_BY_LEVEL };
