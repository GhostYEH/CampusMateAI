import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const builtIns = [
  'world.shell.hewang', 'world.rank-basin', 'world.physics.mechanics',
  ...['academy', 'laboratory', 'workshop', 'historic', 'nature', 'nexus'].map(key => 'world.template.' + key),
];

test('fresh checkout and subsequent publication share one world catalog', { timeout: 30000 }, async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'hewan-index-'));
  const data = path.join(dir, 'godot-client/data');
  const local = path.join(data, 'worlds.json');
  const defaults = path.join(data, 'worlds.default.json');
  const publisher = path.join(dir, 'godot-client/tools/publish-world.mjs');
  let child;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'exit');
      child.kill();
      await exit;
    }
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });

  // Copy only the files available to a new checkout. Never touch real jobs, saves or credentials.
  const copy = name => cp(path.join(root, name), path.join(dir, name), {
    recursive: true, filter: src => !['build', 'node_modules', 'specs'].includes(path.basename(src)),
  });
  await Promise.all([
    'world-design-app/server.js', 'world-design-app/package.json', 'world-design-app/lib',
    'world-design-app/content', 'world-design-app/public',
    'world-design-app/data/game-spec-rank-case-review-sceneDesign.json',
    'architecture/ai-learning-loop', 'godot-client/tools/publish-world.mjs',
    'godot-client/data/worlds.default.json',
  ].map(copy));
  const seed = await readFile(defaults, 'utf8');
  const { worlds } = JSON.parse(seed);
  assert.deepEqual(worlds.map(w => w.worldId).sort(), [...builtIns].sort());
  await Promise.all(worlds.map(w => copy('godot-client/' + w.bundlePath)));

  const { resolveWorldBundle } = await import(pathToFileURL(path.join(dir, 'architecture/ai-learning-loop/lib/pipeline.mjs')));
  child = spawn(process.execPath, ['server.js'], {
    cwd: path.join(dir, 'world-design-app'), windowsHide: true,
    env: { ...process.env, HOST: '127.0.0.1', PORT: '0', LLM_API_KEY: '' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let base;
  for await (const line of createInterface({ input: child.stdout })) {
    base = line.match(/http:\/\/127\.0\.0\.1:\d+/)?.[0];
    if (base) break;
  }
  assert.ok(base, 'world-design-app failed to start');
  const get = async endpoint => {
    const response = await fetch(base + endpoint);
    assert.equal(response.status, 200, endpoint);
    return response.json();
  };
  const checkCatalog = async ids => {
    for (const endpoint of ['/api/worlds', '/api/ai-course/worlds']) {
      assert.deepEqual((await get(endpoint)).worlds.map(w => w.worldId).sort(), [...ids].sort());
    }
    for (const id of ids) {
      const response = await get('/api/worlds/' + id + '/bundle');
      assert.equal(response.worldId, id);
      assert.equal(response.worldSpec.worldId, id);
      assert.equal(resolveWorldBundle(id).bundle.worldId, id);
    }
  };
  await checkCatalog(builtIns);
  await assert.rejects(readFile(local), { code: 'ENOENT' });

  const publish = file => execFileSync(process.execPath, [publisher, '--bundle', file], {
    cwd: dir, windowsHide: true, stdio: 'pipe',
  });
  const input = path.join(dir, 'input.json');
  const bundle = id => JSON.stringify({ worldId: id, worldSpec: { worldId: id, title: id } });
  await writeFile(input, bundle('world.first'));
  publish(input);
  const first = JSON.parse(await readFile(local, 'utf8'));
  assert.equal(first.worlds.length, builtIns.length + 1);
  const user = first.worlds.find(w => w.worldId === 'world.first');
  const override = { ...worlds.find(w => w.worldId === 'world.template.nature'), title: '我的观测站' };
  await writeFile(local, JSON.stringify({ worlds: [user, override] }));
  await checkCatalog([...builtIns, 'world.first']);
  assert.equal(resolveWorldBundle(override.worldId).record.title, override.title);
  await writeFile(input, bundle('world.second'));
  publish(input);
  await checkCatalog([...builtIns, 'world.first', 'world.second']);
  const saved = JSON.parse(await readFile(local, 'utf8'));
  for (const record of [user, override]) {
    assert.deepEqual(saved.worlds.find(w => w.worldId === record.worldId), record);
  }
  assert.equal(await readFile(defaults, 'utf8'), seed);

  await writeFile(local, '{');
  await writeFile(input, bundle('world.never'));
  assert.throws(() => publish(input), /worlds\.json/);
  assert.equal(await readFile(local, 'utf8'), '{');
  await assert.rejects(readFile(path.join(data, 'bundle.world.never.json')), { code: 'ENOENT' });
});
