import assert from 'node:assert/strict';
import test from 'node:test';

import { ServiceDatabase } from '../src/db/database.ts';
import { createGenerationRoutes } from '../src/generation/routes.ts';
import { WorkspaceRepository } from '../src/workspace/repository.ts';
import { createHarness, mintAssertion, withServer } from './helpers.mjs';

const SCOPES = ['workspace:read', 'workspace:write', 'job:read', 'job:write', 'generation:write'];

function headers({ sub = 'user-1', courseId = 'course-1', extra = {} } = {}) {
  return {
    'x-campusmate-service-assertion': mintAssertion({ sub, courseId, scopes: SCOPES }),
    'content-type': 'application/json',
    ...extra,
  };
}

async function call(base, method, path, { body, ...options } = {}) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: options.headers ?? headers(),
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

function harness() {
  const database = new ServiceDatabase(':memory:');
  const workspace = new WorkspaceRepository(database).createWorkspace({ userId: 'user-1', courseId: 'course-1', name: '微积分复习' });
  return { workspace, ...createHarness({ database, routes: createGenerationRoutes({ database }) }) };
}

test('trusted generation accepts complete homework text and rejects oversized inputs', async () => {
  const database = new ServiceDatabase(':memory:');
  const workspace = new WorkspaceRepository(database).createWorkspace({ userId: 'user-1', courseId: 'course-1', name: '作业复习' });
  const provider = { baseUrl: 'https://example.invalid', apiKey: 'test', model: 'test', timeoutMs: 1000 };
  const { server } = createHarness({ database, routes: createGenerationRoutes({ database, provider }) });
  await withServer(server, async (base) => {
    const path = `/internal/courses/course-1/workspaces/${workspace.id}/generate`;
    const accepted = await call(base, 'POST', path, { body: { mode: 'slide', prompt: '题'.repeat(6000) }, headers: headers({ extra: { 'idempotency-key': 'homework-long' } }) });
    assert.equal(accepted.status, 201);
    assert.equal(accepted.body.job.status, 'queued');
    const rejected = await call(base, 'POST', path, { body: { mode: 'slide', prompt: '题'.repeat(24001) }, headers: headers({ extra: { 'idempotency-key': 'homework-too-long' } }) });
    assert.equal(rejected.status, 400);
  });
});

test('generation creates a real persisted stage for every supported mode', async () => {
  const modes = ['slide', 'quiz', 'interactive', 'pbl', 'simulation', 'diagram', 'code', 'game', 'visualization3d', 'procedural-skill'];
  const { server, workspace } = harness();
  await withServer(server, async (base) => {
    for (const [index, mode] of modes.entries()) {
      const result = await call(base, 'POST', `/internal/courses/course-1/workspaces/${workspace.id}/generate`, {
        body: { mode, prompt: `关于${mode}的学习内容` },
        headers: headers({ extra: { 'idempotency-key': `generate-${mode}` } }),
      });
      assert.equal(result.status, 201, mode);
      assert.equal(result.body.job.status, 'completed', mode);
      assert.equal(result.body.stage.document.scenes.length, mode === 'slide' ? 2 : 1, mode);
      assert.equal(result.body.stage.document.scenes[0].title, `关于${mode}的学习内容`, mode);
      assert.equal(result.body.stage.document.scenes[0].order, 0, mode);
      assert.equal(result.body.stage_id, result.body.stage.id, mode);
      assert.equal(result.body.job.progress, 100, mode);
      assert.equal(index >= 0, true);
    }
  });
});

test('generation persists the selected classroom roster on the stage', async () => {
  const { server, workspace } = harness();
  await withServer(server, async (base) => {
    const result = await call(base, 'POST', `/internal/courses/course-1/workspaces/${workspace.id}/generate`, {
      body: {
        mode: 'slide',
        prompt: '进程和线程',
        role_mode: 'preset',
        selected_role_ids: ['default-1', 'default-3', 'default-4'],
      },
      headers: headers({ extra: { 'idempotency-key': 'generate-roster' } }),
    });
    assert.equal(result.status, 201);
    assert.deepEqual(result.body.stage.document.stage.agentIds, ['default-1', 'default-3', 'default-4']);
  });
});

test('generation rejects unknown modes and does not create a stage', async () => {
  const { server, workspace, database } = harness();
  await withServer(server, async (base) => {
    const result = await call(base, 'POST', `/internal/courses/course-1/workspaces/${workspace.id}/generate`, {
      body: { mode: 'secret-mode', prompt: 'x' },
      headers: headers({ extra: { 'idempotency-key': 'bad-mode' } }),
    });
    assert.equal(result.status, 400);
    const count = database.raw.prepare('SELECT count(*) AS count FROM stages').get();
    assert.equal(Number(count.count), 0);
  });
});

test('generation is isolated by workspace ownership and course', async () => {
  const { server, workspace } = harness();
  await withServer(server, async (base) => {
    const user = await call(base, 'POST', `/internal/courses/course-1/workspaces/${workspace.id}/generate`, {
      body: { mode: 'slide', prompt: 'x' },
      headers: headers({ sub: 'user-2', extra: { 'idempotency-key': 'cross-user' } }),
    });
    assert.equal(user.status, 404);
    const course = await call(base, 'POST', `/internal/courses/course-2/workspaces/${workspace.id}/generate`, {
      body: { mode: 'slide', prompt: 'x' },
      headers: headers({ courseId: 'course-2', extra: { 'idempotency-key': 'cross-course' } }),
    });
    assert.equal(course.status, 404);
  });
});

test('home topic replays recover the original workspace after a context refresh, including earlier jobs', async () => {
  const database = new ServiceDatabase(':memory:');
  const workspaces = new WorkspaceRepository(database);
  const owner = { userId: 'user-1', courseId: 'course-1' };
  const original = workspaces.createWorkspace({ ...owner, name: '原工作台' });
  const newer = workspaces.createWorkspace({ ...owner, name: '新工作台' });
  const foreign = workspaces.createWorkspace({ ...owner, courseId: 'course-2', name: '其他课程' });
  const provider = { baseUrl: 'https://example.invalid', apiKey: 'test', model: 'test', timeoutMs: 1000 };
  const { server } = createHarness({ database, routes: createGenerationRoutes({ database, provider }) });
  try {
    await withServer(server, async (base) => {
      for (const [mode, olderJob] of [['slide', false], ['adaptive', false], ['adaptive', true]]) {
        const key = `${mode}-${olderJob ? 'old' : 'current'}-home:generation`;
        const send = (workspace, body, courseId = owner.courseId) => call(base, 'POST',
          `/internal/courses/${courseId}/workspaces/${workspace.id}/generate`, {
            body, headers: headers({ courseId, extra: { 'idempotency-key': key } }),
          });
        const topic = '圆锥 与圆柱';
        const draft = { mode, role_mode: 'preset', selected_role_ids: [],
          prompt: `${topic}\n\n请结合以下已授权课程上下文生成内容：\n旧资料` };
        const first = await send(original, olderJob ? draft : { ...draft, home_topic: topic });
        assert.equal(first.status, 201);
        const updated = { ...draft, home_topic: '圆锥  与圆柱', prompt: `${topic}\n新资料` };
        const replay = await send(newer, updated);
        assert.equal(replay.status, 201);
        assert.equal(replay.body.workspace_id, original.id);
        assert.equal(replay.body.job.id, first.body.job.id);
        assert.equal((await send(newer, { ...updated, home_topic: '另一主题' })).status, 409);
        assert.equal((await send(newer, { ...updated, mode: mode === 'slide' ? 'adaptive' : 'slide' })).status, 409);
        assert.equal((await send(foreign, updated, 'course-2')).status, 409);
      }
      const direct = { mode: 'adaptive', prompt: '工作台内的主题' };
      const options = () => ({ body: direct, headers: headers({ extra: { 'idempotency-key': 'direct-1' } }) });
      assert.equal((await call(base, 'POST', `/internal/courses/course-1/workspaces/${original.id}/generate`, options())).status, 201);
      assert.equal((await call(base, 'POST', `/internal/courses/course-1/workspaces/${newer.id}/generate`, options())).status, 409);
      assert.equal((database.raw.prepare('SELECT count(*) AS count FROM jobs').get()).count, 4);
    });
  } finally {
    database.close();
  }
});
