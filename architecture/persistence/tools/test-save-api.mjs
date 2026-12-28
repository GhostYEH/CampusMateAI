/**
 * Persistence Integration 真实 HTTP 测试。
 * 隔离端口 8792 启动 server.js 子进程，全部用真实 fetch 调用，禁止 mock HTTP。
 *
 * 运行：node architecture/persistence/tools/test-save-api.mjs
 * 结果：stdout 打印 JSON 摘要；完整结果写入 test-save-api-result.json。
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(scriptDir, '..', '..', '..', 'world-design-app');
const savesRoot = path.join(appDir, 'data', 'saves');
const PORT = '8792';
const BASE = `http://127.0.0.1:${PORT}`;

const WORLD_A = 'world.photosynthesis-001'; // bundle worldRevision = 2
const WORLD_B = 'world.rank-basin';         // bundle worldRevision = 0
const SAVE_A = 'save.test.photosynthesis.001';
const SAVE_B = 'save.test.rank-basin.001';
const SAVE_M = 'save.test.migrate.001';

const cases = [];
function record(id, title, status, detail = {}) {
  cases.push({ id, title, status, ...detail });
  const order = { PASS: 0, PARTIAL: 1, FAIL: 2 };
  console.log(`[${status}] ${id} ${title}`);
}

function makeState({ worldId, saveId, worldRevision, scene, position }) {
  return {
    schemaVersion: 'world-state/1.0',
    worldId,
    worldVersion: '2.0.0',
    worldRevision,
    stateVersion: '1.0.0',
    saveId,
    createdAt: '2026-12-06T10:00:00+08:00',
    updatedAt: '2026-12-06T10:00:00+08:00',
    player: {
      scene,
      position,
      inventory: [],
      badges: [],
      playtimeSeconds: 420,
    },
    quests: {
      'quest.01.light-reaction': {
        status: 'active',
        objectiveStates: { 'goal.1': { status: 'active', progress: 0.5 } },
        attempts: 1,
      },
    },
    regions: {
      'region.sunlit-garden': { unlocked: true, visited: true, visitCount: 1 },
    },
    activities: {
      'act.01.photon-sort': { status: 'in-progress', attempts: 1, bestScore: 60, evidenceIds: [] },
    },
    assessments: {
      'assess.photon-sort': { status: 'in-progress', score: 60, maxScore: 100, attempts: 1, evidenceIds: [] },
    },
    evidence: { 'ev.photon-sort': { collected: false, valid: false } },
    flags: { 'flag.light-path': true },
    learning: {
      courseId: worldId === WORLD_B ? 'course.rank-basin' : 'course.biology',
      chapterId: worldId === WORLD_B ? 'chap.rank-basin.base' : 'chap.photosynthesis',
      objectives: [
        { objectiveId: 'goal.1', status: 'learning', mastery: 0.4, evidenceIds: [], attempts: 1 },
      ],
      knowledgePoints: {
        'kp.light-reaction': { knowledgePointId: 'kp.light-reaction', status: 'learning', mastery: 0.5, attempts: 1, evidenceIds: [] },
      },
      summary: { objectivesTotal: 1, objectivesPassed: 0, knowledgePointsTotal: 1, knowledgePointsMastered: 0, overallMastery: 0.4, timeOnTaskSeconds: 420 },
    },
    appliedPatches: [],
  };
}

async function httpRequest(method, route, { body, query } = {}) {
  const url = new URL(`${BASE}${route}`);
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = { raw: text }; }
  return { status: res.status, json };
}

function startServer() {
  const child = spawn(process.execPath, ['server.js'], {
    cwd: appDir,
    env: { ...process.env, PORT, HOST: '127.0.0.1' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const log = { stdout: [], stderr: [] };
  child.stdout.on('data', (chunk) => log.stdout.push(String(chunk)));
  child.stderr.on('data', (chunk) => log.stderr.push(String(chunk)));
  return { child, log };
}

async function waitReady(timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return true;
    } catch { /* not ready yet */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('server 就绪超时');
}

async function stopServer(child) {
  if (!child.pid) return;
  child.kill('SIGTERM');
  await new Promise((resolve) => {
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* noop */ } resolve(); }, 2000);
    child.on('close', () => { clearTimeout(timer); resolve(); });
  });
}

function stripTimestamps(state) {
  const copy = JSON.parse(JSON.stringify(state));
  delete copy.createdAt;
  delete copy.updatedAt;
  if (copy.learning) delete copy.learning.lastUpdatedAt;
  return copy;
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

// 清理本脚本上一轮留下的测试存档（只删 save.test.* 前缀，不碰其他生成缓存）
function cleanupTestSaves() {
  for (const worldDir of [WORLD_A, WORLD_B]) {
    const dir = path.join(savesRoot, worldDir);
    if (!fs.existsSync(dir)) continue;
    for (const name of fs.readdirSync(dir)) {
      if (name.startsWith('save.test.')) {
        try { fs.unlinkSync(path.join(dir, name)); } catch { /* noop */ }
      }
    }
  }
}

async function main() {
  cleanupTestSaves();
  const startedAt = new Date().toISOString();
  let server = startServer();
  await waitReady();

  // 1. 世界列表
  {
    const { status, json } = await httpRequest('GET', '/api/worlds');
    const ids = (json?.worlds || []).map((w) => w.worldId);
    const ok = status === 200 && ids.includes(WORLD_A) && ids.includes(WORLD_B);
    record('worlds-list', 'GET /api/worlds 返回两个 bundle 世界', ok ? 'PASS' : 'FAIL',
      { expected: [WORLD_A, WORLD_B], actual: { status, ids } });
  }

  // 2. 创建两个世界存档
  const stateA = makeState({ worldId: WORLD_A, saveId: SAVE_A, worldRevision: 2, scene: 'region.sunlit-garden', position: [0, 0, 36] });
  const stateB = makeState({ worldId: WORLD_B, saveId: SAVE_B, worldRevision: 0, scene: 'region.arrival-dock', position: [4, 0, 12] });

  {
    const { status, json } = await httpRequest('POST', '/api/saves', { body: stateA });
    const ok = status === 201 && json?.state?.saveId === SAVE_A;
    record('create-a', 'POST /api/saves 创建 photosynthesis 存档', ok ? 'PASS' : 'FAIL',
      { expected: 201, actual: { status, saveId: json?.state?.saveId, checksum: json?.checksum } });
  }
  {
    const { status, json } = await httpRequest('POST', '/api/saves', { body: stateB });
    const ok = status === 201 && json?.state?.saveId === SAVE_B;
    record('create-b', 'POST /api/saves 创建 rank-basin 存档', ok ? 'PASS' : 'FAIL',
      { expected: 201, actual: { status, saveId: json?.state?.saveId, checksum: json?.checksum } });
  }

  // 3. 跨世界读取隔离
  {
    const r1 = await httpRequest('GET', `/api/saves/${SAVE_A}`, { query: { worldId: WORLD_B } });
    const r2 = await httpRequest('GET', `/api/saves/${SAVE_B}`, { query: { worldId: WORLD_A } });
    const ok = r1.status === 404 && r2.status === 404;
    record('isolation-cross-read', '跨世界按 worldId 读取对方存档必须 404', ok ? 'PASS' : 'FAIL',
      { expected: 404, actual: { aAsB: r1.status, bAsA: r2.status } });
  }

  // 4. PUT 覆盖保存
  const updatedA = JSON.parse(JSON.stringify(stateA));
  updatedA.player.position = [1, 2, 3];
  {
    const { status, json } = await httpRequest('PUT', `/api/saves/${SAVE_A}?worldId=${WORLD_A}`, { body: updatedA });
    const ok = status === 200 && json?.state?.player?.position?.join(',') === '1,2,3';
    record('put-overwrite', 'PUT /api/saves/:saveId 覆盖保存并读回新位置', ok ? 'PASS' : 'FAIL',
      { expected: { status: 200, position: [1, 2, 3] }, actual: { status, position: json?.state?.player?.position } });
  }

  // 5. 非法 WorldState → 400 字段级错误
  {
    const bad1 = await httpRequest('POST', '/api/saves', { body: {} });
    const bad2 = await httpRequest('POST', '/api/saves', {
      body: { ...makeState({ worldId: WORLD_A, saveId: 'save.test.bad', worldRevision: 'two', scene: 'region.sunlit-garden', position: [0, 0, 1] }) },
    });
    const ok = bad1.status === 400 && Array.isArray(bad1.json?.details?.fields) && bad1.json.details.fields.length > 0
      && bad2.status === 400 && bad2.json.details.fields.some((f) => f.field === 'worldRevision');
    record('invalid-body-400', '缺字段 / worldRevision 非整数返回 400 与字段级错误', ok ? 'PASS' : 'FAIL',
      {
        expected: { status: 400, fields: ['required', 'worldRevision'] },
        actual: {
          emptyStatus: bad1.status,
          emptyFieldCount: bad1.json?.details?.fields?.length,
          revStatus: bad2.status,
          revErrors: bad2.json?.details?.fields?.map((f) => f.field),
        },
      });
  }

  // 6. 重启子进程后从磁盘读回
  await stopServer(server.child);
  server = startServer();
  await waitReady();

  {
    const ra = await httpRequest('GET', `/api/saves/${SAVE_A}`, { query: { worldId: WORLD_A } });
    const rb = await httpRequest('GET', `/api/saves/${SAVE_B}`, { query: { worldId: WORLD_B } });
    const ok = ra.status === 200 && rb.status === 200
      && ra.json.state.player.position.join(',') === '1,2,3'
      && rb.json.state.player.position.join(',') === '4,0,12';
    record('restart-readback', '重启子进程后两份存档从磁盘读回且状态保留', ok ? 'PASS' : 'FAIL',
      {
        expected: { aPosition: [1, 2, 3], bPosition: [4, 0, 12] },
        actual: { a: { status: ra.status, position: ra.json?.state?.player?.position }, b: { status: rb.status, position: rb.json?.state?.player?.position } },
      });
  }

  // 7. 投影 round-trip（时间戳除外深度等价）
  {
    const ra = await httpRequest('GET', `/api/saves/${SAVE_A}`, { query: { worldId: WORLD_A } });
    const same = ra.status === 200 && deepEqual(stripTimestamps(ra.json.state), stripTimestamps(updatedA));
    record('projection-roundtrip', '读回主合同状态与提交内容 round-trip 等价（时间戳除外）', same ? 'PASS' : 'FAIL',
      { expected: 'deep-equal', actual: { status: ra.status, equal: same } });
  }

  // 8. 版本落后 → 409；迁移 → 200 且备份落盘
  const stateM = makeState({ worldId: WORLD_A, saveId: SAVE_M, worldRevision: 0, scene: 'region.sunlit-garden', position: [7, 0, 9] });
  {
    const created = await httpRequest('POST', '/api/saves', { body: stateM });
    const before = await httpRequest('GET', `/api/saves/${SAVE_M}`, { query: { worldId: WORLD_A } });
    const conflictOk = created.status === 201 && before.status === 409
      && before.json?.details?.currentRevision === 2
      && before.json?.details?.requiredMigration === true;
    record('revision-conflict-409', 'worldRevision 落后 bundle 时 GET 返回 409（currentRevision/requiredMigration）', conflictOk ? 'PASS' : 'FAIL',
      {
        expected: { status: 409, currentRevision: 2, requiredMigration: true },
        actual: { createStatus: created.status, getStatus: before.status, details: before.json?.details },
      });
  }

  {
    const migrated = await httpRequest('POST', `/api/saves/${SAVE_M}/migrate`, { body: { worldId: WORLD_A } });
    const after = await httpRequest('GET', `/api/saves/${SAVE_M}`, { query: { worldId: WORLD_A } });
    const backupRel = migrated.json?.backupPath;
    const backupExists = backupRel ? fs.existsSync(path.join(savesRoot, backupRel)) : false;
    const ok = migrated.status === 200 && migrated.json?.migrated === true
      && migrated.json?.toRevision === 2 && backupExists
      && after.status === 200 && after.json.state.worldRevision === 2;
    record('migrate-backup', 'migrate 非破坏性升级、备份原文件、对齐到当前修订', ok ? 'PASS' : 'FAIL',
      {
        expected: { migrated: true, toRevision: 2, backupExists: true, afterRevision: 2 },
        actual: {
          migrateStatus: migrated.status,
          migrated: migrated.json?.migrated,
          fromRevision: migrated.json?.fromRevision,
          toRevision: migrated.json?.toRevision,
          backupPath: backupRel,
          backupExists,
          afterStatus: after.status,
          afterRevision: after.json?.state?.worldRevision,
        },
      });
  }

  await stopServer(server.child);

  const finishedAt = new Date().toISOString();
  const summary = {
    PASS: cases.filter((c) => c.status === 'PASS').length,
    PARTIAL: cases.filter((c) => c.status === 'PARTIAL').length,
    FAIL: cases.filter((c) => c.status === 'FAIL').length,
  };
  const result = {
    startedAt,
    finishedAt,
    port: Number(PORT),
    appDir,
    savesRoot: path.relative(appDir, savesRoot).replace(/\\/g, '/'),
    summary,
    cases,
    serverLog: server.log,
  };

  const outFile = path.join(scriptDir, 'test-save-api-result.json');
  fs.writeFileSync(outFile, JSON.stringify(result, null, 2), 'utf8');
  console.log('\n=== SUMMARY ===');
  console.log(JSON.stringify(summary));
  console.log(`result file: ${outFile}`);
  console.log(JSON.stringify(result));

  process.exit(summary.FAIL > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error('TEST CRASH:', error);
  process.exit(2);
});