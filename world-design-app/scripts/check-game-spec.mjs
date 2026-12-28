import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normalizeBranchRounds } from '../lib/branch-rules.js';
import { CPU_STATIONS, normalizeCpuRounds } from '../lib/cpu-spec.js';
import { publicAssets } from '../lib/asset-catalog.js';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '..');
const defaultDir = path.join(appDir, 'public', 'game', 'specs');
const catalog = new Map(publicAssets().map((asset) => [asset.id, asset]));

function checkLessonDesign(spec, errors) {
  const design = spec.lessonDesign;
  if (design == null) return;
  const interfaceDesign = design.interface;
  if (!['focus', 'overview'].includes(interfaceDesign?.layout)
    || !['inline', 'sidebar'].includes(interfaceDesign?.feedbackPlacement)
    || !interfaceDesign.frontendBrief) errors.push('界面布局或前端提示词缺失');
  if (!Array.isArray(design.assets)) {
    errors.push('lessonDesign.assets 必须是数组');
    return;
  }
  const available = new Map();
  for (const asset of design.assets) {
    const trusted = catalog.get(asset?.id);
    if (!trusted || trusted.src !== asset.src || trusted.kind !== asset.kind) {
      errors.push(`素材目录里没有对应记录：${asset?.id}`);
    } else if (available.has(asset.id)) {
      errors.push(`已用素材重复：${asset.id}`);
    } else {
      available.set(asset.id, asset);
    }
  }
  for (const entity of [...(spec.entities || []), ...(spec.scene?.ambientEntities || [])]) {
    if (entity.assetId && !['image', 'model'].includes(available.get(entity.assetId)?.kind)) {
      errors.push(`实体引用了未知或不兼容的素材：${entity.assetId}`);
    }
  }
  for (const id of interfaceDesign?.assetIds || []) {
    if (!available.has(id)) errors.push(`界面引用了未知素材：${id}`);
  }
}

function checkBranchSpec(spec, errors) {
  try {
    normalizeBranchRounds(spec.mechanic.rounds);
  } catch (error) {
    errors.push(error.message);
  }
  if (!spec.mechanic.instruction) errors.push('分支练习需提供操作说明');
}

const allowedAudiences = new Set([
  'k12-primary',
  'k12-junior',
  'k12-senior',
  'undergraduate',
  'graduate',
  'professional',
  'lifelong',
]);
const allowedAssessments = new Set([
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

const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : fs.readdirSync(defaultDir)
    .filter((name) => name.endsWith('.json') && !name.startsWith('._'))
    .map((name) => path.join(defaultDir, name));

let failed = 0;
for (const file of files) {
  const errors = [];
  let spec;
  try {
    spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    console.log(`FAIL ${path.basename(file)}: 不是合法 JSON（${error.message}）`);
    failed += 1;
    continue;
  }

  if (spec.specVersion !== '0.1') errors.push('specVersion 必须是 0.1');
  if (spec.courseVersion != null && !/^course-[a-f0-9]{16}$/.test(spec.courseVersion)) {
    errors.push('courseVersion 格式非法');
  }
  if (spec.classroom != null) {
    if (spec.classroom.classroomVersion !== '1.0') errors.push('classroomVersion 必须是 1.0');
    if (spec.classroom.courseVersion !== spec.courseVersion) errors.push('classroom.courseVersion 与顶层不一致');
    if (!spec.classroom.case || spec.classroom.case.contract !== 'classroom-case') errors.push('classroom.case 合同缺失');
    if (!Array.isArray(spec.classroom.activitySpecIds)) errors.push('classroom.activitySpecIds 必须是数组');
  }
  if (typeof spec.islandId !== 'string' || !spec.islandId) errors.push('islandId 缺失');
  if (typeof spec.title !== 'string' || !spec.title) errors.push('title 缺失');
  if (!Number.isFinite(spec.durationMinutes) || spec.durationMinutes < 3 || spec.durationMinutes > 12) {
    errors.push('durationMinutes 必须在 3–12');
  }
  if (!allowedAudiences.has(spec.audience)) errors.push(`audience 非法：${spec.audience}`);
  if (!['zh-CN', 'en-US'].includes(spec.language)) errors.push(`language 非法：${spec.language}`);
  if (!Array.isArray(spec.learningObjectives) || spec.learningObjectives.length < 1 || spec.learningObjectives.length > 4) {
    errors.push('learningObjectives 必须是 1–4 项');
  }
  if (!Array.isArray(spec.scene?.palette) || spec.scene.palette.length < 3 || spec.scene.palette.length > 5) {
    errors.push('scene.palette 必须是 3–5 项');
  } else if (spec.scene.palette.some((color) => !/^#[0-9a-f]{6}$/i.test(color))) {
    errors.push('scene.palette 含非法颜色');
  }
  if (typeof spec.scene?.grammar !== 'string' || !spec.scene.grammar) errors.push('scene.grammar 缺失');
  if (typeof spec.scene?.biome !== 'string' || !spec.scene.biome) errors.push('scene.biome 缺失');
  if (spec.scene?.materials != null && (!Array.isArray(spec.scene.materials) || spec.scene.materials.length > 6)) {
    errors.push('scene.materials 必须是最多 6 项');
  }
  const ambient = spec.scene?.ambientEntities;
  if (ambient != null) {
    if (!Array.isArray(ambient) || ambient.length > 8) errors.push('scene.ambientEntities 必须是最多 8 项');
    else {
      for (const [index, entity] of ambient.entries()) {
        if (!entity?.id || !entity?.label || !entity?.role) errors.push(`ambientEntities[${index}] 缺字段`);
      }
    }
  }
  if (!Array.isArray(spec.entities) || (spec.mechanic?.type === 'route' && spec.entities.length < 3) || spec.entities.length > 8) {
    errors.push('entities 必须是 3–8 项');
  }
  if (!allowedAssessments.has(spec.assessment?.type)) errors.push(`assessment.type 非法：${spec.assessment?.type}`);
  checkLessonDesign(spec, errors);

  const nodes = spec.mechanic?.nodes;
  const order = spec.mechanic?.correctOrder;
  const mechanism = spec.mechanic?.type;
  if (mechanism === 'branch') {
    checkBranchSpec(spec, errors);
  } else if (mechanism === 'cpu-datapath') {
    try {
      normalizeCpuRounds(spec.mechanic.rounds);
      for (const { stage, assetId } of CPU_STATIONS) {
        if (catalog.has(assetId) && !spec.entities.some((entity) => entity.id === `station.${stage}` && entity.assetId === assetId)) {
          errors.push(`指令调试台设备缺少有效素材绑定：${stage}`);
        }
      }
    } catch (error) {
      errors.push(error.message);
    }
  } else if (mechanism === 'route') {
    if (!spec.rustCore?.entry) errors.push('rustCore.entry 缺失');

    if (!Array.isArray(nodes) || nodes.length < 3 || nodes.length > 8) errors.push('mechanic.nodes 必须是 3–8 项');
    if (!Array.isArray(order) || order.length !== nodes?.length) errors.push('correctOrder 与 nodes 数量不一致');
  } else {
    errors.push('mechanic.type 必须是 route、branch 或 cpu-datapath');
  }
  if (mechanism === 'route' && Array.isArray(nodes) && Array.isArray(order)) {
    const ids = nodes.map((node) => node.entityId);
    if (new Set(ids).size !== ids.length) errors.push('mechanic.nodes 存在重复 entityId');
    if (new Set(order).size !== order.length) errors.push('correctOrder 存在重复 ID');
    for (const id of order) if (!ids.includes(id)) errors.push(`correctOrder 含未知节点：${id}`);
    for (const node of nodes) {
      if (!Array.isArray(node.position) || node.position.length !== 3 || node.position.some((value) => !Number.isFinite(value))) {
        errors.push(`节点位置非法：${node.entityId}`);
      }
      if (!/^#[0-9a-f]{6}$/i.test(node.color || '')) errors.push(`节点颜色非法：${node.entityId}`);
    }
    const entityIds = new Set((spec.entities || []).map((entity) => entity.id));
    for (const id of ids) if (!entityIds.has(id)) errors.push(`nodes 引用了不存在的实体：${id}`);
    if (Array.isArray(ambient)) {
      for (const entity of ambient) {
        if (entityIds.has(entity.id)) errors.push(`ambientEntities 与路线节点重复：${entity.id}`);
      }
    }
  }

  if (errors.length) {
    failed += 1;
    console.log(`FAIL ${path.basename(file)}`);
    for (const error of errors) console.log(`  - ${error}`);
  } else {
    const size = mechanism === 'route' ? `${order.length} 节点` : `${spec.mechanic.rounds.length} 轮`;
    console.log(`PASS ${path.basename(file)} · ${spec.title} · ${size}`);
  }
}

if (failed) {
  console.error(`\n${failed} 个 game-spec 未通过`);
  process.exit(1);
}
console.log(`\n${files.length} 个 game-spec 全部通过`);
