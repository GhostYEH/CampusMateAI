import fs from 'node:fs';
import path from 'node:path';
import { validateSceneDesign, describeSceneDesign } from '../lib/scene-design.js';

const root = path.resolve(import.meta.dirname, '..');
const subjects = [
  { key: 'matrix', dir: 'matrix-row-ops' },
  { key: 'physics', dir: 'newton-laws' },
  { key: 'chemistry', dir: 'chemical-reaction' },
  { key: 'history', dir: 'history-causality' },
  { key: 'programming', dir: 'programming-btree' },
  { key: 'language', dir: 'english-grammar' },
];
const unique = (list) => [...new Set(list.filter(Boolean))];
for (const subject of subjects) {
  const designPath = path.join(root, 'data/scene-design-tests', subject.dir, 'design.json');
  const design = JSON.parse(fs.readFileSync(designPath, 'utf8'));
  const learningDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/learning-design-tests', subject.dir, 'design.json'), 'utf8'));
  const gameDesign = JSON.parse(fs.readFileSync(path.join(root, 'data/game-design-tests', subject.dir, 'design.json'), 'utf8'));
  for (const binding of design.taskBindings) {
    const task = (gameDesign.gameTasks || []).find((item) => item.taskId === binding.taskId);
    if (!task) continue;
    const contract = task.interaction || {};
    binding.inputSchema = contract.inputSchema || { type: 'object', additionalProperties: true };
    binding.action = contract.action || task.requiredActions?.[0] || 'interact';
    binding.actions = unique([...(contract.actions || []), ...(task.requiredActions || []), contract.action || task.taskType]);
    binding.submitAction = contract.submitAction || 'submit';
    binding.validationRef = contract.validationRef || task.validationRule?.validatorId || '';
    binding.stateTransition = contract.stateTransition || { initial: 'ready', onSuccess: 'completed', onFailure: 'retry' };
    binding.feedbackRef = contract.feedbackRef || `feedback.${task.taskId}`;
    binding.evidenceFields = unique([...(contract.evidenceFields || []), ...(task.validationRule?.evidenceFields || [])]);
  }
  const validation = validateSceneDesign(design, { design: learningDesign, gameDesign });
  fs.writeFileSync(designPath, `${JSON.stringify(design, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'data/scene-design-tests', subject.dir, 'validation.json'), `${JSON.stringify(validation, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'data/scene-design-tests', subject.dir, 'summary.json'), `${JSON.stringify(describeSceneDesign(design), null, 2)}\n`);
  if (validation.status === 'fail') throw new Error(`${subject.key} failed: ${validation.errors.map((error) => error.code).join(',')}`);
  console.log(`${subject.key}: ${validation.status}, bindings=${design.taskBindings.length}`);
}
