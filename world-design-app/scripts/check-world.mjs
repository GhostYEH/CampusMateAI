import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkShape } from '../lib/planning.js';
import { PLANNED_WORLD_SCHEMA } from '../lib/schemas.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '..');
const worldsDir = path.join(appDir, 'data', 'test-worlds');
const explicit = process.argv.slice(2);
const files = explicit.length
  ? explicit
  : fs.existsSync(worldsDir)
    ? fs.readdirSync(worldsDir).filter((name) => name.endsWith('.json')).sort()
    : [];

const GRAMMARS = new Set(['archipelago', 'district', 'museum', 'workshop', 'laboratory', 'training-ground', 'job-site', 'archive', 'debate-hall', 'studio', 'observatory', 'memory-palace', 'spiral-tower', 'bazaar', 'theater']);
const BIOMES = new Set(['urban', 'industrial', 'nature', 'space', 'abstract', 'interior', 'underwater', 'historical']);
const ROLES = new Set(['hero', 'landmark', 'interactable', 'hazard', 'reward', 'prop', 'terrain', 'boundary', 'portal', 'gate', 'npc', 'signage', 'spawn-point', 'collision-proxy', 'light', 'vfx-socket', 'ui-anchor', 'ambient-audio']);
const PRIMITIVES = new Set(['observe', 'orbit', 'zoom', 'inspect', 'highlight', 'annotate', 'compare', 'sort', 'classify', 'assemble', 'disassemble', 'connect', 'route', 'trace', 'set-parameter', 'predict', 'run', 'step-through', 'code-edit-run', 'quiz-gate', 'dialogue-choice', 'collect', 'build', 'repair', 'match', 'order', 'measure', 'teach-back', 'reflect', 'navigate']);
const ASSESSMENTS = new Set(['diagnostic', 'formative-inline', 'gate-check', 'quiz', 'performance-task', 'transfer-task', 'teach-back', 'project', 'reflection', 'self-assessment']);
const TEMPLATE_PALETTE = '#0a0a1a,#18e0ff,#ffb020';

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function checkFile(file) {
  const errors = [];
  const warnings = [];
  let world;
  try {
    world = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    return { file, errors: [`JSON 解析失败：${error.message}`], warnings, summary: null };
  }
  const planned = Boolean(world.planId);
  if (planned) {
    const { planId, worldId, playable, assetCandidates, teachingStage, ...output } = world;
    try {
      checkShape(output, PLANNED_WORLD_SCHEMA, 'world');
    } catch (error) {
      errors.push(error.message);
    }
  }

  const required = ['islandId', 'title', 'grammar', 'oneLine', 'entryState', 'exitState', 'story', 'art', 'entities', 'interactions', 'assessments', 'qaRisks'];
  for (const key of required) if (!(key in world)) errors.push(`缺少字段：${key}`);
  if (!text(world.islandId)) errors.push('islandId 为空');
  if (!text(world.title)) errors.push('title 为空');
  if (!GRAMMARS.has(world.grammar)) errors.push(`grammar 非法：${world.grammar}`);
  if (!BIOMES.has(world.biome) && world.biome != null) errors.push(`biome 非法：${world.biome}`);
  if (!text(world.oneLine)) errors.push('oneLine 为空');

  for (const key of ['premise', 'beat', 'obstacle', 'reveal']) {
    if (!text(world.story?.[key])) errors.push(`story.${key} 为空`);
  }

  if (!text(world.art?.mood)) errors.push('art.mood 为空');
  if (!Array.isArray(world.art?.materials) || !world.art.materials.length) errors.push('art.materials 为空');
  const palette = Array.isArray(world.art?.palette)
    ? world.art.palette.filter((color) => /^#[0-9a-f]{6}$/i.test(color))
    : [];
  if (palette.length < 3 || palette.length > 5) errors.push(`art.palette 需要 3–5 个合法颜色，实际 ${palette.length}`);
  if (palette.join(',').toLowerCase() === TEMPLATE_PALETTE) warnings.push('art.palette 仍是模板默认色，未体现本岛美术方向');

  const entities = Array.isArray(world.entities) ? world.entities : [];
  if (!planned && (entities.length < 8 || entities.length > 12)) errors.push(`entities 需要 8–12 个，实际 ${entities.length}`);
  const entityIds = new Set();
  for (const [index, entity] of entities.entries()) {
    const label = `entities[${index}]`;
    if (!text(entity?.id)) errors.push(`${label}.id 为空`);
    if (entityIds.has(entity?.id)) errors.push(`${label}.id 重复：${entity?.id}`);
    entityIds.add(entity?.id);
    if (!text(entity?.label)) errors.push(`${label}.label 为空`);
    if (!ROLES.has(entity?.role)) errors.push(`${label}.role 非法：${entity?.role}`);
    if (!PRIMITIVES.has(entity?.interactionPrimitive)) errors.push(`${label}.interactionPrimitive 非法：${entity?.interactionPrimitive}`);
    if (!text(entity?.description)) errors.push(`${label}.description 为空`);
  }
  if (new Set(entities.map((e) => e.label)).size !== entities.length) warnings.push('entities.label 有重复');

  const interactions = Array.isArray(world.interactions) ? world.interactions : [];
  if (!planned && (interactions.length < 4 || interactions.length > 6)) errors.push(`interactions 需要 4–6 个，实际 ${interactions.length}`);
  const interactionIds = new Set();
  const targets = new Set();
  for (const [index, interaction] of interactions.entries()) {
    const label = `interactions[${index}]`;
    if (!text(interaction?.id)) errors.push(`${label}.id 为空`);
    if (interactionIds.has(interaction?.id)) errors.push(`${label}.id 重复：${interaction?.id}`);
    interactionIds.add(interaction?.id);
    if (!PRIMITIVES.has(interaction?.primitive)) errors.push(`${label}.primitive 非法：${interaction?.primitive}`);
    if (!entityIds.has(interaction?.target)) errors.push(`${label}.target 不存在：${interaction?.target}`);
    targets.add(interaction?.target);
    if (!text(interaction?.learnerAction)) errors.push(`${label}.learnerAction 为空`);
    if (!text(interaction?.feedback)) errors.push(`${label}.feedback 为空`);
  }
  for (const entity of entities) {
    if (!targets.has(entity.id)) warnings.push(`实体没有被任何 interaction 使用：${entity.id}`);
  }

  const assessments = Array.isArray(world.assessments) ? world.assessments : [];
  if (!planned && (assessments.length < 2 || assessments.length > 3)) errors.push(`assessments 需要 2–3 个，实际 ${assessments.length}`);
  const assessmentIds = new Set();
  for (const [index, assessment] of assessments.entries()) {
    const label = `assessments[${index}]`;
    if (!text(assessment?.id)) errors.push(`${label}.id 为空`);
    if (assessmentIds.has(assessment?.id)) errors.push(`${label}.id 重复：${assessment?.id}`);
    assessmentIds.add(assessment?.id);
    if (!ASSESSMENTS.has(assessment?.type)) errors.push(`${label}.type 非法：${assessment?.type}`);
    if (!text(assessment?.prompt)) errors.push(`${label}.prompt 为空`);
    if (!Array.isArray(assessment?.successCriteria) || !assessment.successCriteria.length) errors.push(`${label}.successCriteria 为空`);
  }

  const roleCounts = {};
  for (const entity of entities) roleCounts[entity.role] = (roleCounts[entity.role] || 0) + 1;
  if (Object.keys(roleCounts).length < 4) warnings.push('实体角色类型少于 4 种，场景可能过于单一');

  return {
    file,
    errors,
    warnings,
    summary: {
      title: world.title,
      islandId: world.islandId,
      grammar: world.grammar,
      biome: world.biome || null,
      entities: entities.length,
      interactions: interactions.length,
      assessments: assessments.length,
      roles: roleCounts,
      palette: palette.join(','),
    },
  };
}

let failed = 0;
for (const name of files) {
  const file = path.isAbsolute(name) ? name : path.join(worldsDir, name);
  const result = checkFile(file);
  const label = path.basename(file);
  const status = result.errors.length ? 'FAIL' : 'PASS';
  if (result.errors.length) failed += 1;
  console.log(`${status} ${label}${result.summary ? ` · ${result.summary.title} · ${result.summary.entities} 实体 / ${result.summary.interactions} 交互` : ''}`);
  if (result.summary) console.log(`  grammar=${result.summary.grammar} biome=${result.summary.biome} palette=${result.summary.palette}`);
  for (const warning of result.warnings) console.log(`  WARN ${warning}`);
  for (const error of result.errors) console.log(`  ERROR ${error}`);
}

console.log(`\n${files.length} 个 world，${failed} 个失败`);
process.exitCode = failed ? 1 : 0;
