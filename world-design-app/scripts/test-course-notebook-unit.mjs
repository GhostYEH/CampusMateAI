import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chatJSON } from '../lib/llm.js';
import { snapshotJob } from '../lib/ai-course/jobs.js';
import { voyagePollInterval } from '../public/course-jobs.js';
import { excerpt, notebookStage } from '../public/course-notes.js';
import { atlasTheme } from '../public/course-atlas.js';
import { sketches } from '../public/atlas-art.js';
import { runPipeline } from '../../architecture/ai-learning-loop/course/course-parser.mjs';
import { prepareTopic } from '../../architecture/ai-learning-loop/course/topic-material.mjs';

const concepts = [
  { title: '水会蒸发', explanation: '水在常温下会变成水蒸气进入空气。' },
  { title: '风带走水汽', explanation: '风把湿布旁边含水汽较多的空气换掉，蒸发会更快。' },
  { title: '控制条件', explanation: '比较风的作用时，布的大小、温度和空气湿度要保持相同。' },
];
const topic = '为什么湿衣服在有风的地方干得更快？';

test('classroom illustrations follow the course, even when the draft is still changing', () => {
  for (const [title, theme] of [
    ['摆长如何影响单摆周期', 'pendulum'], ['欧姆定律', 'circuit'],
    ['二分查找的适用条件与区间更新', 'binary'], ['英语问路', 'directions'],
    [topic, 'breeze'], ['光合作用', 'plant'], ['光的折射', 'prism'],
    ['杠杆平衡', 'balance'], ['太阳系中行星的轨道', 'orbit'],
    ['自由落体', 'fall'], ['摩擦力', 'motion'], ['正弦函数的周期', 'wave'],
    ['一次函数', 'linear'], ['二次函数', 'quadratic'], ['算法', 'code'],
  ]) {
    assert.equal(atlasTheme(title, ['探究单摆的周期', '电阻与电流']), theme);
    assert.ok(sketches[theme]);
  }
  assert.equal(atlasTheme('第一次探索'), 'journal');
  assert.equal(atlasTheme('第一次探索', ['摆长与周期']), 'pendulum');
  assert.equal(atlasTheme('第一次探索', ['水会蒸发']), 'breeze');
  assert.equal(atlasTheme('算法', ['二分查找的中点']), 'binary');
  assert.equal(atlasTheme('实验', ['电流和电阻']), 'circuit');
  assert.equal(atlasTheme('数学', ['一次函数的斜率']), 'linear');
});

function stream(chunks, finish = true) {
  const event = data => 'data: ' + JSON.stringify(data) + '\r\n\r\n';
  let text = ': connected\r\n\r\n' + event({ choices: [{ delta: { reasoning_content: 'private trace' } }] });
  for (const content of chunks) text += event({ choices: [{ delta: { content } }] });
  if (finish) text += event({ choices: [{ finish_reason: 'stop' }] }) +
    event({ choices: [], usage: { prompt_tokens: 5, completion_tokens: 8 } }) + 'data: [DONE]\n\n';
  const bytes = new TextEncoder().encode(text);
  return new Response(new ReadableStream({
    start(controller) {
      // Split Chinese characters as well as SSE record boundaries.
      for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
      controller.close();
    },
  }), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
}

test('streaming outlines emit only completed, distinct concepts and retain token usage', async t => {
  const preview = [], requests = [];
  const first = { ...concepts[0], explanation: '这里有括号 } 和引号 "，水在常温下会变成水蒸气。' };
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    const request = JSON.parse(options.body);
    requests.push(request);
    if (!request.stream) return Response.json({ choices: [{ message: { content: '{"corrections":[]}' } }] });
    return stream(['{"subject":"小学科学","concepts":[', JSON.stringify(first).slice(0, -1), '}',
      ',' + JSON.stringify(first), ',' + JSON.stringify(concepts[1]), ']}']);
  });
  const result = await prepareTopic(topic, { useLlm: true, expedition: true, modelLed: true,
    preview: points => preview.push(points), call: async options => {
      if (options.agentId === 'outline' && requests.length) {
        return { data: { concepts: [concepts[2]] }, usage: { prompt_tokens: 1, completion_tokens: 1 } };
      }
      return chatJSON(options);
    } });
  assert.equal(preview[0].length, 1);
  assert.equal(preview[0][0][1], first.explanation);
  assert.deepEqual(preview.at(-1).map(([name]) => name), concepts.map(c => c.title));
  assert.equal(preview.some(items => new Set(items.map(r => r[0])).size !== items.length), false);
  assert.deepEqual(requests.map(r => r.stream), [true, false]);
  assert.doesNotMatch(JSON.stringify(preview), /private trace/);
  assert.deepEqual(result.llm.usage, { inputTokens: 6, outputTokens: 9 });
});

test('a rejected stream falls back to the same JSON request, a cut-off response never completes', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_, options) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 1) return new Response('stream_options is unsupported', { status: 400 });
    if (calls.length === 2) return Response.json({ choices: [{ message: { content: '{"ok":true}' } }] });
    return stream(['{"ok":true}'], false);
  });
  const request = { system: 'test', user: 'fixture', onContent() {} };
  assert.deepEqual((await chatJSON(request)).data, { ok: true });
  assert.equal(calls[1].stream, false);
  assert.equal('stream_options' in calls[1], false);
  assert.deepEqual(calls[0].messages, calls[1].messages);
  await assert.rejects(chatJSON(request), { code: 'truncated' });
});

test('a live job replaces draft notes on review and does not expose model messages, answers or uploads', async t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'course-notes-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const input = path.join(out, 'topic.txt');
  fs.writeFileSync(input, topic);
  const job = { status: 'running', outDir: out, kind: 'generate' };
  const pages = [];
  const read = () => snapshotJob(job).notebook;
  const opts = { topicOnly: true, expedition: true, useLlm: true, makePlayable: false,
    async call({ agentId, onContent }) {
      if (agentId === 'outline') {
        let reply = '{"subject":"科学","concepts":[';
        for (const [index, concept] of concepts.entries()) {
          reply += (index ? ',' : '') + JSON.stringify({ ...concept, answer: 'private answer' });
          onContent(reply);
          pages.push(read());
        }
        return { data: { subject: '科学', concepts } };
      }
      assert.equal(agentId, 'outline-review');
      assert.equal(read().draft, true);
      return { data: { corrections: [{ index: 0, field: 'name', before: '水会蒸发', after: '水的蒸发', reason: '更清楚的标题' }] } };
    } };
  await runPipeline({ input, out, courseName: topic }, opts);
  assert.deepEqual(pages.map(p => p.items.length), [1, 2, 3]);
  assert.equal(pages[0].items[0].title, '水会蒸发');
  assert.equal(read().draft, false);
  assert.equal(read().items[0].title, '水的蒸发');
  assert.doesNotMatch(JSON.stringify(read()), /answer|更清楚的标题|prompt|raw/);
  job.status = 'failed';
  assert.equal(read(), undefined);
  const upload = path.join(out, 'upload');
  await runPipeline({ input, out: upload }, { expedition: true });
  assert.equal(fs.existsSync(path.join(upload, 'notebook.json')), false);
});

test('offline lessons expose a short plan and use the final page even between two polls', async t => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'local-notes-'));
  t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  const input = path.join(out, 'topic.txt');
  fs.writeFileSync(input, '摆长如何影响单摆周期');
  const job = { status: 'running', outDir: out, kind: 'generate' };
  assert.equal(snapshotJob(job).notebook, undefined);
  await runPipeline({ input, out }, { expedition: true, topicOnly: true, makePlayable: true });
  job.status = 'done';
  const page = snapshotJob(job).notebook;
  assert.deepEqual(page.items.map(item => item.title), ['周期与测量', '摆长与周期', '控制变量']);
  assert.equal(page.items[0].summary, '周期是摆球完成一次往返的时间。');
  assert.equal(page.draft, false);
  assert.equal(page.activity, '单摆对照台');
  assert.ok(page.mentor && page.place);
  assert.ok(page.question && page.quiz);
  assert.equal(Object.hasOwn(page, 'answer'), false);
  assert.equal(excerpt('🌳'.repeat(35), 3), '🌳🌳🌳…');
});

test('mixed-language previews keep the directions and mathematical conditions intact', () => {
  const directions = '如果只听到 Turn at the bridge，可以追问 Left or right?';
  const formula = '在闭区间 [L,R] 内，取 L 加上 (R−L) 的一半并向下取整。';
  assert.equal(excerpt(directions + ' 先把缺失的方向补全。'), directions);
  assert.equal(excerpt(formula + '中点相等就命中。'), formula);
  assert.equal(excerpt(concepts[0].explanation), concepts[0].explanation);
});

test('only the short local build polls faster after AI authoring is complete', () => {
  const job = { mode: 'ai', notebook: { draft: true } };
  assert.equal(voyagePollInterval(job), 600);
  job.notebook.draft = false;
  job.stages = [{ name: 'course-parse', status: 'running' }];
  assert.equal(voyagePollInterval(job), 1200);
  job.stages[0].status = 'done';
  assert.equal(voyagePollInterval(job), 250);
  assert.equal(voyagePollInterval({ ...job, mode: 'deterministic' }), 350);
});

test('the notebook follows actual parallel work, revision, assembly and publication', () => {
  const running = id => ({ id, status: 'running' });
  assert.equal(notebookStage({ agents: [running('outline')] }).art, 'outline');
  assert.equal(notebookStage({ notebook: { draft: true, items: concepts.slice(0, 1) } }).step, 0);
  assert.equal(notebookStage({ agents: [running('outline-review')] }).art, 'check');
  const lesson = notebookStage({ agents: [running('teacher'), running('check')] });
  assert.match(lesson.title, /讲解/);
  assert.match(lesson.detail, /练习/);
  const notebook = { question: '水到哪里去了？', quiz: '怎样公平比较？' };
  const talk = notebookStage({ agents: [running('narrator')], notebook });
  assert.equal(talk.art, 'talk');
  assert.equal(talk.detail, notebook.question);
  assert.equal(notebookStage({ agents: [running('check')] }).art, 'quiz');
  assert.equal(notebookStage({ agents: [running('model-design')], notebook }).detail, notebook.quiz);
  assert.equal(notebookStage({ agents: [running('review-stations-1')] }).art, 'check');
  const drawing = running('illustrator');
  assert.match(notebookStage({ agents: [drawing] }).title, /绘制课堂插图/);
  const checking = notebookStage({ agents: [drawing, running('review-field')] });
  assert.match(checking.title, /试做课堂挑战/);
  assert.match(checking.detail, /绘制课堂插图/);
  const building = notebookStage({ stage: 'world-compose', notebook: { place: '科学实验岛' } });
  assert.equal(building.art, 'island');
  assert.equal(building.title, '世界建设中');
  assert.equal(building.detail, '正在规划探索路线 · 科学实验岛');
  assert.equal(notebookStage({ stage: 'quality-control' }).step, 2);
  const stages = [{ name: 'course-parse', status: 'done' }];
  assert.equal(notebookStage({ stage: null, stages, notebook }).step, 2);
  stages.push({ name: 'publish', status: 'done' });
  assert.equal(notebookStage({ stage: null, stages, notebook }).art, 'check');
  assert.notEqual(notebookStage({ status: 'done', result: { published: false } }).step, 3);
  assert.equal(notebookStage({ status: 'done', result: { published: true } }).art, 'ship');
});
