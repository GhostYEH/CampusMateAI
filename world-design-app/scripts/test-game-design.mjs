import fs from 'node:fs';
import path from 'node:path';
import { generateGameDesign } from '../lib/game-design.js';

const root = path.resolve(import.meta.dirname, '..');
const subjects = [
  { key: 'matrix', label: '矩阵', dir: 'matrix-row-ops' },
  { key: 'physics', label: '物理', dir: 'newton-laws' },
  { key: 'chemistry', label: '化学', dir: 'chemical-reaction' },
  { key: 'history', label: '历史', dir: 'history-causality' },
  { key: 'programming', label: '编程', dir: 'programming-btree' },
  { key: 'language', label: '语言', dir: 'english-grammar' },
];

const outputRoot = path.join(root, 'data/game-design-tests');
fs.mkdirSync(outputRoot, { recursive: true });
const rows = [];
const failures = [];

for (const subject of subjects) {
  const designPath = path.join(root, 'data/learning-design-tests', subject.dir, 'design.json');
  const design = JSON.parse(fs.readFileSync(designPath, 'utf8'));
  const outDir = path.join(outputRoot, subject.dir);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'input-design.json'), `${JSON.stringify(design, null, 2)}\n`);
  const startedAt = Date.now();
  try {
    const result = await generateGameDesign({ design }, {
      maxAttempts: 2,
      maxTokens: 32000,
      timeoutMs: 300000,
    });
    const quality = result.quality;
    fs.writeFileSync(path.join(outDir, 'design.json'), `${JSON.stringify(result.design, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'audit.json'), `${JSON.stringify(quality, null, 2)}\n`);
    fs.writeFileSync(path.join(outDir, 'result.json'), `${JSON.stringify({
      summary: {
        designId: result.design.gameDesignId,
        gameTitle: result.design.gameSetting.gameTitle,
        subject: result.design.basicInformation.subject,
        topic: result.design.basicInformation.topic,
        quality: quality.status,
        generationMode: result.design.provenance.generationMode,
        tasks: result.design.gameTasks.length,
        levels: result.design.levels.length,
        objects: result.design.gameObjects.length,
        rewards: result.design.rewards.length,
        modes: quality.stats.modes,
        taskTypes: quality.stats.taskTypes,
        playableTasks: quality.stats.playableTasks,
        plannedTasks: quality.stats.plannedTasks,
        unsupportedTasks: quality.stats.unsupportedTasks,
      },
      model: result.meta.model,
      usage: result.meta.usage,
      elapsedMs: Date.now() - startedAt,
    }, null, 2)}\n`);
    const taskTypes = [...new Set(result.design.gameTasks.map((task) => task.taskType))];
    const modes = [...new Set(result.design.gameTasks.map((task) => task.mode))];
    if (taskTypes.length < 2) {
      failures.push(`${subject.label}：只生成了一种机制 ${taskTypes.join(',')}`);
    }
    rows.push({
      key: subject.key,
      label: subject.label,
      designId: design.designId,
      gameDesignId: result.design.gameDesignId,
      gameTitle: result.design.gameSetting.gameTitle,
      quality: quality.status,
      generationMode: result.design.provenance.generationMode,
      errors: quality.errors,
      warnings: quality.warnings,
      levels: result.design.levels.length,
      tasks: result.design.gameTasks.length,
      objects: result.design.gameObjects.length,
      rewards: result.design.rewards.length,
      modes,
      taskTypes,
      playableTasks: quality.stats.playableTasks,
      plannedTasks: quality.stats.plannedTasks,
      unsupportedTasks: quality.stats.unsupportedTasks,
      elapsedMs: Date.now() - startedAt,
      taskDigest: result.design.gameTasks.map((task) => ({
        taskId: task.taskId,
        type: task.taskType,
        mode: task.mode,
        status: task.execution.status,
        description: task.description,
      })),
    });
    console.log(`[ok] ${subject.label} ${result.design.gameDesignId} ${quality.status} tasks=${result.design.gameTasks.length} types=${taskTypes.join(',')} modes=${modes.join(',')} ${Date.now() - startedAt}ms`);
  } catch (error) {
    failures.push(`${subject.label}：${error.code || 'error'} ${error.message}`);
    const detail = {
      subject: subject.label,
      designId: design.designId,
      error: { code: error.code || 'error', message: error.message, details: error.details || null },
      elapsedMs: Date.now() - startedAt,
    };
    fs.writeFileSync(path.join(outDir, 'error.json'), `${JSON.stringify(detail, null, 2)}\n`);
    console.error(`[fail] ${subject.label} ${error.code || 'error'} ${error.message}`);
  }
}

const signatures = new Set(rows.map((row) => row.taskTypes.join('>')));
if (rows.length >= 2 && signatures.size === 1) {
  failures.push('六个学科生成了完全相同的机制序列，疑似固定模板');
}
const report = {
  generatedAt: new Date().toISOString(),
  total: subjects.length,
  passed: rows.filter((row) => row.quality !== 'fail' && row.errors.length === 0).length,
  failed: subjects.length - rows.filter((row) => row.quality !== 'fail' && row.errors.length === 0).length,
  failures,
  rows,
};
fs.writeFileSync(path.join(root, 'data/game-design-test-report.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`\nsummary ${report.passed}/${report.total} passed, failures=${failures.length}`);
if (failures.length) {
  console.error(failures.join('\n'));
  process.exitCode = 1;
}
