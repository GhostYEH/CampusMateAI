/**
 * 历史构建的 CLI 兼容入口。河湾学苑使用 generate 和 hewang-course.mjs。
 *
 * 用法：
 *   node architecture/ai-learning-loop/cli.mjs flow --input <course> --out <dir>
 *       [--world template|shell] [--template tpl.x] [--publish] [--json]
 *
 * 10 步：
 *   ① 课程输入与解析   ② 学习设计   ③ 游戏设计   ④ 世界与场景
 *   ⑤ 资产匹配         ⑥ 编译与校验 ⑦ 课包编排   ⑧ 运行时检查
 *   ⑨ 评价与存档       ⑩ 验收与交付
 *
 * 说明：①-⑦ 会真实产出文件；⑧-⑩ 是静态/合同级检查，不伪造浏览器 E2E 结果。
 * 浏览器键鼠 E2E 未跑时，第⑩步如实记 not-run，不写 PASS。
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readCourseInput, parseCourse, buildDesignFromCourseSpec } from '../course/course-parser.mjs';
import { buildGameDesign } from '../world/game-design-builder.mjs';
import { composeWorld } from '../world/world-composer.mjs';
import { auditBundleAssets } from '../asset/asset-retriever.mjs';
import { buildCoursePackage, validateCoursePackage, STEP_ORDER } from './course-package.mjs';
import {
  SHELL_PATH,
  SHELL_BUNDLE_PATH,
  loadShell,
  loadShellWorldSpec,
  resolveShellBinding,
  buildShellCourseBinding,
  validateShellBinding,
} from './shell-binder.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const VALIDATOR = path.join(ROOT, 'architecture', 'schema', 'validate-world.mjs');
const SHELL_VALIDATOR = path.join(ROOT, 'integration', 'tools', 'validate-shell-binding.mjs');

function writeJson(filePath, data) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function slug(value, fallback = 'course') {
  return String(value || fallback)
    .replace(/^course\./, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 72) || fallback;
}

function runNode(script, args, timeout = 180000) {
  const res = spawnSync(process.execPath, [script, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    maxBuffer: 32 * 1024 * 1024,
  });
  return {
    ok: res.status === 0,
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    error: res.error?.message || null,
  };
}

function parseJsonOutput(res) {
  try {
    return JSON.parse(res.stdout);
  } catch {
    return null;
  }
}

async function timed(stageId, name, fn) {
  const startedAt = Date.now();
  try {
    const result = await fn();
    return {
      id: stageId,
      name,
      status: result?.status || 'pass',
      ms: Date.now() - startedAt,
      evidence: result?.evidence || null,
      details: result?.details || null,
      ...(result?.warnings?.length ? { warnings: result.warnings } : {}),
    };
  } catch (error) {
    return {
      id: stageId,
      name,
      status: 'fail',
      ms: Date.now() - startedAt,
      error: error?.message || String(error),
    };
  }
}

function summarizeValidation(report) {
  return {
    ok: Boolean(report?.ok),
    errors: report?.errors?.length || 0,
    warnings: report?.warnings?.length || 0,
    sample: (report?.errors || []).slice(0, 5).map((item) => `${item.code}: ${item.path} — ${item.message}`),
  };
}

function checkRuntimeContract(lesson) {
  const issues = [];
  const kinds = new Set((lesson.steps || []).map((step) => step.kind));
  for (const kind of STEP_ORDER) if (!kinds.has(kind)) issues.push(`missing step kind: ${kind}`);
  const supported = new Set(['choice', 'sort', 'construct', 'matrix', 'rowop', 'inspect']);
  for (const activity of lesson.activities || []) {
    const validator = activity?.interaction?.validator;
    if (!supported.has(validator)) issues.push(`unsupported validator: ${validator}`);
  }
  if (!lesson.stationBinding?.interactableId) issues.push('missing stationBinding.interactableId');
  if (!lesson.npcId) issues.push('missing npcId');
  return { ok: issues.length === 0, issues };
}

function checkEvaluationAndSave(lesson) {
  const issues = [];
  const activities = lesson.activities || [];
  if (!activities.length) issues.push('no activities');
  for (const activity of activities) {
    const dims = activity?.evidence?.rubric || [];
    if (dims.length < 3) issues.push(`activity ${activity.activityId}: rubric < 3 dims`);
    const ids = new Set(dims.map((dim) => dim.id));
    for (const required of ['accuracy', 'independence', 'hintEconomy']) {
      if (!ids.has(required)) issues.push(`activity ${activity.activityId}: missing rubric ${required}`);
    }
  }
  const quest = (lesson.quests || [])[0];
  if (!quest) issues.push('no quest');
  else if (!(quest.objectives || []).length) issues.push('quest has no objectives');

  const schemaPath = path.join(ROOT, 'architecture', 'persistence', 'learning-progress-schema.json');
  const saveClient = path.join(ROOT, 'godot-client', 'scripts', 'autoload', 'SaveClient.gd');
  return {
    ok: issues.length === 0,
    issues,
    persistence: {
      schemaExists: fs.existsSync(schemaPath),
      saveClientExists: fs.existsSync(saveClient),
    },
  };
}

/**
 * 运行 10 步流程。
 * @param {object} args
 * @param {string} args.input
 * @param {string} [args.out]
 * @param {'template'|'shell'} [args.world]
 * @param {string} [args.template]
 * @param {boolean} [args.publish]
 * @param {boolean} [args.browser]
 * @param {boolean} [args.json]
 */
export async function runTenStepFlow(args = {}) {
  if (!args.input) throw Object.assign(new Error('缺少 --input <课程资料路径或目录>'), { code: 'bad_args' });
  const inputPath = path.resolve(args.input);
  if (!fs.existsSync(inputPath)) throw Object.assign(new Error(`课程资料不存在：${inputPath}`), { code: 'bad_args' });

  const worldMode = args.world === 'template' ? 'template' : 'shell';
  const outDir = path.resolve(args.out || path.join(ROOT, 'architecture', 'ai-learning-loop', 'build', 'flow', slug(args.courseId || path.basename(inputPath))));
  fs.mkdirSync(outDir, { recursive: true });

  const stages = [];
  let read;
  let courseSpec;
  let built;
  let gameDesign;
  let worldSpec;
  let shell = null;
  let shellBinding = null;
  let bundlePath = null;
  let lesson = null;
  let packageValidation = null;

  // ① 课程输入与解析
  stages.push(await timed('01-course-parse', '课程输入与解析', async () => {
    read = readCourseInput(inputPath);
    courseSpec = await parseCourse(
      {
        ...read,
        courseName: args.courseName,
        subject: args.subject,
        subjectArea: args.subjectArea,
        educationLevel: args.educationLevel,
        language: args.language,
        courseId: args.courseId,
        documentTypeLabel: args.documentType,
      },
      { useLlm: false },
    );
    writeJson(path.join(outDir, 'course-spec.json'), courseSpec);
    writeJson(path.join(outDir, 'course-input-report.json'), {
      inputMode: read.inputMode,
      documents: read.documents,
      warnings: read.warnings,
      totalChars: read.sourceText.length,
    });
    return {
      status: courseSpec.chapters?.length ? 'pass' : 'fail',
      evidence: {
        courseId: courseSpec.courseId,
        courseName: courseSpec.courseName,
        subjectArea: courseSpec.subjectArea,
        chapters: courseSpec.chapters?.length || 0,
        topics: courseSpec.topics?.length || 0,
        missingInformation: courseSpec.missingInformation?.length || 0,
      },
      details: { artifact: path.join(outDir, 'course-spec.json') },
    };
  }));

  if (stages.at(-1).status === 'fail') {
    return finishFlow({ outDir, stages, worldMode, courseSpec, lesson, packageValidation, bundlePath, shell, shellBinding, args });
  }

  // ② 学习设计
  stages.push(await timed('02-learning-design', '学习设计', async () => {
    built = buildDesignFromCourseSpec(courseSpec, { sourceText: read.sourceText });
    writeJson(path.join(outDir, 'learning-plan.json'), built.plan);
    writeJson(path.join(outDir, 'learning-design.json'), built.design);
    if (!built.validation.designPlanOk) {
      throw new Error(`LearningDesign 校验失败：${(built.validation.validationErrors || []).slice(0, 3).join('；')}`);
    }
    return {
      status: 'pass',
      evidence: {
        objectives: built.design.learningObjectives?.length || 0,
        knowledgePoints: built.design.knowledgeStructure?.length || 0,
        misconceptions: built.design.misconceptions?.length || 0,
        assessments: built.design.assessmentDesign?.length || 0,
      },
      details: { artifact: path.join(outDir, 'learning-design.json') },
    };
  }));

  if (stages.at(-1).status === 'fail') {
    return finishFlow({ outDir, stages, worldMode, courseSpec, lesson, packageValidation, bundlePath, shell, shellBinding, args });
  }

  // ③ 游戏设计
  stages.push(await timed('03-game-design', '游戏设计', async () => {
    gameDesign = buildGameDesign(courseSpec, built.design);
    writeJson(path.join(outDir, 'game-design.json'), gameDesign.design);
    const missingTask = (gameDesign.design.gameTasks || []).filter((task) => !task.objectiveId);
    if (missingTask.length) throw new Error(`有 ${missingTask.length} 个任务没有目标`);
    return {
      status: gameDesign.validation?.ok === false ? 'warn' : 'pass',
      evidence: {
        levels: gameDesign.design.levels?.length || 0,
        tasks: gameDesign.design.gameTasks?.length || 0,
        activities: gameDesign.design.activities?.length || 0,
        validation: gameDesign.validation?.ok !== false,
      },
      warnings: gameDesign.validation?.ok === false ? (gameDesign.validation.errors || []).slice(0, 5) : [],
      details: { artifact: path.join(outDir, 'game-design.json') },
    };
  }));

  // ④ 世界与场景
  stages.push(await timed('04-world-scene', '世界与场景', async () => {
    if (worldMode === 'shell') {
      shell = loadShell();
      worldSpec = loadShellWorldSpec();
      shellBinding = resolveShellBinding(shell, courseSpec.subjectArea);
      writeJson(path.join(outDir, 'shell-binding.json'), {
        shellId: shell.shellId,
        worldId: shell.worldId,
        anchorId: shellBinding.anchor.anchorId,
        facilityId: shellBinding.facility.facilityId,
        interactableId: shellBinding.interactableId,
        stationName: shellBinding.stationName,
        contentSlot: shellBinding.contentSlot,
        geometryFrozen: true,
      });
      return {
        status: 'pass',
        evidence: {
          mode: 'shell',
          shellId: shell.shellId,
          worldId: shell.worldId,
          islands: shell.islands?.length || 0,
          facilities: shell.facilities?.length || 0,
          anchors: shell.npcAnchors?.length || 0,
          selectedAnchor: shellBinding.anchor.anchorId,
          selectedFacility: shellBinding.facility.facilityId,
        },
        details: { artifact: path.join(outDir, 'shell-binding.json') },
      };
    }

    const composed = await composeWorld(
      {
        courseSpec,
        learningDesign: built.design,
        outDir,
        templateId: args.template,
        chapterId: args.chapterId,
        playableLesson: null,
        expandCoverage: 'auto',
      },
      {},
    );
    worldSpec = composed.worldSpec;
    bundlePath = composed.bundlePath;
    return {
      status: composed.bundlePath ? 'pass' : 'fail',
      evidence: {
        mode: 'template',
        templateId: composed.templateSelection?.selected || null,
        worldId: worldSpec?.worldId || null,
        regions: worldSpec?.regions?.length || 0,
        buildings: worldSpec?.buildings?.length || 0,
        npcs: worldSpec?.npcs?.length || 0,
        geometryInvariant: composed.report?.geometry?.geometryInvariant !== false,
      },
      details: {
        templateSelection: path.join(outDir, 'template-selection.json'),
        worldSpec: path.join(outDir, 'world-spec.json'),
        bundle: bundlePath,
      },
    };
  }));

  if (stages.at(-1).status === 'fail') {
    return finishFlow({ outDir, stages, worldMode, courseSpec, lesson, packageValidation, bundlePath, shell, shellBinding, args });
  }

  // ⑤ 资产匹配
  stages.push(await timed('05-asset-match', '资产匹配', async () => {
    if (worldMode === 'shell') {
      const audit = auditBundleAssets(SHELL_BUNDLE_PATH);
      writeJson(path.join(outDir, 'asset-audit.json'), audit);
      return {
        status: audit.ok ? 'pass' : 'warn',
        evidence: {
          totalRefs: audit.totalRefs,
          uniqueAssetIds: audit.uniqueAssetIds,
          resolvedRate: audit.summary?.resolvedRate,
          missing: audit.summary?.missingCount,
          categories: audit.summary?.categoryCount,
        },
        warnings: (audit.missing || []).slice(0, 5).map((item) => `${item.assetId}: ${item.reason}`),
        details: { artifact: path.join(outDir, 'asset-audit.json') },
      };
    }
    const audit = auditBundleAssets(bundlePath);
    writeJson(path.join(outDir, 'asset-audit.json'), audit);
    return {
      status: audit.ok ? 'pass' : 'warn',
      evidence: {
        totalRefs: audit.totalRefs,
        uniqueAssetIds: audit.uniqueAssetIds,
        resolvedRate: audit.summary?.resolvedRate,
        missing: audit.summary?.missingCount,
        categories: audit.summary?.categoryCount,
      },
      warnings: (audit.missing || []).slice(0, 5).map((item) => `${item.assetId}: ${item.reason}`),
      details: { artifact: path.join(outDir, 'asset-audit.json') },
    };
  }));

  // ⑥ 编译与校验
  stages.push(await timed('06-compile-validate', '编译与校验', async () => {
    if (worldMode === 'shell') {
      const res = runNode(VALIDATOR, ['--bundle', SHELL_BUNDLE_PATH, '--json'], 120000);
      const report = parseJsonOutput(res) || { ok: false, errors: [{ code: 'VALIDATOR', path: '$', message: res.stderr || '校验器无输出' }], warnings: [] };
      const summary = summarizeValidation(report);
      writeJson(path.join(outDir, 'schema-report.json'), report);
      return {
        status: summary.ok ? 'pass' : 'fail',
        evidence: {
          mode: 'shell',
          bundle: SHELL_BUNDLE_PATH,
          schemaOk: summary.ok,
          errors: summary.errors,
          warnings: summary.warnings,
          quality: worldSpec?.quality?.grade || worldSpec?.quality?.status || null,
        },
        details: { sample: summary.sample, artifact: path.join(outDir, 'schema-report.json') },
      };
    }
    const composeReport = readJson(path.join(outDir, 'compose-report.json'));
    const res = bundlePath ? runNode(VALIDATOR, ['--bundle', bundlePath, '--json'], 120000) : null;
    const report = res ? parseJsonOutput(res) : null;
    const summary = summarizeValidation(report || { ok: composeReport.validation?.ok, errors: [], warnings: [] });
    if (report) writeJson(path.join(outDir, 'schema-report.json'), report);
    return {
      status: summary.ok ? 'pass' : 'fail',
      evidence: {
        mode: 'template',
        schemaOk: summary.ok,
        errors: summary.errors,
        warnings: summary.warnings,
        quality: composeReport.validation?.ok ? 'programmatic-ok' : 'programmatic-fail',
      },
      details: { sample: summary.sample, artifact: path.join(outDir, 'schema-report.json') },
    };
  }));

  // ⑦ 课包编排
  stages.push(await timed('07-course-package', '课包编排', async () => {
    const packageResult = buildCoursePackage({
      courseSpec,
      learningDesign: built.design,
      gameDesign: gameDesign?.design || null,
      worldMode,
      worldSpec,
      shellBinding,
    });
    lesson = packageResult.lesson;
    packageValidation = validateCoursePackage(lesson, {
      courseSpec,
      learningDesign: built.design,
      shell: worldMode === 'shell' ? shell : null,
    });
    writeJson(path.join(outDir, 'lesson.json'), lesson);
    writeJson(path.join(outDir, 'course-package-report.json'), packageValidation);

    // 模板模式：把七段课包嵌回 worldSpec 并重编译，确保 runtime 真正读到 7 段，而不是只落一份旁路 lesson.json。
    if (worldMode === 'template' && bundlePath) {
      const specPath = path.join(outDir, 'world-spec.json');
      const manifestPath = path.join(outDir, 'asset-manifest.json');
      worldSpec.extensions = worldSpec.extensions || {};
      worldSpec.extensions.teaching = { lessons: [lesson] };
      writeJson(specPath, worldSpec);
      const compile = runNode(
        path.join(ROOT, 'architecture', 'world-generation', 'tools', 'compile-bundle.mjs'),
        ['--spec', specPath, '--manifest', manifestPath, '--out', outDir, '--mode', 'generic',
          '--course-id', courseSpec.courseId, '--chapter-id', worldSpec.chapters?.[0]?.chapterId || 'chap.template.base',
          '--entry-spawn', 'spawn.player.start'],
        120000,
      );
      if (!compile.ok) throw new Error('课包重编译失败：' + (compile.stderr || compile.stdout));
      const revalidation = parseJsonOutput(runNode(VALIDATOR, ['--bundle', bundlePath, '--json'], 120000));
      writeJson(path.join(outDir, 'schema-report.json'), revalidation);
      if (!revalidation?.ok) throw new Error('课包重编译后 schema 校验失败，详见 schema-report.json');
    }

    let publish = null;
    if (worldMode === 'shell' && args.publish) {
      const lessonsDir = path.join(ROOT, 'godot-client', 'data', 'lessons');
      fs.mkdirSync(lessonsDir, { recursive: true });
      const publishedPath = path.join(lessonsDir, `${lesson.lessonId}.json`);
      writeJson(publishedPath, lesson);
      const binding = buildShellCourseBinding({ lesson, binding: shellBinding, shell });
      binding.courseId = courseSpec.courseId;
      const bindingPath = path.join(outDir, 'shell-course-binding.json');
      writeJson(bindingPath, binding);
      const bindingCheck = validateShellBinding({ lesson, binding: shellBinding, shell });
      const external = runNode(SHELL_VALIDATOR, [bindingPath], 60000);
      publish = {
        lesson: publishedPath,
        binding: bindingPath,
        internalOk: bindingCheck.ok,
        internalIssues: bindingCheck.issues,
        externalOk: external.ok,
        externalOutput: `${external.stdout}${external.stderr}`.trim(),
      };
      writeJson(path.join(outDir, 'publish-report.json'), publish);
      if (!bindingCheck.ok || !external.ok) {
        throw new Error(`课程发布/绑定校验失败：${bindingCheck.issues.join('；') || external.stderr}`);
      }
    }

    return {
      status: packageValidation.ok ? 'pass' : 'fail',
      evidence: {
        lessonId: lesson.lessonId,
        worldId: lesson.worldId,
        steps: packageValidation.counts.steps,
        activities: packageValidation.counts.activities,
        objectives: packageValidation.counts.objectives,
        formulas: packageValidation.counts.formulas,
        publish: publish ? { lesson: publish.lesson, binding: publish.binding, externalOk: publish.externalOk } : 'not-published',
      },
      warnings: packageValidation.warnings,
      details: {
        issues: packageValidation.issues,
        artifact: path.join(outDir, 'lesson.json'),
      },
    };
  }));

  // ⑧ 运行时检查
  stages.push(await timed('08-runtime-check', '运行时检查', async () => {
    if (!lesson) throw new Error('没有课包，无法进行运行时检查');
    const check = checkRuntimeContract(lesson);
    writeJson(path.join(outDir, 'runtime-check.json'), check);
    return {
      status: check.ok ? 'pass' : 'fail',
      evidence: {
        steps: lesson.steps.length,
        activities: lesson.activities.length,
        npcId: lesson.npcId,
        station: lesson.stationBinding?.stationName || null,
        validators: lesson.activities.map((activity) => activity.interaction?.validator),
      },
      details: { issues: check.issues, artifact: path.join(outDir, 'runtime-check.json') },
    };
  }));

  // ⑨ 评价与存档
  stages.push(await timed('09-evaluation-save', '评价与存档', async () => {
    if (!lesson) throw new Error('没有课包，无法进行评价检查');
    const check = checkEvaluationAndSave(lesson);
    writeJson(path.join(outDir, 'evaluation-check.json'), check);
    return {
      status: check.ok ? 'pass' : 'fail',
      evidence: {
        rubricDims: lesson.activities.map((activity) => activity.evidence?.rubric?.length || 0),
        questObjectives: lesson.quests?.[0]?.objectives?.length || 0,
        persistence: check.persistence,
      },
      details: { issues: check.issues, artifact: path.join(outDir, 'evaluation-check.json') },
    };
  }));

  return finishFlow({ outDir, stages, worldMode, courseSpec, lesson, packageValidation, bundlePath, shell, shellBinding, args });
}

function finishFlow({ outDir, stages, worldMode, courseSpec, lesson, packageValidation, bundlePath, shell, shellBinding, args }) {
  // ⑩ 验收与交付
  const hardFailures = stages.filter((stage) => stage.status === 'fail');
  const warnings = stages.filter((stage) => stage.status === 'warn');
  const browser = args.browser
    ? { status: 'requested-but-not-run-here', note: '请在 8777/8787 服务启动后运行 browser-acceptance.mjs' }
    : { status: 'not-run', note: '本次未启动真实浏览器；不伪造键鼠 E2E 结果' };

  const acceptanceStage = {
    id: '10-acceptance-delivery',
    name: '验收与交付',
    status: hardFailures.length ? 'fail' : 'partial',
    ms: 0,
    evidence: {
      schema: stages.find((stage) => stage.id === '06-compile-validate')?.status || 'blocked',
      coursePackage: packageValidation?.ok ? 'pass' : 'fail',
      runtimeContract: stages.find((stage) => stage.id === '08-runtime-check')?.status || 'blocked',
      evaluation: stages.find((stage) => stage.id === '09-evaluation-save')?.status || 'blocked',
      browserE2E: browser.status,
      tokenLedger: 'deterministic-no-llm',
      note: '真实浏览器未跑时记 partial，不写 PASS',
    },
  };
  const allStages = [...stages, acceptanceStage];

  const acceptance = {
    schemaVersion: 'ten-step-acceptance/1.0',
    generatedAt: new Date().toISOString(),
    worldMode,
    courseId: courseSpec?.courseId || null,
    lessonId: lesson?.lessonId || null,
    bundle: bundlePath || (worldMode === 'shell' ? SHELL_BUNDLE_PATH : null),
    shellId: shell?.shellId || null,
    binding: shellBinding
      ? {
        anchorId: shellBinding.anchor.anchorId,
        facilityId: shellBinding.facility.facilityId,
        interactableId: shellBinding.interactableId,
      }
      : null,
    stages: allStages.map((stage) => ({
      id: stage.id,
      name: stage.name,
      status: stage.status,
      ms: stage.ms,
      evidence: stage.evidence || null,
      error: stage.error || null,
      warnings: stage.warnings || null,
    })),
    checks: {
      schema: stages.find((stage) => stage.id === '06-compile-validate')?.status || 'blocked',
      coursePackage: packageValidation?.ok ? 'pass' : 'fail',
      runtimeContract: stages.find((stage) => stage.id === '08-runtime-check')?.status || 'blocked',
      evaluation: stages.find((stage) => stage.id === '09-evaluation-save')?.status || 'blocked',
      browserE2E: browser.status,
      tokenLedger: 'deterministic-no-llm',
    },
    browser,
    token: {
      mode: 'deterministic',
      llmUsed: false,
      note: '本流程不调用模型；token 记 deterministic，不记 0，也不伪造账本。',
    },
    verdict: hardFailures.length ? 'fail' : 'partial',
  };

  const flowReport = {
    schemaVersion: 'ten-step-flow/1.0',
    generatedAt: new Date().toISOString(),
    worldMode,
    outDir,
    course: courseSpec
      ? { courseId: courseSpec.courseId, courseName: courseSpec.courseName, subjectArea: courseSpec.subjectArea }
      : null,
    stages: allStages,
    artifactPaths: {
      courseSpec: path.join(outDir, 'course-spec.json'),
      learningDesign: path.join(outDir, 'learning-design.json'),
      gameDesign: path.join(outDir, 'game-design.json'),
      worldSpec: path.join(outDir, 'world-spec.json'),
      bundle: bundlePath,
      lesson: lesson ? path.join(outDir, 'lesson.json') : null,
      acceptance: path.join(outDir, 'acceptance-report.json'),
    },
    acceptanceVerdict: acceptance.verdict,
  };

  writeJson(path.join(outDir, 'acceptance-report.json'), acceptance);
  writeJson(path.join(outDir, 'flow-report.json'), flowReport);

  return {
    ok: hardFailures.length === 0,
    verdict: acceptance.verdict,
    worldMode,
    outDir,
    courseId: courseSpec?.courseId || null,
    lessonId: lesson?.lessonId || null,
    stages: allStages.map((stage) => ({ id: stage.id, name: stage.name, status: stage.status, ms: stage.ms, error: stage.error || null })),
    counts: packageValidation?.counts || null,
    artifacts: flowReport.artifactPaths,
    acceptance,
  };
}
