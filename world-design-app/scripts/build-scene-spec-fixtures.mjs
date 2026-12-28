import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const basePath = path.join(root, 'data/game-spec-rank-case-review-sceneDesign.json');
const base = JSON.parse(fs.readFileSync(basePath, 'utf8')).gameSpec;
const subjects = [
  { key: 'matrix', dir: 'matrix-row-ops' },
  { key: 'physics', dir: 'newton-laws' },
  { key: 'chemistry', dir: 'chemical-reaction' },
  { key: 'history', dir: 'history-causality' },
  { key: 'programming', dir: 'programming-btree' },
  { key: 'language', dir: 'english-grammar' },
];
const palettes = {
  industrial: ['#3b4248', '#2c7a7b', '#d08a2e', '#a33b2f', '#e7dcc3'],
  historical: ['#2b2119', '#7d5533', '#c59a58', '#7d3c2e', '#efe0c2'],
  interior: ['#17232d', '#356274', '#c99752', '#874838', '#e6dfcf'],
};
const colors = {
  educational: '#69e6d4',
  interactive: '#f2a93b',
  feedback: '#ff6b6b',
  environment: '#6d8fb5',
  decoration: '#5b667a',
};

const specsRoot = path.join(root, 'public/game/specs');
fs.mkdirSync(specsRoot, { recursive: true });

for (const subject of subjects) {
  const designPath = path.join(root, 'data/scene-design-tests', subject.dir, 'design.json');
  const scene = JSON.parse(fs.readFileSync(designPath, 'utf8'));
  const spec = structuredClone(base);
  const nodeById = new Map((scene.layout.nodes || []).map((node) => [node.entityId, node]));
  const routeIds = (scene.layout.route?.nodeIds || []).filter((id) => nodeById.has(id));
  const nodeIds = routeIds.length ? routeIds : (scene.layout.nodes || []).slice(0, 6).map((node) => node.entityId);
  const routeNodes = nodeIds.map((id) => {
    const node = nodeById.get(id);
    const entity = (scene.entities || []).find((item) => item.entityId === id);
    return {
      entityId: id,
      position: node?.position || [0, 0, 0],
      color: colors[node?.category] || colors[entity?.category] || '#d08a2e',
      clue: entity?.label || '观察并操作这个教学对象。',
    };
  });

  spec.islandId = `scene.${subject.key}`;
  spec.title = scene.focal.title;
  spec.learningObjectives = (scene.entities || []).slice(0, 4).map((entity) => entity.label);
  spec.scene.grammar = scene.grammar;
  spec.scene.biome = scene.biome;
  spec.scene.palette = palettes[scene.biome] || palettes.industrial;
  spec.scene.materials = (scene.assets || []).filter((asset) => asset.kit).slice(0, 4).map((asset) => asset.label || asset.assetId);
  spec.scene.props = (scene.props || []).map((prop) => prop.title);
  spec.scene.beats = Math.max(3, Math.min(8, nodeIds.length));
  spec.scene.composition = scene.composition;
  spec.lessonDesign = {
    ...(spec.lessonDesign || {}),
    teaching: {
      objective: scene.focal.subtitle,
      misconception: scene.props?.find((prop) => prop.semanticRole === 'error')?.body || '',
      evidence: scene.taskBindings?.[0]?.completionCondition || scene.focal.subtitle,
      transfer: scene.focal.data?.footer || scene.focal.subtitle,
    },
    gameplay: {
      ...(spec.lessonDesign?.gameplay || {}),
      title: scene.focal.title,
      verb: 'route',
      goal: scene.focal.subtitle,
      success: scene.taskBindings?.find((binding) => binding.executionStatus === 'playable')?.successFeedback || '完成教学操作并看到场景反馈。',
      failure: scene.props?.find((prop) => prop.semanticRole === 'error')?.body || '操作未满足当前任务的验证条件。',
      retry: '重置当前交互状态，保留已完成的步骤，重新尝试。',
      instruction: scene.taskBindings?.[0]?.description || scene.focal.subtitle,
      learningObjectives: (scene.entities || []).slice(0, 4).map((entity) => entity.label),
    },
    interface: {
      ...(spec.lessonDesign?.interface || {}),
      heading: scene.focal.title,
      primaryAction: '进入场景',
    },
  };
  spec.scene.ambientEntities = [];
  // Legacy GameSpec keeps 3–8 route entities; full Scene Design entities live
  // in scene.composition and are rendered by the semantic-object pass.
  spec.entities = routeNodes.map((node) => {
    const entity = (scene.entities || []).find((item) => item.entityId === node.entityId);
    return {
      id: node.entityId,
      label: node.clue || entity?.label || node.entityId,
      role: entity?.category === 'interactive' ? 'interactable' : 'gate',
      interaction: entity?.interactionId || 'inspect',
    };
  });
  spec.mechanic = {
    type: 'route',
    instruction: `按任务顺序探索「${scene.focal.title}」：先观察 focal，再靠近教学对象，最后完成排序路线。`,
    nodes: routeNodes,
    correctOrder: nodeIds,
  };
  spec.coreLoop = {
    verb: 'route',
    goal: scene.focal.subtitle || '在场景中完成本关的教学操作。',
    success: scene.taskBindings?.find((binding) => binding.executionStatus === 'playable')?.successFeedback || '完成教学操作并看到场景反馈。',
    failure: '操作未满足当前任务的验证条件，场景会保留现场并给出提示。',
    retry: '重置当前交互状态，保留已完成的步骤，重新尝试。',
  };
  spec.assessment = {
    ...(base.assessment || {}),
    prompt: scene.taskBindings?.[0]?.description || scene.focal.subtitle || '完成场景中的教学任务。',
    successCriteria: (scene.taskBindings || []).slice(0, 3).map((binding) => binding.title || binding.taskId),
  };
  const target = path.join(specsRoot, `scene-${subject.key}.json`);
  fs.writeFileSync(target, `${JSON.stringify(spec, null, 2)}\n`);
  fs.writeFileSync(path.join(root, 'data/scene-design-tests', subject.dir, 'game-spec.json'), `${JSON.stringify(spec, null, 2)}\n`);
  console.log(`wrote public/game/specs/scene-${subject.key}.json (${spec.mechanic.nodes.length} route nodes, ${spec.scene.composition.entities.length} composition entities)`);
}
