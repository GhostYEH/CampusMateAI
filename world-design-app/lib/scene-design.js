import { createHash } from 'node:crypto';
import { chatJSON } from './llm.js';
import { validateLearningDesign } from './learning-design.js';
import { GAME_DESIGN_VERSION, validateGameDesign } from './game-design.js';
import { sceneDesignPrompt } from './prompts.js';
import { checkShape } from './planning.js';
import { assetSemanticsById, assetsForGrammar, compatibleBiomesForGrammar, grammarBiome, isAssetCompatible } from './asset-semantics.js';
import { applyVisualAssetSlots, buildVisualPlan, curateSceneComposition } from './scene-visual.js';
import {
  CAMERA_FRAME, LAYOUT_BOUNDS, SCENE_BIOMES, SCENE_GRAMMARS, UI_SAFE_AREA,
  buildBlockout, entityPosition, focalFrame, layoutNodes,
} from './scene-layout.js';

/**
 * Scene Design 合同层（Agent C）。
 *
 * 输入：Agent A 的 LearningDesign + Agent B 的 GameDesignSpec。
 * 输出：可被 2.5D Runtime / Game-spec Compiler 消费的 SceneDesignSpec。
 *
 * 这里只编排“空间里有什么、为什么在这里、如何被看见”，不重新生成知识，
 * 不修改 Interaction Engine，也不实现新的 Three.js 引擎。
 */

export const SCENE_DESIGN_VERSION = '1.0';
export const SCENE_DESIGN_CONTRACT = 'scene-design';

export const SCENE_CATEGORIES = Object.freeze([
  'educational',
  'interactive',
  'feedback',
  'environment',
  'decoration',
]);

export const SCENE_FOCAL_KINDS = Object.freeze([
  'matrix-board',
  'equation-board',
  'table-board',
  'diagram-board',
  'artifact-model',
  'apparatus',
]);

export const FOCAL_RENDERERS = Object.freeze({
  'matrix-board': 'canvas-board',
  'equation-board': 'canvas-board',
  'table-board': 'canvas-board',
  'diagram-board': 'canvas-board',
  'artifact-model': 'procedural-artifact',
  'apparatus': 'procedural-apparatus',
});

export const SCENE_PROP_ROLES = Object.freeze(['rule', 'current-task', 'error', 'progress', 'evidence']);
export const SCENE_ASSET_SOURCES = Object.freeze(['kit', 'procedural', 'ambient']);
export const SCENE_DESIGN_CATEGORIES = Object.freeze({
  educational: '教学对象：承载知识点、目标或证据，不直接接受操作。',
  interactive: '交互对象：接受 Game Design 的 task action，产生可观察状态。',
  feedback: '反馈对象：展示成功、失败、误解或下一步。',
  environment: '环境对象：建立空间语义，不承担核心操作。',
  decoration: '纯装饰对象：不承载教学目标，数量受布局审计约束。',
});

const FOCAL_DATA_RULES = Object.freeze({
  'matrix-board': 'matrix 必须是矩形数字矩阵；pivotColumns 是 1-based 主元列；rank 等于主元数；footer 是一句不变式。',
  'equation-board': 'equation 是方程或关系式；steps 是 2–8 条可读步骤。',
  'table-board': 'columns 是 2–6 个列名；rows 是 1–8 行、每行与 columns 等长。',
  'diagram-board': 'nodes 是 2–10 个节点；edges 是 1–12 条关系，使用 A → B 的可读文本。',
  'artifact-model': 'label、state、parts 必须能说明实物对象及其部件。',
  apparatus: 'label、state、parts 必须说明装置、当前状态和可操作部件。',
});

const PROP_PLACEMENTS = Object.freeze(['back', 'left', 'right', 'front']);

function fail(message, code = 'invalid_scene_design') {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function text(value, max, fallback = '') {
  const result = typeof value === 'string' ? value.trim() : '';
  return (result || fallback).slice(0, max);
}

function strings(value, maxItems = 20, maxLength = 220) {
  return Array.isArray(value)
    ? value.filter((item) => typeof item === 'string' && item.trim()).map((item) => item.trim().slice(0, maxLength)).slice(0, maxItems)
    : [];
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function round(value) {
  return Math.round(Number(value) * 100) / 100;
}

function hash(value) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 12);
}

function objectiveIds(design) {
  return new Set((design.learningObjectives || []).map((objective) => objective.objectiveId));
}

function knowledgeIds(design) {
  return new Set((design.knowledgeStructure || []).map((point) => point.knowledgePointId));
}

function taskIds(gameDesign) {
  return new Set((gameDesign.gameTasks || []).map((task) => task.taskId));
}

function gameObjectIds(gameDesign) {
  return new Set((gameDesign.gameObjects || []).map((object) => object.objectId));
}

function conceptTitle(design, conceptId) {
  return design.knowledgeStructure?.find((point) => point.knowledgePointId === conceptId)?.title || conceptId;
}

function objectLabel(gameDesign, objectId) {
  return gameDesign.gameObjects?.find((object) => object.objectId === objectId)?.label || objectId;
}

function taskLabel(gameDesign, taskId) {
  return gameDesign.gameTasks?.find((task) => task.taskId === taskId)?.description || taskId;
}

function clampPosition(value, min, max) {
  return round(Math.min(max, Math.max(min, value)));
}

function positionInBounds(position) {
  return Array.isArray(position) && position.length === 3
    && Number.isFinite(position[0]) && Number.isFinite(position[1]) && Number.isFinite(position[2])
    && position[0] >= LAYOUT_BOUNDS.x[0] && position[0] <= LAYOUT_BOUNDS.x[1]
    && position[2] >= LAYOUT_BOUNDS.z[0] && position[2] <= LAYOUT_BOUNDS.z[1];
}

function normalizePosition(value, fallback) {
  if (!Array.isArray(value) || value.length !== 3 || value.some((item) => !Number.isFinite(Number(item)))) return fallback;
  return [round(Number(value[0])), round(Number(value[1])), round(Number(value[2]))];
}

function normalizeGrammar(value) {
  return SCENE_GRAMMARS.includes(value) ? value : null;
}

function inferGrammar(design, island = null, explicit = null) {
  const selected = normalizeGrammar(explicit) || normalizeGrammar(island?.grammar);
  if (selected) return selected;
  const area = design.basicInformation?.subjectArea;
  const text = [
    design.basicInformation?.topic,
    design.basicInformation?.subject,
    design.gameSetting?.worldContext,
    ...(design.knowledgeStructure || []).map((point) => `${point.title} ${point.explanation}`),
  ].join(' ');
  if (area === 'mathematics') return /矩阵|matrix|消元|行变换|线性方程/.test(text) ? 'workshop' : 'laboratory';
  if (area === 'natural-science' || area === 'engineering') return 'laboratory';
  if (area === 'humanities-history') return 'archive';
  if (area === 'computer-science') return 'studio';
  if (area === 'language-literature') return 'theater';
  if (area === 'arts-design') return 'studio';
  if (area === 'medicine-health') return 'laboratory';
  if (area === 'business-economics' || area === 'law-politics') return 'debate-hall';
  return 'laboratory';
}

function inferBiome(design, grammar, explicit = null) {
  if (explicit && SCENE_BIOMES.includes(explicit)) {
    const allowed = compatibleBiomesForGrammar(grammar);
    if (!allowed.length || allowed.includes(explicit)) return explicit;
  }
  return grammarBiome(grammar);
}

function collectKnowledgeText(design, gameDesign) {
  const pieces = [
    design.basicInformation?.topic,
    design.basicInformation?.subject,
    gameDesign.gameSetting?.gameTitle,
    gameDesign.gameSetting?.narrative,
    gameDesign.gameSetting?.theme,
    gameDesign.gameSetting?.worldContext,
  ];
  for (const point of design.knowledgeStructure || []) {
    pieces.push(point.title, point.explanation, ...(point.keyConcepts || []), ...(point.rules || []));
    for (const formula of point.formulas || []) pieces.push(formula.expression, formula.meaning, formula.conditions);
    for (const example of point.examples || []) pieces.push(example.text);
  }
  for (const task of gameDesign.gameTasks || []) pieces.push(task.description, task.expectedResult);
  return pieces.filter((item) => typeof item === 'string' && item.trim()).join('\n');
}

function parseMatrixCandidate(raw) {
  const normalized = raw
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/，/g, ',')
    .replace(/；/g, ';')
    .replace(/\s+/g, ' ');
  try {
    const value = JSON.parse(normalized);
    if (!Array.isArray(value) || value.length < 2 || !value.every((row) => Array.isArray(row) && row.length >= 2)) return null;
    const width = value[0].length;
    if (!value.every((row) => row.length === width)) return null;
    const matrix = value.map((row) => row.map(Number));
    if (!matrix.every((row) => row.every(Number.isFinite))) return null;
    return matrix;
  } catch {
    return null;
  }
}

function extractMatrix(design) {
  const texts = [];
  for (const point of design.knowledgeStructure || []) {
    for (const example of point.examples || []) texts.push(example.text);
  }
  for (const section of design.teachingContent?.examples || []) texts.push(section.text);
  for (const content of design.teachingContent?.conceptExplanations || []) texts.push(content.text);
  const pattern = /\[\s*\[[^\]]*\](?:\s*,\s*\[[^\]]*\])*\s*\]/g;
  for (const source of texts) {
    for (const match of String(source || '').matchAll(pattern)) {
      const matrix = parseMatrixCandidate(match[0]);
      if (matrix) return matrix;
    }
  }
  return null;
}

function rowEchelonInfo(matrix) {
  const rows = matrix.map((row) => row.map(Number));
  const rowCount = rows.length;
  const columns = rows[0]?.length || 0;
  const pivots = [];
  let pivotRow = 0;
  for (let column = 0; column < columns && pivotRow < rowCount; column += 1) {
    let candidate = pivotRow;
    while (candidate < rowCount && Math.abs(rows[candidate][column]) < 1e-9) candidate += 1;
    if (candidate >= rowCount) continue;
    if (candidate !== pivotRow) [rows[pivotRow], rows[candidate]] = [rows[candidate], rows[pivotRow]];
    const pivot = rows[pivotRow][column];
    for (let row = pivotRow + 1; row < rowCount; row += 1) {
      const factor = rows[row][column] / pivot;
      if (Math.abs(factor) < 1e-9) continue;
      for (let col = column; col < columns; col += 1) {
        rows[row][col] = round(rows[row][col] - factor * rows[pivotRow][col]);
      }
    }
    pivots.push(column + 1);
    pivotRow += 1;
  }
  return { pivots, rank: pivots.length };
}

function defaultMatrix(topic) {
  if (/化学|反应|平衡/.test(topic)) return [[1, 2, 1], [2, 4, 3], [3, 6, 4]];
  if (/物理|力|运动/.test(topic)) return [[1, 0, 2], [0, 1, 3], [2, 1, 8]];
  return [[1, 2, 3], [2, 4, 7], [3, 6, 9]];
}

function extractEquation(design) {
  for (const point of design.knowledgeStructure || []) {
    for (const formula of point.formulas || []) {
      if (formula.expression && formula.expression.length <= 100) return formula.expression;
    }
  }
  const text = collectKnowledgeText(design, { gameSetting: {}, gameTasks: [], gameObjects: [] });
  const match = text.match(/[A-Za-z\u4e00-\u9fa5][A-Za-z0-9\u4e00-\u9fa5_+\-*/() ]{0,40}\s*=\s*[^。；\n]{1,80}/);
  return match ? match[0].trim().slice(0, 100) : 'y = f(x)';
}

function extractSteps(design) {
  const steps = [];
  for (const point of design.knowledgeStructure || []) {
    for (const rule of point.rules || []) steps.push(rule);
    for (const formula of point.formulas || []) if (formula.meaning) steps.push(formula.meaning);
  }
  return unique(steps).slice(0, 6).length ? unique(steps).slice(0, 6) : ['观察已知量', '选择关系式', '代入并检查单位', '解释结果'];
}

function tableData(design, gameDesign) {
  const points = (design.knowledgeStructure || []).slice(0, 6);
  const rows = points.map((point) => [
    point.title,
    point.rules?.[0] || point.explanation?.slice(0, 80) || '—',
    point.masteryEvidence?.slice(0, 80) || '—',
  ]);
  if (!rows.length) {
    return {
      columns: ['任务', '目标', '证据'],
      rows: (gameDesign.gameTasks || []).slice(0, 4).map((task) => [task.description?.slice(0, 60), task.objectiveId, task.expectedResult?.slice(0, 70)]),
    };
  }
  return { columns: ['知识点', '关键规则', '掌握证据'], rows };
}

function diagramData(design, gameDesign) {
  const points = (design.knowledgeStructure || []).slice(0, 8);
  const nodes = points.length ? points.map((point) => point.title) : (gameDesign.levels || []).map((level) => level.title);
  const titleById = new Map(points.map((point) => [point.knowledgePointId, point.title]));
  const edges = [];
  for (const point of points) {
    for (const relation of point.relationships || []) {
      const target = titleById.get(relation.targetId) || relation.targetId;
      if (target) edges.push(`${point.title} → ${target}（${relation.type}）`);
    }
  }
  if (!edges.length) {
    for (let index = 0; index < nodes.length - 1; index += 1) edges.push(`${nodes[index]} → ${nodes[index + 1]}`);
  }
  return { nodes: nodes.length >= 2 ? nodes : ['起点', '终点'], edges: edges.slice(0, 12) };
}

function artifactData(design, gameDesign, apparatus = false) {
  const sourceText = collectKnowledgeText(design, gameDesign);
  const partPattern = /[\u4e00-\u9fa5A-Za-z0-9]{1,10}(?:舱|器|仪|管|瓶|阀|槽|炉|台|板|车|秤|轮|传感器|控制器|边界|矢量|弹簧|电路|电阻|烧杯|试管|滴定管|温度计|压强计)/g;
  const domainParts = ['反应舱', '浓度传感器', '温度控制器', '催化剂', '小车', '力矢量', '系统边界', '电梯', '体重秤', '弹簧', '电路', '电阻', '烧杯', '试管', '滴定管', '温度计', '压强计', '容器', '平衡台', '数据台', '控制台', '观察窗'];
  const knownParts = domainParts.filter((part) => sourceText.includes(part));
  const extracted = knownParts.length >= 2 ? knownParts.slice(0, 6) : unique((sourceText.match(partPattern) || []).map((part) => {
    const clean = part.trim();
    const suffix = clean.match(/(传感器|控制器|滴定管|温度计|压强计|烧杯|试管|边界|矢量|弹簧|电路|电阻|舱|器|仪|管|瓶|阀|槽|炉|台|板|车|秤|轮)$/)?.[1];
    if (!suffix) return clean;
    const stem = clean.slice(0, clean.length - suffix.length).slice(-3).replace(/^[的和与及在进入需要随后划分把将用]/g, '');
    return `${stem}${suffix}`;
  })).slice(0, 6);
  const labels = (gameDesign.gameObjects || [])
    .map((object) => object.label)
    .filter((label) => label && label.length <= 32);
  const parts = extracted.length >= 2 ? extracted : unique([...extracted, ...labels]).slice(0, 5);
  return {
    label: apparatus ? '可操作实验装置' : '教学实物模型',
    state: gameDesign.gameTasks?.[0]?.mode === 'simulation' ? 'ready' : 'visible',
    parts: parts.length ? parts : ['主体', '观察窗', '控制部件'],
    note: apparatus ? '部件位置由 Scene Design 语义布局决定；交互由 Interaction Engine 执行。' : '模型只承载语义，尺寸与位置由 blockout 决定。',
  };
}

function focalKind(design, gameDesign, draft = null) {
  if (draft?.kind && SCENE_FOCAL_KINDS.includes(draft.kind)) return draft.kind;
  const topic = `${design.basicInformation?.subject} ${design.basicInformation?.topic}`;
  const area = design.basicInformation?.subjectArea;
  const text = collectKnowledgeText(design, gameDesign);
  if (/矩阵|matrix|行变换|行阶梯|秩|消元|线性方程/.test(`${topic} ${text}`)) return 'matrix-board';
  if (area === 'humanities-history') return 'diagram-board';
  if (area === 'computer-science') return 'diagram-board';
  if (area === 'language-literature') return 'table-board';
  if (area === 'natural-science' && /化学|反应|平衡|滴定|溶液|催化/.test(`${topic} ${text}`)) return 'apparatus';
  if (area === 'natural-science' && /物理|牛顿|力|运动|电|磁|光|能量/.test(`${topic} ${text}`)) return 'apparatus';
  if (area === 'mathematics') return /方程|函数|公式/.test(`${topic} ${text}`) ? 'equation-board' : 'diagram-board';
  return 'diagram-board';
}

function buildFocalData(kind, design, gameDesign, draft = null) {
  const draftData = draft?.data && typeof draft.data === 'object' && !Array.isArray(draft.data) ? draft.data : null;
  const cleanDraft = (test) => {
    if (!draftData || !test(draftData)) return null;
    return draftData;
  };
  if (kind === 'matrix-board') {
    const matrix = extractMatrix(design) || defaultMatrix(design.basicInformation?.topic || '');
    const info = rowEchelonInfo(matrix);
    const data = cleanDraft((value) => (
      Array.isArray(value.matrix) && value.matrix.length >= 2
      && value.matrix.every((row) => Array.isArray(row) && row.length >= 2 && row.every((cell) => Number.isFinite(Number(cell))))
      && Array.isArray(value.pivotColumns)
      && value.pivotColumns.every((column) => Number.isInteger(column) && column >= 1 && column <= value.matrix[0].length)
      && Number.isInteger(value.rank)
      && value.rank === value.pivotColumns.length
      && typeof value.footer === 'string'
    )) || {
      matrix,
      pivotColumns: info.pivots,
      rank: info.rank,
      footer: `行变换保持行空间；主元个数 = rank(A) = ${info.rank}。`,
    };
    return data;
  }
  if (kind === 'equation-board') {
    return cleanDraft((value) => typeof value.equation === 'string' && value.equation.trim() && Array.isArray(value.steps) && value.steps.length >= 2) || {
      equation: extractEquation(design),
      steps: extractSteps(design),
      note: '每一步都对应一个可检查的关系，不把结论当作步骤。',
    };
  }
  if (kind === 'table-board') {
    return cleanDraft((value) => Array.isArray(value.columns) && value.columns.length >= 2 && Array.isArray(value.rows) && value.rows.length >= 1) || tableData(design, gameDesign);
  }
  if (kind === 'diagram-board') {
    return cleanDraft((value) => Array.isArray(value.nodes) && value.nodes.length >= 2 && Array.isArray(value.edges) && value.edges.length >= 1) || diagramData(design, gameDesign);
  }
  return cleanDraft((value) => typeof value.label === 'string' && Array.isArray(value.parts) && value.parts.length >= 1)
    || artifactData(design, gameDesign, kind === 'apparatus');
}

function focalTitle(design, gameDesign, draft = null) {
  return text(draft?.title, 80) || text(gameDesign.gameSetting?.gameTitle, 80) || text(design.basicInformation?.topic, 80) || '教学场景';
}

function focalSubtitle(design, gameDesign, draft = null) {
  return text(draft?.subtitle, 180)
    || text(gameDesign.missions?.[0]?.completionCondition, 180)
    || text(design.learningObjectives?.[0]?.description, 180)
    || '先观察核心对象，再完成任务并获得证据。';
}

function selectFocalObject(gameDesign, kind) {
  const objects = Array.isArray(gameDesign.gameObjects) ? gameDesign.gameObjects : [];
  const boardKinds = new Set(['matrix-board', 'equation-board', 'table-board', 'diagram-board']);
  const preferredCategories = boardKinds.has(kind)
    ? ['board', 'structure', 'device', 'specimen']
    : ['instrument', 'device', 'specimen', 'structure', 'board'];
  const scored = objects.map((object, index) => {
    let score = 0;
    if (object.semanticRole === 'representation') score += 5;
    if (object.semanticRole === 'target') score += 2;
    if (preferredCategories.includes(object.assetCategory)) score += 4;
    if (object.assetCategory === 'board' && boardKinds.has(kind)) score += 2;
    if (object.assetCategory === 'instrument' && !boardKinds.has(kind)) score += 2;
    if (object.interactionId) score += 1;
    return { object, score, index };
  }).sort((left, right) => right.score - left.score || left.index - right.index);
  const selected = scored.find((entry) => entry.score > 0)?.object;
  if (!selected) fail('GameDesign 没有可用于 focal 的 representation/target 对象', 'missing_focal_object');
  return selected;
}

function categoryForObject(object) {
  if (object.semanticRole === 'feedback') return 'feedback';
  if (object.semanticRole === 'environment') return 'environment';
  if (['target', 'tool', 'obstacle'].includes(object.semanticRole)) return 'interactive';
  if (['representation', 'evidence', 'measurement', 'character'].includes(object.semanticRole)) return 'educational';
  if (['terrain', 'structure'].includes(object.assetCategory)) return 'environment';
  return 'decoration';
}

function visualPriority(category) {
  if (category === 'educational') return 3;
  if (category === 'interactive') return 2;
  if (category === 'feedback') return 2;
  if (category === 'environment') return 4;
  return 5;
}

function entityIdFor(objectId) {
  return `scene.${String(objectId).replace(/[^a-zA-Z0-9.-]+/g, '-')}`;
}

function emptyFeedbackBinding() {
  return { taskId: '', feedbackRef: '' };
}

function buildEntitySkeletons(gameDesign, focalObject) {
  const used = new Set();
  const entities = [];
  const focalCategory = categoryForObject(focalObject);
  for (const object of gameDesign.gameObjects || []) {
    let entityId = entityIdFor(object.objectId);
    let suffix = 2;
    while (used.has(entityId)) {
      entityId = `${entityIdFor(object.objectId)}.${suffix}`;
      suffix += 1;
    }
    used.add(entityId);
    const category = object.objectId === focalObject.objectId ? focalCategory : categoryForObject(object);
    const isFocal = object.objectId === focalObject.objectId;
    const semanticRole = object.semanticRole || 'representation';
    const feedbackBinding = category === 'feedback' || semanticRole === 'feedback'
      ? { taskId: object.interactionId || '', feedbackRef: `feedback.${object.interactionId || object.objectId}` }
      : emptyFeedbackBinding();
    entities.push({
      entityId,
      label: text(object.label, 160, object.objectId),
      category,
      sceneRole: isFocal ? 'focal' : category === 'interactive' ? 'primary' : category === 'feedback' ? 'feedback' : category === 'environment' ? 'environment' : category === 'decoration' ? 'decoration' : 'support',
      conceptId: object.relatedConceptId || '',
      objectiveId: object.objectiveId || '',
      gameObjectId: object.objectId,
      interactionId: object.interactionId || '',
      assetId: '',
      assetSource: 'procedural',
      assetType: object.assetCategory || 'device',
      semanticRole,
      supportedInteractions: Array.isArray(object.availableActions) ? object.availableActions.slice(0, 8) : [],
      position: [0, 0.2, 0],
      scale: 1,
      visualPriority: isFocal ? 1 : visualPriority(category),
      initialState: object.initialState || object.requiredState || 'visible',
      feedbackBinding,
      unlockCondition: object.unlockCondition || '进入任务空间即可开始',
      isFocal,
    });
  }
  if (!entities.length) fail('GameDesign 没有可绑定到场景的 gameObjects', 'missing_scene_objects');
  return entities;
}

function curateEntitySkeletons(entities) {
  const focal = entities.find((entity) => entity.isFocal);
  const others = entities.filter((entity) => !entity.isFocal);
  const interactive = others.filter((entity) => entity.category === 'interactive').slice(0, 6);
  const feedback = others.filter((entity) => entity.category === 'feedback').slice(0, 2);
  const educational = others.filter((entity) => entity.category === 'educational').slice(0, 4);
  const environment = others.filter((entity) => entity.category === 'environment').slice(0, 2);
  const decoration = others.filter((entity) => entity.category === 'decoration').slice(0, 2);
  return [focal, ...interactive, ...feedback, ...educational, ...environment, ...decoration].filter(Boolean);
}

function visualPriorityForLayer(entity) {
  if (entity.isFocal) return 1;
  if (entity.category === 'interactive' || entity.category === 'feedback') return 2;
  if (entity.category === 'educational') return 3;
  if (entity.category === 'environment') return 4;
  return 5;
}

const CATEGORY_SLOTS = Object.freeze({
  // Auxiliary knowledge markers live on the side rails, never in the focal
  // sightline or the task ring.  This is the third visual layer, not a second
  // row of focal competitors.
  educational: [
    [-7.0, -3.8], [-7.0, -1.2], [7.0, -3.8], [7.0, -1.2],
    [-7.0, 1.2], [7.0, 1.2], [-6.55, 3.3], [6.55, 3.3],
  ],
  interactive: [
    [-5.55, -1.55], [-5.55, 1.55], [5.55, -1.55], [5.55, 1.55],
    [-3.9, -0.5], [3.9, -0.5], [-2.4, 1.7], [2.4, 1.7],
  ],
  feedback: [
    [-3.55, 4.25], [-1.25, 4.25], [1.25, 4.25], [3.55, 4.25],
    [-5.2, 4.35], [5.2, 4.35], [-2.4, 3.25], [2.4, 3.25],
  ],
  environment: [
    [-7.0, -4.9], [7.0, -4.9], [-7.0, 4.9], [7.0, 4.9],
    [-7.0, -2.4], [7.0, -2.4], [-7.0, 2.4], [7.0, 2.4],
  ],
  decoration: [
    [-6.8, 5.25], [6.8, 5.25], [-6.8, -5.1], [6.8, -5.1],
    [-5.75, 5.35], [5.75, 5.35],
  ],
});

function footprintHalf(category) {
  if (category === 'educational') return [0.58, 0.46];
  if (category === 'interactive') return [0.68, 0.56];
  if (category === 'feedback') return [0.38, 0.33];
  if (category === 'environment') return [0.52, 0.48];
  return [0.38, 0.34];
}

function positionDistance(left, right) {
  return Math.hypot(left[0] - right[0], left[2] - right[2]);
}

function positionFree(position, category, occupied, focalFrameValue) {
  if (position[0] < LAYOUT_BOUNDS.x[0] + 0.4 || position[0] > LAYOUT_BOUNDS.x[1] - 0.4) return false;
  if (position[2] < LAYOUT_BOUNDS.z[0] + 0.4 || position[2] > LAYOUT_BOUNDS.z[1] - 0.4) return false;
  const [halfX, halfZ] = footprintHalf(category);
  const focalDistance = Math.hypot(position[0] - focalFrameValue.position[0], position[2] - focalFrameValue.position[2]);
  if (focalDistance < (category === 'educational' ? 1.25 : 1.1) + Math.max(halfX, halfZ)) return false;
  for (const occupiedSlot of occupied) {
    if (Math.abs(position[0] - occupiedSlot.position[0]) < halfX + occupiedSlot.halfX + 0.18
      && Math.abs(position[2] - occupiedSlot.position[2]) < halfZ + occupiedSlot.halfZ + 0.18) return false;
  }
  return true;
}

function placeEntities(entities, grammar, focalFrameValue) {
  const routeEntities = entities.filter((entity) => entity.category === 'interactive' && !entity.isFocal).slice(0, 6);
  const routePositions = layoutNodes(routeEntities.length, grammar);
  const routeMap = new Map(routeEntities.map((entity, index) => [entity.entityId, routePositions[index]]));
  const occupied = [];
  for (const entity of entities) {
    if (entity.isFocal) {
      entity.position = [round(focalFrameValue.position[0]), 0.22, round(focalFrameValue.position[2])];
      continue;
    }
    const route = routeMap.get(entity.entityId);
    if (route) {
      entity.position = [round(route[0]), 0.22, round(route[2])];
      const [halfX, halfZ] = footprintHalf(entity.category);
      occupied.push({ position: entity.position, halfX, halfZ });
    }
  }
  const counters = new Map();
  for (const entity of entities) {
    if (entity.isFocal || routeMap.has(entity.entityId)) continue;
    const category = entity.category;
    const slots = CATEGORY_SLOTS[category] || CATEGORY_SLOTS.educational;
    const start = counters.get(category) || 0;
    let selected = null;
    for (let offset = 0; offset < slots.length; offset += 1) {
      const slot = slots[(start + offset) % slots.length];
      const candidate = [round(slot[0]), 0.22, round(slot[1])];
      if (positionFree(candidate, category, occupied, focalFrameValue)) {
        selected = candidate;
        counters.set(category, start + offset + 1);
        break;
      }
    }
    if (!selected) {
      const route = entityPosition(category, start, { grammar, focal: focalFrameValue });
      selected = [round(route[0]), 0.22, round(route[2])];
      counters.set(category, start + 1);
    }
    entity.position = selected;
    const [halfX, halfZ] = footprintHalf(category);
    occupied.push({ position: selected, halfX, halfZ });
  }
  return routeEntities.map((entity) => entity.entityId);
}

function assetCandidateScore(asset, entity) {
  let score = 0;
  if (asset.compatibleGrammar.includes('*')) score += 1;
  if (asset.supportedInteractions.some((action) => entity.supportedInteractions.includes(action))) score += 4;
  if (entity.category === 'interactive' && ['tool', 'target', 'prop'].includes(asset.semanticRole)) score += 3;
  if (entity.category === 'educational' && ['evidence', 'representation', 'prop'].includes(asset.semanticRole)) score += 3;
  if (entity.category === 'feedback' && asset.semanticRole === 'marker') score += 4;
  if (entity.category === 'environment' && asset.semanticRole === 'environment') score += 3;
  const entityWords = `${entity.label} ${entity.assetType} ${entity.semanticRole}`.toLowerCase();
  const assetWords = `${asset.label} ${asset.purpose}`.toLowerCase();
  for (const token of entityWords.split(/[\s/、，,]+/).filter((item) => item.length >= 2)) {
    if (assetWords.includes(token)) score += 2;
  }
  if (entity.assetType === 'board' && asset.assetType === 'image') score += 1;
  return score;
}

function assignAssets(entities, grammar, allowed) {
  if (!allowed) return [];
  const candidates = assetsForGrammar(grammar).filter((asset) => asset.assetType !== 'audio');
  const usedCounts = new Map();
  const selected = new Set();
  for (const entity of entities) {
    if (entity.isFocal) continue;
    const scored = candidates
      .map((asset) => ({ asset, score: assetCandidateScore(asset, entity) - (usedCounts.get(asset.assetId) || 0) * 2 }))
      .sort((left, right) => right.score - left.score || left.asset.assetId.localeCompare(right.asset.assetId));
    const best = scored[0];
    if (!best || best.score <= 0) continue;
    entity.assetId = best.asset.assetId;
    entity.assetSource = 'kit';
    entity.assetType = best.asset.assetType;
    entity.scale = best.asset.scale;
    entity.semanticRole = entity.semanticRole || best.asset.semanticRole;
    usedCounts.set(best.asset.assetId, (usedCounts.get(best.asset.assetId) || 0) + 1);
    selected.add(best.asset.assetId);
  }
  return [...selected];
}

function buildAmbientEntities(grammar, usedAssetIds = []) {
  const candidates = assetsForGrammar(grammar)
    .filter((asset) => asset.assetType === 'model' || asset.assetType === 'image')
    .filter((asset) => !usedAssetIds.includes(asset.assetId) && asset.semanticRole === 'environment');
  const selected = candidates.slice(0, 3);
  return selected.map((asset, index) => ({
    id: `ambient.${index + 1}`,
    label: asset.label,
    role: index === 0 ? 'landmark' : 'terrain',
    assetId: asset.assetId,
    category: 'environment',
    position: entityPosition('environment', index + 2, { grammar }),
    semanticRole: 'environment',
    visualPriority: 4,
    assetType: asset.assetType,
    scale: asset.scale,
  }));
}

function buildProps(design, gameDesign) {
  const props = [];
  const firstPoint = design.knowledgeStructure?.[0];
  const firstRule = firstPoint?.rules?.[0] || firstPoint?.explanation;
  if (firstRule) {
    props.push({
      propId: 'prop.rules',
      kind: 'board',
      title: '规则与边界',
      body: firstRule.slice(0, 240),
      placement: 'left',
      semanticRole: 'rule',
      position: [-6.2, 1.7, -3.2],
      visualPriority: 3,
      boundTaskIds: [],
      boundMisconceptionIds: [],
    });
  }
  const mission = gameDesign.missions?.[0];
  const task = gameDesign.gameTasks?.[0];
  if (mission || task) {
    props.push({
      propId: 'prop.task',
      kind: 'board',
      title: '当前任务',
      body: (mission?.description || task?.description || '').slice(0, 240),
      placement: 'right',
      semanticRole: 'current-task',
      position: [6.2, 1.7, -3.2],
      visualPriority: 3,
      boundTaskIds: task ? [task.taskId] : [],
      boundMisconceptionIds: [],
    });
  }
  const misconception = design.misconceptions?.[0]?.statement
    || design.misconceptions?.[0]?.description
    || task?.failureFeedback;
  if (misconception) {
    props.push({
      propId: 'prop.error',
      kind: 'label',
      title: '常见错误',
      body: String(misconception).slice(0, 240),
      placement: 'front',
      semanticRole: 'error',
      position: [0, 1.1, 4.2],
      visualPriority: 3,
      boundTaskIds: task ? [task.taskId] : [],
      boundMisconceptionIds: [design.misconceptions?.[0]?.misconceptionId].filter(Boolean),
    });
  }
  return props.slice(0, 3);
}

function buildComposition(focal, entities, ambientEntities, props, layout) {
  return {
    focal: {
      kind: focal.kind,
      title: focal.title,
      subtitle: focal.subtitle,
      placement: focal.placement,
      data: focal.data,
    },
    props: props.map((prop) => ({
      kind: prop.kind,
      title: prop.title,
      body: prop.body,
      placement: prop.placement,
    })),
    entities,
    ambientEntities,
    layout,
  };
}

function buildLayout({ grammar, focal, entities, route, blockout }) {
  return {
    grammar,
    coordinateSystem: 'threejs-y-up',
    bounds: LAYOUT_BOUNDS,
    focal: {
      position: focal.position,
      rotationY: focal.rotationY,
      size: [focal.width, focal.height, focal.depth],
    },
    nodes: entities
      .filter((entity) => route.includes(entity.entityId))
      .map((entity) => ({ entityId: entity.entityId, position: entity.position, category: entity.category })),
    route: {
      nodeIds: route,
      playerStart: blockout.route.playerStart,
      width: blockout.route.width,
      minNodeDistance: blockout.route.minNodeDistance,
    },
    cameraFrame: blockout.camera,
    uiSafeArea: UI_SAFE_AREA,
    projection: {
      focalCenterRatio: blockout.metrics.focalCenterRatio,
      focalClearance: blockout.metrics.focalClearance,
      note: '投影可读性以 16:9 桌面与 9:16 竖屏的同一相机框检查；不修改 CameraRig。',
    },
    checks: blockout.checks,
  };
}

function buildTaskBindings(gameDesign, focal, entities, props) {
  return (gameDesign.gameTasks || []).map((task) => {
    const primary = entities.filter((entity) => entity.interactionId === task.taskId && entity.category !== 'feedback');
    const feedback = entities.filter((entity) => entity.interactionId === task.taskId && entity.category === 'feedback');
    const focalBound = focal.interactionId === task.taskId || focal.gameObjectId === primary[0]?.gameObjectId;
    const boundPropIds = props.filter((prop) => prop.boundTaskIds.includes(task.taskId)).map((prop) => prop.propId);
    const sceneObjectIds = unique([...(focalBound ? [focal.sceneEntityId] : []), ...primary.map((entity) => entity.entityId), ...feedback.map((entity) => entity.entityId)]);
    const contract = task.interaction || {};
    const validationRef = contract.validationRef || task.validationRule?.validatorId || '';
    return {
      taskId: task.taskId,
      levelId: task.levelId,
      interactionType: contract.interactionType || task.interactionType || task.taskType,
      mode: task.mode,
      focalObjectId: focal.gameObjectId,
      primaryObjectIds: primary.map((entity) => entity.gameObjectId),
      feedbackObjectIds: feedback.map((entity) => entity.gameObjectId),
      sceneObjectIds,
      propIds: boundPropIds,
      executionStatus: task.execution?.status || 'planned',
      bindingStatus: primary.length || focalBound ? 'bound' : 'missing-object',
      inputSchema: contract.inputSchema || { type: 'object', additionalProperties: true },
      action: contract.action || task.requiredActions?.[0] || 'interact',
      actions: unique([...(contract.actions || []), ...(task.requiredActions || []), contract.action || task.taskType].filter(Boolean)),
      submitAction: contract.submitAction || 'submit',
      validationRef,
      stateTransition: contract.stateTransition || { initial: 'ready', onSuccess: 'completed', onFailure: 'retry' },
      feedbackRef: contract.feedbackRef || `feedback.${task.taskId}`,
      evidenceFields: unique([...(contract.evidenceFields || []), ...(task.validationRule?.evidenceFields || [])]),
    };
  });
}

export function auditSceneDesign(spec, context = {}) {
  const errors = [];
  const warnings = [];
  const checks = [];
  const design = context.design || null;
  const gameDesign = context.gameDesign || null;
  const error = (code, message, detail = '') => errors.push({ code, message, detail });
  const warn = (code, message, detail = '') => warnings.push({ code, message, detail });
  const check = (id, fn) => {
    try {
      const result = fn();
      checks.push({ id, status: result ? 'pass' : 'warn', detail: typeof result === 'string' ? result : '' });
      if (result === false) warn(`${id}-failed`, `场景审计未通过：${id}`);
    } catch (cause) {
      checks.push({ id, status: 'fail', detail: cause.message });
      error(id, cause.message);
    }
  };

  if (!spec || typeof spec !== 'object') {
    return { ok: false, status: 'fail', errors: [{ code: 'missing_spec', message: '缺少 SceneDesignSpec' }], warnings: [], checks: [] };
  }

  check('identity', () => {
    if (spec.sceneDesignVersion !== SCENE_DESIGN_VERSION) error('scene-version', 'sceneDesignVersion 必须是 1.0');
    if (spec.contract !== SCENE_DESIGN_CONTRACT) error('scene-contract', 'contract 必须是 scene-design');
    if (!/^sd-[a-f0-9]{12}$/.test(spec.sceneDesignId || '')) error('scene-id', 'sceneDesignId 必须是 sd- + 12 位十六进制');
    return true;
  });

  check('learning-design-ref', () => {
    const expected = design?.designId || spec.learningDesignRef?.designId;
    if (!expected || spec.learningDesignRef?.designId !== expected) error('learning-design-ref', 'learningDesignRef.designId 与输入不一致');
    return true;
  });

  check('game-design-ref', () => {
    const expected = gameDesign?.gameDesignId || spec.gameDesignRef?.gameDesignId;
    if (!expected || spec.gameDesignRef?.gameDesignId !== expected) error('game-design-ref', 'gameDesignRef.gameDesignId 与输入不一致');
    return true;
  });

  check('grammar', () => {
    if (!SCENE_GRAMMARS.includes(spec.grammar)) error('grammar-invalid', `未知 Grammar：${spec.grammar}`);
    if (!SCENE_BIOMES.includes(spec.biome)) error('biome-invalid', `未知 Biome：${spec.biome}`);
    const allowed = compatibleBiomesForGrammar(spec.grammar);
    if (allowed.length && !allowed.includes(spec.biome)) error('biome-grammar-mismatch', `${spec.biome} 不兼容 ${spec.grammar}`);
    return true;
  });

  check('focal-renderer', () => {
    if (!SCENE_FOCAL_KINDS.includes(spec.focal?.kind)) error('focal-kind', `focal.kind 不支持：${spec.focal?.kind}`);
    if (spec.focal?.renderer !== FOCAL_RENDERERS[spec.focal?.kind]) error('focal-renderer', 'focal.renderer 与 kind 的已实现渲染器不一致');
    if (!spec.focal?.title || !spec.focal?.data) error('focal-shape', 'focal 缺少 title/data');
    return true;
  });

  check('focal-data', () => {
    const data = spec.focal?.data;
    if (!data || typeof data !== 'object') error('focal-data', 'focal.data 必须是对象');
    if (spec.focal.kind === 'matrix-board') {
      const matrix = data.matrix;
      if (!Array.isArray(matrix) || matrix.length < 2 || !matrix.every((row) => Array.isArray(row) && row.length >= 2 && row.every((cell) => Number.isFinite(Number(cell))))) {
        error('matrix-data', 'matrix-board 必须有矩形数字矩阵');
      } else if (!matrix.every((row) => row.length === matrix[0].length)) {
        error('matrix-rect', 'matrix-board 每行必须等长');
      }
      if (!Array.isArray(data.pivotColumns) || !data.pivotColumns.every((column) => Number.isInteger(column) && column >= 1)) {
        error('matrix-pivots', 'matrix-board 必须有 1-based pivotColumns');
      }
      if (!Number.isInteger(data.rank) || data.rank !== data.pivotColumns.length) error('matrix-rank', 'matrix-board rank 必须等于主元数');
    } else if (spec.focal.kind === 'equation-board') {
      if (typeof data.equation !== 'string' || !data.equation.trim() || !Array.isArray(data.steps) || data.steps.length < 2) error('equation-data', 'equation-board 需要 equation 和至少两步');
    } else if (spec.focal.kind === 'table-board') {
      if (!Array.isArray(data.columns) || data.columns.length < 2 || !Array.isArray(data.rows) || !data.rows.length) error('table-data', 'table-board 需要 columns/rows');
      else if (!data.rows.every((row) => Array.isArray(row) && row.length === data.columns.length)) error('table-width', 'table-board 每行必须与列数一致');
    } else if (spec.focal.kind === 'diagram-board') {
      if (!Array.isArray(data.nodes) || data.nodes.length < 2 || !Array.isArray(data.edges) || !data.edges.length) error('diagram-data', 'diagram-board 需要 nodes/edges');
    } else if (!data.label || !Array.isArray(data.parts) || !data.parts.length) {
      error('artifact-data', 'artifact-model/apparatus 需要 label/parts');
    }
    return true;
  });

  check('focal-binding', () => {
    if (!design || !gameDesign) {
      warn('no-context', '没有传入 LearningDesign/GameDesign，只做结构检查');
      return true;
    }
    const object = gameDesign.gameObjects?.find((item) => item.objectId === spec.focal?.gameObjectId);
    if (!object) error('focal-game-object', `focal 绑定了不存在的 gameObjectId：${spec.focal?.gameObjectId}`);
    if (!knowledgeIds(design).has(spec.focal?.conceptId)) error('focal-concept', `focal conceptId 不存在：${spec.focal?.conceptId}`);
    if (!objectiveIds(design).has(spec.focal?.objectiveId)) error('focal-objective', `focal objectiveId 不存在：${spec.focal?.objectiveId}`);
    if (!taskIds(gameDesign).has(spec.focal?.interactionId)) error('focal-task', `focal interactionId 不存在：${spec.focal?.interactionId}`);
    return true;
  });

  check('entity-coverage', () => {
    if (!gameDesign) return true;
    const contractEntities = spec.entityContract || spec.entities;
    if (!Array.isArray(contractEntities) || !contractEntities.length) {
      error('entities-empty', '场景没有绑定任何实体');
      return false;
    }
    const mapped = new Set(contractEntities.map((entity) => entity.gameObjectId));
    const missing = (gameDesign.gameObjects || []).filter((object) => !mapped.has(object.objectId));
    if (missing.length) error('entity-missing', `以下 GameDesign 对象没有场景实体：${missing.map((object) => object.objectId).join(', ')}`);
    return missing.length === 0;
  });

  check('entity-refs', () => {
    const seen = new Set();
    for (const entity of spec.entityContract || spec.entities || []) {
      if (!entity.entityId || seen.has(entity.entityId)) error('entity-id', `实体 ID 为空或重复：${entity.entityId || 'empty'}`);
      seen.add(entity.entityId);
      if (!SCENE_CATEGORIES.includes(entity.category)) error('entity-category', `${entity.entityId} 分类非法：${entity.category}`);
      if (!entity.gameObjectId) error('entity-game-object', `${entity.entityId} 缺少 gameObjectId`);
      if (!positionInBounds(entity.position)) error('entity-position', `${entity.entityId} 位置越界或非法`);
      if (!Number.isFinite(entity.visualPriority) || entity.visualPriority < 1 || entity.visualPriority > 5) error('entity-priority', `${entity.entityId} visualPriority 非法`);
      if (!entity.initialState || !entity.unlockCondition) error('entity-state', `${entity.entityId} 缺少 initialState/unlockCondition`);
      if (entity.assetId && !assetSemanticsById().has(entity.assetId)) error('entity-asset', `${entity.entityId} 引用了未知 assetId`);
    }
    if (design && gameDesign) {
      for (const entity of spec.entities || []) {
        if (!gameObjectIds(gameDesign).has(entity.gameObjectId)) error('entity-unknown-object', `${entity.entityId} 引用了不存在的 gameObjectId`);
        if (entity.conceptId && !knowledgeIds(design).has(entity.conceptId)) error('entity-concept', `${entity.entityId} conceptId 不存在`);
        if (entity.objectiveId && !objectiveIds(design).has(entity.objectiveId)) error('entity-objective', `${entity.entityId} objectiveId 不存在`);
        if (entity.interactionId && !taskIds(gameDesign).has(entity.interactionId)) error('entity-task', `${entity.entityId} interactionId 不存在`);
      }
    }
    return true;
  });

  check('task-bindings', () => {
    if (!gameDesign) return true;
    const ids = (spec.taskBindings || []).map((binding) => binding.taskId);
    if (new Set(ids).size !== ids.length) error('task-binding-duplicate', 'taskBindings 有重复 taskId');
    const expected = new Set((gameDesign.gameTasks || []).map((task) => task.taskId));
    const missing = [...expected].filter((id) => !ids.includes(id));
    if (missing.length) error('task-binding-missing', `以下任务没有场景绑定：${missing.join(', ')}`);
    for (const binding of spec.taskBindings || []) {
      if (!binding.sceneObjectIds?.length) error('task-binding-empty', `${binding.taskId} 没有绑定场景对象`);
      if (binding.bindingStatus !== 'bound') error('task-binding-status', `${binding.taskId} 未达到 bound`);
      if (!binding.inputSchema || !binding.action || !binding.validationRef || !binding.stateTransition?.onSuccess || !binding.feedbackRef) {
        error('task-binding-contract', `${binding.taskId} 缺少机器可读交互合同字段`);
      }
    }
    return missing.length === 0;
  });

  check('composition', () => {
    if (!spec.composition?.focal || !Array.isArray(spec.composition?.props)) error('composition-shape', 'composition 需要 focal/props');
    if (spec.composition?.focal?.kind !== spec.focal?.kind) error('composition-focal', 'composition.focal 与顶层 focal 不一致');
    if ((spec.composition?.props || []).length > 4) error('composition-props', 'composition.props 不能超过 4 个');
    if (!Array.isArray(spec.composition?.entities) || spec.composition.entities.length !== spec.entities.length) error('composition-entities', 'composition.entities 必须与顶层 entities 一致');
    return true;
  });

  check('props', () => {
    if (!Array.isArray(spec.props) || spec.props.length > 4) error('props-count', 'props 不能超过 4 个');
    const placements = new Set();
    for (const prop of spec.props || []) {
      if (!PROP_PLACEMENTS.includes(prop.placement)) error('prop-placement', `${prop.propId} placement 非法`);
      if (!prop.title || !prop.body) error('prop-body', `${prop.propId} 缺少 title/body`);
      if (placements.has(prop.placement) && prop.placement === 'front') warn('prop-front-stack', 'front 仍有多块提示牌，需检查遮挡');
      placements.add(prop.placement);
      if (!positionInBounds(prop.position)) error('prop-position', `${prop.propId} 位置越界`);
    }
    return true;
  });

  check('assets', () => {
    for (const asset of spec.assets || []) {
      if (!assetSemanticsById().has(asset.assetId)) error('asset-unknown', `未知素材：${asset.assetId}`);
      if (!isAssetCompatible(asset.assetId, spec.grammar)) error('asset-grammar', `${asset.assetId} 不兼容 ${spec.grammar}`);
    }
    for (const entity of spec.entities || []) {
      if (entity.assetId && !isAssetCompatible(entity.assetId, spec.grammar)) error('entity-asset-grammar', `${entity.entityId} 使用了跨 Grammar 素材`);
    }
    for (const ambient of spec.ambientEntities || []) {
      if (ambient.assetId && !isAssetCompatible(ambient.assetId, spec.grammar)) error('ambient-asset-grammar', `${ambient.id} 使用了跨 Grammar 素材`);
    }
    if ((spec.assets || []).length === 0) warn('assets-empty', '没有装配 Kit 资产，全部使用程序化几何体');
    return true;
  });

  check('kit', () => {
    if (spec.kit?.kitId !== `kit.${spec.grammar}`) error('kit-id', 'kit.kitId 必须与 grammar 一致');
    if (spec.kit?.grammar !== spec.grammar || spec.kit?.biome !== spec.biome) error('kit-scope', 'kit.grammar/biome 必须与顶层一致');
    for (const assetId of spec.kit?.assetIds || []) if (!isAssetCompatible(assetId, spec.grammar)) error('kit-asset', `kit 含跨 Grammar 资产：${assetId}`);
    return true;
  });

  check('layout', () => {
    if (!spec.layout?.focal || !positionInBounds(spec.layout.focal.position)) error('layout-focal', 'layout.focal 位置非法');
    if (!Array.isArray(spec.layout?.nodes) || !spec.layout.nodes.length) error('layout-nodes', 'layout.nodes 为空');
    if (!spec.layout?.route?.nodeIds?.length) error('layout-route', 'layout.route.nodeIds 为空');
    const nodeIds = new Set(spec.layout.nodes.map((node) => node.entityId));
    for (const id of spec.layout.route.nodeIds) if (!nodeIds.has(id)) error('layout-route-ref', `route 引用了不存在的节点：${id}`);
    return true;
  });

  check('blockout', () => {
    if (spec.blockout?.stage !== 'validated') error('blockout-stage', 'blockout 必须是 validated');
    if (!Array.isArray(spec.blockout?.checks) || spec.blockout.checks.some((item) => item.status !== 'pass')) error('blockout-checks', 'blockout 仍有未通过检查');
    if (spec.blockout?.assetAssembly !== 'allowed-after-blockout') error('blockout-assets', '资产装配必须在 blockout 通过后进行');
    if (!spec.blockout?.focalBox || !spec.blockout?.camera) error('blockout-shape', 'blockout 缺少 focalBox/camera');
    return true;
  });

  check('no-renderer-leak', () => {
    const forbidden = ['modelUrl', 'geometry', 'three', 'THREE', 'mesh', 'rendererLeak'];
    const walk = (value, path = '') => {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        if (forbidden.includes(key)) error('renderer-leak', `${path}.${key} 不应出现在 Scene Design`);
        walk(child, `${path}.${key}`);
      }
    };
    walk(spec);
    return true;
  });

  check('no-game-internals', () => {
    if (Object.hasOwn(spec, 'gameTasks') || Object.hasOwn(spec, 'gameObjects') || Object.hasOwn(spec, 'learningObjectives')) {
      error('game-internals', 'Scene Design 不应复制 GameDesign/LearningDesign 正文；只保留引用');
    }
    return true;
  });

  check('execution-honesty', () => {
    const statuses = (spec.taskBindings || []).map((binding) => binding.executionStatus);
    if (statuses.length && statuses.every((status) => status !== 'playable')) warn('all-nonplayable', '当前所有任务仍为 planned/unsupported；场景可展示但不可冒充可玩');
    if (statuses.some((status) => status === 'playable') && !statuses.some((status) => status === 'planned')) checks.push({ id: 'execution-mixed', status: 'pass', detail: '存在可玩与计划任务混合' });
    return true;
  });

  const ok = errors.length === 0;
  const status = ok ? (warnings.length ? 'review' : 'pass') : 'fail';
  return { ok, status, errors, warnings, checks };
}

export function validateSceneDesign(spec, context = {}) {
  let shapeError = null;
  try {
    checkShape(spec, SCENE_DESIGN_SCHEMA);
  } catch (error) {
    shapeError = error;
  }
  if (shapeError) {
    return {
      ok: false,
      status: 'fail',
      errors: [{ code: 'shape', message: shapeError.message }],
      warnings: [],
      checks: [],
    };
  }
  if (!context.design || !context.gameDesign) {
    return {
      ok: true,
      status: 'review',
      errors: [],
      warnings: [{ code: 'no-context', message: '只做结构校验；传入 LearningDesign/GameDesign 可执行完整教学与绑定审计' }],
      checks: [{ id: 'shape', status: 'pass', detail: 'SceneDesignSpec 结构合法' }],
    };
  }
  return auditSceneDesign(spec, context);
}

function buildQuality(spec, audit) {
  const visual = spec.visual || spec.composition?.layout?.visual || {};
  const visualChecks = Array.isArray(visual.checks) ? visual.checks : [];
  const visualOk = visualChecks.every((check) => check.ok);
  const visualErrors = visualChecks.filter((check) => !check.ok).map((check) => ({ code: check.code, message: check.detail }));
  return {
    ok: audit.ok && visualOk,
    status: audit.ok && visualOk ? audit.status : 'blocked',
    errors: [...(audit.errors || []), ...visualErrors],
    warnings: audit.warnings,
    checks: [...(audit.checks || []), ...visualChecks.map((check) => ({ id: check.code, status: check.ok ? 'pass' : 'fail', detail: check.detail || '' }))],
    visual: {
      ok: visualOk,
      themeId: visual.themeId || null,
      checks: visualChecks,
      greybox: visual.greybox || null,
      assetPlan: visual.assetPlan || null,
    },
    stats: {
      entities: spec.entities?.length || 0,
      educational: (spec.entities || []).filter((entity) => entity.category === 'educational').length,
      interactive: (spec.entities || []).filter((entity) => entity.category === 'interactive').length,
      feedback: (spec.entities || []).filter((entity) => entity.category === 'feedback').length,
      environment: (spec.entities || []).filter((entity) => entity.category === 'environment').length,
      decoration: (spec.entities || []).filter((entity) => entity.category === 'decoration').length,
      props: spec.props?.length || 0,
      assets: spec.assets?.length || 0,
    },
  };
}

export function normalizeSceneDesignInput(body = {}) {
  const design = body.learningDesign || body.design;
  const gameDesign = body.gameDesign || body.gameDesignSpec;
  if (!design || typeof design !== 'object' || Array.isArray(design)) fail('缺少 LearningDesign（learningDesign 或 design）', 'missing_learning_design');
  if (!gameDesign || typeof gameDesign !== 'object' || Array.isArray(gameDesign)) fail('缺少 GameDesignSpec（gameDesign 或 gameDesignSpec）', 'missing_game_design');
  if (design.contract !== 'learning-design' || !/^ld-[a-f0-9]{12}$/.test(design.designId || '')) fail('LearningDesign 合同不合法', 'invalid_learning_design');
  if (gameDesign.contract !== 'game-design' || !/^gd-[a-f0-9]{12}$/.test(gameDesign.gameDesignId || '')) fail('GameDesignSpec 合同不合法', 'invalid_game_design');
  if (gameDesign.learningDesignRef?.designId !== design.designId) fail('GameDesign 与 LearningDesign 的 designId 不一致', 'design_ref_mismatch');
  const learningQuality = validateLearningDesign(design, { plan: body.plan || null });
  if (!learningQuality.ok) fail(`LearningDesign 未通过校验：${learningQuality.errors?.[0]?.message || 'unknown'}`, 'invalid_learning_design');
  const gameQuality = validateGameDesign(gameDesign, { design });
  if (!gameQuality.ok) fail(`GameDesignSpec 未通过校验：${gameQuality.errors?.[0]?.message || 'unknown'}`, 'invalid_game_design');
  return {
    design,
    gameDesign,
    plan: body.plan || null,
    outline: body.outline || null,
    island: body.island || null,
    world: body.world || null,
    grammar: body.grammar || null,
    biome: body.biome || null,
    themeHint: text(body.themeHint, 120),
    maxEntities: Math.max(1, Math.min(60, Number(body.maxEntities) || 60)),
    language: body.language === 'en-US' || design.basicInformation?.language === 'en-US' ? 'en-US' : 'zh-CN',
  };
}

function paletteFor(grammar, biome) {
  const palettes = {
    workshop: ['#071317', '#30474b', '#2fb7b3', '#f2a93b', '#d9fff8'],
    laboratory: ['#07131b', '#223b4b', '#45d6c8', '#f4b860', '#dffbff'],
    archive: ['#160f0a', '#3f2d20', '#c59b5b', '#8fb7c7', '#f4e4c1'],
    studio: ['#0b0b18', '#29304f', '#7f7cff', '#f2a93b', '#e8e6ff'],
    theater: ['#140b12', '#3c2439', '#d98a5f', '#e6c76f', '#ffe9d6'],
  };
  return palettes[grammar] || (biome === 'historical' ? ['#160f0a', '#3f2d20', '#c59b5b', '#8fb7c7', '#f4e4c1'] : palettes.laboratory);
}

function kitAssets(grammar) {
  return assetsForGrammar(grammar)
    .filter((asset) => asset.assetType === 'image' || asset.assetType === 'model')
    .slice(0, 8);
}

function selectKit(grammar, biome) {
  const assets = kitAssets(grammar);
  const backdrop = assets.find((asset) => asset.assetType === 'image' && /backdrop|background/i.test(`${asset.label} ${asset.purpose}`));
  const chosen = [backdrop, ...assets.filter((asset) => asset !== backdrop)].filter(Boolean).slice(0, 6);
  return {
    kitId: `kit.${grammar}`,
    grammar,
    biome,
    palette: paletteFor(grammar, biome),
    materials: ['brushed metal', 'matte board', 'emissive trim', 'frosted glass'],
    assetIds: chosen.map((asset) => asset.assetId),
  };
}

function selectAssetsFromEntities(entities, ambientEntities, grammar) {
  const ids = unique([
    ...entities.map((entity) => entity.assetId),
    ...ambientEntities.map((entity) => entity.assetId),
  ]);
  return ids.map((id) => assetSemanticsById().get(id)).filter(Boolean);
}

function makeFocal(spec, entity) {
  const frame = focalFrame(spec.focal.kind, spec.focal.placement);
  return {
    focalId: 'focal.1',
    kind: spec.focal.kind,
    title: spec.focal.title,
    subtitle: spec.focal.subtitle,
    placement: spec.focal.placement,
    data: spec.focal.data,
    renderer: FOCAL_RENDERERS[spec.focal.kind],
    conceptId: spec.focal.conceptId,
    objectiveId: spec.focal.objectiveId,
    gameObjectId: spec.focal.gameObjectId,
    interactionId: spec.focal.interactionId,
    semanticRole: 'focal',
    assetCategory: spec.focal.assetCategory,
    visualPriority: 1,
    requiredState: 'visible',
    unlockCondition: spec.focal.unlockCondition,
    sceneEntityId: entity?.entityId || '',
    position: frame.position,
    rotationY: frame.rotationY,
    width: frame.width,
    height: frame.height,
    depth: frame.depth,
    rationale: spec.focal.rationale,
  };
}

export function compileSceneDesign(input, draft = null, meta = {}) {
  const normalized = input?.design && input?.gameDesign ? input : normalizeSceneDesignInput(input);
  const { design, gameDesign } = normalized;
  const grammar = inferGrammar(design, normalized.island, normalized.grammar);
  const biome = inferBiome(design, grammar, normalized.biome || normalized.island?.biome || normalized.world?.biome);
  const kind = focalKind(design, gameDesign, draft?.focal || draft);
  const focalObject = selectFocalObject(gameDesign, kind);
  const allEntitySkeletons = buildEntitySkeletons(gameDesign, focalObject);
  for (const entity of allEntitySkeletons) entity.visualPriority = visualPriorityForLayer(entity);
  const focalEntity = allEntitySkeletons.find((entity) => entity.isFocal);
  const requestedPlacement = normalizePlacementFactor(draft?.focal?.placement || 'back');
  // A front focal sits between the camera and the route; keep the default
  // back placement so the focal never becomes an accidental route blocker.
  const focalPlacement = requestedPlacement === 'front' ? 'back' : requestedPlacement;
  const focalFrameValue = focalFrame(kind, focalPlacement);
  const route = placeEntities(allEntitySkeletons, grammar, focalFrameValue);
  const focalEntitySkeletons = curateEntitySkeletons(allEntitySkeletons);
  const focalData = buildFocalData(kind, design, gameDesign, draft?.focal || draft);
  const focal = {
    kind,
    title: focalTitle(design, gameDesign, draft?.focal || draft),
    subtitle: focalSubtitle(design, gameDesign, draft?.focal || draft),
    placement: focalPlacement,
    data: focalData,
    conceptId: focalObject.relatedConceptId,
    objectiveId: focalObject.objectiveId,
    gameObjectId: focalObject.objectId,
    interactionId: focalObject.interactionId,
    assetCategory: focalObject.assetCategory,
    unlockCondition: focalObject.unlockCondition || '进入任务空间即可开始',
    rationale: text(draft?.focal?.rationale, 300) || `focal 绑定 ${focalObject.objectId}，承载 ${conceptTitle(design, focalObject.relatedConceptId)}，可直接被现有 ${FOCAL_RENDERERS[kind]} 渲染。`,
  };
  focal.sceneEntityId = focalEntity?.entityId || '';
  focal.position = focalFrameValue.position;
  focal.rotationY = focalFrameValue.rotationY;
  focal.width = focalFrameValue.width;
  focal.height = focalFrameValue.height;
  focal.depth = focalFrameValue.depth;

  let blockout = buildBlockout({ grammar, focal, entities: focalEntitySkeletons, route });
  const focalReady = makeFocal({ focal }, focalEntity);
  const entityAssets = assignAssets(focalEntitySkeletons, grammar, blockout.assetAssembly === 'allowed-after-blockout');
  const ambientEntities = buildAmbientEntities(grammar, entityAssets);
  const props = buildProps(design, gameDesign);
  const layout = buildLayout({ grammar, focal: focalReady, entities: focalEntitySkeletons, route, blockout });
  const assets = selectAssetsFromEntities(focalEntitySkeletons, ambientEntities, grammar);
  const kit = selectKit(grammar, biome);
  const taskBindings = buildTaskBindings(gameDesign, focalReady, allEntitySkeletons, props);
  let composition = buildComposition(focalReady, focalEntitySkeletons, ambientEntities, props, layout);
  composition = curateSceneComposition({
    grammar,
    biome,
    title: design.basicInformation?.topic,
    composition,
  }).composition;
  const visual = buildVisualPlan({
    grammar,
    biome,
    title: design.basicInformation?.topic,
    composition,
  });
  applyVisualAssetSlots(composition, visual);
  const finalAssets = selectAssetsFromEntities(composition.entities, ambientEntities, grammar);
  composition.layout.visual = visual;
  layout.visual = visual;
  const spec = {
    sceneDesignVersion: SCENE_DESIGN_VERSION,
    contract: SCENE_DESIGN_CONTRACT,
    sceneDesignId: `sd-${hash({ designId: design.designId, gameDesignId: gameDesign.gameDesignId, grammar, kind, focalObject: focalObject.objectId })}`,
    learningDesignRef: {
      designId: design.designId,
      designVersion: design.designVersion,
      contract: design.contract,
    },
    gameDesignRef: {
      gameDesignId: gameDesign.gameDesignId,
      gameDesignVersion: gameDesign.gameDesignVersion,
      contract: gameDesign.contract,
    },
    basicInformation: {
      subject: design.basicInformation?.subject || '综合',
      subjectArea: design.basicInformation?.subjectArea || 'other',
      topic: design.basicInformation?.topic || '未命名主题',
      targetAudience: design.basicInformation?.targetAudience || '学习者',
      language: normalized.language,
      grammar,
      biome,
    },
    grammar,
    biome,
    kit,
    focal: focalReady,
    entities: focalEntitySkeletons,
    entityContract: allEntitySkeletons,
    ambientEntities,
    props,
    composition,
    visual,
    layout,
    blockout,
    taskBindings,
    assets: finalAssets,
    quality: {
      ok: false,
      status: 'review',
      errors: [],
      warnings: [],
      checks: [],
      stats: {},
    },
    provenance: {
      generator: 'scene-design-compiler',
      generationMode: meta.generationMode || (draft ? 'draft' : 'deterministic'),
      model: meta.model || '',
      generatedAt: new Date().toISOString(),
      blockoutBeforeAssets: true,
      note: '先校验 blockout，再按 Grammar 兼容性装配 Kit；缺资产时保留程序化几何体。',
    },
    compatibility: {
      renderer: 'game-vite/KnowledgeGame',
      gameSpecCompiler: 'lib/game-spec.js',
      cameraRig: 'unchanged',
      interactionEngine: 'unchanged',
    },
  };
  const quality = auditSceneDesign(spec, { design, gameDesign });
  spec.quality = buildQuality(spec, quality);
  return spec;
}

function normalizePlacementFactor(value) {
  return PROP_PLACEMENTS.includes(value) ? value : 'back';
}

export async function generateSceneDesign(body = {}, options = {}) {
  const normalized = normalizeSceneDesignInput(body);
  const base = compileSceneDesign(normalized, options.draft || null, { generationMode: options.draft ? 'draft' : 'deterministic' });
  if (options.draft) return { design: base, quality: base.quality, meta: { model: 'manual', usage: null } };
  let draft = null;
  let model = null;
  let usage = null;
  let lastError = null;
  const maxAttempts = Math.max(1, Math.min(3, Number(options.maxAttempts) || 2));
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const prompt = sceneDesignPrompt({
        design: normalized.design,
        gameDesign: normalized.gameDesign,
        grammar: base.grammar,
        biome: base.biome,
        focalKind: base.focal.kind,
        entityIds: base.entities.map((entity) => entity.entityId),
        language: normalized.language,
      });
      const response = await chatJSON({
        ...prompt,
        temperature: 0.35,
        maxTokens: Number(options.maxTokens) || 18000,
        timeoutMs: Number(options.timeoutMs) || 180000,
        schema: SCENE_DESIGN_DRAFT_SCHEMA,
        schemaName: 'scene_design_draft',
      });
      draft = response.data;
      model = response.model;
      usage = response.usage;
      const candidate = compileSceneDesign(normalized, draft, {
        generationMode: 'llm',
        model,
      });
      const quality = auditSceneDesign(candidate, normalized);
      if (quality.ok) {
        candidate.quality = buildQuality(candidate, quality);
        return { design: candidate, quality, meta: { model, usage } };
      }
      lastError = quality.errors[0]?.message || 'LLM 场景草稿未通过审计';
    } catch (error) {
      lastError = error.message;
    }
  }
  const fallback = compileSceneDesign(normalized, null, { generationMode: 'fallback', model });
  fallback.provenance.fallbackReason = lastError || 'LLM 场景草稿未通过审计';
  fallback.quality = buildQuality(fallback, auditSceneDesign(fallback, normalized));
  return { design: fallback, quality: fallback.quality, meta: { model, usage, fallback: true } };
}

export function describeSceneDesign(spec) {
  if (!spec) return null;
  return {
    sceneDesignId: spec.sceneDesignId,
    grammar: spec.grammar,
    biome: spec.biome,
    focal: spec.focal ? {
      focalId: spec.focal.focalId,
      kind: spec.focal.kind,
      title: spec.focal.title,
      gameObjectId: spec.focal.gameObjectId,
      renderer: spec.focal.renderer,
    } : null,
    counts: {
      entities: spec.entities?.length || 0,
      interactive: (spec.entities || []).filter((entity) => entity.category === 'interactive').length,
      props: spec.props?.length || 0,
      ambientEntities: spec.ambientEntities?.length || 0,
      assets: spec.assets?.length || 0,
    },
    route: spec.layout?.route?.nodeIds || [],
    blockout: spec.blockout?.assetAssembly || null,
    status: spec.quality?.status || 'review',
  };
}

/* ------------------------------------------------------------------------- */
/* Schema                                                                    */
/* ------------------------------------------------------------------------- */

const str = (minLength = 0, maxLength = 4000) => ({ type: 'string', minLength, maxLength });
const num = (minimum = -1000, maximum = 1000) => ({ type: 'number', minimum, maximum });
const int = (minimum = 0, maximum = 1000) => ({ type: 'integer', minimum, maximum });
const bool = () => ({ type: 'boolean' });
const arr = (items, minItems = 0, maxItems = 60) => ({ type: 'array', items, minItems, maxItems });
const obj = (properties, required = [], additionalProperties = false) => ({ type: 'object', properties, required, additionalProperties });
const position = arr(num(-20, 20), 3, 3);
const feedbackBinding = obj({
  taskId: str(0, 120),
  feedbackRef: str(0, 160),
}, ['taskId', 'feedbackRef']);

const assetSchema = obj({
  assetId: str(1, 100),
  assetType: str(1, 40),
  semanticRole: str(1, 60),
  assetClass: { type: 'string', enum: ['environment', 'educational', 'interactive', 'feedback', 'decoration'] },
  semanticClassLabel: { type: 'object', additionalProperties: true },
  compatibleGrammar: arr(str(1, 40), 1, 15),
  compatibleBiome: arr(str(1, 20), 0, 8),
  supportedInteractions: arr(str(1, 40), 0, 12),
  visualStyle: str(1, 120),
  scale: num(0.1, 5),
  kit: str(0, 60),
  label: str(1, 120),
  purpose: str(0, 300),
  kind: str(1, 20),
});

const entitySchema = obj({
  entityId: str(1, 140),
  label: str(1, 160),
  category: { type: 'string', enum: SCENE_CATEGORIES },
  sceneRole: { type: 'string', enum: ['focal', 'primary', 'support', 'feedback', 'environment', 'decoration'] },
  conceptId: str(0, 120),
  objectiveId: str(0, 80),
  gameObjectId: str(1, 120),
  interactionId: str(0, 80),
  assetId: str(0, 100),
  assetSource: { type: 'string', enum: SCENE_ASSET_SOURCES },
  assetType: str(1, 40),
  semanticRole: str(1, 60),
  supportedInteractions: arr(str(1, 40), 0, 12),
  position,
  scale: num(0.1, 5),
  visualPriority: int(1, 5),
  initialState: str(1, 40),
  feedbackBinding,
  unlockCondition: str(1, 300),
  isFocal: bool(),
}, ['entityId', 'label', 'category', 'sceneRole', 'conceptId', 'objectiveId', 'gameObjectId', 'interactionId', 'assetId', 'assetSource', 'assetType', 'semanticRole', 'supportedInteractions', 'position', 'scale', 'visualPriority', 'initialState', 'feedbackBinding', 'unlockCondition', 'isFocal']);

const ambientSchema = obj({
  id: str(1, 120),
  label: str(1, 160),
  role: str(1, 60),
  assetId: str(0, 100),
  category: str(1, 20),
  position,
  semanticRole: str(1, 60),
  visualPriority: int(1, 5),
  assetType: str(1, 40),
  scale: num(0.1, 5),
}, ['id', 'label', 'role', 'assetId', 'category', 'position', 'semanticRole', 'visualPriority', 'assetType', 'scale']);

const propSchema = obj({
  propId: str(1, 80),
  kind: { type: 'string', enum: ['board', 'label', 'console', 'specimen', 'diagram'] },
  title: str(1, 80),
  body: str(1, 240),
  placement: { type: 'string', enum: PROP_PLACEMENTS },
  semanticRole: { type: 'string', enum: SCENE_PROP_ROLES },
  position,
  visualPriority: int(1, 5),
  boundTaskIds: arr(str(1, 80), 0, 8),
  boundMisconceptionIds: arr(str(1, 80), 0, 8),
}, ['propId', 'kind', 'title', 'body', 'placement', 'semanticRole', 'position', 'visualPriority', 'boundTaskIds', 'boundMisconceptionIds']);

const focalSchema = obj({
  focalId: str(1, 40),
  kind: { type: 'string', enum: SCENE_FOCAL_KINDS },
  title: str(1, 80),
  subtitle: str(0, 180),
  placement: { type: 'string', enum: PROP_PLACEMENTS },
  data: { type: 'object', additionalProperties: true },
  renderer: { type: 'string', enum: unique(Object.values(FOCAL_RENDERERS)) },
  conceptId: str(1, 120),
  objectiveId: str(1, 80),
  gameObjectId: str(1, 120),
  interactionId: str(1, 80),
  semanticRole: str(1, 40),
  assetCategory: str(1, 40),
  visualPriority: int(1, 5),
  requiredState: str(1, 40),
  unlockCondition: str(1, 300),
  sceneEntityId: str(1, 140),
  position,
  rotationY: num(-Math.PI, Math.PI),
  width: num(0.1, 12),
  height: num(0.1, 12),
  depth: num(0.01, 12),
  rationale: str(10, 300),
}, ['focalId', 'kind', 'title', 'subtitle', 'placement', 'data', 'renderer', 'conceptId', 'objectiveId', 'gameObjectId', 'interactionId', 'semanticRole', 'assetCategory', 'visualPriority', 'requiredState', 'unlockCondition', 'sceneEntityId', 'position', 'rotationY', 'width', 'height', 'depth', 'rationale']);

const kitSchema = obj({
  kitId: str(1, 80),
  grammar: { type: 'string', enum: SCENE_GRAMMARS },
  biome: { type: 'string', enum: SCENE_BIOMES },
  palette: arr({ type: 'string', pattern: '^#[0-9a-fA-F]{6}$' }, 3, 5),
  materials: arr(str(1, 80), 1, 6),
  assetIds: arr(str(1, 100), 0, 12),
}, ['kitId', 'grammar', 'biome', 'palette', 'materials', 'assetIds']);

const layoutSchema = obj({
  grammar: { type: 'string', enum: SCENE_GRAMMARS },
  coordinateSystem: { type: 'string', enum: ['threejs-y-up'] },
  bounds: obj({ x: arr(num(-20, 20), 2, 2), z: arr(num(-20, 20), 2, 2) }, ['x', 'z']),
  focal: obj({ position, rotationY: num(-Math.PI, Math.PI), size: arr(num(0.1, 12), 3, 3) }, ['position', 'rotationY', 'size']),
  nodes: arr(obj({ entityId: str(1, 140), position, category: { type: 'string', enum: SCENE_CATEGORIES } }, ['entityId', 'position', 'category']), 1, 60),
  route: obj({ nodeIds: arr(str(1, 140), 1, 8), playerStart: position, width: num(0.1, 4), minNodeDistance: num(0, 20) }, ['nodeIds', 'playerStart', 'width', 'minNodeDistance']),
  cameraFrame: { type: 'object', additionalProperties: true },
  uiSafeArea: { type: 'object', additionalProperties: true },
  projection: { type: 'object', additionalProperties: true },
  visual: { type: 'object', additionalProperties: true },
  checks: arr(obj({ code: str(1, 80), status: { type: 'string', enum: ['pass', 'fail'] }, detail: str(0, 300) }, ['code', 'status', 'detail']), 0, 12),
}, ['grammar', 'coordinateSystem', 'bounds', 'focal', 'nodes', 'route', 'cameraFrame', 'uiSafeArea', 'projection', 'checks']);

const blockoutSchema = obj({
  stage: { type: 'string', enum: ['validated'] },
  unit: { type: 'string', enum: ['meter'] },
  coordinateSystem: { type: 'string', enum: ['threejs-y-up'] },
  focalBox: obj({ width: num(0.1, 12), height: num(0.1, 12), depth: num(0.01, 12), position, rotationY: num(-Math.PI, Math.PI) }, ['width', 'height', 'depth', 'position', 'rotationY']),
  entities: arr(obj({ entityId: str(1, 140), category: { type: 'string', enum: SCENE_CATEGORIES }, center: position, footprint: arr(num(0.1, 10), 2, 2), height: num(0.1, 10), interactionRadius: num(0, 5), visualPriority: int(1, 5) }, ['entityId', 'category', 'center', 'footprint', 'height', 'interactionRadius', 'visualPriority']), 0, 60),
  route: { type: 'object', additionalProperties: true },
  camera: { type: 'object', additionalProperties: true },
  uiSafeArea: { type: 'object', additionalProperties: true },
  metrics: { type: 'object', additionalProperties: true },
  checks: arr(obj({ code: str(1, 80), status: { type: 'string', enum: ['pass', 'fail'] }, detail: str(0, 300) }, ['code', 'status', 'detail']), 0, 12),
  assetAssembly: { type: 'string', enum: ['allowed-after-blockout', 'blocked'] },
}, ['stage', 'unit', 'coordinateSystem', 'focalBox', 'entities', 'route', 'camera', 'uiSafeArea', 'metrics', 'checks', 'assetAssembly']);

const bindingSchema = obj({
  taskId: str(1, 80),
  levelId: str(1, 80),
  interactionType: str(1, 60),
  mode: { type: 'string', enum: ['exploration', 'simulation', 'challenge'] },
  focalObjectId: str(1, 120),
  primaryObjectIds: arr(str(1, 120), 0, 12),
  feedbackObjectIds: arr(str(1, 120), 0, 12),
  sceneObjectIds: arr(str(1, 140), 0, 24),
  propIds: arr(str(1, 80), 0, 8),
  executionStatus: { type: 'string', enum: ['playable', 'planned', 'unsupported'] },
  bindingStatus: { type: 'string', enum: ['bound', 'missing-object'] },
  inputSchema: { type: 'object', additionalProperties: true },
  action: str(1, 60),
  actions: arr(str(1, 60), 1, 12),
  submitAction: str(1, 60),
  validationRef: str(0, 80),
  stateTransition: obj({ initial: str(1, 40), onSuccess: str(1, 40), onFailure: str(1, 40) }, ['initial', 'onSuccess', 'onFailure']),
  feedbackRef: str(1, 100),
  evidenceFields: arr(str(1, 80), 0, 12),
}, ['taskId', 'levelId', 'interactionType', 'mode', 'focalObjectId', 'primaryObjectIds', 'feedbackObjectIds', 'sceneObjectIds', 'propIds', 'executionStatus', 'bindingStatus', 'inputSchema', 'action', 'actions', 'submitAction', 'validationRef', 'stateTransition', 'feedbackRef']);

const qualitySchema = obj({
  ok: bool(),
  status: { type: 'string', enum: ['pass', 'review', 'fail'] },
  errors: arr(obj({ code: str(1, 80), message: str(1, 500), detail: str(0, 500) }, ['code', 'message', 'detail']), 0, 200),
  warnings: arr(obj({ code: str(1, 80), message: str(1, 500), detail: str(0, 500) }, ['code', 'message', 'detail']), 0, 200),
  checks: arr(obj({ id: str(1, 80), status: { type: 'string', enum: ['pass', 'warn', 'fail'] }, detail: str(0, 300) }, ['id', 'status', 'detail']), 0, 200),
  stats: { type: 'object', additionalProperties: true },
  visual: { type: 'object', additionalProperties: true },
}, ['ok', 'status', 'errors', 'warnings', 'checks', 'stats']);

export const SCENE_DESIGN_SCHEMA = obj({
  sceneDesignVersion: { type: 'string', enum: [SCENE_DESIGN_VERSION] },
  contract: { type: 'string', enum: [SCENE_DESIGN_CONTRACT] },
  sceneDesignId: { type: 'string', pattern: '^sd-[a-f0-9]{12}$' },
  learningDesignRef: obj({ designId: str(1, 40), designVersion: str(1, 20), contract: str(1, 40) }, ['designId', 'designVersion', 'contract']),
  gameDesignRef: obj({ gameDesignId: str(1, 40), gameDesignVersion: str(1, 20), contract: str(1, 40) }, ['gameDesignId', 'gameDesignVersion', 'contract']),
  basicInformation: obj({ subject: str(1, 60), subjectArea: str(1, 60), topic: str(1, 500), targetAudience: str(1, 60), language: { type: 'string', enum: ['zh-CN', 'en-US'] }, grammar: { type: 'string', enum: SCENE_GRAMMARS }, biome: { type: 'string', enum: SCENE_BIOMES } }, ['subject', 'subjectArea', 'topic', 'targetAudience', 'language', 'grammar', 'biome']),
  grammar: { type: 'string', enum: SCENE_GRAMMARS },
  biome: { type: 'string', enum: SCENE_BIOMES },
  kit: kitSchema,
  focal: focalSchema,
  visual: { type: 'object', additionalProperties: true },
  entities: arr(entitySchema, 1, 60),
  entityContract: arr(entitySchema, 1, 60),
  ambientEntities: arr(ambientSchema, 0, 8),
  props: arr(propSchema, 0, 4),
  composition: obj({ focal: { type: 'object', additionalProperties: true }, props: arr({ type: 'object', additionalProperties: true }, 0, 4), entities: arr(entitySchema, 0, 60), ambientEntities: arr(ambientSchema, 0, 8), layout: { type: 'object', additionalProperties: true } }, ['focal', 'props', 'entities', 'ambientEntities', 'layout']),
  layout: layoutSchema,
  blockout: blockoutSchema,
  taskBindings: arr(bindingSchema, 1, 20),
  assets: arr(assetSchema, 0, 30),
  quality: qualitySchema,
  provenance: obj({ generator: str(1, 80), generationMode: str(1, 20), model: str(0, 100), generatedAt: str(1, 40), blockoutBeforeAssets: bool(), note: str(0, 300), fallbackReason: str(0, 500) }, ['generator', 'generationMode', 'generatedAt', 'blockoutBeforeAssets', 'note'], true),
  compatibility: obj({ renderer: str(1, 80), gameSpecCompiler: str(1, 80), cameraRig: str(1, 40), interactionEngine: str(1, 40) }, ['renderer', 'gameSpecCompiler', 'cameraRig', 'interactionEngine']),
}, ['sceneDesignVersion', 'contract', 'sceneDesignId', 'learningDesignRef', 'gameDesignRef', 'basicInformation', 'grammar', 'biome', 'kit', 'focal', 'entities', 'ambientEntities', 'props', 'composition', 'layout', 'blockout', 'taskBindings', 'assets', 'quality', 'provenance', 'compatibility']);

export const SCENE_DESIGN_DRAFT_SCHEMA = obj({
  focal: obj({
    kind: { type: 'string', enum: SCENE_FOCAL_KINDS },
    title: str(2, 80),
    subtitle: str(0, 180),
    placement: { type: 'string', enum: PROP_PLACEMENTS },
    data: { type: 'object', additionalProperties: true },
    rationale: str(10, 300),
  }, ['kind', 'title', 'subtitle', 'placement', 'data', 'rationale']),
  props: arr(obj({
    kind: { type: 'string', enum: ['board', 'label', 'console', 'specimen', 'diagram'] },
    title: str(1, 80),
    body: str(1, 240),
    placement: { type: 'string', enum: PROP_PLACEMENTS },
    rationale: str(0, 200),
  }, ['kind', 'title', 'body', 'placement']), 0, 4),
  assetChoices: arr(obj({
    entityId: str(1, 140),
    assetId: str(0, 100),
    rationale: str(0, 200),
  }, ['entityId', 'assetId']), 0, 40),
  layoutNotes: str(0, 500),
}, ['focal', 'props']);

export function sceneDesignSchema() {
  return SCENE_DESIGN_SCHEMA;
}
