import fs from 'node:fs';
import path from 'node:path';
import { compileClassroom } from '../lib/classroom-pipeline.js';

const root = path.resolve(import.meta.dirname, '..');
const subjects = [
  { key: 'matrix', dir: 'matrix-row-ops', expectNative: true },
  { key: 'physics', dir: 'newton-laws', expectNative: false },
  { key: 'chemistry', dir: 'chemical-reaction', expectNative: false },
  { key: 'history', dir: 'history-causality', expectNative: false },
  { key: 'programming', dir: 'programming-btree', expectNative: false },
  { key: 'language', dir: 'english-grammar', expectNative: false },
];
const specsRoot = path.join(root, 'public/game/specs');
const report = [];
const pipelineRoot = path.join(root, 'data/classroom-pipeline');
fs.mkdirSync(pipelineRoot, { recursive: true });

for (const subject of subjects) {
  const dir = path.join(root, 'data/scene-design-tests', subject.dir);
  const learningDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/learning-design-tests', subject.dir, 'design.json'), 'utf8'));
  const gameDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/game-design-tests', subject.dir, 'design.json'), 'utf8'));
  const sceneDesign = JSON.parse(fs.readFileSync(path.join(dir, 'design.json'), 'utf8'));
  const output = compileClassroom({
    learningDesign,
    gameDesign,
    sceneDesign,
    write: subject.expectNative ? {
      directory: specsRoot,
      filename: 'classroom-matrix.json',
    } : null,
  });
  const runtimeSpecPath = path.join(specsRoot, `classroom-${subject.key}.json`);
  if (!subject.expectNative) {
    fs.writeFileSync(runtimeSpecPath, `${JSON.stringify(output.gameSpec, null, 2)}\n`);
  }
  const record = {
    subject: subject.key,
    courseVersion: output.courseVersion,
    references: output.references,
    activitySummary: output.activitySummary,
    activityValidation: output.activityValidation.map((item) => ({
      activityId: item.activityId,
      ok: item.ok,
      errorCount: item.errors?.length || 0,
    })),
    classroom: {
      activityType: output.classroom.activityType,
      levelCount: output.classroom.levels.length,
      degradation: output.classroom.degradation || null,
    },
    runtime: output.runtime,
    specPath: subject.expectNative ? '/game/specs/classroom-matrix.json' : `/game/specs/classroom-${subject.key}.json`,
  };
  report.push(record);
  fs.writeFileSync(path.join(pipelineRoot, `${subject.key}.json`), `${JSON.stringify(output, null, 2)}\n`);
  console.log(`${subject.key}: ${output.courseVersion} · ${output.runtime.mode} · activities ${output.activitySummary.valid}/${output.activitySummary.total}`);
}

fs.writeFileSync(path.join(root, 'data/classroom-pipeline-report.json'), `${JSON.stringify({
  generatedAt: new Date().toISOString(),
  total: report.length,
  native: report.filter((item) => item.runtime.mode === 'native-activity').length,
  fallback: report.filter((item) => item.runtime.mode === 'route-fallback').length,
  subjects: report,
}, null, 2)}\n`);
console.log(`report: data/classroom-pipeline-report.json (${report.length} subjects)`);
