/**
 * shell-binder.mjs — 10 步流程第 4/7 步的固定世界绑定器。
 *
 * 只读 world-shell.json，按学科选择已有 NPC 锚点 / 设施 / 交互点；
 * 不生成坐标、不改几何、不新增实体。输出 shell-course-binding/1.0。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SHELL_PATH = path.join(ROOT, 'godot-client', 'data', 'world-shell-v2', 'world-shell.json');
export const SHELL_BUNDLE_PATH = path.join(ROOT, 'godot-client', 'data', 'bundle.world.shell.hewang.json');

export const SUBJECT_ANCHORS = {
  physics: 'npc.anchor.physics.mentor',
  chemistry: 'npc.anchor.chemistry.mentor',
  biology: 'npc.anchor.biology.mentor',
  'natural-science': 'npc.anchor.science.mentor',
  'interdisciplinary': 'npc.anchor.science.mentor',
  engineering: 'npc.anchor.engineering.mentor',
  technology: 'npc.anchor.engineering.mentor',
  'computer-science': 'npc.anchor.engineering.mentor',
  history: 'npc.anchor.history.curator',
  language: 'npc.anchor.history.curator',
  literature: 'npc.anchor.history.curator',
  geography: 'npc.anchor.snow.meteorologist',
  environment: 'npc.anchor.hydrology.researcher',
  astronomy: 'npc.anchor.snow.astronomer',
  geology: 'npc.anchor.volcano.geologist',
  mathematics: 'npc.anchor.physics.mentor',
  math: 'npc.anchor.physics.mentor',
  finance: 'npc.anchor.central.shopkeeper',
  art: 'npc.anchor.maker.mentor',
  general: 'npc.anchor.central.guide',
  'medicine-health': 'npc.anchor.biology.mentor',
};

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

export function loadShell() {
  return readJson(SHELL_PATH);
}

/** 固定世界的完整 WorldSpec（bundle 里带 runtime / shell / courseBinding 扩展）。 */
export function loadShellWorldSpec() {
  const bundle = readJson(SHELL_BUNDLE_PATH);
  return bundle.worldSpec;
}

export function resolveShellBinding(shell, subjectArea) {
  const anchorId = SUBJECT_ANCHORS[String(subjectArea || '').trim()] || 'npc.anchor.science.mentor';
  const anchor = (shell.npcAnchors || []).find((item) => item.anchorId === anchorId)
    || (shell.npcAnchors || []).find((item) => item.anchorId === 'npc.anchor.science.mentor')
    || (shell.npcAnchors || [])[0];
  if (!anchor) throw new Error('固定世界没有可用 NPC 锚点');

  let facility = (shell.facilities || []).find((item) => item.facilityId === anchor.linkedFacilityId);
  if (!facility || !facility.interaction?.interactableId) {
    facility = (shell.facilities || []).find((item) => item.facilityId === 'facility.08.comprehensive-lab')
      || (shell.facilities || []).find((item) => item.facilityId === 'facility.03.npc-hub')
      || (shell.facilities || []).find((item) => item.interaction?.interactableId);
  }
  if (!facility?.interaction?.interactableId) throw new Error('固定世界没有可用实践设施');

  return {
    anchor,
    facility,
    interactableId: facility.interaction.interactableId,
    stationName: facility.name,
    contentSlot: facility.contentSlot || null,
  };
}

/** 生成 validate-shell-binding.mjs 能直接读取的绑定文件。 */
export function buildShellCourseBinding({ lesson, binding, shell }) {
  return {
    schemaVersion: 'shell-course-binding/1.0',
    contract: 'shell-course-binding/1.0',
    shellId: shell.shellId,
    worldId: shell.worldId,
    courseId: lesson.title,
    lessonId: lesson.lessonId,
    lessonFile: `res://data/lessons/${lesson.lessonId}.json`,
    npcBindings: [
      {
        anchorId: lesson.npcId,
        lessonId: lesson.lessonId,
        role: 'lead-teacher',
      },
    ],
    stationBindings: [
      {
        facilityId: binding.facility.facilityId,
        interactableId: binding.interactableId,
        lessonActivityId: lesson.stationBinding?.lessonActivityId || null,
        stationName: binding.stationName,
      },
    ],
    unlocks: [],
    rule: '课程层只绑定已有 anchorId / facilityId / interactableId，不写坐标、不改几何。',
    generatedAt: new Date().toISOString(),
  };
}

/** 不依赖课程文件落盘的本地绑定校验（外部校验器仍可复查）。 */
export function validateShellBinding({ lesson, binding, shell }) {
  const issues = [];
  const anchors = new Set((shell.npcAnchors || []).map((item) => item.anchorId));
  const facilities = new Map((shell.facilities || []).map((item) => [item.facilityId, item]));
  const interactables = new Set((shell.facilities || []).map((item) => item.interaction?.interactableId));

  if (!anchors.has(lesson.npcId)) issues.push(`lesson.npcId 不是固定锚点：${lesson.npcId}`);
  if (!facilities.has(binding.facility.facilityId)) issues.push(`未知 facilityId：${binding.facility.facilityId}`);
  if (!interactables.has(binding.interactableId)) issues.push(`未知 interactableId：${binding.interactableId}`);
  if (binding.facility.interaction?.interactableId !== binding.interactableId) {
    issues.push(`interactableId 不属于该设施：${binding.facility.facilityId}`);
  }
  if (lesson.stationBinding?.interactableId !== binding.interactableId) {
    issues.push('lesson.stationBinding.interactableId 与绑定器不一致');
  }
  const frozen = shell.frozenGeometry;
  if (frozen && typeof frozen === 'object' && Array.isArray(frozen.fixedFields)
    && !frozen.fixedFields.includes('facilities[].position')) {
    issues.push('shell.frozenGeometry 缺少 facilities[].position 冻结声明');
  }
  return { ok: issues.length === 0, issues };
}
