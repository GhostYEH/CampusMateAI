import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  applyRowOperation,
  isReducedRowEchelon,
  matrixEquals,
  pivotColumns,
  rank,
  reducedRowEchelon,
  validateRowOperation,
} from '../lib/matrix-row-ops.js';
import { compileClassroom } from '../lib/classroom-pipeline.js';

const read = (path) => JSON.parse(fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'));

test('matrix engine survives the full RREF path and reports rank 2', () => {
  let matrix = [[1, 2, 3], [4, 5, 6], [7, 8, 9]];
  for (const operation of [
    { type: 'add', target: 2, source: 1, factor: -4 },
    { type: 'add', target: 3, source: 1, factor: -7 },
    { type: 'add', target: 3, source: 2, factor: -2 },
    { type: 'scale', target: 2, factor: -1 / 3 },
    { type: 'add', target: 1, source: 2, factor: -2 },
  ]) {
    assert.equal(validateRowOperation(matrix, operation).ok, true);
    matrix = applyRowOperation(matrix, operation);
  }
  assert.equal(matrixEquals(matrix, [[1, 0, -1], [0, 1, 2], [0, 0, 0]]), true);
  assert.equal(isReducedRowEchelon(matrix), true);
  assert.deepEqual(pivotColumns(matrix), [1, 2]);
  assert.equal(rank(matrix), 2);
});

test('matrix engine rejects scale by zero and same-row swap', () => {
  const matrix = [[1, 2], [3, 4]];
  assert.equal(validateRowOperation(matrix, { type: 'scale', target: 1, factor: 0 }).ok, false);
  assert.equal(validateRowOperation(matrix, { type: 'swap', target: 1, source: 1 }).ok, false);
  assert.equal(validateRowOperation(matrix, { type: 'add', target: 1, source: 1, factor: 2 }).ok, false);
});

test('matrix engine normalizes decimals back to exact integers', () => {
  const matrix = reducedRowEchelon([[2, 4], [1, 3]]);
  assert.equal(matrixEquals(matrix, [[1, 0], [0, 1]]), true);
});

test('classroom compiler keeps one course version and native matrix runtime', () => {
  const compiled = compileClassroom({
    learningDesign: read('data/learning-design-tests/matrix-row-ops/design.json'),
    gameDesign: read('data/game-design-tests/matrix-row-ops/design.json'),
    sceneDesign: read('data/scene-design-tests/matrix-row-ops/design.json'),
  });
  assert.equal(compiled.runtime.mode, 'native-activity');
  assert.equal(compiled.classroom.activityType, 'matrix-row-ops');
  assert.equal(compiled.activitySummary.invalid, 0);
  assert.equal(compiled.activitySummary.total, 6);
  assert.equal(compiled.classroom.levels.every((level) => level.validatorId), true);
  assert.equal(compiled.courseVersion, compiled.gameSpec.courseVersion);
});

test('classroom compiler refuses mixed course versions', () => {
  const learningDesign = read('data/learning-design-tests/matrix-row-ops/design.json');
  const gameDesign = read('data/game-design-tests/matrix-row-ops/design.json');
  const sceneDesign = read('data/scene-design-tests/matrix-row-ops/design.json');
  gameDesign.learningDesignRef.designId = 'ld-stale-version';
  assert.throws(() => compileClassroom({ learningDesign, gameDesign, sceneDesign }), /学习设计|LearningDesign|designId|版本/);
});
