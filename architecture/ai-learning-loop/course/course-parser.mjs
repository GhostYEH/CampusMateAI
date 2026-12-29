import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCourseInput } from './readers/index.mjs';
import { parseCourse } from './parse-deterministic.mjs';
import { projectCourseSpecToPlan } from './plan-projection.mjs';
import { validateCourseSpec } from './schema-validator.mjs';
import { prepareTopic } from './topic-material.mjs';
import { modelRequired } from './world-prompts.mjs';
import { designPlayableLesson } from './playable-lesson.mjs';
import { courseScope, pointText } from './lesson-planning.mjs';
import { chatJSON } from '../../../world-design-app/lib/llm.js';
import { excerpt } from '../../../world-design-app/public/course-notes.js';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const LOOP_ROOT = path.resolve(MODULE_DIR, '..');
const REPO_ROOT = path.resolve(LOOP_ROOT, '..', '..');

const COURSE_SPEC_SCHEMA = JSON.parse(
  fs.readFileSync(path.join(LOOP_ROOT, 'schemas', 'course-spec.schema.json'), 'utf8'),
);

export { readCourseInput, parseCourse };

/**
 * CourseSpec 1.0 → Learning Plan V2 → Learning Design 1.0 投影。
 * 返回 plan / design / audit / deterministic / validation；不新建第二套设计合同。
 */
export function buildDesignFromCourseSpec(courseSpec, options = {}) {
  const projected = projectCourseSpecToPlan(courseSpec, options);
  return {
    plan: projected.plan,
    design: projected.design,
    audit: projected.audit,
    deterministic: projected.deterministic,
    validation: projected.validation,
  };
}

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

// A small learner-facing projection, separate from the prompts, answer keys
// and agent audit trail. Only topic jobs use it, never uploaded documents.
function classNotebook(out) {
  const file = path.join(out, 'notebook.json');
  const notebook = {};
  function update(fields) {
    Object.assign(notebook, fields);
    try {
      writeJson(file + '.tmp', notebook);
      fs.renameSync(file + '.tmp', file);
    } catch { /* A busy preview file must not abort the lesson. */ }
  }
  return {
    outline(points, draft = true) {
      const items = points.map(([name, text]) => ({ title: excerpt(name, 36), summary: excerpt(text) }));
      update({ items, draft });
    },
    plan(fields) {
      const lengths = { focus: 36, activity: 32, mentor: 24, place: 32, question: 38, quiz: 38 };
      const page = {};
      for (const [key, limit] of Object.entries(lengths)) {
        if (fields[key]) page[key] = excerpt(fields[key], limit);
      }
      update(page);
    },
  };
}

// Opt-in local inspection only. Never include the trace in a world bundle,
// job response, or the model's next prompt. Keep the messages and structured
// reply, excluding gateway headers and credentials.
function traceAgents(out,call) {
  const rows=[];
  const file=path.join(out,'agent-outputs.json');
  writeJson(file,rows);
  return async ({agentId,...request})=>{
    const row={id:agentId,attempt:1+rows.filter(r=>r.id===agentId).length};
    rows.push(row);
    row.prompt={system:request.system,user:request.user};
    const start=Date.now();
    try {
      const reply=await call({agentId,...request});
      Object.assign(row,{model:reply.model,output:reply.data??null});
      return reply;
    } catch(error) {
      row.error=error.code || 'model_error';
      throw error;
    } finally {
      row.ms=Date.now()-start;
      writeJson(file,rows);
    }
  };
}

/**
 * 完整流水线：读取输入 → 解析 CourseSpec → 投影 Plan V2 / Learning Design → 落盘五份产物。
 */
export async function runPipeline(args = {}, options = {}) {
  if (!args.input) throw new Error('缺少 --input <课程资料路径或目录>');

  const read = readCourseInput(args.input, options);
  const modelLed=Boolean(options.expedition && options.requireModel);
  if(modelLed && !options.useLlm) throw Object.assign(new Error('AI 模式需要开启模型调用。'),{code:'llm_unavailable'});
  const call=options.auditAgents && args.out ? traceAgents(args.out,options.call||chatJSON) : options.call;
  const outlineRows=new Map();
  const notebook = options.topicOnly && options.expedition && args.out ? classNotebook(args.out) : null;
  function outlineProgress(row) {
    if(!options.expedition) return;
    outlineRows.set(row.id,row);
    if(args.out) writeJson(path.join(args.out,'agents.json'),[...outlineRows.values()]);
  }
  let topicMaterial;
  if (options.topicOnly) {
    topicMaterial = await prepareTopic(args.courseName || read.sourceText.trim(), {...options,modelLed,call,outlineProgress,
      preview:notebook?.outline,educationLevel:args.educationLevel});
    if (!topicMaterial.text) {
      const status = topicMaterial.llm?.status;
      if(modelLed && topicMaterial.llm?.errorCode==='outline_review_failed') throw modelRequired('学科校对');
      if(modelLed) throw Object.assign(new Error(status==='blocked'
        ? '本机模型拒绝了提纲请求，请检查网关配置。'
        : '本机 AI 未返回合格的知识提纲，本次未发布。请检查模型连接或重试。'),
        {code:status==='blocked'?'llm_blocked':'model_outline_failed'});
      throw Object.assign(new Error(status === 'blocked'
        ? '模型网关拒绝了凭据。此主题可以上传课程资料后用规则模式生成。'
        : '该主题需要可用的模型或一份课程资料。请上传资料，或试试「摆长如何影响单摆周期」。'),
      { code: status === 'blocked' ? 'llm_blocked' : 'topic_material_needed' });
    }
    const generated = path.join(args.out || path.dirname(args.input), 'topic-material.md');
    fs.mkdirSync(path.dirname(generated), { recursive: true });
    fs.writeFileSync(generated, topicMaterial.text, 'utf8');
    Object.assign(read, readCourseInput(generated));
  }
  const spec = await parseCourse(
    {
      ...read,
      courseName: args.courseName,
      subject: args.subject || (modelLed ? topicMaterial?.subject : undefined),
      subjectArea: args.subjectArea,
      educationLevel: args.educationLevel,
      language: args.language,
      courseId: args.courseId,
      documentTypeLabel: args.documentTypeLabel,
    },
    // In a playable course the director performs the enrichment. Don't spend
    // a separate completion on objectives whose text the parser never consumes.
    { topicOnly: options.topicOnly, useLlm: !options.makePlayable && !options.topicOnly && options.useLlm === true, timeoutMs: options.timeoutMs },
  );

  if (topicMaterial?.llm) {
    const { status,attempts,requested,received,...details } = topicMaterial.llm;
    Object.assign(spec.parseMetadata, {
      llmStatus: status, llmUsed: status === 'done', deterministic: status !== 'done',
      llm: { provider: 'gateway', ...details },
    });
    if (status !== 'done') spec.parseMetadata.warnings.push('模型未返回可用提纲，使用匹配的本地实验课程。');
    else if (received < requested) {
      spec.parseMetadata.warnings.push(`补写后仍有重复或缺项，使用通过校验的 ${received} 个知识点备课。`);
    }
    if (topicMaterial.review?.status==='unavailable') spec.parseMetadata.warnings.push('学科校对暂不可用，请复核自动生成的知识点。');
  }
  const sourceDuration = Number(/(?:课时|时长|duration)\s*[:：]\s*(\d{1,3})\s*(?:分钟|min)/i.exec(read.sourceText)?.[1]);
  const duration = options.duration ?? topicMaterial?.duration ?? (sourceDuration || undefined);
  let built = buildDesignFromCourseSpec(spec, { sourceText: read.sourceText, duration });
  if (notebook) {
    const { core } = courseScope(spec, built.design.basicInformation.estimatedDuration);
    notebook.outline(core.map(topic => [topic.title, pointText(topic)]), false);
  }

  const specCheck = validateCourseSpec(spec, COURSE_SPEC_SCHEMA);

  // structureReady：patch/全量输入都要求至少识别到 1 章 1 个知识点（不要求完整 Plan V2 通过）。
  // usableForWorldGeneration：只有结构就绪且 Plan/Design 校验全部通过，才允许拿去生成世界；否则编排层应拒绝，避免生成空世界。
  const structureReady = spec.chapters.length >= 1 && spec.topics.length >= 1;
  const validDesign = result => structureReady && result.validation.schemaOk && result.validation.designPlanOk;

  const outDir = args.out || path.join(LOOP_ROOT, 'build', spec.courseId);
  const teaching = options.makePlayable && validDesign(built)
    ? await designPlayableLesson(spec, {
      duration: built.design.basicInformation.estimatedDuration,
      lessonPath: options.lessonPath,
      specialtyId: options.specialtyId,
      expedition:options.expedition,
      modelLed,
      call,
      onPlan: notebook?.plan,
      useLlm: options.useLlm && (!options.topicOnly || spec.parseMetadata.llmStatus === 'done'),
      progress: agents => writeJson(path.join(outDir, 'agents.json'), [...outlineRows.values(),...agents]),
    })
    : null;
  if(teaching && outlineRows.size) teaching.agents.unshift(...outlineRows.values());
  if (teaching && options.useLlm && !options.topicOnly) {
    const used = teaching.source === 'model';
    const blocked = teaching.calls.some(c => c.status === 'blocked');
    Object.assign(spec.parseMetadata, {
      llmStatus: used ? 'done' : blocked ? 'blocked' : 'unavailable',
      llmUsed: used, deterministic: !used,
      llm: { provider: 'gateway', model: teaching.calls.find(c => c.model)?.model ?? null,
        errorCode: used ? null : blocked ? 'invalid_api_key' : 'teaching_agents_failed' },
    });
  }
  // The first projection is a cheap material gate. Publish and validate the
  // actual schedule chosen by the teaching team, including any local repairs.
  if (teaching) built=buildDesignFromCourseSpec(spec,{sourceText:read.sourceText,duration,teaching});
  const validLearningDesign=validDesign(built);
  const usableForWorldGeneration = validLearningDesign && (!options.makePlayable || Boolean(teaching?.practice));
  const schedule=teaching?.studio?.plan;
  if (teaching) writeJson(path.join(outDir, 'playable-lesson.json'), teaching);
  writeJson(path.join(outDir, 'course-spec.json'), spec);
  writeJson(path.join(outDir, 'course-input-report.json'), {
    inputMode: read.inputMode,
    documents: read.documents,
    warnings: read.warnings,
    totalChars: read.sourceText.length,
  });
  writeJson(path.join(outDir, 'learning-plan.json'), built.plan);
  writeJson(path.join(outDir, 'learning-design.json'), built.design);

  const parseReport = {
    courseId: spec.courseId,
    courseName: spec.courseName,
    chapters: spec.chapters.length,
    topics: spec.topics.length,
    objectives: spec.learningObjectives.length,
    structureReady,
    usableForWorldGeneration,
    missingInformation: spec.missingInformation,
    warnings: spec.parseMetadata.warnings,
    deterministic: spec.parseMetadata.deterministic,
    llmUsed: spec.parseMetadata.llmUsed,
    llmStatus: spec.parseMetadata.llmStatus,
    llm: spec.parseMetadata.llm,
    outline:topicMaterial?.llm && {attempts:topicMaterial.llm.attempts,requested:topicMaterial.llm.requested,received:topicMaterial.llm.received,review:topicMaterial.review},
    teaching: teaching ? { source: teaching.source, usage: teaching.usage, agents: teaching.agents, calls: teaching.calls,
      plan:schedule && {...schedule,extra:undefined,extensionCount:schedule.extra.length,
        focus:teaching.studio.facts.find(f=>f.id===schedule.focusId)?.title} } : null,
    validation: {
      courseSpecOk: specCheck.ok,
      courseSpecErrors: specCheck.errors,
      planSchemaOk: built.validation.schemaOk,
      planSchemaErrors: built.validation.schemaErrors,
      designPlanOk: built.validation.designPlanOk,
      designPlanErrors: options.makePlayable && validLearningDesign && !teaching?.practice
        ? ['资料中的事实不足以编成一项可执行实践，请补充两条以上带解释的知识点。']
        : built.validation.validationErrors,
    },
    audit: {
      status: built.audit.status,
      errors: built.audit.errors.length,
      warnings: built.audit.warnings.length,
      checks: built.audit.checks.length,
    },
  };
  writeJson(path.join(outDir, 'parse-report.json'), parseReport);

  return { spec, built, parseReport, outDir, read };
}

function parseCliFlags(argv) {
  const flags = {};
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (!token.startsWith('--')) continue;
    const key = token.slice(2);
    const next = argv[index + 1];
    if (next && !next.startsWith('--')) {
      flags[key] = next;
      index += 1;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

async function main() {
  const flags = parseCliFlags(process.argv.slice(2));
  const args = {
    input: flags.input,
    out: flags.out,
    courseName: flags['course-name'],
    subject: flags.subject,
    subjectArea: flags['subject-area'],
    educationLevel: flags['education-level'] || flags.level,
    language: flags.language,
    courseId: flags['course-id'],
    documentTypeLabel: flags['document-type'],
  };
  const options = {
    useLlm: flags['use-llm'] === true,
    topicOnly: flags['topic-only'] === true,
    makePlayable: flags['make-playable'] === true,
    duration: flags.duration ? Number(flags.duration) : undefined,
    lessonPath: flags['lesson-path'],
    specialtyId: flags.specialty,
    expedition:flags.expedition===true,
    auditAgents:flags['audit-agents']===true,
    requireModel:flags['require-model']===true,
  };

  const started = Date.now();
  try {
    const result = await runPipeline(args, options);
    const elapsedMs = Date.now() - started;
    const summary = {
      ok: true,
      courseId: result.spec.courseId,
      outDir: result.outDir,
      chapters: result.parseReport.chapters,
      topics: result.parseReport.topics,
      objectives: result.parseReport.objectives,
      structureReady: result.parseReport.structureReady,
      usableForWorldGeneration: result.parseReport.usableForWorldGeneration,
      audit: result.parseReport.audit,
      validation: result.parseReport.validation,
      elapsedMs,
    };
    if (flags.json) {
      console.log(JSON.stringify(summary, null, 2));
    } else {
      console.log(`课程解析完成：${result.spec.courseName}（${result.spec.courseId}）`);
      console.log(`产物目录：${result.outDir}`);
      console.log(`章节 ${summary.chapters}，知识点 ${summary.topics}，目标 ${summary.objectives}，耗时 ${elapsedMs} ms`);
    }
    process.exit(0);
  } catch (error) {
    console.error(`[course-parser] ${error.message}`);
    if (flags.json) {
      console.log(JSON.stringify({ ok: false, error: error.message, code: error.code }, null, 2));
    }
    process.exit(1);
  }
}

// 仅在作为 CLI 入口执行时启动；被其他模块 import 时不自动运行。
const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  await main();
}
