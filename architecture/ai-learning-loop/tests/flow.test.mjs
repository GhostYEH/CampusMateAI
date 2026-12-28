import test from 'node:test';
import assert from 'node:assert/strict';
import {
  STEP_ORDER,
  buildCoursePackage,
  validateCoursePackage,
  extractFormulas,
} from '../flow/course-package.mjs';
import { loadShell, resolveShellBinding } from '../flow/shell-binder.mjs';

const courseSpec = {
  courseId: 'course.fixture.mechanics',
  courseName: '测试力学',
  subjectArea: 'physics',
  chapters: [
    { chapterId: 'chap.1', title: '第一章 运动学', summary: '运动学描述位置随时间的变化。' },
    { chapterId: 'chap.2', title: '第二章 牛顿定律', summary: '力改变物体的运动状态。' },
  ],
  topics: [
    {
      knowledgePointId: 'kp.1',
      chapterId: 'chap.1',
      title: '位移',
      kind: 'concept',
      sourceReferences: [{ quote: '位移是指质点位置的变化量，由初位置指向末位置的有向线段表示。' }],
    },
    {
      knowledgePointId: 'kp.2',
      chapterId: 'chap.1',
      title: '速度',
      kind: 'concept',
      sourceReferences: [{ quote: '速度是指位移对时间的变化率。' }],
    },
    {
      knowledgePointId: 'kp.3',
      chapterId: 'chap.2',
      title: '加速度',
      kind: 'process',
      sourceReferences: [{ quote: '加速度是指速度对时间的变化率。' }],
    },
  ],
  learningObjectives: [
    { objectiveId: 'goal.1', description: '理解位移、速度、加速度的区别。' },
  ],
};

const learningDesign = {
  learningObjectives: [
    { objectiveId: 'goal.1', description: '理解位移、速度、加速度的区别。', knowledgePointIds: ['kp.1', 'kp.2', 'kp.3'] },
  ],
};

test('七段课包齐全且顺序固定', () => {
  const { lesson } = buildCoursePackage({
    courseSpec,
    learningDesign,
    worldMode: 'template',
    worldSpec: { worldId: 'world.fixture', npcs: [], interactables: [], activities: [] },
  });
  assert.deepEqual(lesson.steps.map((step) => step.kind), STEP_ORDER);
  const report = validateCoursePackage(lesson, { courseSpec, learningDesign });
  assert.equal(report.ok, true, report.issues.join('\n'));
  assert.equal(report.counts.steps, 7);
  assert.equal(report.counts.activities, 2);
});

test('缺原理段会被课包门禁拦截', () => {
  const { lesson } = buildCoursePackage({
    courseSpec,
    learningDesign,
    worldMode: 'template',
    worldSpec: { worldId: 'world.fixture', npcs: [], interactables: [], activities: [] },
  });
  lesson.steps = lesson.steps.filter((step) => step.kind !== 'explanation');
  const report = validateCoursePackage(lesson, { courseSpec, learningDesign });
  assert.equal(report.ok, false);
  assert.ok(report.issues.some((issue) => issue.includes('缺少步骤：explanation')));
});

test('公式从课程原文提取，不凭空生成', () => {
  const formulas = extractFormulas({
    topics: [
      { sourceReferences: [{ quote: '运动学公式：v = v0 + at，x = v0 t + 1/2 a t²。' }] },
    ],
  });
  assert.ok(formulas.length >= 1);
  assert.match(formulas[0].latex, /v = v0 \+ at/);
});

test('固定世界按学科选中已有锚点与设施', () => {
  const shell = loadShell();
  const binding = resolveShellBinding(shell, 'history');
  assert.equal(binding.anchor.anchorId, 'npc.anchor.history.curator');
  assert.equal(binding.facility.facilityId, 'facility.24.museum');
  assert.match(binding.interactableId, /^int\.facility\.24\.museum$/);
});
