import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { runPipeline } from '../course/course-parser.mjs';
import { prepareTopic } from '../course/topic-material.mjs';
import { generate } from '../lib/pipeline.mjs';

function testDirectory(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learning-pendulum-'));
  t.after(() => fs.rmSync(dir, { force: true, recursive: true }));
  return dir;
}

test('只输入单摆主题，生成带课堂和实验设备的完整世界包', t => {
  const out = testDirectory(t);
  const input = path.join(out, 'topic.txt');
  fs.writeFileSync(input, '摆长如何影响单摆周期', 'utf8');
  const result = generate(input, { out, mode: 'deterministic', topicOnly: true });
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.deepEqual(result.teaching.experiments, ['单摆对照台']);
  const { worldSpec, assetManifest } = JSON.parse(fs.readFileSync(result.bundlePath, 'utf8'));
  const lesson = worldSpec.extensions.teaching.lessons.find(item => item.lessonId === 'lesson.generated');
  const station = worldSpec.interactables.find(item => item.interactableId === lesson.stationBinding.interactableId);
  const activity = worldSpec.activities.find(item => item.activityId === station.activityId);
  const practice = worldSpec.buildings.find(building => building.interiorId === station.location.scene);
  assert.equal(practice.assetRefs[0], 'arch.laboratory-01');
  assert.equal(result.mapDesign.roadKit, 'campus');
  assert.equal(worldSpec.portals.some(portal => portal.to.scene === practice.interiorId), true);
  const manifestIds = new Set(assetManifest.assets.map(asset => asset.id));
  assert(worldSpec.extensions.layoutRoadTiles.length > 0);
  assert(worldSpec.extensions.layoutRoadTiles.every(tile => manifestIds.has(tile.assetId)));
  assert.deepEqual(worldSpec.quests.map(quest => quest.questId), [lesson.questId]);
  assert.equal(activity.interaction.validator, 'experiment.comparison');
  assert.equal(activity.interaction.params.model, 'pendulum-period');
  assert.deepEqual(activity.interaction.params.values, [0.25, 0.5, 1]);
  assert.equal(lesson.steps.some(item => item.kind === 'worked_example'), true);
});

test('上传短讲义时采用资料课时和章节标题', async t => {
  const out = testDirectory(t);
  const input = path.join(out, 'course.md');
  fs.writeFileSync(input, `# 单摆周期
学科：物理
课时：20 分钟

## 第一章 计时方法
### 知识点
- 单摆周期是摆球完成一次完整往返的时间，可以用秒表示。

## 第二章 测量摆长
### 知识点
- 摆长是悬点到摆球球心的距离，应把摆球半径计入长度。

## 第三章 保持条件
### 知识点
- 改变摆长时保持小摆角和摆球质量相同，比较每组得到的周期。
`, 'utf8');
  const { built, spec, parseReport } = await runPipeline({ input, out });
  assert.equal(built.design.basicInformation.estimatedDuration, 20);
  assert.equal(new Set(spec.topics.map(item => item.title)).size, 3);
  assert.equal(parseReport.usableForWorldGeneration, true, JSON.stringify(parseReport.validation));
});

test('模型返回分段编号的 Markdown 时仍能生成实际课程材料', async t => {
  const content = `1. **周期定义**
记录小球完成一次完整往返的时间作为周期。

2. **摆长测量**
用直尺测量从固定悬点到小球中心的距离。

3. **控制变量**
在相同初始摆角和相同摆球质量下比较不同摆长。`;
  t.mock.method(globalThis, 'fetch', async () => Response.json({
    model: 'test-model',
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 23, completion_tokens: 37 },
  }));
  const result = await prepareTopic('摆长如何影响单摆周期', { useLlm: true, duration: 20 });
  assert.equal(result.llm.status, 'done');
  assert.deepEqual(result.llm.usage, { inputTokens: 23, outputTokens: 37 });
  assert.match(result.text, /### 1\.3 控制变量/);
});

test('同一生成入口按课程内容编译案例分类和现场布置', t => {
  const out = testDirectory(t);
  const input = path.join(out, 'evidence.md');
  fs.writeFileSync(input, `# 历史材料如何区分出处
学科：历史
课时：20 分钟

## 第一章 阅读史料
### 1.1 同时代日记
- 当事人在事件发生期间写下的日记能提供亲历视角，但也会受作者所处位置影响。

### 1.2 回忆录
- 回忆录是在事后回顾个人经历的材料，记忆偏差和写作目的都可能影响细节。

### 1.3 交叉核对
- 用不同来源的材料互相核对，同一细节如果独立出现，证据通常更可靠。
`, 'utf8');
  const result = generate(input, { out, mode: 'deterministic' });
  assert.equal(result.ok, true, JSON.stringify(result.error));
  assert.equal(result.teaching.mainLesson.practice, 'classification');
  assert.equal(result.teaching.source, 'material');
  const { worldSpec } = JSON.parse(fs.readFileSync(result.bundlePath, 'utf8'));
  const [lesson] = worldSpec.extensions.teaching.lessons;
  const activity = lesson.activities.find(item => item.interaction.validator === 'sort');
  assert(activity.interaction.params.cards.some(card => card.label.includes('日记')));
  assert.equal(worldSpec.quests[0].activityIds[0], activity.activityId);
  const station = worldSpec.interactables.find(item => item.interactableId === lesson.stationBinding.interactableId);
  const practice = worldSpec.buildings.find(building => building.interiorId === station.location.scene);
  assert.equal(practice.assetRefs[0], 'arch.library-01');
  assert.equal(result.mapDesign.roadKit, 'garden');
  assert.equal(result.mapDesign.paths, 2);
  assert(worldSpec.extensions.layoutRoadTiles.every(tile => tile.assetId.startsWith('nat.path-')));
});
