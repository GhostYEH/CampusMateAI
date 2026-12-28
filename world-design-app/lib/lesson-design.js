import { config } from './config.js';
import { chatJSON, LLMError } from './llm.js';
import { assetCandidates, promptAssets, publicAssets } from './asset-catalog.js';
import { interfaceDesignPrompt } from './prompts.js';
import { INTERFACE_DESIGN_SCHEMA } from './schemas.js';
import { CPU_STATIONS } from './cpu-spec.js';

const TEACHING_FIELDS = ['objective', 'misconception', 'evidence', 'transfer'];

function boundedText(value, fallback, limit) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, limit) : fallback;
}

export function chooseMechanic(outline, island) {
  const related = new Set(island.knowledgePointIds || []);
  const points = outline.knowledgePoints.filter((point) => related.has(point?.id));
  const text = [island.title, island.oneLine, ...points.map((point) => point.title)].join(' ');
  return isBranchLookup(text) ? 'branch' : 'route';
}

export function isBranchLookup(text) {
  // The branch player currently implements one specific B+ tree operation.
  const mentionsTree = /b\s*[+＋]\s*(?:树|tree)|b\s+plus\s+tree/i.test(text);
  const mentionsLookup = /点查|查找|查询|检索|定位|分隔键|分隔值|路由|搜索|lookup|search|separator|routing|leaf\s+page/i.test(text);
  return mentionsTree && mentionsLookup;
}

export function teachingBrief(source, world, language) {
  const english = language === 'en-US';
  const first = world.assessments?.[0];
  const fallback = {
    objective: world.oneLine || (english ? 'Complete one observable task.' : '完成一项可观察的任务。'),
    misconception: english ? 'Ask the learner to explain a wrong choice.' : '观察学习者能否解释一次错误选择。',
    evidence: first?.successCriteria?.[0] || world.exitState || '',
    transfer: english ? 'Repeat the decision with a new input.' : '换一个输入，再独立做一次判断。',
  };
  return Object.fromEntries(TEACHING_FIELDS.map((key) => [key, boundedText(source?.[key], fallback[key], 220)]));
}

export function bindWorldDesign(world, raw, candidates, language, model) {
  const allowed = new Set(candidates.filter((asset) => asset.kind !== 'audio').map((asset) => asset.id));
  const rejected = new Set();
  const entities = world.entities.map((entity, index) => {
    const assetId = raw?.entities?.[index]?.assetId;
    if (allowed.has(assetId)) return { ...entity, assetId };
    if (typeof assetId === 'string' && assetId.trim()) rejected.add(assetId.slice(0, 100));
    return entity;
  });
  const teachingComplete = TEACHING_FIELDS.every((field) => boundedText(raw?.teaching?.[field], '', 220));
  return {
    ...world,
    entities,
    teaching: teachingBrief(raw?.teaching, world, language),
    teachingStage: teachingComplete ? { status: 'completed', model } : { status: 'fallback' },
    assetCandidates: candidates.map((asset) => asset.id),
    assetWarnings: [...rejected].slice(0, 4).map((id) => `教学规划的素材「${id}」没有匹配的本地候选，使用默认造型。`),
  };
}

export function gameDesignInputs(island, world, selectedAssets, mechanic) {
  const available = new Map(publicAssets().map((asset) => [asset.id, asset]));
  const fallbackAssets = assetCandidates({ island, world });
  const suggested = selectedAssets
    ? [...selectedAssets, ...fallbackAssets.filter((asset) => asset.tags.includes('ui'))]
    : fallbackAssets;
  const allowedEntities = new Set((selectedAssets || assetCandidates({ island })).map((asset) => asset.id));
  const matched = new Set();
  const entities = Array.isArray(world.entities)
    ? world.entities.filter((entity) => entity && typeof entity === 'object').map(({ assetId, ...entity }) => {
      const asset = available.get(assetId);
      if (!allowedEntities.has(assetId) || !asset || asset.kind === 'audio') return entity;
      matched.add(assetId);
      return { ...entity, assetId };
    })
    : [];
  const assets = [...new Set([
    ...(mechanic === 'cpu-datapath' ? CPU_STATIONS.map(({ assetId }) => assetId) : []),
    ...matched, ...(selectedAssets || []).map((asset) => asset.id), ...suggested.map((asset) => asset.id),
  ])]
    .map((id) => available.get(id))
    .filter(Boolean);
  return { assets, world: { ...world, entities } };
}

function defaultInterface(spec, language) {
  const branch = spec.mechanic.type === 'branch';
  const cpu = spec.mechanic.type === 'cpu-datapath';
  const english = language === 'en-US';
  return {
    layout: branch || cpu ? 'focus' : 'overview',
    heading: cpu ? (english ? 'Instruction bench' : '指令调试台') : english ? 'Your task' : '当前任务',
    primaryAction: cpu ? (english ? 'Fetch the instruction' : '读取指令')
      : branch ? (english ? 'Choose a leaf' : '选择叶页') : (english ? 'Approach and activate' : '接近并激活'),
    feedbackPlacement: 'inline',
    notes: english ? 'Keep the decision and its feedback close.' : '将可操作对象和原因反馈放在同一视区。',
    frontendBrief: english
      ? 'Keep the task and actions visible together. On mobile, stack the task, controls and feedback. Explain an incorrect choice in place, keep the learner’s context when retrying, and show evidence on completion.'
      : '桌面把任务题面和操作对象并排摆放，手机按任务、操作、反馈单列呈现。选错时原地解释原因并保留操作上下文。提供清晰的键盘焦点，完成后展示本次操作与学习证据。',
    assetIds: [],
  };
}

export async function designInterface(spec, world, assets, language) {
  const fallback = defaultInterface(spec, language);
  if (['focus', 'overview'].includes(world.interface?.layout)) {
    fallback.layout = world.interface.layout;
    fallback.heading = boundedText(world.interface.heading, fallback.heading, 48);
  }
  const warnings = [];
  let design = fallback;
  let stage = { role: 'interface', status: 'fallback' };
  // Scene models have already been assigned to entities by world planning.
  const candidates = assets.filter((asset) => asset.kind !== 'model');
  const allowed = new Set(candidates.map((asset) => asset.id));
  try {
    const prompt = interfaceDesignPrompt({ spec, world, assets: promptAssets(candidates), language });
    const result = await chatJSON({
      ...prompt,
      schema: INTERFACE_DESIGN_SCHEMA,
      schemaName: 'island_interface_design',
      temperature: 0.45,
      model: config.uiModel || config.model,
    });
    const output = result.data;
    if (!output || !['focus', 'overview'].includes(output.layout)
      || !['inline', 'sidebar'].includes(output.feedbackPlacement)
      || !['heading', 'primaryAction', 'notes', 'frontendBrief'].every((key) => boundedText(output[key], '', 1400))
      || !Array.isArray(output.assetIds)) {
      warnings.push('界面设计输出不完整，采用默认布局。');
    } else {
      design = {
        layout: world.interface ? fallback.layout : output.layout,
        heading: boundedText(world.interface?.heading, boundedText(output.heading, fallback.heading, 48), 48),
        primaryAction: boundedText(output.primaryAction, fallback.primaryAction, 24),
        feedbackPlacement: output.feedbackPlacement,
        notes: boundedText(output.notes, fallback.notes, 280),
        frontendBrief: boundedText(output.frontendBrief, fallback.frontendBrief, 1400),
        assetIds: [...new Set(output.assetIds.filter((id) => allowed.has(id)))].slice(0, 5),
      };
      if (output.assetIds.some((id) => !allowed.has(id))) warnings.push('已忽略界面设计给出的未知素材 ID。');
      stage = { role: 'interface', status: 'completed', model: result.model };
    }
  } catch (error) {
    if (!(error instanceof LLMError)) throw error;
    warnings.push(`界面设计暂不可用（${error.message}），已采用默认布局。`);
  }

  const feedbackIds = ['select', 'retry', 'success'].flatMap((tag) => {
    const matches = candidates.filter((asset) => asset.kind === 'audio' && asset.tags.includes(tag));
    const asset = matches.find((item) => design.assetIds.includes(item.id)) || matches[0];
    return asset ? [asset.id] : [];
  });
  const sceneIds = [...spec.entities, ...(spec.scene.ambientEntities || [])].map((entity) => entity.assetId);
  design.assetIds = [...new Set([...design.assetIds, ...feedbackIds])];
  const usedIds = new Set([...sceneIds, ...design.assetIds]);
  const usedAssets = assets.filter((asset) => usedIds.has(asset.id));
  return { design, stage, warnings, usedAssets };
}

export function lessonDesign(spec, world, result, presentation) {
  const teachingStage = world.teachingStage?.status === 'completed'
    ? { status: 'completed', model: boundedText(world.teachingStage.model, '', 100) }
    : { status: 'fallback' };
  const branch = spec.mechanic.type === 'branch';
  const teaching = teachingBrief(world.teaching, world, spec.language);
  if (branch) {
    const english = spec.language === 'en-US';
    teaching.objective = english ? 'Use separator keys to choose the correct leaf page.' : '用分隔键选择目标记录所在的叶页。';
    teaching.misconception = english ? 'Sending a key equal to the separator to the left child.' : '把等于分隔键的目标键错送到左侧。';
    teaching.evidence = english ? 'Find the target key in the selected leaf page.' : '指出目标键所在区间，并在选中的叶页找到目标键。';
    teaching.transfer = english ? 'Use the rule on a new key and a different set of separators.' : '换一组分隔键和目标键，独立选对叶页。';
  }
  return {
    teaching,
    gameplay: {
      title: spec.title,
      ...spec.coreLoop,
      instruction: spec.mechanic.instruction,
      learningObjectives: spec.learningObjectives,
      nodeOrder: spec.mechanic.correctOrder || [],
      assessmentId: spec.assessment.id,
    },
    interface: presentation.design,
    assets: presentation.usedAssets,
    stages: [
      { role: 'teaching', ...teachingStage },
      { role: 'gameplay', status: 'completed', model: result.model },
      presentation.stage,
      { role: 'validation', status: 'completed' },
    ],
    warnings: [
      ...(Array.isArray(world.assetWarnings) ? world.assetWarnings.filter((warning) => typeof warning === 'string').slice(0, 4) : []),
      ...presentation.warnings,
    ],
  };
}
