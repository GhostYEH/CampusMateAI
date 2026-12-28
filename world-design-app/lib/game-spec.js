import { normalizeBranchRounds } from './branch-rules.js';
import { routeTargets } from './gameplay-rules.js';
import { CPU_STATIONS, normalizeCpuRounds } from './cpu-spec.js';
import { publicAssets } from './asset-catalog.js';

const ROUTE_MIN_NODES = 3;
const ROUTE_MAX_NODES = 6;
const ALLOWED_AUDIENCES = new Set([
  'k12-primary',
  'k12-junior',
  'k12-senior',
  'undergraduate',
  'graduate',
  'professional',
  'lifelong',
]);

function invalid(message) {
  const error = new Error(message);
  error.code = 'invalid_game_spec';
  throw error;
}

function requireText(value, field, maxLength) {
  if (typeof value !== 'string' || !value.trim()) invalid(`${field} 必须是非空字符串`);
  const text = value.trim();
  if (text.length > maxLength) invalid(`${field} 超过 ${maxLength} 字`);
  return text;
}

function requireStringArray(value, field, minItems, maxItems) {
  if (!Array.isArray(value) || value.length < minItems || value.length > maxItems) {
    invalid(`${field} 必须是 ${minItems}–${maxItems} 项的数组`);
  }
  return value.map((item, index) => requireText(item, `${field}[${index}]`, 240));
}

function hexLuminance(hex) {
  const value = hex.replace('#', '');
  const channels = [0, 2, 4].map((offset) => parseInt(value.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
}

function scenePalette(world) {
  const palette = Array.isArray(world?.art?.palette) ? world.art.palette : [];
  const colors = palette.filter((color) => /^#[0-9a-f]{6}$/i.test(color)).slice(0, 5);
  if (colors.length < 3) invalid('world.art.palette 至少需要 3 个合法颜色');
  return colors;
}

function nodePalette(palette) {
  const colors = palette.filter((color) => hexLuminance(color) >= 0.18);
  if (!colors.length) invalid('world.art.palette 没有足够亮的颜色，无法生成可读节点');
  return colors;
}

function layoutPositions(count, grammar = 'laboratory') {
  const tAt = (index) => (count === 1 ? 0.5 : index / (count - 1));
  const node = (x, z) => [Number(x.toFixed(2)), 0, Number(z.toFixed(2))];

  if (grammar === 'studio' || grammar === 'theater') {
    const width = Math.min(10.8, 2.16 * (count - 1));
    return Array.from({ length: count }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, -1.85 * Math.sin(Math.PI * t));
    });
  }

  if (grammar === 'district') {
    const width = Math.min(10.8, 2.16 * (count - 1));
    return Array.from({ length: count }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, index % 2 === 0 ? 1.7 : -1.5);
    });
  }

  if (grammar === 'workshop' || grammar === 'job-site' || grammar === 'training-ground') {
    const width = Math.min(10.8, 2.2 * (count - 1));
    return Array.from({ length: count }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, Math.sin(t * Math.PI * 2) * 1.65);
    });
  }

  if (grammar === 'laboratory' || grammar === 'observatory') {
    return Array.from({ length: count }, (_, index) => {
      const angle = -Math.PI / 2 + (Math.PI * 2 * index) / count;
      return node(Math.cos(angle) * 3.8, Math.sin(angle) * 3.2);
    });
  }

  if (grammar === 'archive' || grammar === 'museum') {
    const width = Math.min(9.0, 2.1 * (count - 1));
    const frontCount = Math.ceil(count / 2);
    return Array.from({ length: count }, (_, index) => {
      const t = tAt(index);
      return node(-width / 2 + width * t, index < frontCount ? 1.55 : -1.55);
    });
  }

  if (grammar === 'spiral-tower') {
    return Array.from({ length: count }, (_, index) => {
      const t = tAt(index);
      const angle = t * Math.PI * 1.55;
      const radius = 1.2 + t * 3.1;
      return node(Math.cos(angle) * radius, Math.sin(angle) * radius);
    });
  }

  const width = Math.min(10.2, 1.8 * (count - 1));
  return Array.from({ length: count }, (_, index) => {
    const t = tAt(index);
    return node(-width / 2 + width * t, Math.sin(t * Math.PI * 1.5) * 1.15);
  });
}

export function normalizeSceneComposition(world) {
  const source = world?.sceneDesign;
  const design = source?.contract === 'scene-design' ? source.composition : source;
  if (!design || !design.focal) return undefined;
  const focal = design.focal;
  if (!focal.kind || !focal.title || !focal.data || typeof focal.data !== 'object') {
    invalid('sceneDesign.focal 缺少 kind、title 或 data');
  }
  if (focal.kind === 'matrix-board') {
    const matrix = focal.data.matrix;
    if (!Array.isArray(matrix) || matrix.length < 2 || !matrix.every((row) =>
      Array.isArray(row) && row.length >= 2 && row.every((value) => Number.isFinite(Number(value))))) {
      invalid('matrix-board 的 data.matrix 必须是矩形数字矩阵');
    }
    const columns = matrix[0].length;
    if (!matrix.every((row) => row.length === columns)) invalid('matrix-board 的每一行必须等长');
    if (!Array.isArray(focal.data.pivotColumns)
      || !focal.data.pivotColumns.every((value) => Number.isInteger(value) && value >= 1 && value <= columns)) {
      invalid('matrix-board 的 data.pivotColumns 必须是 1-based 列号数组');
    }
    if (!Number.isInteger(focal.data.rank) || focal.data.rank !== focal.data.pivotColumns.length) {
      invalid('matrix-board 的 data.rank 必须等于 pivotColumns 的数量');
    }
  }
  const props = Array.isArray(design.props) ? design.props.slice(0, 4).map((prop) => ({
    kind: prop.kind || 'board',
    title: String(prop.title || '').slice(0, 80),
    body: String(prop.body || '').slice(0, 240),
    placement: prop.placement || 'left',
  })) : [];
  const entities = Array.isArray(design.entities)
    ? design.entities.slice(0, 60).map((entity) => ({
      entityId: String(entity.entityId || entity.id || '').slice(0, 140),
      label: String(entity.label || '').slice(0, 160),
      category: String(entity.category || 'educational').slice(0, 20),
      conceptId: String(entity.conceptId || '').slice(0, 120),
      objectiveId: String(entity.objectiveId || '').slice(0, 80),
      gameObjectId: String(entity.gameObjectId || '').slice(0, 120),
      interactionId: String(entity.interactionId || '').slice(0, 80),
      semanticRole: String(entity.semanticRole || '').slice(0, 60),
      position: Array.isArray(entity.position) ? entity.position.slice(0, 3).map(Number) : undefined,
      visualPriority: Number(entity.visualPriority) || 3,
      initialState: String(entity.initialState || 'visible').slice(0, 40),
      unlockCondition: String(entity.unlockCondition || '').slice(0, 300),
      isFocal: Boolean(entity.isFocal),
      ...(entity.assetId ? { assetId: String(entity.assetId).slice(0, 100) } : {}),
    })).filter((entity) => entity.entityId && entity.gameObjectId)
    : undefined;
  const ambientEntities = Array.isArray(design.ambientEntities)
    ? design.ambientEntities.slice(0, 8).map((entity) => ({
      id: String(entity.id || '').slice(0, 120),
      label: String(entity.label || '').slice(0, 160),
      role: String(entity.role || 'terrain').slice(0, 60),
      position: Array.isArray(entity.position) ? entity.position.slice(0, 3).map(Number) : undefined,
      ...(entity.assetId ? { assetId: String(entity.assetId).slice(0, 100) } : {}),
    })).filter((entity) => entity.id && entity.label)
    : undefined;
  const layout = design.layout && typeof design.layout === 'object' ? {
    focal: design.layout.focal,
    nodes: Array.isArray(design.layout.nodes) ? design.layout.nodes.slice(0, 60) : [],
    route: design.layout.route,
    cameraFrame: design.layout.cameraFrame,
    uiSafeArea: design.layout.uiSafeArea,
  } : undefined;
  return {
    focal: {
      kind: focal.kind,
      title: String(focal.title).slice(0, 80),
      subtitle: String(focal.subtitle || '').slice(0, 180),
      placement: focal.placement || 'back',
      data: focal.data,
    },
    props,
    ...(entities && { entities }),
    ...(ambientEntities && { ambientEntities }),
    ...(layout && { layout }),
  };
}

function assessmentFeedback(selection) {
  return {
    success: requireText(selection.success, 'coreLoop.success', 300),
    failure: requireText(selection.failure, 'coreLoop.failure', 300),
  };
}

/**
 * 把模型产出的“语义选择”编译成运行时可直接消费的 game-spec。
 * 模型提出节点或分支练习，编译器验证其引用和运行时规则。
 */
export function compileGameSpec(selection, { outline, island, world, language, context }) {
  if (!selection || typeof selection !== 'object' || Array.isArray(selection)) {
    invalid('模型没有返回 game-spec 选择对象');
  }
  if (!outline || !Array.isArray(outline.knowledgePoints)) invalid('缺少课程大纲');
  if (!island || !island.id) invalid('缺少当前岛屿');
  if (!world || world.islandId !== island.id) invalid('单岛草案与当前岛屿不匹配');
  const branch = selection.verb === 'branch';
  const cpu = selection.verb === 'cpu-datapath';
  const route = selection.verb === 'route';
  if (!cpu && !branch && !route) invalid('当前运行时支持空间路线、B+ 树点查和 CPU 指令调试台');
  if (!Array.isArray(world.entities) || (route && world.entities.length < ROUTE_MIN_NODES)) {
    invalid('单岛草案的实体不足以组成路线');
  }

  const nodeOrder = route ? requireStringArray(
    selection.nodeOrder,
    'nodeOrder',
    ROUTE_MIN_NODES,
    ROUTE_MAX_NODES,
  ) : [];
  if (new Set(nodeOrder).size !== nodeOrder.length) invalid('nodeOrder 存在重复实体');

  const entityMap = new Map(world.entities.map((entity) => [entity.id, entity]));
  for (const entityId of nodeOrder) {
    if (!entityMap.has(entityId)) invalid(`nodeOrder 引用了不存在的实体：${entityId}`);
  }

  const selectedEntities = nodeOrder.map((entityId) => entityMap.get(entityId));
  const assessment = (world.assessments || []).find((item) => item.id === selection.assessmentId);
  if (!assessment) invalid(`assessmentId 引用了不存在的评估：${selection.assessmentId}`);
  const coverage = context && world.coverage.find((item) => item.assessmentId === assessment.id);
  const assessedGoal = coverage && context.goals.find((goal) => goal.id === coverage.goalId);
  if (context && assessedGoal?.format !== selection.verb) invalid('所选评估与当前可玩目标或机制不一致');
  if (context?.targetGoalId && assessedGoal.id !== context.targetGoalId) invalid('所选评估没有对应本次选择的学习目标');
  if (coverage && route) {
    const targets = new Map(world.interactions.map((item) => [item.id, item.target]));
    const supported = routeTargets(world);
    if (nodeOrder.some((id) => !supported.has(id)) || !nodeOrder.includes(targets.get(coverage.interactionId))) {
      invalid('路线节点必须有对应交互，并包含评估覆盖指定的节点');
    }
  }
  const clues = new Map();
  if (context && route) {
    if (!Array.isArray(selection.clues) || selection.clues.length !== nodeOrder.length) {
      invalid('路线中的每个节点都需要一条线索');
    }
    for (const clue of selection.clues) {
      if (!nodeOrder.includes(clue?.entityId) || clues.has(clue.entityId)) {
        invalid('线索只能绑定到选定节点，每个节点绑定一次');
      }
      const text = requireText(clue.text, 'clues.text', 120);
      if (text.toLowerCase() === entityMap.get(clue.entityId).label.trim().toLowerCase()) {
        invalid('节点线索应描述判断条件，不能仅重复节点名称');
      }
      clues.set(clue.entityId, text);
    }
  }

  const objectives = requireStringArray(selection.learningObjectives, 'learningObjectives', 1, 4);
  const palette = scenePalette(world);
  const instruction = requireText(selection.instruction, 'mechanic.instruction', 300);
  let mechanic;
  if (branch || cpu) {
    try {
      const rounds = cpu ? normalizeCpuRounds(selection.rounds) : normalizeBranchRounds(selection.rounds);
      mechanic = { type: selection.verb, instruction, rounds };
    } catch (error) {
      invalid(error.message);
    }
  } else {
    const colors = nodePalette(palette);
    const positions = layoutPositions(nodeOrder.length, island.grammar);
    const nodes = selectedEntities.map((entity, index) => ({
      entityId: entity.id,
      position: positions[index],
      color: colors[index % colors.length],
      ...(clues.has(entity.id) && { clue: clues.get(entity.id) }),
    }));
    mechanic = { type: 'route', instruction, nodes, correctOrder: nodeOrder };
  }
  const mountedAssets = new Set(cpu ? publicAssets().map(({ id }) => id) : []);
  const entitiesForPlayer = cpu ? CPU_STATIONS.map(({ stage, assetId, zh, en }) => ({
    id: `station.${stage}`,
    label: language === 'en-US' ? en : zh,
    role: 'interactable',
    interactionPrimitive: stage === 'execute' ? 'run' : 'inspect',
    ...(mountedAssets.has(assetId) ? { assetId } : {}),
  })) : selectedEntities;
  const selectedIds = new Set(selectedEntities.map((entity) => entity.id));
  const composition = normalizeSceneComposition(world);
  const ambientEntities = (world.entities || [])
    .filter((entity) => !selectedIds.has(entity.id))
    .slice(0, 8)
    .map((entity) => ({
      id: entity.id,
      label: entity.label,
      role: entity.role || 'prop',
      ...(entity.assetId ? { assetId: entity.assetId } : {}),
    }));

  const audience = ALLOWED_AUDIENCES.has(outline.audience) ? outline.audience : 'undergraduate';
  const durationMinutes = Math.min(8, Math.max(4, Math.round((Number(outline.estimatedMinutes) || 45) / 15)));
  const verifiedCriterion = cpu
    ? (language === 'en-US' ? 'Read the source registers, execute the ALU operation and verify the destination in each round.'
      : '每轮正确读取两个源寄存器、执行运算并把实际结果写入目的寄存器。')
    : language === 'en-US'
    ? (branch ? 'Locate the leaf containing the target key in each round.' : 'Follow the clues and activate every route node in dependency order.')
    : (branch ? '在每轮查找中定位包含目标键的叶页。' : '根据线索按依赖顺序触发全部路线节点。');

  return {
    specVersion: '0.1',
    islandId: island.id,
    title: requireText(selection.title, 'title', 120),
    durationMinutes,
    audience,
    language: language === 'en-US' ? 'en-US' : 'zh-CN',
    learningObjectives: objectives,
    knowledgePointIds: [...new Set(assessedGoal?.knowledgePointIds || island.knowledgePointIds || [])].slice(0, 6),
    coreLoop: {
      verb: selection.verb,
      goal: requireText(selection.goal, 'coreLoop.goal', 300),
      success: requireText(selection.success, 'coreLoop.success', 300),
      failure: requireText(selection.failure, 'coreLoop.failure', 300),
      retry: requireText(selection.retry, 'coreLoop.retry', 300),
    },
    scene: {
      grammar: island.grammar || 'laboratory',
      biome: island.biome || 'abstract',
      camera: cpu ? '近距离斜俯视指令调试台' : branch ? '二维索引节点与叶页' : '斜俯视，岛屿全貌可见',
      palette,
      materials: Array.isArray(world.art?.materials) ? world.art.materials.slice(0, 6) : [],
      beats: route ? nodeOrder.length : mechanic.rounds.length,
      props: branch ? ['分隔键', '叶页'] : entitiesForPlayer.map((entity) => entity.label),
      ...(composition ? { composition } : {}),
      ...(route ? { ambientEntities } : {}),
    },
    entities: entitiesForPlayer.map((entity) => ({
      id: entity.id,
      label: entity.label,
      role: entity.role || 'interactable',
      interaction: entity.interactionPrimitive || 'inspect',
      ...(entity.assetId ? { assetId: entity.assetId } : {}),
    })),
    assessment: {
      id: assessment.id,
      ...(coverage && { goalId: coverage.goalId, blueprintId: assessment.blueprintId }),
      type: assessment.type,
      prompt: assessment.prompt,
      successCriteria: (context || cpu)
        ? [...new Set([...(assessment.successCriteria || []), verifiedCriterion])].slice(0, 5)
        : (assessment.successCriteria?.length
          ? assessment.successCriteria.slice(0, 5)
          : branch ? ['能用分隔键选择叶页'] : ['按正确顺序完成路线', '能说明为什么需要这些步骤']),
      feedback: assessmentFeedback(selection),
      gate: context ? assessment.gate : true,
    },
    telemetry: cpu ? ['attempts', 'source-register', 'alu-opcode', 'verified-writeback', 'transfer-round'] : branch
      ? ['attempts', 'wrong-branch', 'hint-used', 'transfer-round']
      : ['attempts', 'route-step', 'wrong-node', 'completion-time'],
    ...(route && { rustCore: {
      module: 'world_core',
      tickHz: 30,
      entry: 'world_core.wasm',
    } }),
    accessibility: {
      keyboard: true,
      colorContrast: true,
      reducedMotion: false,
      textAlternatives: true,
    },
    mechanic,
  };
}
