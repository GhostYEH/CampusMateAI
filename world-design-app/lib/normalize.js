const SUBJECT_AREAS = new Set([
  'mathematics',
  'natural-science',
  'engineering',
  'computer-science',
  'medicine-health',
  'business-economics',
  'law-politics',
  'humanities-history',
  'language-literature',
  'arts-design',
  'education-psychology',
  'vocational-technical',
  'interdisciplinary',
  'other',
]);

const KNOWLEDGE_TYPES = new Set([
  'structure',
  'process',
  'relation',
  'parameter',
  'procedure',
  'memory',
  'argument',
  'affect',
  'metacognition',
]);

const GRAMMARS = new Set([
  'archipelago',
  'district',
  'museum',
  'workshop',
  'laboratory',
  'training-ground',
  'job-site',
  'archive',
  'debate-hall',
  'studio',
  'observatory',
  'memory-palace',
  'spiral-tower',
  'bazaar',
  'theater',
]);

const ENTITY_ROLES = new Set([
  'hero',
  'landmark',
  'interactable',
  'hazard',
  'reward',
  'prop',
  'terrain',
  'boundary',
  'portal',
  'gate',
  'npc',
  'signage',
  'spawn-point',
  'collision-proxy',
  'light',
  'vfx-socket',
  'ui-anchor',
  'ambient-audio',
]);

const PRIMITIVES = new Set([
  'observe',
  'orbit',
  'zoom',
  'inspect',
  'highlight',
  'annotate',
  'compare',
  'sort',
  'classify',
  'assemble',
  'disassemble',
  'connect',
  'route',
  'trace',
  'set-parameter',
  'predict',
  'run',
  'step-through',
  'code-edit-run',
  'quiz-gate',
  'dialogue-choice',
  'collect',
  'build',
  'repair',
  'match',
  'order',
  'measure',
  'teach-back',
  'reflect',
  'navigate',
]);

const ASSESSMENT_TYPES = new Set([
  'diagnostic',
  'formative-inline',
  'gate-check',
  'quiz',
  'performance-task',
  'transfer-task',
  'teach-back',
  'project',
  'reflection',
  'self-assessment',
]);

const PATH_TYPES = new Set(['walk', 'bridge', 'cable', 'portal', 'elevator', 'boat', 'stairs']);

const BIOMES = new Set([
  'urban',
  'industrial',
  'nature',
  'space',
  'abstract',
  'interior',
  'underwater',
  'historical',
]);

function text(value, fallback = '', maxLength = 800) {
  const result = typeof value === 'string' ? value.trim() : '';
  return (result || fallback).slice(0, maxLength);
}

function array(value) {
  return Array.isArray(value) ? value : [];
}

function oneOf(value, allowed, fallback) {
  return allowed.has(value) ? value : fallback;
}

function clampNumber(value, fallback, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function clampInt(value, fallback, min, max) {
  return Math.round(clampNumber(value, fallback, min, max));
}

function uniqueStrings(values) {
  return [...new Set(array(values).map((value) => String(value).trim()).filter(Boolean))];
}

function cleanId(value, prefix, index, used) {
  let id = String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z0-9.-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '');

  if (!id || !id.includes('.')) {
    id = `${prefix}.${index + 1}`;
  }

  let candidate = id;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${id}.${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

function isHexColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim());
}

function mapId(value, idMap) {
  const raw = String(value || '').trim();
  return idMap.get(raw) || raw;
}

function makeFallbackIsland(id, index, kpIds) {
  const columns = 2;
  return {
    id,
    title: `岛屿 ${index + 1}`,
    grammar: 'laboratory',
    knowledgePointIds: kpIds,
    position: {
      x: 30 + (index % columns) * 40,
      y: 30 + Math.floor(index / columns) * 30,
    },
    radius: 11,
    biome: 'abstract',
    oneLine: '把知识点变成可以走进去的空间。',
    storyBeat: '进入时看见问题，离开时带走一个可验证的结论。',
  };
}

export function normalizeOutline(raw, input) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const course = text(input.course, '未命名课程', 500);
  const audience = text(input.audience, 'undergraduate', 40);
  const duration = clampInt(input.duration, 90, 15, 600);

  const kpRaw = array(source.knowledgePoints);
  const usedKpIds = new Set();
  const kpIdMap = new Map();

  const knowledgePoints = (kpRaw.length ? kpRaw : [{ title: course, type: 'structure' }]).map(
    (item, index) => {
      const id = cleanId(item?.id, 'kp', index, usedKpIds);
      if (item?.id) kpIdMap.set(String(item.id).trim(), id);
      return {
        id,
        title: text(item?.title, `知识点 ${index + 1}`, 200),
        type: oneOf(item?.type, KNOWLEDGE_TYPES, 'structure'),
        difficulty: clampInt(item?.difficulty, 3, 1, 5),
        why: text(item?.why, '它是理解本章核心问题的必要台阶。', 600),
        prerequisites: [],
        evidence: text(item?.evidence, '能用自己的话解释并完成一个具体任务。', 400),
        rawPrerequisites: uniqueStrings(item?.prerequisites),
      };
    },
  );

  if (knowledgePoints.length > 10) knowledgePoints.length = 10;

  const kpIds = new Set(knowledgePoints.map((kp) => kp.id));
  for (const kp of knowledgePoints) {
    kp.prerequisites = kp.rawPrerequisites
      .map((value) => mapId(value, kpIdMap))
      .filter((value) => kpIds.has(value) && value !== kp.id);
    kp.prerequisites = [...new Set(kp.prerequisites)];
    delete kp.rawPrerequisites;
  }

  const rawIslands = array(source.islands);
  const usedIslandIds = new Set();
  const islandIdMap = new Map();
  const assignedKps = new Set();
  const islands = [];

  for (const [index, item] of rawIslands.entries()) {
    const id = cleanId(item?.id, 'island', index, usedIslandIds);
    if (item?.id) islandIdMap.set(String(item.id).trim(), id);
    const wantedKps = uniqueStrings(item?.knowledgePointIds)
      .map((value) => mapId(value, kpIdMap))
      .filter((value) => kpIds.has(value) && !assignedKps.has(value));

    const kpForIsland = wantedKps.slice(0, 3);
    kpForIsland.forEach((kpId) => assignedKps.add(kpId));

    islands.push({
      id,
      title: text(item?.title, `岛屿 ${index + 1}`, 200),
      grammar: oneOf(item?.grammar, GRAMMARS, 'laboratory'),
      knowledgePointIds: kpForIsland,
      position: {
        x: clampNumber(item?.position?.x, 20 + (index % 3) * 30, 10, 90),
        y: clampNumber(item?.position?.y, 25 + Math.floor(index / 3) * 30, 10, 90),
      },
      radius: clampNumber(item?.radius, 11, 7, 16),
      biome: oneOf(item?.biome, BIOMES, 'abstract'),
      oneLine: text(item?.oneLine, '把知识点变成可以走进去的空间。', 300),
      storyBeat: text(item?.storyBeat, '进入时看见问题，离开时带走一个可验证的结论。', 400),
    });
  }

  // 设计契约要求 2–4 座岛；模型偶尔会多给，裁掉多余岛屿并把知识点重新分配。
  if (islands.length > 4) {
    const dropped = islands.splice(4);
    for (const island of dropped) {
      for (const kpId of island.knowledgePointIds) assignedKps.delete(kpId);
    }
  }

  if (!islands.length) {
    const chunks = [];
    for (let index = 0; index < knowledgePoints.length; index += 2) {
      chunks.push(knowledgePoints.slice(index, index + 2).map((kp) => kp.id));
    }
    chunks.forEach((chunk, index) => {
      const id = `island.${index + 1}`;
      usedIslandIds.add(id);
      islands.push(makeFallbackIsland(id, index, chunk));
      chunk.forEach((kpId) => assignedKps.add(kpId));
    });
  }

  // 模型有时会漏掉知识点；把它们补到当前最空的岛，避免前端出现“无家可归”的点。
  for (const kp of knowledgePoints) {
    if (assignedKps.has(kp.id)) continue;
    let target = islands.reduce((best, island) =>
      island.knowledgePointIds.length < best.knowledgePointIds.length ? island : best,
    );
    target.knowledgePointIds.push(kp.id);
    assignedKps.add(kp.id);
  }

  // 防止模型给出完全重叠的坐标。
  for (let index = 0; index < islands.length; index += 1) {
    for (let other = index + 1; other < islands.length; other += 1) {
      const a = islands[index].position;
      const b = islands[other].position;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 13) {
        b.x = clampNumber(b.x + 16, 82, 10, 90);
        b.y = clampNumber(b.y + 10, 82, 10, 90);
      }
    }
  }

  const pathKeys = new Set();
  const rawPaths = array(source.paths);
  const paths = [];
  for (const item of rawPaths) {
    const from = mapId(item?.from, islandIdMap);
    const to = mapId(item?.to, islandIdMap);
    if (!islands.some((island) => island.id === from)) continue;
    if (!islands.some((island) => island.id === to)) continue;
    if (from === to) continue;
    const key = `${from}->${to}`;
    if (pathKeys.has(key)) continue;
    pathKeys.add(key);
    paths.push({
      from,
      to,
      type: oneOf(item?.type, PATH_TYPES, 'walk'),
      label: text(item?.label, '', 200),
      travelSeconds: clampInt(item?.travelSeconds, 20, 5, 120),
    });
  }

  // 至少保证岛与岛之间有一条可走的链路。
  for (let index = 0; index < islands.length - 1; index += 1) {
    const from = islands[index].id;
    const to = islands[index + 1].id;
    const key = `${from}->${to}`;
    if (pathKeys.has(key) || pathKeys.has(`${to}->${from}`)) continue;
    pathKeys.add(key);
    paths.push({
      from,
      to,
      type: 'walk',
      label: '沿着数据与故事继续向前。',
      travelSeconds: 20,
    });
  }

  const rawActs = array(source.acts);
  const usedActIds = new Set();
  const acts = rawActs.map((item, index) => ({
    id: cleanId(item?.id, 'act', index, usedActIds),
    title: text(item?.title, `第 ${index + 1} 幕`, 120),
    goal: text(item?.goal, '推进一个可观察的学习目标。', 300),
    islandIds: uniqueStrings(item?.islandIds)
      .map((value) => mapId(value, islandIdMap))
      .filter((value) => islands.some((island) => island.id === value)),
  }));

  if (!acts.length) {
    acts.push({
      id: 'act.1',
      title: '进入群岛',
      goal: '从整体上看见这门课要解决的问题。',
      islandIds: islands.map((island) => island.id),
    });
  }

  const actIslandIds = new Set(acts.flatMap((act) => act.islandIds));
  for (const island of islands) {
    if (actIslandIds.has(island.id)) continue;
    acts[0].islandIds.push(island.id);
    actIslandIds.add(island.id);
  }

  const usedAssessmentIds = new Set();
  const rawAssessments = array(source.assessments);
  const assessments = rawAssessments.map((item, index) => ({
    id: cleanId(item?.id, 'ab', index, usedAssessmentIds),
    type: oneOf(item?.type, ASSESSMENT_TYPES, 'gate-check'),
    knowledgePointIds: uniqueStrings(item?.knowledgePointIds)
      .map((value) => mapId(value, kpIdMap))
      .filter((value) => kpIds.has(value)),
    description: text(item?.description, '完成一个可观察的任务，证明自己掌握了本岛内容。', 500),
    gate: Boolean(item?.gate),
  }));

  if (!assessments.length) {
    assessments.push({
      id: 'ab.1',
      type: 'gate-check',
      knowledgePointIds: islands[0]?.knowledgePointIds || [],
      description: '完成本岛的核心操作，并解释为什么这样做。',
      gate: true,
    });
  }

  return {
    title: text(source.title, course, 200),
    subtitle: text(source.subtitle, '把课程拆成可以探索的岛屿世界。', 300),
    subjectArea: oneOf(source.subjectArea, SUBJECT_AREAS, 'interdisciplinary'),
    audience,
    estimatedMinutes: duration,
    bigIdea: text(source.bigIdea, '学习不是记住结论，而是能在新情境里做出判断。', 500),
    essentialQuestions: uniqueStrings(source.essentialQuestions).slice(0, 6),
    knowledgePoints,
    islands,
    paths,
    acts,
    assessments,
    warnings: uniqueStrings(source.warnings).slice(0, 8),
  };
}

export function normalizeWorld(raw, island, outline) {
  const source = raw && typeof raw === 'object' ? raw : {};
  const relatedIds = new Set(island.knowledgePointIds || []);
  const relatedKps = (outline.knowledgePoints || []).filter((kp) => relatedIds.has(kp.id));

  const usedEntityIds = new Set();
  const rawEntities = array(source.entities);
  const fallbackEntities = relatedKps.map((kp, index) => ({
    id: `ent.${index + 1}`,
    label: kp.title,
    role: 'interactable',
    description: kp.why || kp.title,
    interactionPrimitive: 'inspect',
  }));

  const entities = (rawEntities.length ? rawEntities : fallbackEntities).map((item, index) => ({
    id: cleanId(item?.id, 'ent', index, usedEntityIds),
    label: text(item?.label, `实体 ${index + 1}`, 160),
    role: oneOf(item?.role, ENTITY_ROLES, 'interactable'),
    description: text(item?.description, '这座岛上的一个可探索对象。', 500),
    interactionPrimitive: oneOf(item?.interactionPrimitive, PRIMITIVES, 'inspect'),
  }));

  const entityIds = new Set(entities.map((entity) => entity.id));
  const usedInteractionIds = new Set();
  const rawInteractions = array(source.interactions);
  const interactions = rawInteractions.map((item, index) => ({
    id: cleanId(item?.id, 'int', index, usedInteractionIds),
    primitive: oneOf(item?.primitive, PRIMITIVES, 'inspect'),
    target: entityIds.has(String(item?.target || '').trim())
      ? String(item.target).trim()
      : entities[0]?.id || '',
    learnerAction: text(item?.learnerAction, '观察并操作这个装置。', 400),
    feedback: text(item?.feedback, '世界会立刻给出视觉和文字反馈。', 400),
  }));

  if (!interactions.length && entities.length) {
    interactions.push({
      id: 'int.1',
      primitive: 'inspect',
      target: entities[0].id,
      learnerAction: '靠近并检查核心装置。',
      feedback: '装置会显示它的结构与当前状态。',
    });
  }

  const usedAssessmentIds = new Set();
  const rawAssessments = array(source.assessments);
  const assessments = rawAssessments.map((item, index) => ({
    id: cleanId(item?.id, 'as', index, usedAssessmentIds),
    type: oneOf(item?.type, ASSESSMENT_TYPES, 'gate-check'),
    prompt: text(item?.prompt, '完成本岛的核心任务。', 500),
    successCriteria: uniqueStrings(item?.successCriteria).slice(0, 5),
    gate: Boolean(item?.gate),
  }));

  if (!assessments.length) {
    assessments.push({
      id: 'as.1',
      type: 'gate-check',
      prompt: '完成本岛的核心操作，并解释你的判断。',
      successCriteria: ['操作步骤正确', '能说明为什么这样做'],
      gate: true,
    });
  }

  const palette = array(source.art?.palette).filter(isHexColor).slice(0, 6);

  return {
    islandId: island.id,
    title: text(source.title, island.title, 200),
    grammar: oneOf(source.grammar, GRAMMARS, island.grammar || 'laboratory'),
    oneLine: text(source.oneLine, island.oneLine || '', 300),
    entryState: text(source.entryState, '玩家带着上一座岛获得的线索进入。', 400),
    exitState: text(source.exitState, '玩家能解释本岛核心概念，并带走一个新的问题。', 400),
    story: {
      premise: text(source.story?.premise, '这座岛正在失去它的秩序。', 400),
      beat: text(source.story?.beat, '发现异常 → 操作装置 → 揭开原因', 300),
      obstacle: text(source.story?.obstacle, '玩家必须先理解装置的行为，才能继续前进。', 400),
      reveal: text(source.story?.reveal, '原来表面现象背后有一个可验证的规则。', 400),
    },
    art: {
      mood: text(source.art?.mood, '冷静、精确、略带未来感。', 300),
      palette: palette.length ? palette : ['#0a0a1a', '#18e0ff', '#ffb020'],
      materials: uniqueStrings(source.art?.materials).slice(0, 6),
    },
    entities,
    interactions,
    assessments,
    qaRisks: uniqueStrings(source.qaRisks).slice(0, 8),
    ...(source.sceneDesign && typeof source.sceneDesign === 'object' ? { sceneDesign: source.sceneDesign } : {}),
  };
}
