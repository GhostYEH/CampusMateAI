import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { readCourseInput, parseCourse, buildDesignFromCourseSpec, runPipeline } from '../course-parser.mjs';
import { validateCourseSpec } from '../schema-validator.mjs';
import { checkShape } from '../../../../world-design-app/lib/planning.js';
import { LEARNING_PLAN_V2_SCHEMA } from '../../../../world-design-app/lib/schemas.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FIXTURES = path.join(HERE, '..', 'fixtures');
const SCHEMA = JSON.parse(fs.readFileSync(path.join(HERE, '..', '..', 'schemas', 'course-spec.schema.json'), 'utf8'));

async function parseFixture(name) {
  const read = readCourseInput(path.join(FIXTURES, name));
  const spec = await parseCourse({ ...read }, {});
  return { read, spec };
}

test('md 多章节解析：有机化学资料识别出章节、知识点与目标，且出处可回指原文', async () => {
  const { spec, read } = await parseFixture('organic-chemistry.md');
  assert.ok(spec.chapters.length >= 3, `章节数=${spec.chapters.length}`);
  assert.ok(spec.topics.length >= 10, `知识点数=${spec.topics.length}`);
  assert.ok(spec.learningObjectives.length >= 1, '应识别到学习目标');

  for (const topic of spec.topics) {
    assert.ok(topic.sourceReferences.length >= 1, `知识点 ${topic.title} 缺少来源引用`);
    for (const ref of topic.sourceReferences) {
      assert.ok(ref.documentId && ref.locator && ref.quote, '来源引用字段不完整');
      const source = read.documents.find((doc) => doc.documentId === ref.documentId);
      assert.ok(source.text.includes(ref.quote), `引用不是原文子串：${ref.quote}`);
    }
  }
});

test('默认 courseId 由文件名 slug 稳定推导，不退化内容哈希', async () => {
  const expectations = [
    ['organic-chemistry.md', 'course.organic-chemistry'],
    ['physics-mechanics.md', 'course.physics-mechanics'],
    ['linear-algebra.md', 'course.linear-algebra'],
  ];
  for (const [file, expected] of expectations) {
    const { spec } = await parseFixture(file);
    assert.equal(spec.courseId, expected, `${file} courseId 推导错误`);
  }
});

test('学习目标按章归属：每章至少 1 个目标，章节目标之和等于课程级目标数', async () => {
  const { spec } = await parseFixture('organic-chemistry.md');
  for (const chapter of spec.chapters) {
    assert.ok(chapter.learningObjectives.length >= 1, `「${chapter.title}」没有归属到本章的学习目标`);
  }
  const chapterSum = spec.chapters.reduce((acc, chapter) => acc + chapter.learningObjectives.length, 0);
  assert.equal(chapterSum, spec.learningObjectives.length, '章节目标之和必须等于课程级目标数');
  assert.ok(spec.learningObjectives.length >= 6, `目标数过少：${spec.learningObjectives.length}`);
  for (const objective of spec.learningObjectives) {
    assert.ok(!/^(了解|理解|掌握|熟悉|知道|认识)/.test(objective.statement.trim()), `目标以模糊动词开头：${objective.statement}`);
  }
});

test('知识点 kind 收敛到规范枚举：organic 至少 3 种且无空值/无 definition；physics/linear 无空 kind', async () => {
  const organic = await parseFixture('organic-chemistry.md');
  const organicKinds = organic.spec.topics.map((topic) => topic.kind);
  for (const kind of organicKinds) {
    assert.ok(kind, '知识点 kind 不能为空');
    assert.notEqual(kind, 'definition', 'kind 不得为旧值 definition');
  }
  assert.ok(new Set(organicKinds).size >= 3, `organic kind 种类=${new Set(organicKinds).size}`);
  for (const file of ['physics-mechanics.md', 'linear-algebra.md']) {
    const { spec } = await parseFixture(file);
    for (const topic of spec.topics) {
      assert.ok(topic.kind, `${file} 知识点「${topic.title}」kind 为空`);
      assert.notEqual(topic.kind, 'definition', `${file} 知识点「${topic.title}」kind 为旧值 definition`);
    }
  }
});

test('无资料支撑的字段进入 missingInformation，不凭空补全', async () => {
  const minimal = {
    documents: [{
      documentId: 'doc.1',
      path: 'virtual.txt',
      format: 'txt',
      text: '# 课程标题\n',
      chars: 8,
      extraction: 'native',
      qualityWarning: null,
    }],
    sourceText: '# 课程标题\n',
    warnings: [],
    inputMode: 'file',
  };
  const spec = await parseCourse(minimal, {});
  const fields = spec.missingInformation.map((item) => item.field);
  assert.ok(fields.includes('prerequisites'), '缺少先修知识应记入 missingInformation');
  assert.ok(fields.some((field) => field.includes('learningObjectives')), '缺少目标应记入 missingInformation');
  assert.ok(fields.includes('assessmentRequirements'), '缺少考核要求应记入 missingInformation');
  assert.equal(spec.topics.length, 0);
});

test('真实 PDF / DOCX / PPTX 样本均可抽取文本，且抽取方式与警告如实记录', async () => {
  for (const [name, extraction] of [['sample.pdf', ['pdftotext', 'pypdf']], ['sample.docx', ['python-docx']], ['sample.pptx', ['pptx-xml-basic']]]) {
    const read = readCourseInput(path.join(FIXTURES, name));
    assert.equal(read.documents.length, 1);
    const document = read.documents[0];
    assert.ok(document.chars > 0, `${name} 抽取文本为空`);
    assert.ok(extraction.includes(document.extraction), `${name} 抽取方式=${document.extraction}`);
    if (name === 'sample.pptx') {
      assert.match(document.qualityWarning || '', /zipfile\+XML/);
    }
  }
});

test('CourseSpec 通过 course-spec.schema.json 校验', async () => {
  const { spec } = await parseFixture('organic-chemistry.md');
  const result = validateCourseSpec(spec, SCHEMA);
  assert.deepEqual(result.errors, [], `Schema 错误：${result.errors.join('；')}`);
  assert.ok(result.ok);
});

test('投影生成的 Plan V2 通过 LEARNING_PLAN_V2_SCHEMA 结构校验', async () => {
  const { spec, read } = await parseFixture('organic-chemistry.md');
  const built = buildDesignFromCourseSpec(spec, { sourceText: read.sourceText });
  assert.ok(built.validation.schemaOk, `Plan Schema 错误：${built.validation.schemaErrors.join('；')}`);
  assert.doesNotThrow(() => checkShape(built.plan, LEARNING_PLAN_V2_SCHEMA, 'learningPlanV2'));
  assert.equal(built.plan.planVersion, 2);
  assert.ok(built.design.designVersion === '1.0');
});

test('不支持的文件类型与不存在路径必须抛错，不返回空文档', () => {
  assert.throws(() => readCourseInput(path.join(FIXTURES, 'no-such-file.md')));
  const binary = path.join(os.tmpdir(), `loop-binary-${Date.now()}.bin`);
  fs.writeFileSync(binary, 'xyz');
  assert.throws(() => readCourseInput(binary));
  fs.rmSync(binary);
});

test('CLI 流水线落盘五份产物，文件名与契约一致', async () => {
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'loop-pipeline-'));
  const result = await runPipeline({
    input: path.join(FIXTURES, 'physics-mechanics.md'),
    out: outDir,
  });
  const expected = ['course-spec.json', 'course-input-report.json', 'learning-plan.json', 'learning-design.json', 'parse-report.json'];
  for (const name of expected) {
    assert.ok(fs.existsSync(path.join(outDir, name)), `缺少产物 ${name}`);
  }
  assert.ok(result.parseReport.validation.courseSpecOk);
});
