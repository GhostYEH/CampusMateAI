// 校验课程层是否只绑定固定世界已有锚点/设施，不篡改几何。
// 用法：node integration/tools/validate-shell-binding.mjs [binding.json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const SHELL_PATH = path.join(ROOT, 'godot-client', 'data', 'world-shell-v2', 'world-shell.json');
const DEFAULT_BINDING = path.join(ROOT, 'integration', 'world-shell-v2', 'course-binding.example.json');
const bindingPath = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_BINDING;

const shell = JSON.parse(fs.readFileSync(SHELL_PATH, 'utf8'));
const binding = JSON.parse(fs.readFileSync(bindingPath, 'utf8'));
const errors = [];

const anchors = new Set(shell.npcAnchors.map((a) => a.anchorId));
const facilities = new Map(shell.facilities.map((f) => [f.facilityId, f]));
const interactables = new Set(shell.facilities.map((f) => f.interaction.interactableId));
const contentSlots = new Set([
  ...shell.facilities.map((f) => f.contentSlot),
  ...shell.npcAnchors.map((a) => a.contentSlot),
]);

if (binding.shellId !== shell.shellId) errors.push(`shellId 不匹配: ${binding.shellId}`);
if (binding.worldId !== shell.worldId) errors.push(`worldId 不匹配: ${binding.worldId}`);

let lesson = null;
if (binding.lessonFile) {
  const rel = binding.lessonFile.replace(/^res:\/\//, '');
  const lessonPath = path.join(ROOT, 'godot-client', rel);
  if (!fs.existsSync(lessonPath)) errors.push(`课程文件不存在: ${binding.lessonFile}`);
  else {
    lesson = JSON.parse(fs.readFileSync(lessonPath, 'utf8'));
    if (lesson.worldId !== shell.worldId) errors.push(`lesson.worldId 不匹配: ${lesson.worldId}`);
    if (lesson.npcId && !anchors.has(lesson.npcId)) errors.push(`lesson.npcId 不是固定锚点: ${lesson.npcId}`);
    const stationId = lesson.stationBinding?.interactableId;
    if (stationId && !interactables.has(stationId)) errors.push(`stationBinding 指向未知设施: ${stationId}`);
  }
}

for (const npc of binding.npcBindings || []) {
  if (!anchors.has(npc.anchorId)) errors.push(`npcBinding 未知 anchorId: ${npc.anchorId}`);
  if (npc.lessonId && lesson && npc.lessonId !== lesson.lessonId) errors.push(`npcBinding lessonId 不一致: ${npc.lessonId}`);
}
for (const station of binding.stationBindings || []) {
  if (!facilities.has(station.facilityId)) errors.push(`stationBinding 未知 facilityId: ${station.facilityId}`);
  if (!interactables.has(station.interactableId)) errors.push(`stationBinding 未知 interactableId: ${station.interactableId}`);
  const facility = facilities.get(station.facilityId);
  if (facility && facility.interaction.interactableId !== station.interactableId) {
    errors.push(`interactableId 不属于该设施: ${station.facilityId} -> ${station.interactableId}`);
  }
}
for (const unlock of binding.unlocks || []) {
  if (unlock.targetId && !facilities.has(unlock.targetId) && !anchors.has(unlock.targetId) && !contentSlots.has(unlock.targetId)) {
    errors.push(`unlock 目标未知: ${unlock.targetId}`);
  }
}

if (errors.length) {
  console.error('BINDING INVALID');
  errors.forEach((e) => console.error(' - ' + e));
  process.exit(1);
}
console.log(`BINDING OK ${bindingPath}`);
console.log(`  course=${binding.courseId} lesson=${binding.lessonId} anchors=${(binding.npcBindings || []).length} stations=${(binding.stationBindings || []).length}`);
