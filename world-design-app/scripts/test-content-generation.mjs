import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '..');
const dataDir = path.join(appDir, 'data');
const baseUrl = process.env.APP_URL || 'http://127.0.0.1:8787';

const targets = [
  { key: 'cpu', outline: 'cpu-baseline.json', islandId: 'island.control', reuseWorld: true },
  { key: 'biology', outline: 'hs-biology.json', islandId: 'island.electron.factory' },
  { key: 'history', outline: 'hs-history.json', islandId: 'island.factory' },
  { key: 'literature', outline: 'hs-literature.json', islandId: 'island.mansion' },
  { key: 'database', outline: 'university-database.json', islandId: 'island.tree' },
];
const wanted = new Set(
  String(process.env.TEST_TARGETS || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean),
);
const selectedTargets = wanted.size ? targets.filter((target) => wanted.has(target.key)) : targets;

async function readJson(file) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function writeJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

async function postJson(endpoint, payload) {
  const response = await fetch(`${baseUrl}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(240_000),
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`${endpoint} 返回非 JSON（HTTP ${response.status}）：${text.slice(0, 300)}`);
  }
  if (!response.ok || data.ok === false) {
    throw new Error(`${endpoint} 失败：${data.error || `HTTP ${response.status}`}${data.code ? ` (${data.code})` : ''}`);
  }
  return data;
}

await fs.mkdir(path.join(dataDir, 'test-worlds'), { recursive: true });
await fs.mkdir(path.join(dataDir, 'test-game-specs'), { recursive: true });

const summary = [];

for (const target of selectedTargets) {
  const outline = await readJson(path.join(dataDir, 'test-outlines', target.outline));
  const started = Date.now();
  const row = {
    key: target.key,
    outline: target.outline,
    course: outline.title,
    islandId: target.islandId,
    worldStatus: 'pending',
    specStatus: 'pending',
  };

  try {
    let world;
    if (target.reuseWorld) {
      world = await readJson(path.join(dataDir, 'world-latest.json'));
      if (world.islandId !== target.islandId) throw new Error(`world-latest 不是 ${target.islandId}`);
      row.worldStatus = 'reused';
    } else {
      const worldResult = await postJson('/api/world', {
        course: outline.title,
        outline,
        islandId: target.islandId,
        language: 'zh-CN',
      });
      world = worldResult.world;
      row.worldStatus = 'generated';
      row.worldModel = worldResult.meta?.model || null;
    }
    await writeJson(path.join(dataDir, 'test-worlds', `${target.key}.json`), world);

    const specResult = await postJson('/api/game-spec', {
      course: outline.title,
      outline,
      islandId: target.islandId,
      world,
      language: 'zh-CN',
    });
    const spec = specResult.gameSpec;
    row.specStatus = 'generated';
    row.specModel = specResult.meta?.model || null;
    row.title = spec.title;
    row.durationMinutes = spec.durationMinutes;
    row.mechanic = spec.mechanic.type;
    row.nodeCount = spec.mechanic.correctOrder?.length ?? 0;
    row.roundCount = spec.mechanic.rounds?.length ?? 0;
    row.nodes = spec.entities.map((entity) => entity.label);
    row.nodeOrder = spec.mechanic.correctOrder ?? [];
    row.playUrl = specResult.playUrl;
    row.assessment = spec.assessment?.id || null;
    row.learningObjectives = spec.learningObjectives;
    await writeJson(path.join(dataDir, 'test-game-specs', `${target.key}.json`), spec);
  } catch (error) {
    row.error = error.message;
    if (row.worldStatus === 'pending') row.worldStatus = 'failed';
    else if (row.specStatus === 'pending') row.specStatus = 'failed';
  }

  row.elapsedSeconds = Number(((Date.now() - started) / 1000).toFixed(1));
  summary.push(row);
  console.log(`${target.key}: world=${row.worldStatus} spec=${row.specStatus}${row.error ? ` error=${row.error}` : ''}`);
}

const summaryPath = path.join(dataDir, 'content-test-summary.json');
let previous = [];
try {
  const existing = await readJson(summaryPath);
  previous = Array.isArray(existing.summary) ? existing.summary : [];
} catch {
  previous = [];
}
const touched = new Set(selectedTargets.map((target) => target.key));
const merged = [...previous.filter((row) => !touched.has(row.key)), ...summary];
await writeJson(summaryPath, {
  generatedAt: new Date().toISOString(),
  baseUrl,
  summary: merged,
});

console.log(JSON.stringify(summary, null, 2));
