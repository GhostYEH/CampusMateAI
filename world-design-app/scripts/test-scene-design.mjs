import fs from 'node:fs';
import path from 'node:path';
import { generateSceneDesign, compileSceneDesign, validateSceneDesign, describeSceneDesign } from '../lib/scene-design.js';

const root = path.resolve(import.meta.dirname, '..');
const subjects = [
  { key: 'matrix', label: '数学/矩阵', dir: 'matrix-row-ops' },
  { key: 'physics', label: '物理', dir: 'newton-laws' },
  { key: 'chemistry', label: '化学', dir: 'chemical-reaction' },
  { key: 'history', label: '历史', dir: 'history-causality' },
  { key: 'programming', label: '编程', dir: 'programming-btree' },
  { key: 'language', label: '语言', dir: 'english-grammar' },
];
const outputRoot = path.join(root, 'data/scene-design-tests');
fs.mkdirSync(outputRoot, { recursive: true });
const rows = [];
const failures = [];

for (const subject of subjects) {
  const learningDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/learning-design-tests', subject.dir, 'design.json'), 'utf8'));
  const gameDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/game-design-tests', subject.dir, 'design.json'), 'utf8'));
  const outDir = path.join(outputRoot, subject.dir);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'input.json'), `${JSON.stringify({
    learningDesignId: learningDesign.designId,
    gameDesignId: gameDesign.gameDesignId,
    subject: learningDesign.basicInformation?.subject || subject.label,
    topic: learningDesign.basicInformation?.topic || '',
  }, null, 2)}\n`);
  const startedAt = Date.now();
  try {
    const result = await generateSceneDesign({ learningDesign, gameDesign }, {
      maxAttempts: 2,
      maxTokens: 18000,
      timeoutMs: 300000,
    });
    const design = result.design;
    const quality = result.quality;
    const validation = validateSceneDesign(design, { design: learningDesign, gameDesign });
    const summary = describeSceneDesign(design);
    fs.writeFileSync(path.join(outDir, 'design.json'), `${JSON.stringify(design, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'audit.json'), `${JSON.stringify(quality, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'validation.json'), `${JSON.stringify(validation, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'result.json'), `${JSON.stringify({
      sceneDesignId: design.sceneDesignId,
      grammar: design.grammar,
      biome: design.biome,
      focal: design.focal.kind,
      focalTitle: design.focal.title,
      generationMode: design.provenance.generationMode,
      model: result.meta.model,
      usage: result.meta.usage,
      quality: quality.status,
      validation: validation.status,
      counts: summary.counts,
      blockout: design.blockout.assetAssembly,
      route: summary.route,
      elapsedMs: Date.now() - startedAt,
    }, null, 2)}\n`);
    const blocking = quality.errors.length + validation.errors.length;
    if (blocking) failures.push(`${subject.label}：存在阻断错误 ${blocking}`);
    if (design.provenance.generationMode !== 'llm') failures.push(`${subject.label}：未走真实 LLM 路径（${design.provenance.generationMode}）`);
    rows.push({
      key: subject.key,
      label: subject.label,
      sceneDesignId: design.sceneDesignId,
      learningDesignId: learningDesign.designId,
      gameDesignId: gameDesign.gameDesignId,
      grammar: design.grammar,
      biome: design.biome,
      focalKind: design.focal.kind,
      focalTitle: design.focal.title,
      generationMode: design.provenance.generationMode,
      quality: quality.status,
      validation: validation.status,
      errors: [...quality.errors, ...validation.errors],
      warnings: [...quality.warnings, ...validation.warnings],
      entities: design.entities.length,
      props: design.props.length,
      assets: design.assets.length,
      ambientEntities: design.ambientEntities.length,
      tasksBound: design.taskBindings.length,
      blockout: design.blockout.assetAssembly,
      blockoutChecks: design.blockout.checks.length,
      elapsedMs: Date.now() - startedAt,
    });
    console.log(`[ok] ${subject.label} ${design.sceneDesignId} ${quality.status}/${validation.status} ${design.grammar}/${design.biome}/${design.focal.kind} ${design.provenance.generationMode} ${Date.now() - startedAt}ms`);
  } catch (error) {
    const fallback = compileSceneDesign({ learningDesign, gameDesign });
    const quality = validateSceneDesign(fallback, { design: learningDesign, gameDesign });
    fs.writeFileSync(path.join(outDir, 'design.json'), `${JSON.stringify(fallback, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'error.json'), `${JSON.stringify({ code: error.code || 'error', message: error.message, details: error.details || null }, null, 2)}\n`);
    failures.push(`${subject.label}：${error.code || 'error'} ${error.message}`);
    rows.push({
      key: subject.key,
      label: subject.label,
      sceneDesignId: fallback.sceneDesignId,
      grammar: fallback.grammar,
      biome: fallback.biome,
      focalKind: fallback.focal.kind,
      generationMode: 'fallback-after-error',
      quality: quality.status,
      validation: quality.status,
      errors: quality.errors,
      warnings: quality.warnings,
      entities: fallback.entities.length,
      props: fallback.props.length,
      assets: fallback.assets.length,
      elapsedMs: Date.now() - startedAt,
    });
    console.error(`[fail] ${subject.label} ${error.code || 'error'} ${error.message}`);
  }
}

const signatures = new Set(rows.map((row) => `${row.grammar}|${row.biome}|${row.focalKind}`));
if (rows.length >= 2 && signatures.size === 1) failures.push('六个学科生成了相同的 Grammar/Biome/Focal 组合，疑似固定模板');
const report = {
  generatedAt: new Date().toISOString(),
  total: subjects.length,
  passed: rows.filter((row) => row.errors.length === 0 && row.generationMode === 'llm').length,
  failed: subjects.length - rows.filter((row) => row.errors.length === 0 && row.generationMode === 'llm').length,
  uniqueSceneSignatures: signatures.size,
  failures,
  rows,
};
fs.writeFileSync(path.join(root, 'data/scene-design-test-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nsummary ${report.passed}/${report.total} real LLM pass, signatures=${signatures.size}, failures=${failures.length}`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
