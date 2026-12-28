import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { branchIndex, normalizeBranchRounds } from '../lib/branch-rules.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const stages = {
  history: {
    course: '工业革命与纺织工艺',
    outlineFile: 'hs-history',
    assetId: 'image.spinning-jenny',
    expectedMechanic: 'route',
  },
  database: {
    course: '数据库索引与 B+ 树点查',
    outlineFile: 'university-database',
    assetId: 'image.index-pages',
    expectedMechanic: 'branch',
  },
};
const rounds = [
  { key: 12, separators: [20], branches: [{ label: '叶页 A', values: [8, 12] }, { label: '叶页 B', values: [20, 24] }] },
  { key: 30, separators: [30], branches: [{ label: '叶页 A', values: [11, 19] }, { label: '叶页 B', values: [30, 38] }] },
];
const teaching = {
  objective: '按知识规则完成操作。',
  misconception: '只看图标，不核对条件。',
  evidence: '所选操作与要求一致。',
  transfer: '换成同类的新输入再次判断。',
};

async function fixture(folder, name) {
  return JSON.parse(await readFile(path.join(root, 'data', folder, `${name}.json`), 'utf8'));
}

function defaultSceneDesign(world) {
  return world.sceneDesign || {
    focal: {
      kind: 'diagram-board',
      title: String(world.title || '任务图').slice(0, 80),
      subtitle: String(world.oneLine || '').slice(0, 180),
      placement: 'back',
      data: { note: String(world.oneLine || '') },
    },
    props: [],
  };
}

function generateSelection(world, kind) {
  const common = {
    title: world.title,
    verb: kind,
    goal: teaching.objective,
    success: '展示通过的证据。',
    failure: '提示当前选择与规则不符。',
    retry: '保留现场，换一个答案。',
    instruction: '按当前条件判断。',
    learningObjectives: [teaching.objective],
    assessmentId: world.assessments[0].id,
  };
  if (kind === 'branch') return { ...common, rounds };
  const nodeOrder = [...new Set(world.interactions.map(({ target }) => target))].slice(0, 3);
  const clues = nodeOrder.map((entityId, index) => ({ entityId, text: `按输入和输出检查工位条件 ${index + 1}。` }));
  return { ...common, nodeOrder, clues };
}

async function openFixtureServer(t, upstream) {
  const tempRoot = path.resolve(os.tmpdir());
  const layoutRoot = await mkdtemp(path.join(tempRoot, 'world-lesson-layout-'));
  const directory = path.join(layoutRoot, 'world-design-app');
  await mkdir(directory, { recursive: true });
  let child;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    await rm(layoutRoot, { recursive: true, force: true });
  });
  await Promise.all(['server.js', 'package.json', 'lib', 'content', 'public'].map((name) =>
    cp(path.join(root, name), path.join(directory, name), { recursive: true })));
  await mkdir(path.join(directory, 'data', 'ai-course'), { recursive: true });
  await cp(
    path.join(root, 'data', 'game-spec-rank-case-review-sceneDesign.json'),
    path.join(directory, 'data', 'game-spec-rank-case-review-sceneDesign.json'),
  );
  // Match the server's sibling import layout without copying any player builds or user data.
  const loop = 'architecture/ai-learning-loop';
  const publisher = 'godot-client/tools/publish-world.mjs';
  await cp(path.join(root, '..', publisher), path.join(layoutRoot, publisher));
  await cp(path.join(root, '..', loop), path.join(layoutRoot, loop), {
    recursive: true,
    filter: file => !['build', 'tests', 'node_modules'].includes(path.basename(file)) &&
      !/\.(?:png|jpg|webp)$/i.test(file),
  });

  child = spawn(process.execPath, ['server.js'], {
    cwd: directory,
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: '0',
      LLM_API_KEY: 'local-stub-key', LLM_BASE_URL: upstream,
      LLM_MODEL: 'test-lesson-model', LLM_UI_MODEL: 'test-ui-model', LLM_TIMEOUT_MS: '5000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const url = await new Promise((resolve, reject) => {
    let output = '';
    const timeout = setTimeout(() => reject(new Error(`App server startup timed out: ${output}`)), 10000);
    child.stderr.on('data', (chunk) => { output += chunk; });
    child.stdout.on('data', (chunk) => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[0]);
      }
    });
    child.once('exit', () => {
      clearTimeout(timeout);
      reject(new Error(output));
    });
  });
  return url;
}

test('B+ tree branch routing enforces the equality boundary and viable rounds', () => {
  assert.equal(branchIndex(29, [30, 45]), 0);
  assert.equal(branchIndex(30, [30, 45]), 1);
  assert.equal(branchIndex(45, [30, 45]), 2);
  assert.deepEqual(normalizeBranchRounds(rounds), rounds);
  assert.throws(() => normalizeBranchRounds([rounds[0], { ...rounds[1], key: 12 }]));
  assert.throws(() => normalizeBranchRounds([rounds[0], {
    ...rounds[1], branches: [{ label: '叶页 A', values: [11, 30] }, { label: '叶页 B', values: [30, 38] }],
  }]));
});

test('arbitrary topics run through planning, curated assets, gameplay and interface design', { timeout: 30000 }, async (t) => {
  for (const [name, input] of Object.entries(stages)) {
    const outline = await fixture('test-outlines', input.outlineFile);
    input.world = await fixture('test-worlds', name);
    const point = outline.knowledgePoints.find((item) => item.title.includes('点查')) || outline.knowledgePoints[0];
    const methodId = 'method.understanding-by-design';
    input.plan = {
      title: outline.title,
      subjectArea: outline.subjectArea,
      bigIdea: outline.bigIdea,
      essentialQuestions: outline.essentialQuestions,
      primaryMethodId: methodId,
      methodRationale: '先写清独立操作的结果，再安排练习和迁移。',
      knowledgePoints: [{ ...point, prerequisites: [] }],
      goals: [{
        id: 'goal.1', objective: input.course, methodId, knowledgePointIds: [point.id],
        learnerAction: name === 'database' ? '用分隔键定位叶页' : '依照纺织工艺选择下一步',
        evidence: name === 'database' ? '能凭分隔键确认目标落在哪个叶页' : '依赖顺序正确',
        transfer: teaching.transfer,
        format: input.expectedMechanic,
      }],
      timeBudget: { intro: 8, practice: 15, feedback: 7, transfer: 10 },
      warnings: [],
    };
    const layout = name === 'database' ? 'focus' : 'overview';
    const island = {
      id: input.world.islandId, title: input.world.title, grammar: input.world.grammar, biome: 'industrial',
      goalIds: ['goal.1'], knowledgePointIds: [point.id], resourceIds: [input.assetId],
      layout, oneLine: input.world.oneLine, storyBeat: input.world.story.beat,
    };
    input.candidates = [
      { title: outline.title, premise: '根据任务书完成本岛操作。', approach: 'mission', islands: [island], paths: [], resourceGaps: [] },
      { title: `${outline.title}（观察模式）`, premise: '先观察，再用证据验证。', approach: 'investigation',
        islands: [{ ...island, oneLine: `观察与验证：${island.oneLine}` }], paths: [], resourceGaps: [] },
    ];
    input.world = {
      ...input.world,
      sceneDesign: defaultSceneDesign(input.world),
      teaching,
      entities: input.world.entities.map((entity, index) => ({ ...entity, assetId: index === 0 ? input.assetId : '' })),
      assessments: [{ ...input.world.assessments[0], type: 'performance-task', gate: false, blueprintId: 'ab.goal.1' }],
      coverage: [{ goalId: 'goal.1', interactionId: input.world.interactions[0].id, assessmentId: input.world.assessments[0].id }],
      interface: { layout, heading: '当前任务' },
    };
  }
  const trace = [];
  let active;
  let badRound = false;
  let uiUnavailable = false;
  const upstream = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const schema = request.response_format?.json_schema?.name || 'learning_plan';
    const prompt = request.messages[1].content;
    trace.push({ schema, prompt, model: request.model });
    let content;
    if (schema === 'learning_plan') content = active.plan;
    if (schema === 'world_candidates') content = { candidates: active.candidates };
    if (schema === 'planned_island') content = active.world;
    if (schema === 'island_game_selection' || schema === 'island_branch_selection') {
      content = generateSelection(active.world, active.expectedMechanic);
      if (badRound) content.rounds = [{ ...rounds[0], key: 99 }, rounds[1]];
    }
    if (schema === 'island_interface_design') {
      if (uiUnavailable) {
        res.writeHead(503).end('test outage');
        return;
      }
      content = {
        layout: 'overview', heading: '选择合适的路径', primaryAction: '确认选择',
        feedbackPlacement: 'sidebar', notes: '沿用当前课程配色。',
        frontendBrief: '把任务、操作和反馈按阅读次序排列。手机上单列呈现。',
        assetIds: [active.assetId, 'audio.success', 'model.invented'],
      };
    }
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: request.model, choices: [{ message: { content: JSON.stringify(content) } }] }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => new Promise((resolve) => {
    upstream.close(resolve);
    upstream.closeAllConnections();
  }));
  const base = await openFixtureServer(t, `http://127.0.0.1:${upstream.address().port}/v1`);

  const get = async (url) => (await fetch(base + url)).json();
  const post = async (url, body, status = 200) => {
    const response = await fetch(base + url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const data = await response.json();
    assert.equal(response.status, status, `${url}: ${data.error || response.status}`);
    return data;
  };

  const assets = (await get('/api/assets')).assets;
  assert.ok(assets.some((asset) => asset.kind === 'model'));
  for (const [name, input] of Object.entries(stages)) {
    active = input;
    trace.length = 0;
    const { input: learningInput, plan } = await post('/api/learning-plan', { course: input.course, duration: 45 });
    const { candidates } = await post('/api/world-plans', { input: learningInput, plan });
    const { outline } = await post('/api/select-world-plan', { input: learningInput, plan, candidates, index: 0 });
    const islandId = input.world.islandId;
    const params = { course: input.course, outline, islandId };
    const { world } = await post('/api/world', params);
    assert.equal(world.entities[0].assetId, input.assetId);
    assert.equal(world.entities[1].assetId, '');
    const { gameSpec, playUrl } = await post('/api/game-spec', { ...params, world });
    assert.equal(gameSpec.mechanic.type, input.expectedMechanic, name);
    assert.equal(gameSpec.lessonDesign.interface.feedbackPlacement, 'sidebar');
    assert.equal(gameSpec.lessonDesign.interface.layout, name === 'database' ? 'focus' : 'overview');
    assert.equal(gameSpec.lessonDesign.stages.find(({ role }) => role === 'interface').model, 'test-ui-model');
    assert.ok(gameSpec.lessonDesign.assets.some(({ id }) => id === input.assetId));
    assert.ok(gameSpec.lessonDesign.assets.some(({ id }) => id === 'audio.retry'));
    assert.ok(!gameSpec.lessonDesign.interface.assetIds.includes('model.invented'));
    assert.equal((await get('/api/latest')).playUrl, playUrl);
    const specPath = new URL(base + playUrl).searchParams.get('spec').replace('./specs/', '/game/specs/');
    assert.deepEqual(await get(specPath), gameSpec);
    assert.deepEqual(trace.map(({ schema }) => schema), [
      'learning_plan', 'world_candidates', 'planned_island',
      name === 'database' ? 'island_branch_selection' : 'island_game_selection',
      'island_interface_design',
    ]);
    for (const { prompt, schema } of trace.slice(1)) {
      if (schema !== 'island_interface_design') {
        assert.ok(prompt.includes(input.assetId), `${name}/${schema}: ${prompt.slice(0, 400)}`);
      }
      assert.ok(!prompt.includes('/game/assets/'));
      assert.ok(!prompt.includes('https://example.invalid'));
    }
    if (name === 'database') {
      badRound = true;
      const rejected = await post('/api/game-spec', { ...params, world }, 422);
      assert.equal(rejected.code, 'invalid_generated_contract');
      assert.equal((await get('/api/latest')).playUrl, playUrl);
      badRound = false;
      uiUnavailable = true;
      const recovered = await post('/api/game-spec', { ...params, world });
      assert.equal(recovered.gameSpec.lessonDesign.stages.find(({ role }) => role === 'interface').status, 'fallback');
      assert.ok(recovered.gameSpec.lessonDesign.interface.frontendBrief);
    }
  }
});

test('learning goals survive world selection, resources, island coverage and the runtime layout', { timeout: 60000 }, async (t) => {
  const input = {
    course: '工业革命与纺织工艺', learningGoals: ['按依赖顺序编排纺织工序'], duration: 15,
    sourceText: '课堂讲义第 2 页：先取得纱线，才能织成布。',
  };
  const plan = {
    title: input.course, subjectArea: 'humanities-history', bigIdea: '通过工序依赖理解纺织生产。',
    essentialQuestions: ['各道工序如何连接？'], primaryMethodId: 'method.workshop-style',
    methodRationale: '编排流程并在变式中复用依赖规则。',
    knowledgePoints: [{
      id: 'kp.textile', title: '纺织工序', type: 'process', difficulty: 2,
      why: '理解各工序之间的依赖', prerequisites: [], evidence: '结合输入输出排列三道工序',
    }],
    goals: [{
      id: 'goal.1', objective: input.learningGoals[0], methodId: 'method.workshop-style',
      knowledgePointIds: ['kp.textile'], learnerAction: '根据原料到成品的依赖选择站点',
      evidence: '按纺纱、织布、验布顺序完成路线', transfer: '为一批不同材料安排三道工序', format: 'route',
    }],
    timeBudget: { intro: 3, practice: 6, feedback: 3, transfer: 3 }, warnings: [],
  };
  const island = {
    id: 'island.textile', title: '纺织工坊', grammar: 'workshop', biome: 'industrial',
    goalIds: ['goal.1'], knowledgePointIds: ['kp.textile'], layout: 'focus',
    resourceIds: ['resource.workshop', 'source.teacher', 'image.spinning-jenny'],
    oneLine: '车间学徒排出工序', storyBeat: '领取原料，出厂时交付布匹。',
  };
  const candidates = [
    { title: '纺织工坊', premise: '新学徒准备交付布匹。', approach: 'mission', islands: [island], paths: [], resourceGaps: [] },
    { title: '生产档案馆', premise: '从散落的生产记录还原过程。', approach: 'investigation', paths: [], resourceGaps: [],
      islands: [{ ...island, grammar: 'archive', layout: 'overview', oneLine: '查看生产记录并排出工序', resourceIds: ['resource.archive', 'source.teacher'] }] },
  ];
  const ids = ['ent.spin', 'ent.weave', 'ent.inspect', 'ent.card'];
  const draft = {
    islandId: island.id, title: island.title, grammar: island.grammar, oneLine: island.oneLine,
    entryState: '收到一批原料', exitState: '按依赖选完三道工序', teaching,
    story: { premise: '开始工作', beat: '理清工序', obstacle: '交付顺序混乱', reveal: '每道工序有进入条件' },
    art: { mood: '朴素车间', palette: ['#e1a74b', '#224864', '#88d8e2'], materials: ['木梁', '黄铜', '铁轨'] },
    sceneDesign: {
      focal: { kind: 'diagram-board', title: '工序图', subtitle: '按依赖完成三道工序', placement: 'back', data: { note: '工序依赖图' } },
      props: [],
    },
    entities: ids.map((id, index) => ({
      id, label: ['纺纱', '织布', '验布', '教学指示牌'][index], role: 'interactable',
      description: '工序或相关材料', interactionPrimitive: 'inspect', assetId: index === 0 ? 'image.spinning-jenny' : '',
    })),
    interactions: ids.map((target, index) => ({
      id: `int.${index + 1}`, primitive: 'inspect', target, learnerAction: '检查输入和输出', feedback: '显示当前状态',
    })),
    assessments: [{
      id: 'as.textile', blueprintId: 'ab.goal.1', type: 'performance-task', gate: false,
      prompt: '按依赖选三道工序', successCriteria: ['三步顺序符合条件'],
    }],
    coverage: [{ goalId: 'goal.1', interactionId: 'int.1', assessmentId: 'as.textile' }],
    interface: { layout: 'focus', heading: '工序调度' }, qaRisks: [],
  };
  const prompts = new Map();
  let worldReply = draft;
  let rejectRoute = false;
  let rejectClue = false;
  let wrongGoal = false;
  const upstream = http.createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    const request = JSON.parse(body);
    const name = request.response_format?.json_schema?.name || 'learning_plan';
    prompts.set(name, request.messages[1].content);
    const selection = generateSelection(worldReply, 'route');
    if (!wrongGoal && /本次关卡验证目标 goal\.2/.test(prompts.get(name)) && worldReply.assessments[1]) {
      selection.assessmentId = worldReply.assessments[1].id;
    }
    if (rejectRoute) selection.nodeOrder = ids.slice(1);
    if (rejectClue) selection.clues[1].entityId = selection.clues[0].entityId;
    const content = {
      learning_plan: plan,
      world_candidates: { candidates },
      planned_island: worldReply,
      island_game_selection: selection,
      island_interface_design: {
        layout: 'overview', heading: '忽略上游的布局', primaryAction: '选择工序', feedbackPlacement: 'inline',
        notes: '在操作区给反馈。', frontendBrief: '手机按任务、操作、反馈的顺序布局。', assetIds: [],
      },
    }[name];
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ model: 'planning-fixture', choices: [{ message: { content: JSON.stringify(content) } }] }));
  });
  upstream.listen(0, '127.0.0.1');
  await once(upstream, 'listening');
  t.after(() => new Promise((resolve) => upstream.close(resolve)));
  const base = await openFixtureServer(t, `http://127.0.0.1:${upstream.address().port}/v1`);
  async function post(url, body, status = 200) {
    const response = await fetch(base + url, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const result = await response.json();
    assert.equal(response.status, status, `${url}: ${result.error || response.status}`);
    return result;
  }

  const lesson = await post('/api/learning-plan', input);
  assert.match(prompts.get('learning_plan'), /按依赖顺序编排纺织工序/);
  assert.match(prompts.get('learning_plan'), /method\.deep-research/);
  assert.match(prompts.get('learning_plan'), /"id":"investigate","label":"证据调查","playable":false/);
  assert.equal(lesson.formats[0].playable, true);
  await post('/api/world-plans', { input, plan: { ...plan, timeBudget: { ...plan.timeBudget, practice: 20 } } }, 422);
  const worlds = await post('/api/world-plans', lesson);
  assert.equal(worlds.candidates.length, 2);
  assert.match(prompts.get('world_candidates'), /image\.spinning-jenny/);
  assert.match(prompts.get('world_candidates'), /课堂讲义第 2 页/);
  const { outline } = await post('/api/select-world-plan', { ...lesson, ...worlds, index: 0 });
  const params = { outline, islandId: island.id };
  const { world } = await post('/api/world', params);
  assert.equal(world.coverage[0].assessmentId, 'as.textile');
  assert.match(prompts.get('planned_island'), /ab\.goal\.1/);
  assert.match(prompts.get('planned_island'), /手机采用单列反馈/);
  const { gameSpec, playUrl } = await post('/api/game-spec', { ...params, world });
  assert.equal(gameSpec.assessment.blueprintId, 'ab.goal.1');
  assert.deepEqual(gameSpec.assessment.successCriteria, ['三步顺序符合条件', '根据线索按依赖顺序触发全部路线节点。']);
  assert.equal(gameSpec.mechanic.nodes[0].clue, '按输入和输出检查工位条件 1。');
  assert.equal(gameSpec.lessonDesign.interface.layout, 'focus');
  assert.equal(gameSpec.lessonDesign.interface.heading, '工序调度');
  assert.equal((await fetch(base + playUrl)).status, 200);
  rejectRoute = true;
  const rejected = await post('/api/game-spec', { ...params, world }, 422);
  assert.match(rejected.error, /覆盖指定的节点/);
  assert.match(prompts.get('island_game_selection'), /上次输出/);
  assert.equal((await (await fetch(base + '/api/latest')).json()).playUrl, playUrl);
  rejectRoute = false;
  rejectClue = true;
  assert.match((await post('/api/game-spec', { ...params, world }, 422)).error, /每个节点绑定一次/);
  rejectClue = false;
  worldReply = { ...draft, entities: draft.entities.map((entity) => ({ ...entity, role: 'signage' })) };
  assert.match((await post('/api/world', params, 422)).error, /至少 3 个具有交互的路线实体/);
  assert.equal((await (await fetch(base + '/api/latest')).json()).playUrl, playUrl);
  worldReply = draft;

  let page;
  if (process.env.CHECK_PLANNING_UI === '1') {
    const { chromium } = await import('playwright');
    const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader'] });
    t.after(() => browser.close());
    page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.goto(base);
    await page.locator('#course').fill(input.course);
    await page.locator('#learning-goals').fill(input.learningGoals[0]);
    await page.locator('#duration').selectOption('15');
    await page.getByText('学情与参考材料', { exact: true }).click();
    await page.locator('#source-text').fill(input.sourceText);
    await page.locator('#generate-outline').click();
    await page.getByText(plan.goals[0].learnerAction, { exact: false }).first().waitFor();
    await page.locator('#generate-world-plans').click();
    await page.getByRole('button', { name: '采用「纺织工坊」' }).click();
    await page.locator('#generate-world').click();
    await page.locator('#generate-game').click();
    const play = page.getByRole('link', { name: '试玩关卡' });
    await play.waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    const routeUrl = new URL(await play.getAttribute('href'), base);
    await page.goto(routeUrl.href);
    await page.locator('#start-button').click();
    assert.equal(await page.locator('#target-name').textContent(), gameSpec.mechanic.nodes[0].clue);
    routeUrl.searchParams.set('autoplay', '1');
    await page.goto(routeUrl.href);
    await page.locator('body[data-lesson-layout="focus"]').waitFor();
    assert.equal(await page.locator('#mission-title').textContent(), '工序调度');
    assert.equal(await page.locator('#exercise-action').textContent(), '选择工序');
    assert.equal(await page.locator('.score-metric').isVisible(), false);
    await page.locator('#result-screen').waitFor();
    assert.match(await page.locator('#result-title').textContent(), /回路闭合$/);
  }

  const { outline: changed } = await post('/api/select-world-plan', { ...lesson, ...worlds, index: 1 });
  assert.notEqual(changed.planId, outline.planId);
  assert.equal((await (await fetch(base + '/api/latest')).json()).world, null);
  await post('/api/game-spec', { outline: changed, islandId: island.id, world }, 409);

  const investigation = { ...plan, goals: [{ ...plan.goals[0], format: 'investigate' }] };
  await post('/api/world-plans', { input: lesson.input, plan: investigation });
  assert.match(prompts.get('world_candidates'), /看似相关但不充分的线索/);
  const teachingOnly = await post('/api/select-world-plan', { ...lesson, plan: investigation, ...worlds, index: 0 });
  worldReply = { ...draft, entities: draft.entities.slice(0, 1), interactions: draft.interactions.slice(0, 1) };
  const teachingParams = { outline: teachingOnly.outline, islandId: island.id };
  const classroom = await post('/api/world', teachingParams);
  assert.equal(classroom.world.playable, false);
  assert.match(prompts.get('planned_island'), /证据支持的范围/);
  assert.equal((await post('/api/game-spec', { ...teachingParams, world: classroom.world }, 422)).code, 'unsupported_mechanism');

  const nextGoal = { ...plan.goals[0], id: 'goal.2', objective: '核对半成品的后续工序', knowledgePointIds: ['kp.textile.next'] };
  const nextPoint = {
    ...plan.knowledgePoints[0], id: 'kp.textile.next', title: '后续工序核对',
    prerequisites: ['kp.textile'], why: '把前序结论接到后续工序。', evidence: '指出后续工序的进入条件。',
  };
  const twoGoals = { ...plan, knowledgePoints: [...plan.knowledgePoints, nextPoint], goals: [...plan.goals, nextGoal] };
  const twoGoalInput = { ...lesson.input, learningGoals: [...input.learningGoals, nextGoal.objective] };
  const twoGoalCandidates = candidates.map((candidate) => ({
    ...candidate,
    islands: candidate.islands.map((spec) => ({
      ...spec,
      goalIds: ['goal.1', 'goal.2'],
      knowledgePointIds: ['kp.textile', 'kp.textile.next'],
    })),
  }));
  const multi = await post('/api/select-world-plan', { input: twoGoalInput, plan: twoGoals, candidates: twoGoalCandidates, index: 0 });
  worldReply = {
    ...draft,
    assessments: [...draft.assessments, { ...draft.assessments[0], id: 'as.next', blueprintId: 'ab.goal.2' }],
    coverage: [...draft.coverage, { goalId: 'goal.2', interactionId: 'int.2', assessmentId: 'as.next' }],
  };
  const multiParams = { outline: multi.outline, islandId: island.id };
  const multiple = await post('/api/world', multiParams);
  const multiGameParams = { ...multiParams, world: multiple.world, goalId: 'goal.2' };
  assert.equal((await post('/api/game-spec', { ...multiGameParams, goalId: 'goal.3' }, 422)).code, 'invalid_game_goal');
  wrongGoal = true;
  assert.match((await post('/api/game-spec', multiGameParams, 422)).error, /本次选择的学习目标/);
  wrongGoal = false;
  const second = await post('/api/game-spec', multiGameParams);
  assert.equal(second.gameSpec.assessment.goalId, 'goal.2');
  assert.equal(second.gameSpec.assessment.blueprintId, 'ab.goal.2');
  if (page) {
    await page.goto(base);
    await page.locator('#game-goal').waitFor();
    assert.equal(await page.locator('#game-goal').inputValue(), 'goal.2');
    await page.locator('#game-goal').selectOption('goal.1');
    const [response] = await Promise.all([
      page.waitForResponse((result) => new URL(result.url()).pathname === '/api/game-spec'),
      page.locator('#generate-game').click(),
    ]);
    assert.equal((await response.json()).gameSpec.assessment.goalId, 'goal.1');
  }
});
