#!/usr/bin/env node
/**
 * cli.mjs — AI Learning Loop 对外唯一命令行合同（上层 API / UI 只依赖本文件）。
 *
 *   node architecture/ai-learning-loop/cli.mjs generate --input <course.json|md|txt|pdf|docx|pptx|dir>
 *       [--out <dir>] [--template auto|tpl.x] [--chapter <id>] [--publish] [--json] [--force]
 *   node architecture/ai-learning-loop/cli.mjs patch --world <worldId> --input <new-chapter.md>
 *       [--out <dir>] [--publish] [--json] [--force]
 *   node architecture/ai-learning-loop/cli.mjs inspect --input <course> [--json]
 *   node architecture/ai-learning-loop/cli.mjs quality --bundle <bundle.json> [--out <report.json>]
 *   node architecture/ai-learning-loop/cli.mjs tokens --ledger <jsonl> [--out <report.json>]
 *   node architecture/ai-learning-loop/cli.mjs list-templates [--json]
 *
 * 退出码：0 = 成功（ok:true）；1 = 失败（含校验失败）；2 = 参数错误。
 */
import {
  generate, patch, inspect, qualityReport, tokenReport, listTemplates, listWorldShells, ROOT,
} from './lib/pipeline.mjs';
import { runTenStepFlow } from './flow/ten-step-flow.mjs';
import fs from 'node:fs';
import path from 'node:path';

const BOOLEAN_FLAGS = new Set(['json', 'publish', 'force', 'help', 'verbose', 'topic-only', 'browser']);

function parseArgv(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 0) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        if (BOOLEAN_FLAGS.has(key)) flags[key] = true;
        else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) { flags[key] = argv[i + 1]; i += 1; }
        else flags[key] = true;
      }
    } else positional.push(token);
  }
  return { positional, flags };
}

const HELP = `AI Learning Loop CLI (${path.relative(process.cwd(), path.join(ROOT, 'architecture/ai-learning-loop/cli.mjs'))})

  generate   --input <course.json|md|txt|pdf|docx|pptx|dir> [--out <dir>] [--template auto|tpl.x]
             [--topic-only] [--course-name <title>] [--duration <minutes>] [--course-id <id>]
             [--lesson-path <id>] [--specialty <id>] [--education-level <level>] [--audit-agents]
             [--world-shell shell.hewang|fixed|master|random|shell.x] [--chapter <id>] [--publish] [--json] [--force]
             [--mode deterministic|ai|hybrid] [--progress <progress.json>]
             [--visual-audit <audit.json|md>] [--expand-coverage auto|off]
  flow       --input <course.json|md|txt|pdf|docx|pptx|dir> [--out <dir>] [--world shell|template]
             [--template tpl.x] [--publish] [--browser] [--json]
  patch      --world <worldId> --input <new-chapter.md> [--out <dir>] [--publish] [--json] [--force]
  inspect    --input <course> [--json]
  quality    --bundle <bundle.json> [--out <report.json>] [--json]
  tokens     --ledger <jsonl> [--out <report.json>] [--json]
  list-templates [--json]
  list-world-shells [--json]

说明：generate 三模式——deterministic（默认，不调模型）/ ai（必须真实调用，网关 401 则如实失败 llm_blocked）/
hybrid（先试模型，失败回退确定性并保留 llmStatus）。--progress 供上层 UI 轮询真实阶段，token 记 blocked/unavailable，不记 0。
`;

function humanGenerate(r) {
  const lines = [];
  lines.push(`# AI 课程世界生成${r.cached ? '（缓存命中）' : ''}`);
  lines.push('');
  lines.push(`状态        : ${r.ok ? 'OK' : 'FAILED'}`);
  if (r.failedStage) lines.push(`失败阶段    : ${r.failedStage}`);
  if (r.error) lines.push(`错误        : ${r.error.message}`);
  lines.push(`课程        : ${r.courseId ?? '-'} / ${r.courseName ?? '-'}（${r.subjectArea ?? '-'}, ${r.educationLevel ?? '-'}）`);
  lines.push(`世界        : ${r.worldId ?? '-'}  rev ${r.worldRevision ?? '-'}`);
  lines.push(`模板        : ${r.template ?? '-'}  confidence ${r.templateConfidence ?? '-'}${r.overflow ? '  [容量溢出]' : ''}`);
  lines.push(`世界布局    : ${r.worldShell ? `固定 ${r.worldShell}` : '每课单独设计'}`);
  if (r.bundlePath) lines.push(`bundle      : ${r.bundlePath}`);
  if (r.counts) {
    lines.push(`规模        : 章节 ${r.counts.chapters} / 知识点 ${r.counts.knowledgePoints} / 目标 ${r.counts.learningObjectives}`
      + ` | 区域 ${r.counts.regions} / NPC ${r.counts.npcs} / 任务 ${r.counts.quests} / 活动 ${r.counts.activities} / 资产 ${r.counts.assets}`);
  }
  if (r.validation) lines.push(`Schema 校验 : ${r.validation.ok ? 'PASS' : 'FAIL'}（errors ${r.validation.errors}, warnings ${r.validation.warnings}）`);
  if (r.assets) lines.push(`资产        : resolvedRate ${r.assets.resolvedRate ?? '-'} / missing ${r.assets.missing ?? '-'} / refs ${r.assets.totalRefs ?? '-'}`);
  if (r.quality) lines.push(`程序化质量  : pass ${r.quality.pass ?? '-'} / warn ${r.quality.warn ?? '-'} / fail ${r.quality.fail ?? '-'} / unavailable ${r.quality.unavailable ?? '-'}（人工视觉审查另行进行）`);
  if (r.tokenSummary) lines.push(`Token       : status ${r.tokenSummary.status ?? '-'} / in ${r.tokenSummary.totalInput ?? 'n/a'} / out ${r.tokenSummary.totalOutput ?? 'n/a'}`);
  if (Array.isArray(r.expansionSuggestions) && r.expansionSuggestions.length) {
    lines.push(`扩展建议    : ${r.expansionSuggestions.length} 条（知识点超出模板槽容量）`);
  }
  if (Array.isArray(r.warnings) && r.warnings.length) {
    lines.push('');
    lines.push('告警：');
    for (const w of r.warnings) lines.push(`  - ${w}`);
  }
  if (Array.isArray(r.stages) && r.stages.length) {
    lines.push('');
    lines.push('阶段：');
    for (const s of r.stages) {
      lines.push(`  ${String(s.status).padEnd(8)} ${String(s.name).padEnd(20)} ${String(s.ms ?? 0).padStart(7)} ms`);
    }
  }
  if (r.outDir) { lines.push(''); lines.push(`产物目录    : ${r.outDir}`); }
  return lines.join('\n');
}

function humanPatch(r) {
  const lines = [];
  lines.push(`# 新章节增量扩展${r.cached ? '（缓存命中）' : ''}`);
  lines.push('');
  lines.push(`状态        : ${r.ok ? 'OK' : 'FAILED'}`);
  if (r.error) lines.push(`错误        : ${r.error.message}`);
  lines.push(`世界        : ${r.worldId ?? '-'}  rev ${r.baseRevision ?? '-'} → ${r.targetRevision ?? '-'}`);
  lines.push(`章节        : ${r.chapterId ?? '-'}`);
  if (r.patchPath) lines.push(`patch       : ${r.patchPath}`);
  if (r.patchSummary) lines.push(`操作        : ${r.patchSummary.operations ?? '-'} 条（remove ${r.patchSummary.removedOperations ?? '-'}）`);
  if (r.validation) lines.push(`Patch 校验  : ${r.validation.ok ? 'PASS' : 'FAIL'}（errors ${r.validation.errors}）`);
  lines.push(`已发布      : ${r.published ? 'yes' : 'no'}`);
  if (Array.isArray(r.stages)) {
    lines.push('');
    for (const s of r.stages) lines.push(`  ${String(s.status).padEnd(8)} ${String(s.name).padEnd(20)} ${String(s.ms ?? 0).padStart(7)} ms`);
  }
  return lines.join('\n');
}

function humanInspect(r) {
  const lines = [];
  lines.push(`# 课程解析预览${r.ok ? '' : '（失败）'}`);
  lines.push('');
  if (r.ok) {
    lines.push(`课程        : ${r.courseId} / ${r.courseName}`);
    lines.push(`学科        : ${r.subject}（${r.subjectArea}）/ ${r.educationLevel}`);
    lines.push(`规模        : 章节 ${r.counts.chapters} / 知识点 ${r.counts.topics} / 目标 ${r.counts.objectives} / 缺失标记 ${r.counts.missingInformation}`);
    lines.push('');
    lines.push('章节：');
    for (const c of r.chapters) lines.push(`  - ${c.chapterId}  ${c.title}  (topics ${c.topics}, objectives ${c.objectives})`);
    if (r.missingInformation?.length) {
      lines.push('');
      lines.push('缺失信息（未编造）：');
      for (const m of r.missingInformation.slice(0, 10)) lines.push(`  - ${m.field}: ${m.reason}`);
    }
    lines.push('');
    lines.push(`产物        : ${r.artifactPaths.courseSpec}`);
  } else {
    lines.push(`错误        : ${r.stage?.error ?? 'unknown'}`);
  }
  return lines.join('\n');
}

function humanFlow(r) {
  const lines = [];
  lines.push(`# 10 步流程（${r.worldMode}）`);
  lines.push('');
  lines.push(`结论        : ${String(r.verdict || '').toUpperCase()}`);
  lines.push(`课程        : ${r.courseId ?? '-'}`);
  lines.push(`课包        : ${r.lessonId ?? '-'}`);
  lines.push(`产物目录    : ${r.outDir ?? '-'}`);
  lines.push('');
  lines.push('阶段：');
  for (const s of r.stages || []) {
    lines.push(`  ${String(s.status).padEnd(7)} ${String(s.id).padEnd(22)} ${String(s.name).padEnd(12)} ${String(s.ms ?? 0).padStart(7)} ms${s.error ? `  ${s.error}` : ''}`);
  }
  if (r.counts) lines.push('', `课包计数    : steps ${r.counts.steps} / activities ${r.counts.activities} / objectives ${r.counts.objectives} / formulas ${r.counts.formulas}`);
  return lines.join('\n');
}
async function main() {
  const { positional, flags } = parseArgv(process.argv.slice(2));
  const command = positional[0];

  if (!command || command === 'help' || flags.help) { process.stdout.write(HELP); return 0; }

  const wantJson = Boolean(flags.json);

  try {
    if (command === 'generate') {
      if (!flags.input) throw Object.assign(new Error('缺少 --input'), { code: 'bad_args' });
      const r = generate(flags.input, {
        out: flags.out,
        template: flags.template && flags.template !== 'auto' ? flags.template : null,
        worldShell: flags['world-shell'],
        chapterId: flags.chapter,
        publish: Boolean(flags.publish),
        force: Boolean(flags.force),
        courseId: flags['course-id'],
        courseName: flags['course-name'],
        duration: flags.duration ? Number(flags.duration) : undefined,
        lessonPath: flags['lesson-path'],
        specialtyId: flags.specialty,
        topicOnly: flags['topic-only'] === true,
        auditAgents: flags['audit-agents'] === true,
        subject: flags.subject,
        subjectArea: flags['subject-area'],
        educationLevel: flags['education-level'] || flags.level,
        documentType: flags['document-type'],
        worldId: flags['world-id'],
        mode: flags.mode,
        useLlm: flags['use-llm'] === true,
        progressPath: flags.progress,
        visualAuditPath: flags['visual-audit'],
        expandCoverage: flags['expand-coverage'],
      });
      process.stdout.write((wantJson ? JSON.stringify(r, null, 2) : humanGenerate(r)) + '\n');
      return r.ok ? 0 : 1;
    }

    if (command === 'flow') {
      if (!flags.input) throw Object.assign(new Error('缺少 --input'), { code: 'bad_args' });
      const r = await runTenStepFlow({
        input: flags.input,
        out: flags.out,
        world: flags.world,
        template: flags.template && flags.template !== 'auto' ? flags.template : null,
        publish: Boolean(flags.publish),
        browser: Boolean(flags.browser),
        courseId: flags['course-id'],
        courseName: flags['course-name'],
        subject: flags.subject,
        subjectArea: flags['subject-area'],
        educationLevel: flags['education-level'] || flags.level,
        documentType: flags['document-type'],
        chapterId: flags.chapter,
      });
      process.stdout.write((wantJson ? JSON.stringify(r, null, 2) : humanFlow(r)) + '\n');
      return r.ok ? 0 : 1;
    }
    if (command === 'patch') {
      if (!flags.world || !flags.input) throw Object.assign(new Error('缺少 --world 或 --input'), { code: 'bad_args' });
      const r = patch(flags.world, flags.input, {
        out: flags.out,
        publish: Boolean(flags.publish),
        force: Boolean(flags.force),
        chapterId: flags.chapter,
        chapterTitle: flags['chapter-title'],
        courseName: flags['course-name'],
        progressPath: flags.progress,
      });
      process.stdout.write((wantJson ? JSON.stringify(r, null, 2) : humanPatch(r)) + '\n');
      return r.ok ? 0 : 1;
    }

    if (command === 'inspect') {
      if (!flags.input) throw Object.assign(new Error('缺少 --input'), { code: 'bad_args' });
      const r = inspect(flags.input, { out: flags.out });
      process.stdout.write((wantJson ? JSON.stringify(r, null, 2) : humanInspect(r)) + '\n');
      return r.ok ? 0 : 1;
    }

    if (command === 'quality') {
      if (!flags.bundle) throw Object.assign(new Error('缺少 --bundle'), { code: 'bad_args' });
      const r = qualityReport(flags.bundle, flags.out);
      process.stdout.write((wantJson ? JSON.stringify(r.report ?? { ok: false, stderr: r.stderr }, null, 2)
        : `quality: ${r.ok ? 'ok' : 'failed'} → ${r.out}`) + '\n');
      return r.ok ? 0 : 1;
    }

    if (command === 'tokens') {
      if (!flags.ledger) throw Object.assign(new Error('缺少 --ledger'), { code: 'bad_args' });
      const r = tokenReport(flags.ledger, flags.out);
      process.stdout.write((wantJson ? JSON.stringify(r.report ?? { ok: false, stderr: r.stderr }, null, 2)
        : `tokens: ${r.ok ? 'ok' : 'failed'} → ${r.out}`) + '\n');
      return r.ok ? 0 : 1;
    }

    if (command === 'list-world-shells') {
      const data = listWorldShells();
      if (wantJson) {
        process.stdout.write(JSON.stringify({ ok: true, ...data }, null, 2) + '\n');
      } else {
        const lines = [`# 固定世界骨架（${data.shells.length}） 默认：${data.default}`, ''];
        for (const shell of data.shells) {
          lines.push(`${shell.shellId.padEnd(24)} ${shell.label}`);
          lines.push(`  ${shell.description}`);
          lines.push(`  几何指纹 ${shell.geometryHash.slice(0, 16)}  场所 ${shell.sites}  连接 ${shell.links}  路面 ${shell.roadKit}`);
        }
        process.stdout.write(lines.join('\n') + '\n');
      }
      return 0;
    }

    if (command === 'list-templates') {
      const tpls = listTemplates();
      if (wantJson) {
        process.stdout.write(JSON.stringify({ ok: true, count: tpls.length, templates: tpls }, null, 2) + '\n');
      } else {
        const lines = [`# 六种世界模板（${tpls.length}）`, ''];
        for (const t of tpls) {
          lines.push(`${t.templateId.padEnd(16)} ${String(t.title ?? '').padEnd(12)} 区域 ${t.regions}  NPC ${t.npcs}  任务 ${t.quests}  活动 ${t.activities}  知识槽 ${t.knowledgeSlots}×${t.slotCapacity ? t.slotCapacity / Math.max(1, t.knowledgeSlots) : '-'}`);
          if (t.targetAudience) lines.push(`  ${String(t.targetAudience).slice(0, 110)}`);
        }
        process.stdout.write(lines.join('\n') + '\n');
      }
      return 0;
    }

    process.stderr.write(`未知子命令：${command}\n\n${HELP}`);
    return 2;
  } catch (err) {
    const payload = { ok: false, error: { message: err.message, code: err.code ?? 'error' } };
    if (wantJson) process.stdout.write(JSON.stringify(payload, null, 2) + '\n');
    else process.stderr.write(`[ai-learning-loop] ${err.message}\n`);
    return err.code === 'bad_args' ? 2 : 1;
  }
}

process.exitCode = await main();

