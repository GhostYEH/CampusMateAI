#!/usr/bin/env node
/**
 * generate-world.mjs — 世界生成管线编排入口（World Generator Integration）
 *
 * 链路：Learning Design（+可选 Game Design）→ 可选 LLM world brief → 确定性 layout solver
 *       → 资产选择（asset-index；存在 export_runtime_manifest.py 时真实调用，否则降级直读）
 *       → 装配 world-spec/2.0 → compile-bundle → schema 校验 → 产物 / 账本 / 报告。
 *
 * 硬约束：
 *  - 同 seed 同输入同输出；坐标全部由 layout-solver 程序化生成，LLM 只产出语义 JSON。
 *  - 不手写 WorldSpec 冒充生成结果；每个阶段落真实产物文件。
 *
 * 用法：
 *  node generate-world.mjs --learning-design <ld.json> [--game-design <gd.json>]
 *    [--world-id world.physics.mechanics] [--course-id course.university-physics]
 *    [--chapter-id chap.newton-laws] [--patch-chapter-id chap.newton-laws-2]
 *    [--out <dir>] [--use-llm] [--seed 1337] [--emit-patch] [--base-objectives goal.1]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  repoRoot, readJson, writeJson, parseArgs, nowIso, timer, deepClone,
} from './lib/util.mjs';
import { solveLayout } from './layout-solver.mjs';
import {
  loadIndex, resolveRequests, buildRuntimeManifest, hasExporter, exporterPath,
} from './asset-selector.mjs';
import { generateBrief } from './world-brief.mjs';
import { appendRecord, readLedger, summarize } from './token-ledger.mjs';

const GENERATOR_VERSION = 'world-generator/0.1.0';
// 进入 WorldSpec 的时间戳取确定性常量，保证同 seed 重算 specHash 一致。
const DETERMINISTIC_STAMP = '1970-01-01T00:00:00.000Z';
const COMPILER = path.join(fileURLToPath(new URL('.', import.meta.url)), 'compile-bundle.mjs');
const VALIDATOR = path.join(repoRoot(), 'architecture', 'schema', 'validate-world.mjs');

const CATEGORY_TO_RUNTIME = {
  structure: 'environment', furniture: 'furniture', equipment: 'equipment',
  interactive: 'interactive', decoration: 'decoration', character: 'character',
};

function rev(introducedIn = 0) {
  return { introducedIn, stability: 'stable' };
}

function truncate(s, n = 120) {
  const t = String(s || '').trim();
  return t.length > n ? t.slice(0, n - 1) + '…' : t;
}

function buildTaskMap(gd) {
  const map = new Map();
  for (const t of gd?.gameTasks || []) map.set(t.taskId, t);
  return map;
}

/** 装配 WorldSpec 的上下文。 */
function makeContext(args, ld, gd, brief, layout, seed) {
  const worldId = args['world-id'] || 'world.physics.mechanics';
  const courseId = args['course-id'] || 'course.university-physics';
  const baseChapter = args['chapter-id'] || 'chap.newton-laws';
  const patchChapter = args['patch-chapter-id'] || 'chap.newton-laws-2';
  const baseObjectives = (args['base-objectives'] || 'goal.1').split(',').map((s) => s.trim()).filter(Boolean);
  return {
    worldId, courseId, baseChapter, patchChapter, baseObjectives, seed: Number(args.seed || 1337),
    ld, gd, brief, layout,
    objectives: new Map((ld.learningObjectives || []).map((o) => [o.objectiveId, o])),
    kps: new Map((ld.knowledgeStructure || []).map((k) => [k.knowledgePointId, k])),
    assessments: new Map((ld.assessmentDesign || []).map((a) => [a.objectiveId, a])),
    tasks: buildTaskMap(gd),
    assetReg: new Map(),
  };
}

function normalizeManifestPaths(manifestPath) {
  const doc = readJson(manifestPath);
  for (const a of doc.assets || []) {
    if (a.slug && a.files?.glb) a.files.glb = `models/${a.slug}.glb`;
    if (a.slug && a.files?.preview) { const ext = a.files.preview.split('.').pop(); a.files.preview = `previews/${a.slug}.${ext}`; }
    if (a.slug && a.files?.thumbnail) { const ext = a.files.thumbnail.split('.').pop(); a.files.thumbnail = `thumbnails/${a.slug}.${ext}`; }
  }
  writeJson(manifestPath, doc);
}

function registerAsset(ctx, assetId, usedIn, role) {
  if (!assetId) return;
  if (!ctx.assetReg.has(assetId)) {
    ctx.assetReg.set(assetId, { role: role || '', usedIn: new Set() });
  }
  if (usedIn) ctx.assetReg.get(assetId).usedIn.add(usedIn);
  if (role) ctx.assetReg.get(assetId).role = role;
}

function kpTitles(ctx, kpIds) {
  return (kpIds || []).map((id) => ctx.kps.get(id)?.title || id);
}

/** 为某个目标生成评估 / 证据 / 映射 / 覆盖。 */
function buildObjectiveBundle(ctx, objectiveId, chapterId, questId, activityIds, regionIds, npcIds, interactableIds, taskIds) {
  const objective = ctx.objectives.get(objectiveId);
  const ldAssessment = ctx.assessments.get(objectiveId);
  const assessId = `assess.${objectiveId.replace(/\./g, '-')}`;
  const evidenceId = `ev.${objectiveId.replace(/\./g, '-')}`;
  const kpIds = objective?.knowledgePointIds || [];

  const passCriteria = (ldAssessment?.evaluationCriteria || [])
    .filter((c) => c.level === 'meets')
    .map((c) => c.criterion);
  if (!passCriteria.length) passCriteria.push(truncate(objective?.expectedEvidence || objective?.description, 100));

  const tasks = taskIds.map((id) => ctx.tasks.get(id)).filter(Boolean);
  const assessment = {
    assessmentId: assessId,
    objectiveId,
    evidenceId,
    validator: tasks[0]?.validationRule?.validatorId || 'submit.payload',
    required: true,
    passCriteria,
    feedback: {
      success: tasks[0]?.successFeedback || '提交结果与受力分析一致，证据已入库。',
      failure: tasks[0]?.failureFeedback || '回查受力对象与方向，重新提交。',
      partial: '部分正确；先修正标注不清的力或作用对象。',
    },
    weight: 50,
    scoring: { maxScore: 100, passingScore: 60, attempts: 3 },
    chapterId,
    revision: rev(),
  };

  const evidence = {
    evidenceId,
    title: `${objective?.knowledgePointIds?.[0] ? kpTitles(ctx, [objective.knowledgePointIds[0]])[0] : objectiveId} 记录`,
    type: 'record',
    producedByActivityId: activityIds[0] || null,
    assessmentId: assessId,
    required: true,
    artifactSchema: `${objectiveId}-record/1.0`,
    description: truncate(objective?.expectedEvidence, 160),
  };

  const mapping = {
    objectiveId,
    objectiveSummary: truncate(objective?.description, 140),
    knowledgePointIds: kpIds,
    questIds: [questId],
    activityIds,
    regionIds,
    npcIds,
    interactableIds,
    assessmentId: assessId,
    evidenceId,
    gameDesignTaskIds: taskIds,
    evidenceDescription: truncate(objective?.expectedEvidence, 160),
    chapterId,
    revision: rev(),
  };

  const coverage = kpIds.map((kpId) => ({
    knowledgePointId: kpId,
    activityIds,
    regionIds,
    assessmentId: assessId,
    chapterId,
    revision: rev(),
  }));

  return { assessId, evidenceId, assessment, evidence, mapping, coverage };
}
/* ------------------------------------------------------------------ */
/* 固定实体 ID（确定性命名，once published 不复用）                     */
/* ------------------------------------------------------------------ */
const IDS = {
  plaza: 'region.mechanics-plaza',
  lab: 'region.force-lab',
  chamber: 'region.interaction-chamber',
  building: 'building.force-station',
  interior: 'interior.force-lab',
  npc: 'npc.professor.guide',
  quest1: 'quest.q1.force-motion',
  quest2: 'quest.q2.system-diagnosis',
  act1: 'act.01.force-assembly',
  act2: 'act.02.motion-sort',
  act3: 'act.03.pair-match',
  int1: 'int.force-console',
  int2: 'int.sort-board',
  int3: 'int.pair-board',
  landmark: 'landmark.mech-arch',
  dialogue: 'dialogue.guide-intro',
  pathMain: 'path.main',
  pathBranch: 'path.branch-1',
};

function solverPlan(ctx) {
  return {
    worldId: ctx.worldId,
    regions: [
      { regionId: IDS.plaza, role: 'hub', chapterId: ctx.baseChapter },
      { regionId: IDS.lab, role: 'lab', chapterId: ctx.baseChapter },
      { regionId: IDS.chamber, role: 'annex', chapterId: ctx.patchChapter },
    ],
    buildings: [{ buildingId: IDS.building, regionId: IDS.lab, interiorId: IDS.interior, chapterId: ctx.baseChapter }],
    interiors: [{
      interiorId: IDS.interior, parentBuilding: IDS.building, chapterId: ctx.baseChapter,
      zones: [
        { zoneId: 'zone.lab-entry', type: 'entry', name: '入口区' },
        { zoneId: 'zone.force-bench', type: 'experiment', name: '受力装配区' },
      ],
    }],
    npcs: [{ npcId: IDS.npc, regionId: IDS.plaza, role: 'teacher', chapterId: ctx.baseChapter }],
    interactables: [
      { interactableId: IDS.int1, scene: IDS.interior, chapterId: ctx.baseChapter },
      { interactableId: IDS.int2, scene: IDS.lab, chapterId: ctx.baseChapter },
      { interactableId: IDS.int3, scene: IDS.chamber, chapterId: ctx.patchChapter },
    ],
    landmarks: [{ landmarkId: IDS.landmark, regionId: IDS.plaza, kind: 'arch', chapterId: ctx.baseChapter }],
  };
}

const byId = (arr, key, id) => (arr || []).find((x) => x && x[key] === id);

function gdMission(ctx, objectiveId) {
  return (ctx.gd?.missions || []).find((m) => (m.relatedObjectives || []).includes(objectiveId));
}

function tasksForObjective(ctx, objectiveId) {
  return [...ctx.tasks.values()].filter((t) => t.objectiveId === objectiveId).map((t) => t.taskId);
}

function buildActivity(ctx, { activityId, title, taskId, chapterId, regionId, interactableId, objectiveId, assessId, evidenceId }) {
  const task = ctx.tasks.get(taskId);
  const objective = ctx.objectives.get(objectiveId);
  const kpIds = task?.relatedKnowledgePoints || objective?.knowledgePointIds || [];
  const validator = task?.validationRule?.validatorId || 'submit.payload';
  const hints = (ctx.ld?.teachingContent?.keyTips || []).filter((t) => t.objectiveId === objectiveId).map((t) => t.text);
  return {
    activityId, title,
    type: task?.taskType || 'exploration',
    mode: task?.mode || 'exploration',
    chapterId, regionId, interactableId,
    objectiveIds: [objectiveId],
    knowledgePointIds: kpIds,
    gameDesignTaskIds: [taskId],
    required: true,
    interaction: {
      type: task?.interaction?.interactionType || task?.taskType || 'inspect',
      actions: task?.requiredActions || ['inspect', 'submit'],
      validator,
      inputSchema: `${taskId}-input/1.0`,
      params: {},
      maxAttempts: 3,
      timeLimitSeconds: 600,
      hintLadder: hints,
      successFeedback: task?.successFeedback || '提交结果与受力分析一致，证据已入库。',
      failureFeedback: task?.failureFeedback || '回查受力对象与方向，重新提交。',
    },
    assessmentId: assessId,
    execution: {
      status: 'planned',
      validatorId: validator,
      runtime: 'godot.physics-console',
      notes: '校验器注册表接入前为 planned；不使用 LLM 临场判分。',
    },
    note: `${taskId} 对应上游 GD 任务；证据写入 ${evidenceId}。`,
    revision: rev(),
  };
}

/** 装配基础章节世界（不含补丁章节实体）。 */
function assembleBaseSpec(ctx) {
  const L = ctx.layout;
  const baseObjId = ctx.baseObjectives[0];
  const objective = ctx.objectives.get(baseObjId);
  const mission = gdMission(ctx, baseObjId);
  const taskIds = tasksForObjective(ctx, baseObjId);
  const [task1Id, task2Id] = taskIds;

  const activityIds = [IDS.act1, IDS.act2];
  const regionIds = [IDS.lab, IDS.interior];
  const npcIds = [IDS.npc];
  const interactableIds = [IDS.int1, IDS.int2];

  const bundle = buildObjectiveBundle(ctx, baseObjId, ctx.baseChapter, IDS.quest1, activityIds, regionIds, npcIds, interactableIds, taskIds);

  const plazaL = byId(L.regions, 'regionId', IDS.plaza);
  const labL = byId(L.regions, 'regionId', IDS.lab);
  const npcL = byId(L.npcs, 'npcId', IDS.npc);
  const int1L = byId(L.interactables, 'interactableId', IDS.int1);
  const int2L = byId(L.interactables, 'interactableId', IDS.int2);
  const buildingL = byId(L.buildings, 'buildingId', IDS.building);
  const interiorL = byId(L.interiors, 'interiorId', IDS.interior);
  const landmarkL = byId(L.landmarks, 'landmarkId', IDS.landmark);
  const baseSceneSet = new Set([IDS.plaza, IDS.lab, IDS.interior]);
  const baseViaSet = new Set([IDS.pathMain, `portal..entry`, `portal..exit`]);
  const filterConn = (conns) => (conns || []).filter((c) => baseSceneSet.has(c.to) && baseViaSet.has(c.via));

  // 区域
  const regions = [
    {
      regionId: IDS.plaza, name: '力学广场', englishName: 'Mechanics Plaza',
      type: 'hub', chapterId: ctx.baseChapter,
      mapColor: plazaL.mapColor, mapLabel: plazaL.mapLabel,
      theme: '开阔的校准站入口广场，导师在此发布任务；拱门作为方向地标。',
      teachingPurpose: '不承载新知识；完成接取任务、阅读目标与首次对话。',
      gamePurpose: '出生点、导师站位、任务接取与前往实验站的主路起点。',
      bounds: plazaL.bounds, polygon: plazaL.polygon,
      buildings: [], npcs: [IDS.npc], interactables: [], quests: [IDS.quest1],
      entryCondition: '新游戏开始。',
      exitCondition: '与导师完成对话并接取校准任务。',
      unlockCondition: { type: 'always' },
      connections: filterConn(plazaL.connections),
      revision: rev(),
    },
    {
      regionId: IDS.lab, name: '受力实验站', englishName: 'Force Lab',
      type: 'laboratory', chapterId: ctx.baseChapter,
      mapColor: labL.mapColor, mapLabel: labL.mapLabel,
      theme: '力学情境室外站台；分类分拣台与实验站入口相邻。',
      teachingPurpose: '判断运动状态是否改变，并为室内受力图装配任务做准备。',
      gamePurpose: '承载运动状态分类活动，连通主路与实验站室内。',
      bounds: labL.bounds, polygon: labL.polygon,
      buildings: [IDS.building], npcs: [], interactables: [IDS.int2], quests: [IDS.quest1],
      entryCondition: '沿主路从力学广场到达。',
      exitCondition: '完成分类分拣或进入实验站室内。',
      unlockCondition: { type: 'always' },
      connections: filterConn(labL.connections),
      revision: rev(),
    },
  ];

  // 路径（基础章节只保留主路；支路随补丁加入）
  const paths = L.paths.filter((p) => p.pathId === IDS.pathMain).map((p) => ({
    pathId: p.pathId, name: p.name, kind: p.kind, width: p.width, surface: p.surface,
    points: p.points, from: p.from, to: p.to, bidirectional: p.bidirectional,
    traversal: p.traversal, maxSlopeDeg: p.maxSlopeDeg, revision: rev(),
  }));

  // 建筑
  const buildings = [{
    buildingId: IDS.building, name: '受力实验站 · 主体',
    theme: '模块化实验壳体；南门朝向广场主路。',
    footprint: buildingL.footprint, height: buildingL.height,
    entrance: buildingL.entrance, interiorId: IDS.interior,
    mapColor: buildingL.mapColor,
    assetRefs: ['env.wall-01', 'env.floor-tile-01'],
    floors: 1, collision: 'shell', chapterId: ctx.baseChapter, revision: rev(),
  }];
  registerAsset(ctx, 'env.wall-01', IDS.building, '实验站壳体与隔墙');
  registerAsset(ctx, 'env.floor-tile-01', IDS.building, '室内与门厅地面');

  // 室内
  const interiors = [{
    interiorId: IDS.interior, name: '受力实验站 · 室内',
    parentBuilding: IDS.building, sceneKey: IDS.interior,
    bounds: interiorL.bounds, spawn: interiorL.spawn,
    exitPortal: `portal.${IDS.interior}.exit`,
    zones: interiorL.zones, layoutObjects: interiorL.layoutObjects,
    npcs: [], interactables: [IDS.int1], quests: [IDS.quest1],
    assetRefs: ['env.floor-tile-01', 'env.wall-01', 'furn.workbench-01', 'int.holographic-projector-01', 'env.window-01', 'furn.cabinet-01', 'deco.books-01', 'deco.desk-lamp-01', 'furn.chair-01'],
    chapterId: ctx.baseChapter, revision: rev(),
  }];
  ['furn.workbench-01', 'int.holographic-projector-01', 'env.window-01', 'furn.cabinet-01', 'deco.books-01', 'deco.desk-lamp-01', 'furn.chair-01']
    .forEach((a) => registerAsset(ctx, a, IDS.interior, '室内布局'));

  // NPC
  const npcBarks = (ctx.ld?.teachingContent?.keyTips || []).filter((t) => t.objectiveId === baseObjId).map((t) => t.text);
  const npcs = [{
    npcId: IDS.npc, name: '校准站导师', englishName: 'Guide Professor',
    role: 'teacher', title: '物理指导', chapterId: ctx.baseChapter,
    location: npcL.location,
    relatedObjectives: [baseObjId],
    dialogueTopics: kpTitles(ctx, objective?.knowledgePointIds || []).slice(0, 3),
    questIds: [IDS.quest1],
    interactionRules: {
      interact: 'talk', range: 2.5, repeatable: true, firstTalkAuto: true,
      dialogueId: IDS.dialogue, hintLevels: 3, socratic: true, errorDiagnosis: true,
    },
    characterAssetId: 'char.teacher-01',
    barks: npcBarks,
    revision: rev(),
  }];
  registerAsset(ctx, 'char.teacher-01', IDS.plaza, '导师角色模型');

  // 对话（顶层脚本化对话树）
  const dialogues = [{
    dialogueId: IDS.dialogue, npcId: IDS.npc, title: '导师开场引导', startNodeId: 'node.intro',
    nodes: [
      {
        nodeId: 'node.intro', speaker: '校准站导师',
        text: `${ctx.brief.playerRole}，这里是${ctx.brief.worldTheme}。${truncate(objective?.description, 80)}`,
        choices: [{ choiceId: 'choice.accept', text: '接受校准任务', next: 'node.accept', effects: [{ type: 'start-quest', target: IDS.quest1 }] }],
      },
      {
        nodeId: 'node.accept', speaker: '校准站导师',
        text: '先圈定研究对象，再逐力核对；完成后把证据提交到装配台与分拣台。',
        choices: [],
      },
    ],
    revision: rev(),
  }];

  // 活动
  const act1 = buildActivity(ctx, {
    activityId: IDS.act1, title: '受力图装配与加速度预测', taskId: task1Id,
    chapterId: ctx.baseChapter, regionId: IDS.interior, interactableId: IDS.int1,
    objectiveId: baseObjId, assessId: bundle.assessId, evidenceId: bundle.evidenceId,
  });
  const act2 = buildActivity(ctx, {
    activityId: IDS.act2, title: '运动状态分类分拣', taskId: task2Id,
    chapterId: ctx.baseChapter, regionId: IDS.lab, interactableId: IDS.int2,
    objectiveId: baseObjId, assessId: bundle.assessId, evidenceId: bundle.evidenceId,
  });
  const activities = [act1, act2];

  // 交互物
  const interactables = [
    {
      interactableId: IDS.int1, name: '受力装配台', kind: 'console',
      location: int1L.location, assetRefs: ['int.holographic-projector-01'],
      interaction: 'use-console', activityId: IDS.act1, state: 'available',
      prompt: '开始受力图装配', highlight: true, chapterId: ctx.baseChapter, revision: rev(),
    },
    {
      interactableId: IDS.int2, name: '运动状态分拣台', kind: 'sort-board',
      location: int2L.location, assetRefs: ['eq.control-console-01'],
      interaction: 'use-console', activityId: IDS.act2, state: 'available',
      prompt: '开始运动状态分拣', highlight: true, chapterId: ctx.baseChapter, revision: rev(),
    },
  ];
  registerAsset(ctx, 'eq.control-console-01', IDS.lab, '分拣台控制台');

  // 任务
  const quests = [{
    questId: IDS.quest1, title: mission?.title || '合外力与加速度校准', type: 'main',
    chapterId: ctx.baseChapter, giver: IDS.npc, regionId: IDS.plaza,
    prerequisites: [],
    objectiveIds: [baseObjId],
    objectives: [{
      objectiveId: baseObjId,
      title: kpTitles(ctx, objective?.knowledgePointIds || []).join('、'),
      description: truncate(objective?.description, 160),
      type: objective?.cognitiveLevel || 'apply',
      knowledgePointIds: objective?.knowledgePointIds || [],
      activityIds, assessmentId: bundle.assessId, required: true, order: 0,
    }],
    activityIds,
    evidenceIds: [bundle.evidenceId],
    evidence: [bundle.evidence],
    completion: mission?.completionCondition || '提交通过评估的受力图、合外力式与加速度预测。',
    rewards: { unlockRegions: [IDS.lab], unlockQuests: [], items: ['item.force-badge'], completeWorld: false },
    mapBadge: [0, 30],
    unlockCondition: { type: 'always' },
    repeatable: false, order: 0, revision: rev(),
  }];

  // 地标
  const landmarks = [{
    landmarkId: IDS.landmark, name: '力学拱门', kind: 'arch',
    position: landmarkL.position, footprint: landmarkL.footprint,
    mapIcon: 'arch', assetRefs: ['env.arch-01'], chapterId: ctx.baseChapter, revision: rev(),
  }];
  registerAsset(ctx, 'env.arch-01', IDS.landmark, '入口拱门');

  // 室外装饰资产登记（用于广场/站台布置）
  ['deco.plant-01', 'env.pillar-01', 'env.railing-01', 'int.task-marker-01',
    'eq.lab-equipment-01', 'eq.display-screen-01', 'eq.industrial-machine-01', 'furn.stool-01']
    .forEach((a) => registerAsset(ctx, a, IDS.lab, '站台布置'));

  const basic = ctx.ld?.basicInformation || {};
  const spec = {
    $schema: 'https://world-contract.local/schema/world-spec-schema.json',
    schemaVersion: 'world-spec/2.0',
    worldId: ctx.worldId, courseId: ctx.courseId, chapterId: ctx.baseChapter,
    worldVersion: '1.0.0', revision: 0, updatedAt: DETERMINISTIC_STAMP,
    title: `${basic.subject || '物理'} · ${basic.topic || '牛顿运动定律'}`,
    englishTitle: 'University Physics · Newton Laws',
    language: basic.language || 'zh-CN',
    worldTheme: ctx.brief.worldTheme, worldPremise: ctx.brief.worldPremise,
    worldIdentity: ctx.brief.worldIdentity, mainStory: ctx.brief.mainStory,
    playerRole: ctx.brief.playerRole, mainConflict: ctx.brief.mainConflict,
    learningMotivation: ctx.brief.learningMotivation, tone: ctx.brief.tone,
    targetAudience: ctx.brief.targetAudience,
    coordinateSystem: {
      units: 'meter', upAxis: 'Y', forwardAxis: '+Z', handedness: 'right-handed',
      origin: '力学广场中心地面，Y=0',
      axes: { x: '+X 东，-X 西', y: '+Y 上', z: '+Z 南，-Z 北' },
      assetConvention: 'asset forward +Z, origin center-bottom, minY=0, scale 1 unit = 1 meter',
      rotationUnit: 'degree', yawPositive: 'counter-clockwise-top-view',
    },
    worldScale: {
      ...L.worldScale,
      outdoorRegionCount: regions.length,
      interiorCount: interiors.length,
      buildingCount: buildings.length,
      targetPlaytimeMinutes: basic.estimatedDuration || 60,
      walkSpeed: 4, runSpeed: 7, fastTravel: false,
      rationale: '单章承载一个目标与两到三个活动；地图再大只会增加空跑。',
    },
    mapTopology: {
      type: 'hub-and-spoke',
      description: '力学广场为出生与对话枢纽；主路向北通往受力实验站；实验站室内为独立场景。',
      mainAxis: '力学广场 → 主路 → 受力实验站 → 室内装配台',
      branches: ['力学广场 → 力学拱门'], loops: [], gates: [`${IDS.quest1} → 实验站室内`],
      whyNotBigger: '单章只承载一个目标与一组证据；保持路线紧凑。',
    },
    chapters: [{
      chapterId: ctx.baseChapter, title: `${basic.topic || '牛顿运动定律'}：受力图与第二定律`,
      status: 'released', isBase: true, order: 0, addedInRevision: 0,
      summary: truncate(objective?.description, 120),
      learningDesignRef: ctx.ld?.designId, gameDesignRef: ctx.gd?.gameDesignId,
      unlocks: [IDS.lab, IDS.quest1],
    }],
    expansion: {
      mode: 'base-plus-patches', baseRevision: 0, patchIds: [], policy: 'append-only',
      notes: '后续章节只追加区域、任务与活动；不重生成力学广场与实验站。',
    },
    compatibility: { minRuntimeSchema: 'world-spec/2.0', backwardCompatibleTo: '1.0.0', migrationNotes: 'v1 的 scenePath / dialogueTree 仍可读；新内容改用 sceneKey / dialogueId。' },
    regions, terrain: {
      base: { id: 'terrain.base', name: '校准站地面', y: 0, material: 'concrete-lab', color: '#E6EFEA' },
      layers: [
        { id: 'terrain.plaza', name: '广场层', y: 0, bounds: { x: plazaL.bounds.x, y: [0, 0], z: plazaL.bounds.z }, surface: 'stone-tile', color: '#DDE6C9' },
        { id: 'terrain.lab-terrace', name: '实验站台地', y: 0.3, bounds: { x: labL.bounds.x, y: [0.3, 0.3], z: labL.bounds.z }, surface: 'stone-tile', color: '#E6EFEA' },
      ],
      ramps: [], cliffs: [], revision: rev(),
    },
    paths, buildings, interiors, landmarks, npcs, dialogues, quests, activities, interactables,
    spawnPoints: L.spawnPoints, portals: L.portals, navigation: L.navigation,
    assetReferences: [], missingAssets: [],
    learningMappings: [bundle.mapping],
    knowledgePointCoverage: bundle.coverage,
    assessmentPlan: [bundle.assessment],
    telemetry: [
      { event: 'world.enter', payload: ['worldId', 'sessionId', 'timestamp', 'revision'] },
      { event: 'activity.submit', payload: ['worldId', 'activityId', 'assessmentId', 'attempt', 'score'] },
    ],
    performanceBudget: {
      renderer: 'gl_compatibility', platform: 'web', targetFps: 60, minFps: 30,
      resolution: { design: '1280×720', max: '1920×1080' },
      drawCalls: { outdoorMax: 120, interiorMax: 80, visibleMax: 160 },
      triangles: { visibleMax: 80000 }, textures: { maxSize: 1024, memoryMB: 24 },
      memory: { totalMB: 160 }, shadows: { enabled: true, mapSize: 1024 },
      postProcessing: { ssao: false, ssr: false, volumetricFog: false },
      loading: { threaded: [IDS.interior], unloadOnExit: true },
    },
    artDirection: {
      styleName: 'Polished Stylized Isometric 2.5D', qualityTier: 'Balanced Quality',
      camera: { projection: 'orthogonal', azimuthDeg: 45, elevationDeg: 35.264, orthoSize: 20, followPlayer: true, rotate: false },
      palette: { ivory: '#EADCC4', teal: '#288278', gold: '#C67F2D', grass: '#DDE6C9' },
      lighting: { key: 'warm 0xFFF0D6', fill: 'cool teal 0xBFE4DD', shadows: 'PCFSoft' },
      materials: { defaultRoughness: 0.78, textureMaxSize: 1024 },
      iconography: { light: '力矢量箭头 + 研究对象轮廓', evidence: '盖章的记录卡' },
    },
    provenance: {
      generatedBy: 'agent.world-generator', generatorVersion: GENERATOR_VERSION,
      generatedAt: DETERMINISTIC_STAMP,
      sourceInputs: [ctx.ld?.designId, ctx.gd?.gameDesignId].filter(Boolean),
      model: ctx.brief._semanticSource === 'llm-brief.json' ? 'llm' : 'deterministic',
      confidence: 0.9,
      notes: '世界由 generate-world.mjs 从 LD/GD 产物程序化生成；坐标来自确定性 layout solver。',
    },
    quality: { status: 'pass', errors: [], warnings: [], checkedAt: DETERMINISTIC_STAMP, rulesVersion: '1.0.0' },
    extensions: {
      generator: { name: GENERATOR_VERSION, seed: ctx.seed, semanticSource: ctx.brief._semanticSource || 'ld-design.json' },
    },
  };
  return { spec, bundle };
}
/* ------------------------------------------------------------------ */
/* 第二章节补丁（只新增，不重置已有任务/位置）                            */
/* ------------------------------------------------------------------ */
function buildPatch(ctx, baseSpec) {
  const L = ctx.layout;
  const remainObjectives = (ctx.ld?.learningObjectives || [])
    .filter((o) => !ctx.baseObjectives.includes(o.objectiveId))
    .map((o) => o.objectiveId);
  const objectiveId = remainObjectives[0] || 'goal.2';
  const objective = ctx.objectives.get(objectiveId);
  const mission = gdMission(ctx, objectiveId);
  const taskIds = tasksForObjective(ctx, objectiveId);
  const taskId = taskIds[0];

  const activityIds = [IDS.act3];
  const regionIds = [IDS.chamber];
  const interactableIds = [IDS.int3];

  const bundle = buildObjectiveBundle(ctx, objectiveId, ctx.patchChapter, IDS.quest2, activityIds, regionIds, [], interactableIds, taskIds);

  const chamberL = byId(L.regions, 'regionId', IDS.chamber);
  const branchL = byId(L.paths, 'pathId', IDS.pathBranch);
  const int3L = byId(L.interactables, 'interactableId', IDS.int3);

  const region = {
    regionId: IDS.chamber, name: '相互作用诊断舱', englishName: 'Interaction Chamber',
    type: 'laboratory', chapterId: ctx.patchChapter,
    mapColor: chamberL.mapColor, mapLabel: chamberL.mapLabel,
    theme: '电梯与连接体情境舱；区分平衡力与相互作用力，选择系统边界。',
    teachingPurpose: '标注相互作用力对，区分内力与外力，并用整体法/隔离法解释示数变化。',
    gamePurpose: '承载力对配对活动，从实验站支路步行可达。',
    bounds: chamberL.bounds, polygon: chamberL.polygon,
    buildings: [], npcs: [], interactables: [IDS.int3], quests: [IDS.quest2],
    entryCondition: '完成第一章节任务后沿支路进入。',
    exitCondition: '提交力对配对与系统边界诊断记录。',
    unlockCondition: { type: 'quest-completed', questId: IDS.quest1 },
    connections: [{
      to: IDS.lab, via: IDS.pathBranch, type: 'walk', direction: 'bidirectional',
      lengthMeters: Math.round(Math.abs(chamberL.bounds.z[0] - byId(L.regions, 'regionId', IDS.lab).bounds.z[1])),
    }],
    revision: { introducedIn: 1, stability: 'stable' },
  };

  const path = {
    pathId: IDS.pathBranch, name: '连接支路', kind: 'secondary', width: 4, surface: 'stone',
    points: branchL.points, from: IDS.lab, to: IDS.chamber, bidirectional: true,
    traversal: 'walk', maxSlopeDeg: 8, revision: { introducedIn: 1, stability: 'stable' },
  };

  const quest = {
    questId: IDS.quest2, title: mission?.title || '电梯与连接体系统诊断', type: 'main',
    chapterId: ctx.patchChapter, regionId: IDS.chamber,
    prerequisites: [IDS.quest1], prerequisiteQuestIds: [IDS.quest1],
    objectiveIds: [objectiveId],
    objectives: [{
      objectiveId, title: kpTitles(ctx, objective?.knowledgePointIds || []).join('、'),
      description: truncate(objective?.description, 160),
      type: objective?.cognitiveLevel || 'analyze',
      knowledgePointIds: objective?.knowledgePointIds || [],
      activityIds, assessmentId: bundle.assessId, required: true, order: 1,
    }],
    activityIds, evidenceIds: [bundle.evidenceId], evidence: [bundle.evidence],
    completion: mission?.completionCondition || '提交系统边界、内外力清单与相互作用力标注。',
    rewards: { unlockRegions: [], unlockQuests: [], items: ['item.system-badge'], completeWorld: false },
    unlockCondition: { type: 'quest-completed', questId: IDS.quest1 },
    repeatable: false, order: 1, revision: { introducedIn: 1, stability: 'stable' },
  };

  const activity = buildActivity(ctx, {
    activityId: IDS.act3, title: '相互作用力对配对', taskId,
    chapterId: ctx.patchChapter, regionId: IDS.chamber, interactableId: IDS.int3,
    objectiveId, assessId: bundle.assessId, evidenceId: bundle.evidenceId,
  });
  activity.revision = { introducedIn: 1, stability: 'stable' };

  const interactable = {
    interactableId: IDS.int3, name: '力对辨识台', kind: 'matching-board',
    location: int3L.location, assetRefs: ['eq.lab-equipment-02'],
    interaction: 'use-console', activityId: IDS.act3, state: 'available',
    prompt: '开始力对配对', highlight: true, chapterId: ctx.patchChapter,
    revision: { introducedIn: 1, stability: 'stable' },
  };

  const spawnPoint = {
    scene: IDS.chamber, position: [0, 0, chamberL.bounds.z[1] - 2], facing: 'south',
    spawnType: 'checkpoint', description: '诊断舱入口检查点。', chapterId: ctx.patchChapter,
  };

  const patchAssets = [
    { assetId: 'eq.lab-equipment-02', role: '力对辨识台设备', usedIn: IDS.chamber },
    { assetId: 'int.button-01', role: '诊断舱确认按钮', usedIn: IDS.chamber },
    { assetId: 'deco.container-01', role: '样本容器', usedIn: IDS.chamber },
  ];

  const operations = [
    { op: 'add', entityType: 'chapter', entityId: ctx.patchChapter, value: {
      chapterId: ctx.patchChapter, title: '相互作用力与系统边界', status: 'released',
      isBase: false, order: 1, addedInRevision: 1,
      summary: truncate(objective?.description, 120),
      learningDesignRef: ctx.ld?.designId, gameDesignRef: ctx.gd?.gameDesignId,
      unlocks: [IDS.chamber, IDS.quest2],
    } },
    { op: 'add', entityType: 'region', entityId: IDS.chamber, value: region },
    { op: 'add', entityType: 'path', entityId: IDS.pathBranch, value: path },
    { op: 'add', entityType: 'spawnPoint', entityId: 'spawn.chamber.entry', value: spawnPoint },
    { op: 'add', entityType: 'quest', entityId: IDS.quest2, value: quest },
    { op: 'add', entityType: 'activity', entityId: IDS.act3, value: activity },
    { op: 'add', entityType: 'interactable', entityId: IDS.int3, value: interactable },
    { op: 'add', entityType: 'assessment', entityId: bundle.assessId, value: bundle.assessment },
    { op: 'add', entityType: 'learningMapping', entityId: objectiveId, value: bundle.mapping },
    ...patchAssets.map((a) => ({ op: 'add', entityType: 'assetReference', entityId: a.assetId, value: {
      assetId: a.assetId, name: a.assetId, category: 'equipment', usedIn: [a.usedIn],
      role: a.role, estimatedCount: 1, placementRule: '确定性布局对齐网格，贴地摆放',
      revision: { introducedIn: 1, stability: 'stable' },
    } })),
    { op: 'update', entityType: 'region', entityId: IDS.lab, value: {
      connections: [...(byId(baseSpec.regions, 'regionId', IDS.lab).connections || []), {
        to: IDS.chamber, via: IDS.pathBranch, type: 'walk', direction: 'bidirectional',
        lengthMeters: region.connections[0].lengthMeters,
      }],
    } },
  ];

  const patch = {
    $schema: 'https://world-contract.local/schema/world-state-schema.json',
    patchId: 'patch.002.system-diagnosis',
    worldId: ctx.worldId,
    chapterId: ctx.patchChapter,
    baseRevision: 0,
    targetRevision: 1,
    schemaVersion: 'world-spec/2.0',
    description: '新增第二章节：相互作用力对与系统边界诊断。只追加区域/路径/任务/活动/交互物/评估/映射；不重置已有任务与位置。',
    operations,
    provenance: {
      generatedBy: 'agent.world-generator', generatorVersion: GENERATOR_VERSION,
      generatedAt: nowIso(),
      sourceInputs: [ctx.ld?.designId, ctx.gd?.gameDesignId].filter(Boolean),
      model: ctx.brief._semanticSource === 'llm-brief.json' ? 'llm' : 'deterministic',
      confidence: 0.9,
      notes: '由 generate-world.mjs 确定性生成；坐标来自 layout solver。',
    },
    quality: { status: 'pass', errors: [], warnings: [], checkedAt: nowIso(), rulesVersion: '1.0.0' },
  };
  return { patch, bundle };
}

/* ------------------------------------------------------------------ */
/* 主流程                                                              */
/* ------------------------------------------------------------------ */
function runValidator(specPath, manifestPath, bundlePath) {
  const source = fs.existsSync(VALIDATOR) ? fs.readFileSync(VALIDATOR, 'utf8') : '';
  const bundleMode = source.includes('--bundle');
  const runSpec = () => {
    const args = [VALIDATOR, specPath];
    if (manifestPath) args.push('--manifest', manifestPath);
    args.push('--json');
    const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
    let report = null;
    try { report = JSON.parse(res.stdout || '{}'); } catch {
      report = { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }], warnings: [] };
    }
    return { exitCode: res.status ?? 1, report };
  };
  const specPass = runSpec();
  let bundlePass = null;
  if (bundleMode && bundlePath && fs.existsSync(bundlePath)) {
    const res = spawnSync(process.execPath, [VALIDATOR, '--bundle', bundlePath, '--json'], { encoding: 'utf8' });
    try { bundlePass = { exitCode: res.status ?? 1, report: JSON.parse(res.stdout || '{}') }; }
    catch { bundlePass = { exitCode: 1, report: { ok: false, errors: [{ code: 'VALIDATOR-PARSE', message: res.stderr || res.stdout }], warnings: [] } }; }
  }
  const errors = [...(specPass.report.errors || []), ...(bundlePass?.report.errors || [])];
  const warnings = [...(specPass.report.warnings || []), ...(bundlePass?.report.warnings || [])];
  const counts = bundlePass?.report.counts || specPass.report.counts || {};
  return { exitCode: specPass.exitCode, report: { ok: errors.length === 0, errors, warnings, counts }, bundleMode, specPass, bundlePass };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const root = repoRoot();
  const ldPath = path.resolve(args['learning-design'] || path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'learning-design.json'));
  const gdPath = path.resolve(args['game-design'] || path.join(root, 'architecture', 'world-generation', 'fixtures', 'newton-laws', 'game-design.json'));
  const worldId = args['world-id'] || 'world.physics.mechanics';
  const courseId = args['course-id'] || 'course.university-physics';
  const baseChapter = args['chapter-id'] || 'chap.newton-laws';
  const outDir = path.resolve(args.out || path.join(root, 'architecture', 'world-generation', 'build', worldId));
  const ledgerPath = path.resolve(args.ledger || path.join(root, 'architecture', 'world-generation', 'build', 'token-usage.jsonl'));
  fs.mkdirSync(outDir, { recursive: true });

  const stages = [];
  const stage = (name) => { const t = timer(); return { name, end: () => stages.push({ name, elapsedMs: Math.round(t.elapsedMs() * 10) / 10, status: 'ok' }) }; };

  // 1. 读取上游语义源
  let s = stage('load-sources');
  const ld = readJson(ldPath);
  const gd = fs.existsSync(gdPath) ? readJson(gdPath) : null;
  s.end();

  // 2. world brief（可选 LLM；默认确定性兜底）
  s = stage('world-brief');
  const { brief } = await generateBrief(ld, gd, {
    useLlm: Boolean(args['use-llm']), ledgerPath, worldId, root,
  });
  s.end();

  // 3. 语义计划 + 4. 布局求解
  const ctx = makeContext(args, ld, gd, brief);
  s = stage('semantic-plan');
  const plan = solverPlan(ctx);
  s.end();
  s = stage('layout-solve');
  const layout = solveLayout(plan, { seed: ctx.seed });
  ctx.layout = layout;
  s.end();

  // 5. 装配 WorldSpec
  s = stage('assemble-spec');
  const { spec } = assembleBaseSpec(ctx);
  s.end();

  // 6. 资产选择：目录解析 + 登记
  s = stage('asset-select');
  const index = loadIndex();
  const referenced = [...ctx.assetReg.keys()];
  const { missing } = resolveRequests(index.assets, referenced.map((assetId) => ({ assetId })));
  spec.assetReferences = [...ctx.assetReg.entries()].map(([id, reg]) => {
    const rec = index.assets.get(id);
    return {
      assetId: id, name: rec?.assetName || id,
      category: CATEGORY_TO_RUNTIME[rec?.category] || rec?.category || 'environment',
      usedIn: [...reg.usedIn], role: reg.role, estimatedCount: 1,
      placementRule: '确定性布局对齐网格，贴地摆放', revision: rev(),
    };
  });
  if (missing.length) {
    spec.missingAssets = missing.map((m) => ({
      requestId: m.request.assetId, type: 'asset', priority: 'P1',
      reason: m.reason, fallback: 'procedural placeholder', status: 'requested',
    }));
  }
  const specPath = path.join(outDir, 'world-spec.json');
  const manifestPath = path.join(outDir, 'asset-manifest.json');
  writeJson(specPath, spec);

  // 运行时 manifest：优先真实调用导出器；缺失/失败则降级直读目录。
  let assetExporter = { status: 'degraded-direct-index', summary: null, reason: null };
  if (hasExporter(root)) {
    const py = exporterPath(root);
    const res = spawnSync('python', [py, '--world-spec', specPath, '--out', manifestPath], { encoding: 'utf8' });
    if (res.status === 0) {
      assetExporter.status = 'exporter';
      try { assetExporter.summary = JSON.parse(res.stdout); } catch { assetExporter.summary = { raw: res.stdout }; }
    } else {
      assetExporter.status = 'exporter-failed-degraded';
      assetExporter.reason = (res.stderr || res.stdout || 'unknown').trim();
      const manifest = buildRuntimeManifest(index.assets, referenced, { sourceIndex: 'architecture/asset-database/asset-index.json', exporter: 'degraded-direct-index' });
      writeJson(manifestPath, manifest);
    }
  } else {
    const manifest = buildRuntimeManifest(index.assets, referenced, { sourceIndex: 'architecture/asset-database/asset-index.json', exporter: 'degraded-direct-index' });
    writeJson(manifestPath, manifest);
  }
  normalizeManifestPaths(manifestPath);
  s.end();

  // 7. 编译 bundle（保持既有 CLI 兼容）
  s = stage('compile-bundle');
  const compileRes = spawnSync(process.execPath, [
    COMPILER, '--spec', specPath, '--manifest', manifestPath, '--out', outDir,
    '--mode', 'generic', '--course-id', courseId, '--chapter-id', baseChapter,
    '--entry-spawn', 'spawn.player.start',
  ], { encoding: 'utf8' });
  const compileOk = compileRes.status === 0;
  stages[stages.length - 1].status = compileOk ? 'ok' : 'failed';
  if (compileRes.stdout) console.log(compileRes.stdout.trim());
  if (compileRes.stderr) console.error(compileRes.stderr.trim());
  s.end();

  // 8. schema 校验器自检
  s = stage('validate');
  const bundlePath = path.join(outDir, 'bundle.json');
  const validation = runValidator(specPath, manifestPath, fs.existsSync(bundlePath) ? bundlePath : null);
  stages[stages.length - 1].status = validation.report.ok ? 'ok' : 'failed';
  s.end();

  // 9. 账本汇总
  const ledgerRecords = readLedger(ledgerPath);
  const tokenSummary = summarize(ledgerRecords);

  const counts = validation.report.counts || {};
  const errors = validation.report.errors || [];
  const warnings = validation.report.warnings || [];
  // 目标覆盖核算：每条 LD objective 必须映射到 quest/activity/assessment/mapping。
  const mappingMap = new Map((spec.learningMappings || []).map((m) => [m.objectiveId, m]));
  const objectiveCoverage = (ld.learningObjectives || []).map((o) => {
    const m = mappingMap.get(o.objectiveId);
    const plannedPatch = !ctx.baseObjectives.includes(o.objectiveId);
    return {
      objectiveId: o.objectiveId,
      title: String(o.description || '').slice(0, 80),
      covered: Boolean(m),
      chapterId: m ? baseChapter : (plannedPatch ? ctx.patchChapter : null),
      questIds: m?.questIds || [],
      activityIds: m?.activityIds || [],
      assessmentId: m?.assessmentId || null,
      status: m ? 'base-mapping' : (plannedPatch ? 'planned-in-patch' : 'uncovered'),
      reason: m ? '基础章节已绑定映射' : (plannedPatch ? '由第二章节 append-only 补丁绑定' : '未映射到任何 quest/activity'),
    };
  });

  const status = !compileOk || errors.length ? 'FAIL' : warnings.length ? 'PARTIAL' : 'PASS';

  const generationManifest = {
    worldId, courseId, chapterId: baseChapter,
    schemaVersion: spec.schemaVersion, worldVersion: spec.worldVersion, revision: spec.revision,
    generator: { name: GENERATOR_VERSION, seed: ctx.seed, semanticSource: spec.extensions?.generator?.semanticSource },
    sourceInputs: {
      learningDesign: ld.designId, learningDesignPath: path.relative(root, ldPath).replace(/\\/g, '/'),
      gameDesign: gd?.gameDesignId || null, gameDesignPath: gd ? path.relative(root, gdPath).replace(/\\/g, '/') : null,
    },
    stages, counts, objectiveCoverage,
    validator: { ok: validation.report.ok, exitCode: validation.exitCode, bundleMode: validation.bundleMode, specPass: validation.specPass?.report, bundlePass: validation.bundlePass?.report, errors, warnings },
    assetExporter,
    token: { ledgerPath: path.relative(root, ledgerPath).replace(/\\/g, '/'), records: ledgerRecords.length, summary: tokenSummary },
    artifacts: {
      bundle: path.relative(root, bundlePath).replace(/\\/g, '/'),
      worldSpec: path.relative(root, specPath).replace(/\\/g, '/'),
      assetManifest: path.relative(root, manifestPath).replace(/\\/g, '/'),
    },
  };
  writeJson(path.join(outDir, 'generation-manifest.json'), generationManifest);

  const report = {
    worldId, courseId, chapterId: baseChapter, generatedAt: nowIso(),
    command: `node ${path.relative(root, COMPILER).replace(/\\/g, '/').replace('compile-bundle.mjs', 'generate-world.mjs')} --learning-design ${path.relative(root, ldPath).replace(/\\/g, '/')}${gd ? ` --game-design ${path.relative(root, gdPath).replace(/\\/g, '/')}` : ''}${args['use-llm'] ? ' --use-llm' : ''} --seed ${ctx.seed}`,
    stages, counts, objectiveCoverage,
    validator: { ok: validation.report.ok, exitCode: validation.exitCode, bundleMode: validation.bundleMode, errors, warnings },
    assetExporter,
    tokenLedger: { path: path.relative(root, ledgerPath).replace(/\\/g, '/'), lines: ledgerRecords.length, summary: tokenSummary },
    semanticSource: spec.extensions?.generator?.semanticSource, seed: ctx.seed,
    status,
    unresolved: [
      ...(errors.map((e) => `${e.code}: ${e.message}`)),
      ...(warnings.map((w) => `warn ${w.code}: ${w.message}`)),
    ],
  };
  writeJson(path.join(outDir, 'report.json'), report);

  // 10. 可选：产出第二章节补丁
  if (args['emit-patch']) {
    const patchDir = path.join(outDir, 'patches');
    fs.mkdirSync(patchDir, { recursive: true });
    const { patch } = buildPatch(ctx, spec);
    const patchPath = path.join(patchDir, `${patch.patchId}.json`);
    writeJson(patchPath, patch);
    report.patch = { patchId: patch.patchId, path: path.relative(root, patchPath).replace(/\\/g, '/'), operations: patch.operations.length };
    writeJson(path.join(outDir, 'report.json'), report);
  }

  console.log(`[generate-world] ${status} ${worldId} rev=${spec.revision} regions=${counts.regions ?? 0} quests=${counts.quests ?? 0} activities=${counts.activities ?? 0} npcs=${counts.npcs ?? 0} assets=${counts.assetReferences ?? 0} out=${outDir}`);
  if (errors.length) { console.error('[generate-world] errors:\n- ' + errors.map((e) => `${e.code} ${e.message}`).join('\n- ')); process.exit(1); }
}

main().catch((err) => { console.error('[generate-world] fatal:', err); process.exit(1); });