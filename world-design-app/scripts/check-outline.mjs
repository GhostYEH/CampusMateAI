import fs from 'node:fs';
import path from 'node:path';
import { knowledgeLimit, planningResources, validateLearningPlan, validateWorldCandidate } from '../lib/planning.js';

const file = process.argv[2] || 'data/outline-latest.json';
const outline = JSON.parse(fs.readFileSync(file, 'utf8'));

const errors = [];
const warnings = [];

const K = outline.knowledgePoints || [];
const islands = outline.islands || [];
const paths = outline.paths || [];
const acts = outline.acts || [];
const assessments = outline.assessments || [];
const planned = Boolean(outline.planId);

const kpById = new Map(K.map((kp) => [kp.id, kp]));
const islandById = new Map(islands.map((island) => [island.id, island]));

function err(message) {
  errors.push(message);
}
function warn(message) {
  warnings.push(message);
}
function unique(values) {
  return new Set(values).size === values.length;
}

if (planned) {
  try {
    const { teachingPlan, input, worldPlan } = outline;
    validateLearningPlan(teachingPlan, input);
    validateWorldCandidate({
      title: outline.title, premise: outline.subtitle, ...worldPlan, paths,
      islands: islands.map(({ position, radius, ...island }) => island),
    }, teachingPlan, planningResources(input, teachingPlan));
  } catch (error) {
    err(error.message);
  }
}
const minIslands = planned ? 1 : 2;
if (planned ? K.length > knowledgeLimit(outline.estimatedMinutes) : K.length < 6 || K.length > 10) {
  warn(`知识点数量为 ${K.length}，请核对课时预算`);
}
if (islands.length < minIslands || islands.length > 4) err(`岛屿数量为 ${islands.length}，契约要求 ${minIslands}–4 座`);
if (!unique(K.map((kp) => kp.id))) err('知识点 ID 不唯一');
if (!unique(islands.map((island) => island.id))) err('岛屿 ID 不唯一');
if (!unique(assessments.map((item) => item.id))) err('评估 ID 不唯一');
if (!unique(acts.map((item) => item.id))) err('幕 ID 不唯一');

const assigned = new Map();
for (const island of islands) {
  for (const kpId of island.knowledgePointIds || []) {
    if (!kpById.has(kpId)) {
      err(`岛屿 ${island.id} 引用了不存在的知识点 ${kpId}`);
      continue;
    }
    if (!assigned.has(kpId)) assigned.set(kpId, []);
    assigned.get(kpId).push(island.id);
  }
}
for (const kp of K) {
  const owners = assigned.get(kp.id) || [];
  if (!owners.length) err(`知识点 ${kp.id} 没有被任何岛屿承载`);
  if (owners.length > 1) warn(`知识点 ${kp.id} 同时被多座岛承载：${owners.join(', ')}`);
}

for (const kp of K) {
  for (const prerequisite of kp.prerequisites || []) {
    if (!kpById.has(prerequisite)) err(`知识点 ${kp.id} 的前置 ${prerequisite} 不存在`);
    if (prerequisite === kp.id) err(`知识点 ${kp.id} 的前置不能是自身`);
  }
}

const visiting = new Set();
const visited = new Set();
function visit(id, chain = []) {
  if (visiting.has(id)) {
    err(`知识点前置关系成环：${[...chain, id].join(' -> ')}`);
    return;
  }
  if (visited.has(id)) return;
  visiting.add(id);
  for (const prerequisite of kpById.get(id)?.prerequisites || []) {
    if (kpById.has(prerequisite)) visit(prerequisite, [...chain, id]);
  }
  visiting.delete(id);
  visited.add(id);
}
for (const kp of K) visit(kp.id);

for (const island of islands) {
  if (!planned && ((island.knowledgePointIds || []).length < 1 || (island.knowledgePointIds || []).length > 3)) {
    err(`岛屿 ${island.id} 负责 ${island.knowledgePointIds?.length || 0} 个知识点，应为 1–3 个`);
  }
  const { x, y } = island.position || {};
  if (!Number.isFinite(x) || !Number.isFinite(y) || x < 10 || x > 90 || y < 10 || y > 90) {
    err(`岛屿 ${island.id} 坐标不合法：${x}, ${y}`);
  }
  if (!Number.isFinite(island.radius) || island.radius < 7 || island.radius > 16) {
    err(`岛屿 ${island.id} 半径不合法：${island.radius}`);
  }
}

for (let i = 0; i < islands.length; i += 1) {
  for (let j = i + 1; j < islands.length; j += 1) {
    const a = islands[i].position || {};
    const b = islands[j].position || {};
    const distance = Math.hypot(Number(a.x) - Number(b.x), Number(a.y) - Number(b.y));
    if (distance < 13) warn(`岛屿 ${islands[i].id} 与 ${islands[j].id} 距离 ${distance.toFixed(1)}，可能重叠`);
  }
}

const pathKeys = new Set();
for (const route of paths) {
  if (!islandById.has(route.from)) err(`路径起点不存在：${route.from}`);
  if (!islandById.has(route.to)) err(`路径终点不存在：${route.to}`);
  if (route.from === route.to) err(`路径不能连接自身：${route.from}`);
  const key = `${route.from}->${route.to}`;
  if (pathKeys.has(key)) err(`路径重复：${key}`);
  pathKeys.add(key);
  if (!Number.isFinite(route.travelSeconds) || route.travelSeconds < 5 || route.travelSeconds > 120) {
    warn(`路径 ${key} 的 travelSeconds 不在 5–120：${route.travelSeconds}`);
  }
}

if (!paths.length && (!planned || islands.length > 1)) err('多岛至少需要 1 条路径');

const adjacency = new Map(islands.map((island) => [island.id, []]));
for (const route of paths) {
  if (adjacency.has(route.from) && adjacency.has(route.to)) {
    adjacency.get(route.from).push(route.to);
    adjacency.get(route.to).push(route.from);
  }
}
if (islands.length) {
  const start = islands[0].id;
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adjacency.get(current) || []) {
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  if (seen.size !== islands.length) {
    err(`岛屿连通性不足：从 ${start} 只能到达 ${[...seen].join(', ')}`);
  }
}

const actIslands = new Set();
for (const act of acts) {
  for (const islandId of act.islandIds || []) {
    if (!islandById.has(islandId)) err(`幕 ${act.id} 引用了不存在的岛屿 ${islandId}`);
    actIslands.add(islandId);
  }
}
for (const island of islands) {
  if (!actIslands.has(island.id)) err(`岛屿 ${island.id} 没有被任何一幕覆盖`);
}

const assessedKps = new Set();
for (const assessment of assessments) {
  if (!(assessment.knowledgePointIds || []).length) {
    warn(`评估 ${assessment.id} 没有绑定知识点`);
  }
  for (const kpId of assessment.knowledgePointIds || []) {
    if (!kpById.has(kpId)) err(`评估 ${assessment.id} 引用了不存在的知识点 ${kpId}`);
    assessedKps.add(kpId);
  }
}
for (const kp of K) {
  if (!assessedKps.has(kp.id)) err(`知识点 ${kp.id} 没有被任何评估覆盖`);
}

for (const island of islands) {
  const islandAssessments = assessments.filter((assessment) =>
    (assessment.knowledgePointIds || []).some((kpId) => (island.knowledgePointIds || []).includes(kpId)),
  );
  if (!islandAssessments.length) {
    err(`岛屿 ${island.id} 没有任何评估`);
    continue;
  }
  if (!planned && !islandAssessments.some((assessment) => ['formative-inline', 'gate-check'].includes(assessment.type))) {
    warn(`岛屿 ${island.id} 缺少 formative-inline 或 gate-check 评估`);
  }
}

if (!planned && !assessments.some((assessment) => assessment.type === 'transfer-task')) {
  warn('整章缺少 transfer-task 迁移评估');
}
if (!planned && !assessments.some((assessment) => assessment.gate)) {
  warn('整章没有任何 gate=true 的门禁评估');
}

const grammarByType = {
  structure: ['district', 'laboratory'],
  process: ['workshop', 'laboratory'],
  relation: ['laboratory', 'studio'],
  parameter: ['laboratory'],
  procedure: ['job-site'],
  memory: ['memory-palace', 'bazaar', 'theater'],
  argument: ['debate-hall', 'archive'],
  affect: ['theater', 'studio'],
  metacognition: ['training-ground', 'memory-palace'],
};
for (const island of islands) {
  const types = [...new Set((island.knowledgePointIds || []).map((kpId) => kpById.get(kpId)?.type).filter(Boolean))];
  const allowed = new Set(types.flatMap((type) => grammarByType[type] || []));
  if (allowed.size && !allowed.has(island.grammar)) {
    warn(`岛屿 ${island.id} 的 grammar=${island.grammar} 与知识点类型 ${types.join(', ')} 不匹配，建议 ${[...allowed].join(' / ')}`);
  }
}

console.log(JSON.stringify({
  file: path.resolve(file),
  title: outline.title,
  counts: {
    knowledgePoints: K.length,
    islands: islands.length,
    paths: paths.length,
    acts: acts.length,
    assessments: assessments.length,
  },
  errors,
  warnings,
  ok: errors.length === 0,
}, null, 2));

if (errors.length) process.exitCode = 1;
