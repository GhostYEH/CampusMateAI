import assert from 'node:assert/strict';
import test from 'node:test';

import { ADAPTIVE_LESSON_GUIDE, reviewAdaptiveLesson } from '../src/generation/adaptive-lesson.ts';
import { materializeGeneratedStage, reviewGeneratedStage } from '../src/generation/generator.ts';
import { knowledgeGameHtml, materializeAuthoredGame, readAuthoredGameConfig, readKnowledgeGameConfig } from '../src/generation/knowledge-game.ts';
import { prepareStage } from '../src/dsl/validate.ts';

const concept = { type: 'slide', slide: { title: '极限的概念', sections: [{ heading: '概念解释', bullets: ['极限描述自变量接近某点时函数值趋向的数值。'] }] } };
const example = { type: 'slide', slide: { title: '极限的例子', sections: [{ heading: '具体例子', bullets: ['当 x 接近 2 时，函数 x + 1 的值接近 3。'] }] } };
const quiz = { type: 'quiz', questions: [
  { type: 'single', question: 'x 接近 2 时，x + 1 接近多少？', options: [{ label: '2', value: 'A' }, { label: '3', value: 'B' }, { label: '4', value: 'C' }], answer: ['B'], analysis: '代入 2 得 3。', points: 1 },
  { type: 'single', question: '极限描述的是什么？', options: [{ label: '函数值趋向', value: 'A' }, { label: '函数最大值', value: 'B' }, { label: '定义域大小', value: 'C' }], answer: ['A'], analysis: '极限描述趋近过程。', points: 1 },
] };
const gameConfig = {
  type: 'game',
  gameKind: 'knowledge-path',
  title: '极限闯关',
  goal: '按讲解顺序点亮 3 个知识点',
  steps: [
    { label: '概念', detail: '极限描述自变量接近某点时函数值趋向的数值。' },
    { label: '代入', detail: '把趋近的值代入表达式再观察结果。' },
    { label: '核对', detail: '用具体例子检查结论是否符合定义。' },
  ],
};
const game = { type: 'interactive', widgetType: 'game', widgetConfig: gameConfig };
const diagram = {
  type: 'interactive',
  widgetType: 'diagram',
  widgetConfig: {
    type: 'diagram',
    description: '观察极限的趋近过程。',
    nodes: [
      { label: '自变量', detail: 'x 从两侧接近 2。' },
      { label: '函数值', detail: 'x + 1 接近 3。' },
      { label: '结论', detail: '极限是 3。' },
    ],
    challenge: {
      question: 'x 接近 2 时 x + 1 的极限是多少？',
      options: ['2', '3', '4'],
      correctIndex: 1,
      hint: '观察函数值的变化。',
      explanation: 'x 从两侧接近 2 时，x + 1 接近 3。',
    },
  },
};
const doc = (contents) => ({ stage: { name: '极限' }, scenes: contents.map((content, i) => ({ title: `第 ${i + 1} 页`, type: content.type, content })) });
const scene = (content, index) => ({ title: `第 ${index + 1} 页`, type: content.type, content });

test('a model-authored game config is validated and rendered as a closed runtime', () => {
  const config = readKnowledgeGameConfig(gameConfig);
  assert.ok(config);
  const html = knowledgeGameHtml(config);
  assert.match(html, /极限闯关/);
  assert.match(html, /再玩一次/);
  assert.match(html, /双缝|概念|代入|核对/);
  assert.doesNotMatch(html, /challenge/);
  assert.doesNotMatch(html, /<script[^>]+src=/i);
});

test('a game score reflects ordered recall and mistakes, not reading time', () => {
  const html = knowledgeGameHtml(readKnowledgeGameConfig(gameConfig));
  assert.match(html, /score=\(\)=>Math\.max\(0,S\.n\*100-S\.miss\*25\)/);
  assert.doesNotMatch(html, /Math\.floor\(\(Date\.now\(\)-S\.t0\)\/1000\)/);
});

test('invalid game payloads are dropped instead of rendered', () => {
  assert.equal(readKnowledgeGameConfig({ ...gameConfig, steps: [{ label: '只有一个', detail: '不够。' }] }), null);
  assert.equal(readKnowledgeGameConfig({ ...gameConfig, steps: [{ label: '重复', detail: '一' }, { label: '重复', detail: '二' }] }), null);
  assert.equal(readKnowledgeGameConfig({ ...gameConfig, title: '' }), null);
  assert.equal(readKnowledgeGameConfig(null), null);
});

test('slide generation materializes an AI game scene between teaching and quiz', () => {
  const prepared = prepareStage(materializeGeneratedStage(doc([concept, example, game, quiz]), { mode: 'slide', prompt: '讲解并练习极限' })).document;
  const materialized = prepared.scenes.find((entry) => entry.type === 'interactive');
  assert.equal(materialized.content.widgetType, 'game');
  assert.match(materialized.content.html, /再玩一次/);
  assert.match(materialized.content.html, /极限闯关/);
  assert.deepEqual(reviewGeneratedStage(doc([concept, example, game, quiz]), 'slide', '讲解并练习极限'), []);
});

test('slide review rejects invalid or excessive games', () => {
  const broken = { ...game, widgetConfig: { ...gameConfig, steps: [{ label: '只有一个', detail: '不够。' }] } };
  const issues = reviewGeneratedStage(doc([concept, example, broken, quiz]), 'slide', '讲解并练习极限');
  assert.ok(issues.some((issue) => issue.includes('小游戏')));
  const three = reviewGeneratedStage(doc([concept, example, game, game, game, quiz]), 'slide', '讲解并练习极限');
  assert.ok(three.some((issue) => issue.includes('最多安排 2 个小游戏')));
});

test('adaptive review allows a game as an optional 0–2 step but excludes it from experiment requirements', () => {
  const scenes = [scene(concept, 0), scene(example, 1), scene(diagram, 2), scene(game, 3), scene(quiz, 4)];
  const issues = reviewAdaptiveLesson(scenes);
  assert.deepEqual(issues.filter((issue) => issue.includes('小游戏')), []);
  assert.ok(!issues.some((issue) => issue.includes('动手场景')), issues.join('；'));
  assert.match(ADAPTIVE_LESSON_GUIDE, /0–2 个/);
  assert.match(ADAPTIVE_LESSON_GUIDE, /不是必选/);
});

test('adaptive review rejects more than two games and a game before any lecture', () => {
  const many = [scene(concept, 0), scene(example, 1), scene(diagram, 2), scene(game, 3), scene(game, 4), scene(game, 5), scene(quiz, 6)];
  assert.ok(reviewAdaptiveLesson(many).some((issue) => issue.includes('最多安排 2 个小游戏')));
  const early = [scene(game, 0), scene(concept, 1), scene(example, 2), scene(diagram, 3), scene(quiz, 4)];
  assert.ok(reviewAdaptiveLesson(early).some((issue) => issue.includes('必须放在讲解之后')));
});

const authoredHtml = '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">'
  + '<style>body{background:#153b34;color:#f2f1e8}</style></head><body>'
  + '<button id="go">开始挑战</button>'
  + '<script>document.getElementById("go").onclick=function(){document.body.textContent="通关";};</script>'
  + '</body></html>';
const authoredConfig = { type: 'game', gameKind: 'authored-html', title: '极限挑战', goal: '调整参数逼近目标读数', html: authoredHtml };

test('an authored game page is accepted when it stays inside the sandbox', () => {
  const config = readAuthoredGameConfig(authoredConfig);
  assert.ok(config);
  assert.equal(config.html, authoredHtml);
  const content = materializeAuthoredGame({
    type: 'interactive',
    widgetType: 'game',
    widgetConfig: authoredConfig,
  });
  assert.ok(content);
  assert.equal(content.html, authoredHtml);
  assert.equal(content.widgetConfig.gameKind, 'authored-html');
});

test('authored games reaching outside the sandbox are rejected instead of repaired', () => {
  const base = { type: 'game', gameKind: 'authored-html', title: '标题', goal: '目标' };
  assert.equal(readAuthoredGameConfig({ ...base, html: '<html><script src="https://cdn.example.com/a.js"></script></html>' }), null);
  assert.equal(readAuthoredGameConfig({ ...base, html: '<html><link rel="stylesheet" href="https://cdn.example.com/a.css"></html>' }), null);
  assert.equal(readAuthoredGameConfig({ ...base, html: '<html><iframe src="about:blank"></iframe></html>' }), null);
  assert.equal(readAuthoredGameConfig({ ...base, html: '<html><script>window.parent.document.title="x"</script></html>' }), null);
  assert.equal(readAuthoredGameConfig({ ...base, html: '<div>只有片段</div>' }), null);
  assert.equal(readAuthoredGameConfig({ ...base, html: `<html>${'x'.repeat(200001)}</html>` }), null);
  assert.equal(readAuthoredGameConfig({ ...base, title: '', html: authoredHtml }), null);
  assert.equal(readAuthoredGameConfig({ ...base, goal: '', html: authoredHtml }), null);
});

test('review accepts an authored game in place of the fixed-runtime steps', () => {
  const authored = { type: 'interactive', widgetType: 'game', widgetConfig: authoredConfig };
  const issues = reviewAdaptiveLesson([scene(concept, 0), scene(example, 1), scene(diagram, 2), scene(authored, 3), scene(quiz, 4)]);
  assert.deepEqual(issues.filter((issue) => issue.includes('小游戏')), []);
});
