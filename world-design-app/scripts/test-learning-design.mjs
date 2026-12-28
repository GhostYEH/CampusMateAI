import fs from 'node:fs';
import path from 'node:path';
import { generateLearningDesign } from '../lib/learning-design.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT_DIR = path.join(ROOT, 'data', 'learning-design-tests');
const REPORT_JSON = path.join(ROOT, 'data', 'learning-design-test-report.json');
const REPORT_MD = path.resolve(ROOT, '..', 'LearningDesign-测试报告.md');
fs.mkdirSync(OUT_DIR, { recursive: true });

const args = new Map(process.argv.slice(2).map((item) => {
  const [key, value = 'true'] = item.replace(/^--/, '').split('=');
  return [key, value];
}));
const only = args.get('only') ? new Set(args.get('only').split(',').map((item) => item.trim())) : null;
const force = args.get('force') === 'true';

const CHEMISTRY_SOURCE = `化学反应速率通常用单位时间内反应物浓度的减少或生成物浓度的增加来表示。浓度、温度、压强、催化剂和反应物的接触面积都会影响反应速率。升高温度使分子平均动能增大，活化分子比例提高，因此反应速率加快。催化剂降低反应的活化能，但不改变反应的焓变和平衡常数。对于可逆反应，当正反应速率与逆反应速率相等时，体系达到化学平衡，各物质浓度保持不变。平衡常数只随温度变化，与浓度和压强无关。`;

const CASES = [
  {
    id: 'matrix-row-ops',
    label: '矩阵初等行变换',
    topic: '矩阵的初等行变换',
    audience: 'undergraduate',
    duration: 60,
    expectedArea: 'mathematics',
    expectedFamily: 'mathematics',
    markers: { formulasMin: 1, causeEffectMin: 0 },
  },
  {
    id: 'newton-laws',
    label: '牛顿运动定律',
    topic: '牛顿运动定律',
    audience: 'k12-senior',
    duration: 60,
    expectedArea: 'natural-science',
    expectedFamily: 'physics',
    markers: { formulasMin: 1 },
  },
  {
    id: 'chemical-reaction',
    label: '化学反应原理',
    topic: '化学反应原理：反应速率与化学平衡',
    audience: 'k12-senior',
    duration: 60,
    expectedArea: 'natural-science',
    expectedFamily: 'chemistry',
    sourceText: CHEMISTRY_SOURCE,
    markers: { formulasMin: 1, sourceCoverageMin: 0.6 },
  },
  {
    id: 'history-causality',
    label: '历史事件因果关系',
    topic: '工业革命为什么首先发生在英国',
    audience: 'k12-junior',
    duration: 60,
    expectedArea: 'humanities-history',
    expectedFamily: 'history',
    markers: { formulasMax: 0, causeEffectMin: 1 },
  },
  {
    id: 'english-grammar',
    label: '英语语法',
    topic: '英语定语从句',
    audience: 'k12-junior',
    duration: 60,
    expectedArea: 'language-literature',
    expectedFamily: 'language',
    markers: { formulasMax: 0, rulesMin: 1 },
  },
];

function writeJson(file, payload) {
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
}

function assertCase(design, quality, item) {
  const assertions = [];
  const add = (name, pass, detail = '') => assertions.push({ name, pass: Boolean(pass), detail: String(detail) });

  add('contract', design.contract === 'learning-design' && design.designVersion === '1.0', design.contract);
  add('no quality errors', quality.errors.length === 0, quality.errors.map((entry) => entry.code).join(','));
  add('subject area', design.basicInformation.subjectArea === item.expectedArea,
    `${design.basicInformation.subjectArea} vs ${item.expectedArea}`);
  add('subject family', quality.stats.subjectFamily === item.expectedFamily,
    `${quality.stats.subjectFamily} vs ${item.expectedFamily}`);
  add('knowledge point count', quality.stats.knowledgePoints >= 4 && quality.stats.knowledgePoints <= 8, quality.stats.knowledgePoints);
  add('objective count', quality.stats.objectives >= 2, quality.stats.objectives);
  add('no duplicate knowledge points', quality.stats.duplicatePairs === 0, quality.stats.duplicatePairs);
  add('connected knowledge graph', quality.stats.graphComponents === 1, quality.stats.graphComponents);
  add('objectives verifiable', design.learningObjectives.every((goal) =>
    goal.description.length >= 20 && goal.expectedEvidence.length >= 12), '');
  add('cognitive levels present', new Set(design.learningObjectives.map((goal) => goal.cognitiveLevel)).size >= 2,
    design.learningObjectives.map((goal) => goal.cognitiveLevel).join(','));
  add('assessments one-to-one', design.assessmentDesign.length === design.learningObjectives.length
    && design.assessmentDesign.every((assessment) =>
      assessment.evaluationCriteria.length === 3
      && new Set(assessment.evaluationCriteria.map((entry) => entry.level)).size === 3), '');
  add('key concepts present', design.knowledgeStructure.every((point) => point.keyConcepts.length >= 2), '');
  add('examples present', design.knowledgeStructure.every((point) => point.examples.length >= 1), '');
  add('misconceptions specific', quality.checks.find((check) => check.id === 'misconceptions.quality')?.status === 'pass',
    quality.checks.find((check) => check.id === 'misconceptions.quality')?.detail || '');
  add('no subject contamination',
    !quality.errors.some((entry) => entry.code === 'subject-contamination')
    && !quality.warnings.some((entry) => entry.code === 'subject-contamination'), '');
  add('no formula subject mismatch',
    !quality.warnings.some((entry) => entry.code === 'formula-subject-mismatch'), '');

  if (item.markers?.formulasMin != null) {
    add(`formulas >= ${item.markers.formulasMin}`, quality.stats.formulas >= item.markers.formulasMin, quality.stats.formulas);
  }
  if (item.markers?.formulasMax != null) {
    add(`formulas <= ${item.markers.formulasMax}`, quality.stats.formulas <= item.markers.formulasMax, quality.stats.formulas);
  }
  if (item.markers?.rulesMin != null) {
    add(`rules >= ${item.markers.rulesMin}`, quality.stats.rules >= item.markers.rulesMin, quality.stats.rules);
  }
  if (item.markers?.causeEffectMin != null) {
    const count = design.teachingContent.connections.filter((connection) => connection.type === 'cause-effect').length;
    add(`cause-effect connections >= ${item.markers.causeEffectMin}`, count >= item.markers.causeEffectMin, count);
  }
  if (item.markers?.sourceCoverageMin != null) {
    add(`source coverage >= ${item.markers.sourceCoverageMin}`,
      quality.stats.sourceCoverage >= item.markers.sourceCoverageMin, quality.stats.sourceCoverage);
  }
  return assertions;
}

function markdown(results) {
  const lines = [];
  lines.push('# LearningDesign 测试报告');
  lines.push('');
  lines.push(`生成时间：${new Date().toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })}`);
  lines.push('');
  lines.push('测试对象：`world-design-app/lib/learning-design.js` 与 `POST /api/learning-design`。');
  lines.push('');
  const passed = results.filter((result) => result.pass).length;
  lines.push(`**结果：${passed}/${results.length} 通过；阻断错误 ${results.reduce((total, result) => total + (result.errors?.length || 0), 0)} 个。**`);
  lines.push('');
  lines.push('## 总览');
  lines.push('');
  lines.push('| 学科 | 主题 | 知识点 | 目标 | 误解 | 考核 | 先修缺口 | 公式 | 规则 | 连通分量 | 重复对 | 原文覆盖 | 质量状态 | 结果 |');
  lines.push('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |');
  for (const result of results) {
    if (result.error) {
      lines.push(`| ${result.label} | ${result.topic} | - | - | - | - | - | - | - | - | - | - | - | ❌ 生成失败 |`);
      continue;
    }
    const stats = result.stats || {};
    lines.push(`| ${result.label} | ${result.topic} | ${stats.knowledgePoints} | ${stats.objectives} | ${stats.misconceptions} | ${stats.assessments} | ${result.gaps ?? '-'} | ${stats.formulas} | ${stats.rules} | ${stats.graphComponents} | ${stats.duplicatePairs} | ${Math.round((stats.sourceCoverage || 0) * 100)}% | ${result.qualityStatus} | ${result.pass ? '✅' : '❌'} |`);
  }
  lines.push('');
  lines.push('## 逐项结果');
  for (const result of results) {
    lines.push('');
    lines.push(`### ${result.label}`);
    lines.push('');
    lines.push(`- 主题：${result.topic}`);
    lines.push(`- 输入学习者：${result.audience}，${result.duration} 分钟`);
    if (result.error) {
      lines.push(`- 生成失败：${result.error}`);
      continue;
    }
    lines.push(`- 学科识别：${result.subject} / ${result.subjectArea}（审计族：${result.subjectFamily}）`);
    lines.push(`- 设计 ID：${result.designId || '-'}；先修缺口：${result.gaps ?? 0}`);
    lines.push(`- 文件：\`${result.dir}/design.json\``);
    lines.push(`- 质量状态：${result.qualityStatus}；错误 ${result.errors.length}，警告 ${result.warnings.length}`);
    if (result.errors.length) {
      lines.push(`- 错误：${result.errors.map((entry) => `${entry.code} ${entry.message}`).join('；')}`);
    }
    if (result.warnings.length) {
      lines.push(`- 警告：${result.warnings.map((entry) => `${entry.code} ${entry.message}`).join('；')}`);
    }
    lines.push('');
    lines.push('| 断言 | 结果 | 说明 |');
    lines.push('| --- | --- | --- |');
    for (const assertion of result.assertions) {
      lines.push(`| ${assertion.name} | ${assertion.pass ? '✅' : '❌'} | ${String(assertion.detail).replace(/\|/g, '/').slice(0, 160)} |`);
    }
  }
  lines.push('');
  lines.push('## 关键检查说明');
  lines.push('');
  lines.push('- 学科污染：主题词与方法词分开统计。只有外部学科的**方法词**在 ≥40% 知识点中占主导，且强于本学科方法词 1.1 倍时判失败；市场、投资、成本等主题词借用（如经济史）只记为警告。');
  lines.push('- 知识点重复：标题二元组 Jaccard ≥0.82、包含度 ≥0.92 且长度相近，或解释 Jaccard ≥0.8 时判为重复。');
  lines.push('- 先修关系：知识点与目标两层都做有环检测，并要求知识点数组中先修排在使用者之前、图连通。');
  lines.push('- 学习目标：拒绝“了解/理解/掌握”等模糊开头，要求可观察动作和可提交证据；认知层级与动作明显不匹配时记警告。');
  lines.push('- 材料依据：提供材料时，sourceRefs 必须能在原文中逐字回查，覆盖率低于 50% 判失败；无材料时不接受任何伪造引用。');
  lines.push('- 评估：每个目标必须有且只有一个 `ab.goal.N`，三档评分标准齐全，考核知识点不得超出目标范围。');
  lines.push('');
  lines.push('## 已知限制');
  lines.push('');
  lines.push('- 公式正确性只做结构与学科适配检查，不能替代 CAS 或人工复核。');
  lines.push('- 历史史实、实验结论的语义真实性仍依赖模型与材料；本模块通过“不确定就写入 warnings / 不得编造引用”约束，但无法自动证明。');
  lines.push('- 跨学科污染检测基于方法词与主题词两组特征词；可能漏掉没有显式术语的污染，也可能把合理的方法借用标为警告。');
  lines.push('');
  return `${lines.join('\n')}\n`;
}

const results = [];
for (const item of CASES) {
  if (only && !only.has(item.id)) continue;
  const dir = path.join(OUT_DIR, item.id);
  const resultFile = path.join(dir, 'result.json');
  fs.mkdirSync(dir, { recursive: true });

  if (!force && fs.existsSync(resultFile)) {
    const previous = JSON.parse(fs.readFileSync(resultFile, 'utf8'));
    if (previous.pass) {
      console.log(`[skip] ${item.id} 已通过（--force 可重跑）`);
      results.push(previous);
      continue;
    }
  }

  const input = {
    course: item.topic,
    audience: item.audience,
    duration: item.duration,
    language: 'zh-CN',
    learningGoals: [],
    ...(item.sourceText ? { sourceText: item.sourceText } : {}),
  };
  writeJson(path.join(dir, 'input.json'), input);
  console.log(`[run] ${item.id} · ${item.topic}`);
  const started = Date.now();
  try {
    const result = await generateLearningDesign(input, {
      maxTokens: 64000,
      timeoutMs: 300000,
    });
    const elapsed = Date.now() - started;
    const assertions = assertCase(result.design, result.quality, item);
    const record = {
      id: item.id,
      label: item.label,
      topic: item.topic,
      audience: item.audience,
      duration: item.duration,
      dir: `data/learning-design-tests/${item.id}`,
      subject: result.design.basicInformation.subject,
      subjectArea: result.design.basicInformation.subjectArea,
      subjectFamily: result.quality.stats.subjectFamily,
      gaps: result.design.prerequisiteGaps?.length || 0,
      designId: result.design.designId,
      qualityStatus: result.quality.status,
      stats: result.quality.stats,
      errors: result.quality.errors,
      warnings: result.quality.warnings,
      checks: result.quality.checks,
      assertions,
      pass: assertions.every((assertion) => assertion.pass),
      elapsedMs: elapsed,
      model: result.meta.model,
      usage: result.meta.usage,
      attempts: result.meta.attempts,
    };
    writeJson(path.join(dir, 'plan.json'), { input: result.meta.input, plan: result.plan });
    writeJson(path.join(dir, 'design.json'), result.design);
    writeJson(path.join(dir, 'audit.json'), result.quality);
    writeJson(path.join(dir, 'result.json'), record);
    results.push(record);
    console.log(`[done] ${item.id} ${record.pass ? 'PASS' : 'FAIL'} · ${elapsed}ms · ${JSON.stringify(record.stats)}`);
    if (!record.pass) {
      console.log('  failed assertions:', assertions.filter((assertion) => !assertion.pass));
      console.log('  errors:', record.errors);
      console.log('  warnings:', record.warnings.slice(0, 8));
    }
  } catch (error) {
    const elapsed = Date.now() - started;
    const record = {
      id: item.id,
      label: item.label,
      topic: item.topic,
      audience: item.audience,
      duration: item.duration,
      dir: `data/learning-design-tests/${item.id}`,
      error: error.message,
      details: error.details ? JSON.stringify(error.details).slice(0, 2000) : '',
      pass: false,
      assertions: [],
      errors: [],
      warnings: [],
      elapsedMs: elapsed,
    };
    if (error.generated) {
      writeJson(path.join(dir, 'failure.json'), {
        error: error.message,
        details: error.details || null,
        generated: error.generated,
      });
    }
    writeJson(path.join(dir, 'result.json'), record);
    results.push(record);
    console.log(`[fail] ${item.id} · ${elapsed}ms · ${error.message}`);
    console.log('  ', record.details);
  }

  writeJson(REPORT_JSON, {
    ok: results.length === CASES.length && results.every((result) => result.pass),
    generatedAt: new Date().toISOString(),
    cases: results,
  });
  fs.writeFileSync(REPORT_MD, markdown(results), 'utf8');
}

writeJson(REPORT_JSON, {
  ok: results.length === CASES.length && results.every((result) => result.pass),
  generatedAt: new Date().toISOString(),
  cases: results,
});
fs.writeFileSync(REPORT_MD, markdown(results), 'utf8');

const failed = results.filter((result) => !result.pass);
console.log('');
console.log(`[summary] ${results.length - failed.length}/${results.length} passed`);
if (failed.length) {
  console.log('failed:', failed.map((result) => result.id).join(', '));
  process.exitCode = 1;
}
