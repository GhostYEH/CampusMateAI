import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  SCENE_DESIGN_CONTRACT, SCENE_DESIGN_VERSION, SCENE_FOCAL_KINDS, SCENE_CATEGORIES,
  compileSceneDesign, describeSceneDesign, validateSceneDesign,
} from '../lib/scene-design.js';
import { layoutNodes, CAMERA_FRAME, UI_SAFE_AREA } from '../lib/scene-layout.js';
import { normalizeSceneComposition } from '../lib/game-spec.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (relative) => JSON.parse(fs.readFileSync(path.join(root, relative), 'utf8'));
const pairs = {
  matrix: ['matrix-row-ops', 'matrix-row-ops'],
  physics: ['newton-laws', 'newton-laws'],
  chemistry: ['chemical-reaction', 'chemical-reaction'],
  history: ['history-causality', 'history-causality'],
  programming: ['programming-btree', 'programming-btree'],
  language: ['english-grammar', 'english-grammar'],
};

function compile(label) {
  const [ldName, gdName] = pairs[label];
  const learningDesign = read(`data/learning-design-tests/${ldName}/design.json`);
  const gameDesign = read(`data/game-design-tests/${gdName}/design.json`);
  return { learningDesign, gameDesign, spec: compileSceneDesign({ learningDesign, gameDesign }) };
}

test('exports the Scene Design contract and vocabulary', () => {
  assert.equal(SCENE_DESIGN_VERSION, '1.0');
  assert.equal(SCENE_DESIGN_CONTRACT, 'scene-design');
  assert.deepEqual(SCENE_FOCAL_KINDS, [
    'matrix-board', 'equation-board', 'table-board', 'diagram-board', 'artifact-model', 'apparatus',
  ]);
  assert.deepEqual(SCENE_CATEGORIES, ['educational', 'interactive', 'feedback', 'environment', 'decoration']);
});

test('matrix compile produces a real matrix focal and a playable scene', () => {
  const { spec } = compile('matrix');
  assert.equal(spec.contract, SCENE_DESIGN_CONTRACT);
  assert.equal(spec.grammar, 'workshop');
  assert.equal(spec.biome, 'industrial');
  assert.equal(spec.focal.kind, 'matrix-board');
  assert.equal(spec.focal.data.rank, spec.focal.data.pivotColumns.length);
  assert.ok(spec.focal.data.matrix.length >= 2);
  assert.equal(spec.quality.status, 'pass');
  assert.equal(spec.blockout.assetAssembly, 'allowed-after-blockout');
});

test('all six subjects produce different grammars, focal kinds and entity sets', () => {
  const results = Object.keys(pairs).map((label) => ({ label, ...compile(label) }));
  const signatures = results.map(({ spec }) => `${spec.grammar}|${spec.biome}|${spec.focal.kind}`);
  assert.equal(new Set(signatures).size >= 5, true);
  assert.equal(results.find((item) => item.label === 'matrix').spec.focal.kind, 'matrix-board');
  assert.equal(results.find((item) => item.label === 'history').spec.focal.kind, 'diagram-board');
  assert.equal(results.find((item) => item.label === 'programming').spec.focal.kind, 'diagram-board');
  assert.equal(results.find((item) => item.label === 'language').spec.focal.kind, 'table-board');
  assert.equal(results.find((item) => item.label === 'physics').spec.focal.kind, 'apparatus');
  assert.equal(results.find((item) => item.label === 'chemistry').spec.focal.kind, 'apparatus');
  for (const { spec } of results) {
    assert.ok(spec.entities.length >= 10, 'every scene keeps enough semantic entities');
    assert.ok(spec.assets.length >= 4, 'every scene resolves a semantically matched kit asset set');
  }
});

test('focal is bound to a real Learning Design and Game Design object', () => {
  const { spec } = compile('matrix');
  const focalEntity = spec.entities.find((entity) => entity.entityId === spec.focal.sceneEntityId);
  assert.ok(focalEntity);
  assert.equal(focalEntity.isFocal, true);
  assert.equal(focalEntity.conceptId, spec.focal.conceptId);
  assert.equal(focalEntity.objectiveId, spec.focal.objectiveId);
  assert.equal(focalEntity.gameObjectId, spec.focal.gameObjectId);
  assert.equal(focalEntity.interactionId, spec.focal.interactionId);
  assert.ok(spec.learningDesignRef.designId.startsWith('ld-'));
  assert.ok(spec.gameDesignRef.gameDesignId.startsWith('gd-'));
});

test('every Game Design object gets exactly one semantic Scene entity', () => {
  const { gameDesign, spec } = compile('history');
  const expected = new Set((gameDesign.gameObjects || []).map((object) => object.objectId));
  const contract = spec.entityContract || spec.entities;
  const actual = new Set(contract.map((entity) => entity.gameObjectId).filter(Boolean));
  assert.equal(actual.size, expected.size);
  assert.ok(spec.entities.length <= contract.length, 'visual composition must not exceed the full entity contract');
  for (const objectId of expected) assert.ok(actual.has(objectId), `missing ${objectId}`);
});

test('every task has machine-readable bindings and scene object references', () => {
  const { gameDesign, spec } = compile('programming');
  const taskIds = (gameDesign.gameTasks || []).map((task) => task.taskId);
  assert.equal(spec.taskBindings.length, taskIds.length);
  for (const binding of spec.taskBindings) {
    assert.ok(binding.taskId);
    assert.ok(binding.focalObjectId);
    assert.ok(Array.isArray(binding.sceneObjectIds) && binding.sceneObjectIds.length >= 1);
    assert.ok(['playable', 'planned', 'unsupported'].includes(binding.executionStatus));
  }
});

test('blockout keeps focal in frame and routes clear in all subjects', () => {
  for (const label of Object.keys(pairs)) {
    const { spec } = compile(label);
    assert.equal(spec.blockout.assetAssembly, 'allowed-after-blockout', `${label} blockout not allowed`);
    const failed = spec.blockout.checks.filter((check) => check.status !== 'pass');
    assert.deepEqual(failed, [], `${label}: ${JSON.stringify(failed)}`);
    assert.ok(spec.layout.cameraFrame.minX < spec.layout.focal.position[0]);
    assert.ok(spec.layout.cameraFrame.maxX > spec.layout.focal.position[0]);
    assert.ok(spec.layout.cameraFrame.minZ < spec.layout.focal.position[2]);
    assert.ok(spec.layout.cameraFrame.maxZ > spec.layout.focal.position[2]);
  }
});

test('scene entities are inside the visible frame and do not overlap', () => {
  const { spec } = compile('matrix');
  for (const entity of spec.entities) {
    assert.ok(entity.position[0] >= CAMERA_FRAME.minX && entity.position[0] <= CAMERA_FRAME.maxX);
    assert.ok(entity.position[2] >= CAMERA_FRAME.minZ && entity.position[2] <= CAMERA_FRAME.maxZ);
  }
  const boxes = spec.entities.filter((entity) => !entity.isFocal).map((entity) => ({
    id: entity.entityId,
    x: entity.position[0] - 0.45,
    z: entity.position[2] - 0.35,
    w: 0.9,
    d: 0.7,
  }));
  let overlaps = 0;
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i]; const b = boxes[j];
      if (Math.abs(a.x - b.x) < (a.w + b.w) / 2 && Math.abs(a.z - b.z) < (a.d + b.d) / 2) overlaps += 1;
    }
  }
  assert.equal(overlaps, 0);
});

test('assets are compatible with the selected grammar and never cross-mix kits', () => {
  for (const label of Object.keys(pairs)) {
    const { spec } = compile(label);
    for (const asset of spec.assets) {
      assert.ok(asset.compatibleGrammar.includes('*') || asset.compatibleGrammar.includes(spec.grammar), `${label} ${asset.assetId} incompatible with ${spec.grammar}`);
      if (asset.kit) assert.equal(asset.kit, `kit.${spec.grammar}`);
    }
  }
});

test('focal data carries real learning material, not only a story title', () => {
  const { spec } = compile('matrix');
  assert.ok(spec.focal.data.matrix.length >= 2);
  assert.ok(Array.isArray(spec.focal.data.pivotColumns));
  assert.ok(spec.focal.data.footer.includes('rank'));
  const { spec: history } = compile('history');
  assert.ok(history.focal.data.nodes.length >= 3);
  assert.ok(history.focal.data.edges.length >= 3);
  const { spec: language } = compile('language');
  assert.ok(language.focal.data.columns.length >= 3);
  assert.ok(language.focal.data.rows.length >= 2);
});

test('props are limited to teaching support and never become decoration spam', () => {
  for (const label of Object.keys(pairs)) {
    const { spec } = compile(label);
    assert.ok(spec.props.length <= 3, `${label} has too many props`);
    assert.equal(new Set(spec.props.map((prop) => prop.semanticRole)).size, spec.props.length);
    const allowed = new Set(['rule', 'current-task', 'error']);
    for (const prop of spec.props) assert.ok(allowed.has(prop.semanticRole), `${label}: ${prop.semanticRole}`);
  }
});

test('layout nodes use the grammar and keep the focal as a visual anchor', () => {
  const matrix = compile('matrix').spec;
  const history = compile('history').spec;
  assert.notDeepEqual(matrix.layout.nodes.map((node) => node.position), history.layout.nodes.map((node) => node.position));
  assert.equal(matrix.layout.focal.position[0], 0);
  assert.equal(matrix.layout.focal.position[2], -5.1);
  assert.ok(Math.abs(matrix.layout.projection.focalCenterRatio) <= 0.34);
  assert.deepEqual(Object.keys(UI_SAFE_AREA).sort(), ['bottom', 'left', 'right', 'top']);
});

test('schema validation accepts the compiled spec and rejects a broken focal binding', () => {
  const { learningDesign, gameDesign, spec } = compile('matrix');
  const valid = validateSceneDesign(spec, { design: learningDesign, gameDesign });
  assert.equal(valid.status, 'pass');
  const broken = structuredClone(spec);
  broken.focal.gameObjectId = 'obj.does-not-exist';
  const invalid = validateSceneDesign(broken, { design: learningDesign, gameDesign });
  assert.equal(invalid.status, 'fail');
  assert.ok(invalid.errors.some((error) => error.code === 'focal-game-object'));
});

test('describeSceneDesign returns a compact handoff summary', () => {
  const { spec } = compile('chemistry');
  const summary = describeSceneDesign(spec);
  assert.equal(summary.sceneDesignId, spec.sceneDesignId);
  assert.equal(summary.focal.kind, spec.focal.kind);
  assert.equal(summary.counts.entities, spec.entities.length);
  assert.ok(summary.grammar);
  assert.ok(summary.biome);
  assert.ok(summary.blockout);
});

test('layoutNodes is deterministic for a fixed grammar and count', () => {
  const a = layoutNodes(6, 'workshop');
  const b = layoutNodes(6, 'workshop');
  assert.deepEqual(a, b);
  assert.equal(a.length, 6);
  assert.ok(a.every((node) => node[0] >= CAMERA_FRAME.minX && node[0] <= CAMERA_FRAME.maxX));
});

test('Game-spec compiler carries the Scene Design composition and layout', () => {
  const { spec } = compile('matrix');
  const composition = normalizeSceneComposition({ sceneDesign: spec });
  assert.ok(composition);
  assert.equal(composition.focal.kind, 'matrix-board');
  assert.equal(composition.entities.length, spec.entities.length);
  assert.equal(composition.layout.focal.position[0], spec.layout.focal.position[0]);
  assert.equal(composition.props.length, spec.props.length);
  assert.equal(composition.ambientEntities?.length ?? 0, spec.ambientEntities.length);
});

test('task bindings expose the machine-readable interaction contract', () => {
  for (const key of ['matrix', 'physics', 'chemistry', 'history', 'programming', 'language']) {
    const { spec } = compile(key);
    for (const binding of spec.taskBindings) {
      assert.equal(typeof binding.interactionType, 'string');
      assert.ok(binding.inputSchema && binding.inputSchema.type === 'object');
      assert.ok(binding.actions.includes(binding.action));
      assert.ok(binding.validationRef.length > 0);
      assert.equal(binding.stateTransition.onSuccess, 'completed');
      assert.ok(binding.feedbackRef.length > 0);
    }
  }
});
