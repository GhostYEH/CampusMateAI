/**
 * Scene visual system (Agent F).
 *
 * This module is deliberately independent from CameraRig, Three.js, and the
 * game loop.  It defines the greybox contract, five-layer visual hierarchy,
 * theme/asset matching, and executable scene-quality checks that Scene Design
 * and the 2.5D runtime can both consume.
 */

import { assetSemanticsById, assetsForGrammar } from './asset-semantics.js';

const STAGE = Object.freeze({ width: 18, depth: 14, unit: 'meter' });
const UI_SAFE = Object.freeze({ top: 0.16, bottom: 0.13, left: 0.07, right: 0.07 });

export const VISUAL_HIERARCHY = Object.freeze([
  { level: 1, id: 'focal', label: '核心教学对象', priority: 1, maxCount: 1, color: '#f5c15a' },
  { level: 2, id: 'interactive', label: '交互对象与任务目标', priority: 2, maxCount: 6, color: '#4ed7c8' },
  { level: 3, id: 'auxiliary', label: '辅助教学信息', priority: 3, maxCount: 4, color: '#78a9d4' },
  { level: 4, id: 'environment', label: '环境结构', priority: 4, maxCount: 4, color: '#3d5268' },
  { level: 5, id: 'decoration', label: '装饰物', priority: 5, maxCount: 3, color: '#253545' },
]);

export const ASSET_CLASSES = Object.freeze([
  { id: 'environment', label: 'Environment', zh: '环境资产', color: '#3d5268' },
  { id: 'educational', label: 'Educational Objects', zh: '教学对象', color: '#f5c15a' },
  { id: 'interactive', label: 'Interactive Objects', zh: '交互对象', color: '#4ed7c8' },
  { id: 'feedback', label: 'Feedback Objects', zh: '反馈对象', color: '#ff8b6b' },
  { id: 'decoration', label: 'Decoration', zh: '装饰资产', color: '#253545' },
]);

const THEMES = Object.freeze({
  'math-lab': {
    label: '矩阵实验工坊',
    grammars: ['workshop', 'laboratory', 'studio'],
    arena: 'math-hall',
    floor: 'matrix-grid',
    palette: { background: '#07141a', floor: '#10272e', primary: '#4ed7c8', accent: '#e3ad4f', soft: '#dffcf4' },
    environment: ['参数灯柱', '演算侧屏', '行变换操作台'],
    focalStyle: 'board',
    decorBudget: 2,
    assetSlots: {
      environment: ['model.workshop-screen-hanging-wide'],
      educational: [],
      interactive: [],
      feedback: [],
      decoration: [],
    },
  },
  'physics-lab': {
    label: '力学实验舱',
    grammars: ['laboratory', 'training-ground'],
    arena: 'physics-bay',
    floor: 'measurement-grid',
    palette: { background: '#06111f', floor: '#122638', primary: '#55c7ff', accent: '#ff9b4a', soft: '#dff4ff' },
    environment: ['力学轨道', '滑轮配重架', '测量标尺'],
    focalStyle: 'apparatus',
    decorBudget: 2,
    assetSlots: {
      environment: ['model.lab-display', 'model.lab-console'],
      educational: ['model.lab-monitor'],
      interactive: ['model.lab-container', 'model.lab-console'],
      feedback: [],
      decoration: ['model.lab-pipe'],
    },
  },
  'chemistry-lab': {
    label: '反应与平衡实验舱',
    grammars: ['laboratory'],
    arena: 'chemistry-bench',
    floor: 'tile-grid',
    palette: { background: '#071711', floor: '#102a20', primary: '#64e0ae', accent: '#f1b35b', soft: '#e7fff4' },
    environment: ['通风橱', '试剂架', '反应台'],
    focalStyle: 'apparatus',
    decorBudget: 2,
    assetSlots: {
      environment: ['model.lab-display', 'model.lab-pipe'],
      educational: ['model.lab-monitor'],
      interactive: ['model.lab-container', 'model.lab-console'],
      feedback: [],
      decoration: ['image.lab-hub-backdrop'],
    },
  },
  'history-archive': {
    label: '历史档案馆',
    grammars: ['archive', 'museum'],
    arena: 'archive-hall',
    floor: 'parquet',
    palette: { background: '#1b130e', floor: '#3b2a1b', primary: '#d1a25e', accent: '#9f4c3d', soft: '#f0dfc2' },
    environment: ['档案书架', '阅览长桌', '拱窗立柱'],
    focalStyle: 'board',
    decorBudget: 2,
    assetSlots: {
      environment: ['image.archive-hall-backdrop', 'model.archive-bookcase', 'model.archive-bookcase-open'],
      educational: ['model.archive-books', 'model.archive-lamp'],
      interactive: ['model.archive-desk', 'model.archive-books'],
      feedback: [],
      decoration: ['model.archive-chair'],
    },
  },
  'programming-studio': {
    label: '编程演播工作室',
    grammars: ['studio'],
    arena: 'programming-studio',
    floor: 'cable-grid',
    palette: { background: '#070b17', floor: '#111c2c', primary: '#5ad7ff', accent: '#b18cff', soft: '#e4f3ff' },
    environment: ['监视屏墙', '导播工作台', '线缆桥架'],
    focalStyle: 'board',
    decorBudget: 2,
    assetSlots: {
      environment: ['model.control-screen', 'model.studio-studio-screen-hanging'],
      educational: ['model.studio-studio-monitor-flat'],
      interactive: ['model.control-terminal', 'model.studio-studio-desk'],
      feedback: [],
      decoration: ['model.studio-studio-floor-lamp'],
    },
  },
  'language-theater': {
    label: '语言剧场',
    grammars: ['theater'],
    arena: 'language-theater',
    floor: 'stage-wood',
    palette: { background: '#170d12', floor: '#3a1d22', primary: '#e5b56b', accent: '#9f3d4f', soft: '#fff0dc' },
    environment: ['舞台拱', '侧幕', '脚灯'],
    focalStyle: 'board',
    decorBudget: 2,
    assetSlots: {
      environment: ['model.theater-stage-curtain', 'model.theater-stage-arch'],
      educational: ['model.theater-stage-lantern'],
      interactive: ['model.theater-theater-bench'],
      feedback: [],
      decoration: ['model.theater-stage-pillar'],
    },
  },
  'default-lab': {
    label: '知识实验台',
    grammars: ['laboratory', 'district', 'job-site', 'observatory', 'spiral-tower', 'bazaar', 'debate-hall', 'memory-palace', 'archipelago'],
    arena: 'studio',
    floor: 'grid',
    palette: { background: '#070a13', floor: '#162033', primary: '#4ed7c8', accent: '#f5c15a', soft: '#e6fbf6' },
    environment: ['中央平台', '侧屏', '边界灯'],
    focalStyle: 'board',
    decorBudget: 2,
    assetSlots: { environment: [], educational: [], interactive: [], feedback: [], decoration: [] },
  },
});

const THEME_ALIASES = Object.freeze({
  matrix: 'math-lab',
  math: 'math-lab',
  mathematics: 'math-lab',
  physics: 'physics-lab',
  chemistry: 'chemistry-lab',
  history: 'history-archive',
  archive: 'history-archive',
  programming: 'programming-studio',
  computer: 'programming-studio',
  language: 'language-theater',
  theater: 'language-theater',
});

function textOf(value) {
  return typeof value === 'string' ? value.normalize('NFKC') : '';
}

export function themeDefinition(themeId) {
  return THEMES[themeId] || THEMES['default-lab'];
}

export function inferVisualTheme({ grammar = 'laboratory', biome = '', title = '', focal = null } = {}) {
  const topic = [
    title,
    focal?.title,
    focal?.subtitle,
    focal?.data?.label,
    focal?.data?.state,
    ...(Array.isArray(focal?.data?.parts) ? focal.data.parts.map((part) => part?.label) : []),
  ].map(textOf).join(' ');
  if (/矩阵|线性代数|行列式|向量空间|行变换|高斯消元/.test(topic)) return 'math-lab';
  if (/化学|反应|分子|原子|溶液|催化|活化|平衡常数|试剂/.test(topic)) return 'chemistry-lab';
  if (/物理|力学|牛顿|运动|加速度|受力|速度|能量|电磁|光学|实验装置/.test(topic)) return 'physics-lab';
  if (grammar === 'archive' || grammar === 'museum') return 'history-archive';
  if (grammar === 'studio') return 'programming-studio';
  if (grammar === 'theater') return 'language-theater';
  if (grammar === 'workshop') return 'math-lab';
  if (grammar === 'laboratory') return 'physics-lab';
  return 'default-lab';
}

export function resolveVisualTheme(scene = {}) {
  const composition = scene.composition || {};
  const explicit = scene.visual?.themeId || composition.layout?.visual?.themeId;
  const id = THEME_ALIASES[explicit] || explicit || inferVisualTheme({
    grammar: scene.grammar,
    biome: scene.biome,
    title: scene.title || composition.focal?.title,
    focal: composition.focal,
  });
  const definition = themeDefinition(id);
  return { id, ...definition };
}

function entityPosition(entity) {
  return Array.isArray(entity?.position) ? entity.position.map(Number) : [0, 0, 0];
}

function footprint(entity) {
  if (entity?.category === 'interactive') return [1.2, 1.0];
  if (entity?.category === 'educational') return [1.05, 0.8];
  if (entity?.category === 'feedback') return [0.72, 0.6];
  if (entity?.category === 'environment') return [1.3, 1.1];
  return [0.8, 0.7];
}

function rectOverlap(a, b, padding = 0) {
  return Math.abs(a.x - b.x) < (a.w + b.w) / 2 + padding
    && Math.abs(a.z - b.z) < (a.d + b.d) / 2 + padding;
}

function pct(value) {
  return Math.round(value * 100) / 100;
}

function focalScreenText(scene) {
  const focal = scene.composition?.focal || {};
  const data = focal.data || {};
  const title = textOf(focal.title);
  const subtitle = textOf(focal.subtitle);
  const rows = Array.isArray(data.matrix) ? data.matrix.length : 0;
  const cols = Array.isArray(data.matrix?.[0]) ? data.matrix[0].length : 0;
  const nodes = Array.isArray(data.nodes) ? data.nodes.length : 0;
  const maxNode = nodes ? Math.max(...data.nodes.map((node) => textOf(node?.label || node).length)) : 0;
  const lines = Math.max(1, Math.ceil(title.length / 22));
  const estimatedPx = Math.min(64, Math.floor(2048 / Math.max(18, title.length + 2)));
  return {
    titleLength: title.length,
    subtitleLength: subtitle.length,
    matrixRows: rows,
    matrixColumns: cols,
    nodeCount: nodes,
    maxNodeLength: maxNode,
    titleLines: lines,
    estimatedTitlePx: estimatedPx,
    read: title.length <= 40 && subtitle.length <= 120 && rows <= 6 && cols <= 6 && nodes <= 12 && maxNode <= 90,
  };
}

export function buildGreyboxPlan(scene = {}) {
  const composition = scene.composition || {};
  const focal = composition.focal || {};
  const frame = composition.layout?.focal || {};
  const focalPos = Array.isArray(frame.position) ? frame.position.map(Number) : [0, 1.55, -5.1];
  const focalSize = Array.isArray(frame.size) ? frame.size.map(Number) : [7, 3.4, 0.14];
  const entities = Array.isArray(composition.entities) ? composition.entities : [];
  const nodes = Array.isArray(composition.layout?.nodes) ? composition.layout.nodes : [];
  const routeIds = new Set(composition.layout?.route?.nodeIds || []);
  const nonFocal = entities.filter((entity) => !entity.isFocal && entity.entityId !== focal.sceneEntityId);
  const layers = Object.fromEntries(VISUAL_HIERARCHY.map((layer) => [layer.id, []]));
  for (const entity of entities) {
    if (entity.isFocal) layers.focal.push({ entityId: entity.entityId, label: entity.label, position: entityPosition(entity), role: 'focal' });
    else if (entity.category === 'interactive') layers.interactive.push({ entityId: entity.entityId, label: entity.label, position: entityPosition(entity), role: 'interactive' });
    else if (entity.category === 'educational') layers.auxiliary.push({ entityId: entity.entityId, label: entity.label, position: entityPosition(entity), role: 'auxiliary' });
    else if (entity.category === 'environment') layers.environment.push({ entityId: entity.entityId, label: entity.label, position: entityPosition(entity), role: 'environment' });
    else layers.decoration.push({ entityId: entity.entityId, label: entity.label, position: entityPosition(entity), role: 'decoration' });
  }
  const routeNodes = nodes.length
    ? nodes
    : layers.interactive.filter((node) => routeIds.has(node.entityId)).map((node) => ({ entityId: node.entityId, position: node.position }));
  let minNodeDistance = Infinity;
  for (let i = 0; i < routeNodes.length; i += 1) {
    for (let j = i + 1; j < routeNodes.length; j += 1) {
      minNodeDistance = Math.min(minNodeDistance, Math.hypot(
        routeNodes[i].position[0] - routeNodes[j].position[0],
        routeNodes[i].position[2] - routeNodes[j].position[2],
      ));
    }
  }
  if (!Number.isFinite(minNodeDistance)) minNodeDistance = 0;
  const focalCenterRatio = Math.abs(focalPos[0]) / (STAGE.width / 2);
  const focalWidthRatio = focalSize[0] / STAGE.width;
  const focalHeightRatio = focalSize[1] / STAGE.depth;
  const nearFocal = nonFocal.filter((entity) => {
    const [x, , z] = entityPosition(entity);
    return Math.hypot(x - focalPos[0], z - focalPos[2]) < Math.max(1.2, focalSize[0] / 2 - 0.5);
  });
  const occluders = nonFocal.filter((entity) => {
    const [x, , z] = entityPosition(entity);
    return Math.abs(x - focalPos[0]) < focalSize[0] / 2 + 0.4
      && z > focalPos[2] + 0.4 && z < focalPos[2] + 3.4;
  });
  const overlapPairs = [];
  for (let i = 0; i < nonFocal.length; i += 1) {
    for (let j = i + 1; j < nonFocal.length; j += 1) {
      const a = nonFocal[i];
      const b = nonFocal[j];
      if (['decoration', 'environment'].includes(a.category) || ['decoration', 'environment'].includes(b.category)) continue;
      const [ax, , az] = entityPosition(a);
      const [bx, , bz] = entityPosition(b);
      const [aw, ad] = footprint(a);
      const [bw, bd] = footprint(b);
      if (rectOverlap({ x: ax, z: az, w: aw, d: ad }, { x: bx, z: bz, w: bw, d: bd }, 0.12)) {
        overlapPairs.push(`${a.entityId} × ${b.entityId}`);
      }
    }
  }
  const outside = nonFocal.filter((entity) => {
    const [x, , z] = entityPosition(entity);
    return Math.abs(x) > STAGE.width / 2 - 0.4 || Math.abs(z) > STAGE.depth / 2 - 0.4;
  });
  const routeSafe = routeNodes.every((node) => Math.abs(node.position[0]) <= 6.9 && node.position[2] >= -4.9 && node.position[2] <= 5.3);
  const checks = [
    { code: 'stage-bounds', ok: STAGE.width <= 20 && STAGE.depth <= 16, detail: `舞台 ${STAGE.width}×${STAGE.depth}m，落在固定等距相机可见范围` },
    { code: 'focal-center', ok: focalCenterRatio <= 0.22, detail: `focal 横向偏移 ${pct(focalCenterRatio)}，需 <= 0.22` },
    { code: 'focal-prominence', ok: focalWidthRatio >= 0.15 && focalHeightRatio >= 0.12, detail: `focal 尺寸占比 ${pct(focalWidthRatio)}×${pct(focalHeightRatio)}，需 >= 0.15×0.12` },
    { code: 'focal-clearance', ok: nearFocal.length === 0, detail: nearFocal.length ? `focal 周围过近：${nearFocal.map((entity) => entity.entityId).join(', ')}` : 'focal 周围留白充足' },
    { code: 'focal-occlusion', ok: occluders.length === 0, detail: occluders.length ? `focal 前方通道遮挡：${occluders.map((entity) => entity.entityId).join(', ')}` : 'focal 前方无近景遮挡' },
    { code: 'entity-overlap', ok: overlapPairs.length === 0, detail: overlapPairs.length ? `重要对象重叠：${overlapPairs.slice(0, 4).join(', ')}` : '重要对象无平面重叠' },
    { code: 'entity-bounds', ok: outside.length === 0, detail: outside.length ? `越界对象：${outside.map((entity) => entity.entityId).join(', ')}` : '全部对象在舞台边界内' },
    { code: 'route-spacing', ok: routeNodes.length < 2 || minNodeDistance >= 1.15, detail: `route 最小节点间距 ${minNodeDistance.toFixed(2)}m，需 >= 1.15m` },
    { code: 'route-safe', ok: routeSafe, detail: 'route 节点避开 UI 边缘与侧牌区域' },
    { code: 'decor-budget', ok: layers.decoration.length <= 3, detail: `装饰对象 ${layers.decoration.length} 个，预算 <= 3` },
  ];
  return {
    version: '1.0',
    stage: { ...STAGE, shape: 'camera-safe-rectangle' },
    focal: { position: focalPos, size: focalSize, role: 'primary', visualPriority: 1 },
    layers,
    route: { nodes: routeNodes, minNodeDistance: pct(minNodeDistance) },
    uiSafeArea: UI_SAFE,
    checks,
    assetAssembly: checks.every((check) => check.ok) ? 'allowed-after-greybox' : 'blocked',
  };
}

function assetExists(assetId, grammar) {
  try {
    const asset = assetSemanticsById().get(assetId);
    if (!asset) return false;
    return asset.compatibleGrammar.includes('*') || asset.compatibleGrammar.includes(grammar);
  } catch {
    return false;
  }
}

export function buildAssetPlan(theme, grammar) {
  const slots = theme.assetSlots || {};
  const plan = {};
  for (const assetClass of ASSET_CLASSES) {
    const themeCandidates = Array.isArray(slots[assetClass.id]) ? slots[assetClass.id] : [];
    const semanticCandidates = assetsForGrammar(grammar)
      .filter((asset) => asset.assetClass === assetClass.id)
      .map((asset) => asset.assetId)
      .slice(0, 3);
    const candidates = themeCandidates.length ? themeCandidates : semanticCandidates;
    const limit = assetClass.id === 'decoration' ? Number(theme.decorBudget || 0) : assetClass.id === 'environment' ? 2 : 4;
    plan[assetClass.id] = {
      label: assetClass.label,
      assets: candidates.slice(0, Math.max(0, limit)).map((assetId) => ({
        assetId,
        compatible: assetExists(assetId, grammar),
        source: assetExists(assetId, grammar) ? (themeCandidates.length ? 'kit-theme' : 'kit-semantic-fallback') : 'procedural-fallback',
      })),
      fallback: `procedural.${assetClass.id}`,
    };
  }
  return plan;
}


/**
 * Bind the visual plan's semantic asset slots back to the curated composition.
 * This keeps the five asset classes authoritative at runtime instead of letting
 * the generic entity scorer pull a decoration model into a teaching slot.
 */
export function applyVisualAssetSlots(composition = {}, visual = {}) {
  const plan = visual.assetPlan || {};
  const assets = assetSemanticsById();
  const categoryToClass = {
    educational: 'educational',
    interactive: 'interactive',
    feedback: 'feedback',
    environment: 'environment',
    decoration: 'decoration',
  };
  const cursor = {};
  for (const entity of composition.entities || []) {
    if (entity.isFocal) continue;
    const assetClass = categoryToClass[entity.category];
    const slot = assetClass ? plan[assetClass] : null;
    if (!slot) continue;
    const candidates = (slot.assets || [])
      .filter((item) => item.compatible && assets.has(item.assetId))
      .map((item) => assets.get(item.assetId));
    if (!candidates.length) {
      entity.assetId = '';
      entity.assetSource = 'procedural';
      continue;
    }
    const index = cursor[assetClass] || 0;
    cursor[assetClass] = index + 1;
    const asset = candidates[index % candidates.length];
    entity.assetId = asset.assetId;
    entity.assetSource = 'kit';
    entity.assetType = asset.assetType;
    entity.scale = asset.scale;
    entity.semanticRole = asset.semanticRole;
  }
  return composition;
}

export function buildVisualPlan(scene = {}) {
  const theme = resolveVisualTheme(scene);
  const greybox = buildGreyboxPlan(scene);
  const assetPlan = buildAssetPlan(theme, scene.grammar || 'laboratory');
  const focal = scene.composition?.focal || {};
  const text = focalScreenText(scene);
  const hierarchyCompliance = (scene.composition?.entities || []).every((entity) => {
    if (entity.isFocal) return Number(entity.visualPriority) === 1;
    if (entity.category === 'interactive') return Number(entity.visualPriority) <= 2;
    if (entity.category === 'educational') return Number(entity.visualPriority) <= 3;
    if (entity.category === 'feedback') return Number(entity.visualPriority) <= 2;
    if (entity.category === 'environment') return Number(entity.visualPriority) === 4;
    return Number(entity.visualPriority) === 5;
  });
  const checks = [
    ...greybox.checks,
    { code: 'theme-match', ok: theme.grammars.includes(scene.grammar || 'laboratory'), detail: `${theme.label} 匹配 grammar=${scene.grammar || 'laboratory'}、biome=${scene.biome || 'unspecified'}` },
    { code: 'hierarchy-priority', ok: hierarchyCompliance, detail: 'focal=1，交互=2，辅助=3，环境=4，装饰=5' },
    { code: 'board-text', ok: text.read, detail: `标题 ${text.titleLength} 字、矩阵 ${text.matrixRows}×${text.matrixColumns}、节点 ${text.nodeCount}，需在板面可读范围内` },
    { code: 'asset-compatibility', ok: Object.values(assetPlan).every((slot) => slot.assets.every((asset) => asset.compatible || asset.source === 'procedural-fallback')), detail: 'Kit 资产必须与当前 Grammar 兼容；不兼容项使用程序化回退' },
  ];
  return {
    version: '1.0',
    themeId: theme.id,
    label: theme.label,
    arena: theme.arena,
    floor: theme.floor,
    palette: theme.palette,
    hierarchy: VISUAL_HIERARCHY,
    environment: theme.environment,
    focalStyle: theme.focalStyle,
    decorBudget: theme.decorBudget,
    greybox,
    assetPlan,
    text,
    checks,
    ok: checks.every((check) => check.ok),
  };
}

export function auditSceneVisual(scene = {}) {
  const plan = buildVisualPlan(scene);
  const failing = plan.checks.filter((check) => !check.ok);
  return {
    ok: failing.length === 0,
    themeId: plan.themeId,
    label: plan.label,
    checks: plan.checks,
    failing: failing.map((check) => check.code),
    greybox: plan.greybox,
    assetPlan: plan.assetPlan,
    text: plan.text,
  };
}

export function createVisualPlanForScene(scene) {
  return buildVisualPlan(scene);
}

const AUXILIARY_SLOTS = Object.freeze([
  [-7.0, -3.8], [-7.0, -1.2], [7.0, -3.8], [7.0, -1.2],
  [-7.0, 1.2], [7.0, 1.2],
]);
const FEEDBACK_SLOTS = Object.freeze([[-3.65, 4.15], [3.65, 4.15]]);
const ENVIRONMENT_SLOTS = Object.freeze([[-7.15, 5.0], [7.15, 5.0], [-7.15, -5.0], [7.15, -5.0]]);
const DECORATION_SLOTS = Object.freeze([[-7.25, 4.35], [7.25, 4.35]]);

function withPosition(entity, position) {
  return { ...entity, position: [position[0], entity.position?.[1] ?? 0.22, position[1]] };
}

/**
 * Enforce the five-layer visual budget on a SceneDesign/GameSpec composition.
 * Route objects are never dropped: they carry the task order. Non-route
 * educational objects become auxiliary side markers, not focal competitors.
 */
export function curateSceneComposition(scene = {}) {
  const composition = scene.composition || {};
  const entities = Array.isArray(composition.entities) ? composition.entities.slice() : [];
  if (!entities.length) return scene;
  const focal = composition.focal || {};
  const routeIds = new Set([
    ...(composition.layout?.route?.nodeIds || []),
    ...(composition.layout?.nodes || []).map((node) => node.entityId),
  ]);
  const focalEntity = entities.find((entity) => entity.isFocal)
    || entities.find((entity) => entity.entityId === focal.sceneEntityId);
  const others = entities.filter((entity) => entity !== focalEntity && !entity.isFocal);
  const routeInteractive = others.filter((entity) => entity.category === 'interactive' && routeIds.has(entity.entityId)).slice(0, 6);
  const feedback = others.filter((entity) => entity.category === 'feedback').slice(0, 2);
  const educational = others.filter((entity) => entity.category === 'educational').slice(0, 4);
  const environment = others.filter((entity) => entity.category === 'environment').slice(0, 2);
  const decoration = others.filter((entity) => entity.category === 'decoration').slice(0, 2);

  const auxiliary = educational.map((entity, index) => withPosition({
    ...entity,
    visualPriority: 3,
    sceneRole: 'support',
  }, AUXILIARY_SLOTS[index % AUXILIARY_SLOTS.length]));
  const feedbackPlaced = feedback.map((entity, index) => withPosition({
    ...entity,
    visualPriority: 2,
    sceneRole: 'feedback',
  }, FEEDBACK_SLOTS[index % FEEDBACK_SLOTS.length]));
  const focalZ = Number(composition.layout?.focal?.position?.[2] ?? -5.1);
  const routePlaced = routeInteractive.map((entity) => {
    const position = entityPosition(entity);
    // Keep task gates out of the focal sightline.  A gate close to the center
    // of the board reads as an occluder even when its floor footprint is small.
    if (Math.abs(position[0]) < 3.9 && position[2] < focalZ + 3.4) {
      position[0] = (position[0] >= 0 ? 1 : -1) * 4.6;
      position[2] = focalZ + 2.2;
    }
    return {
      ...entity,
      position,
      visualPriority: 2,
      sceneRole: 'primary',
    };
  });
  const environmentPlaced = environment.map((entity, index) => withPosition({
    ...entity,
    visualPriority: 4,
  }, ENVIRONMENT_SLOTS[index % ENVIRONMENT_SLOTS.length]));
  const decorationPlaced = decoration.map((entity, index) => withPosition({
    ...entity,
    visualPriority: 5,
  }, DECORATION_SLOTS[index % DECORATION_SLOTS.length]));
  const kept = [focalEntity, ...routePlaced, ...feedbackPlaced, ...auxiliary, ...environmentPlaced, ...decorationPlaced].filter(Boolean);
  const keptRouteIds = kept.filter((entity) => entity.category === 'interactive').slice(0, 6).map((entity) => entity.entityId);
  const keptById = new Map(kept.map((entity) => [entity.entityId, entity]));
  const layout = {
    ...(composition.layout || {}),
    nodes: (composition.layout?.nodes || [])
      .filter((node) => keptRouteIds.includes(node.entityId))
      .map((node) => ({ ...node, position: keptById.get(node.entityId)?.position ?? node.position })),
    route: {
      ...(composition.layout?.route || {}),
      nodeIds: keptRouteIds,
    },
  };
  return {
    ...scene,
    composition: {
      ...composition,
      entities: kept,
      layout,
    },
  };
}
