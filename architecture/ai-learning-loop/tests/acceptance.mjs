#!/usr/bin/env node
/**
 * acceptance.mjs — AI Learning Loop 端到端验收 A–E（真实执行，留证据）
 *
 *   node architecture/ai-learning-loop/tests/acceptance.mjs --test A|B|C|D|E|all [--force]
 *
 * 产出：integration/ai-learning-loop/evidence/test<X>-*.json
 *
 * 判定原则：
 *   - 只用真实 bundle / 真实 CLI / 真实 Godot Web 加载；
 *   - A、B 为只读验收：bundle 字节必须前后一致（证明"没有重做地图"）；
 *   - C 为新课程全新建；D 只出 patch 且旧实体不丢；E 必须命中缓存且 0 LLM。
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const EV = path.join(ROOT, 'integration/ai-learning-loop/evidence');
const BUILD = path.join(ROOT, 'architecture/ai-learning-loop/build');
const CLI = path.join(ROOT, 'architecture/ai-learning-loop/cli.mjs');
const SHOT = path.join(ROOT, 'architecture/ai-learning-loop/tests/shot-world.mjs');
const VALIDATOR = path.join(ROOT, 'architecture/schema/validate-world.mjs');
const WORLDS = path.join(ROOT, 'godot-client/data/worlds.json');
const SAVES = path.join(ROOT, 'world-design-app/data/saves');
const FIXTURES = path.join(ROOT, 'architecture/ai-learning-loop/course/fixtures');

const C_WORLD = 'world.organic-chemistry';

/* ------------------------------------------------------------------ utils */

const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };
const sha256File = (p) => createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const stamp = () => new Date().toISOString();

function runNode(script, args, { cwd = ROOT, timeout = 600000 } = {}) {
  const started = Date.now();
  const res = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout });
  return {
    command: `node ${path.relative(ROOT, script).split(path.sep).join('/')} ${args.join(' ')}`,
    exitCode: typeof res.status === 'number' ? res.status : 1,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
    ms: Date.now() - started,
  };
}

function writeEvidence(name, payload) {
  fs.mkdirSync(EV, { recursive: true });
  const file = path.join(EV, `${name}.json`);
  fs.writeFileSync(file, JSON.stringify(payload, null, 2) + '\n', 'utf8');
  return file;
}

function worldRecord(worldId) {
  const index = readJson(WORLDS);
  const rec = (index.worlds || []).find((w) => w.worldId === worldId);
  if (!rec) throw new Error(`worlds.json 无 ${worldId}`);
  return { rec, bundlePath: path.resolve(path.join(ROOT, 'godot-client'), rec.bundlePath) };
}

function godotShot(worldId, name) {
  const res = runNode(SHOT, ['--world', worldId, '--name', name], { timeout: 240000 });
  let parsed = null;
  try { parsed = JSON.parse(res.stdout.slice(res.stdout.indexOf('{'), res.stdout.lastIndexOf('}') + 1)); } catch { /* ignore */ }
  const logPath = path.join(EV, 'screenshots', `${name}.log.json`);
  return {
    ok: res.exitCode === 0,
    elapsedMs: res.ms,
    screenshot: parsed?.screenshot ?? path.join(EV, 'screenshots', `${name}.png`),
    bytes: parsed?.bytes ?? null,
    logPath: exists(logPath) ? logPath : null,
    worldLines: parsed?.worldLines ?? [],
    exitCode: res.exitCode,
  };
}

function validateBundle(bundlePath, extra = []) {
  const res = runNode(VALIDATOR, ['--bundle', bundlePath, '--json', ...extra]);
  let parsed = null;
  try { parsed = JSON.parse(res.stdout); } catch { /* ignore */ }
  return {
    exitCode: res.exitCode,
    ok: res.exitCode === 0 && parsed?.ok !== false,
    errors: Array.isArray(parsed?.errors) ? parsed.errors.length : (res.exitCode === 0 ? 0 : null),
    warnings: Array.isArray(parsed?.warnings) ? parsed.warnings.length : null,
    counts: parsed?.counts ?? null,
  };
}

function hashTree(root) {
  const acc = [];
  const walk = (dir) => {
    for (const name of fs.readdirSync(dir).sort()) {
      const full = path.join(dir, name);
      const st = fs.statSync(full);
      if (st.isDirectory()) walk(full);
      else acc.push(path.relative(root, full).split(path.sep).join("/") + ":" + sha256File(full));
    }
  };
  walk(root);
  return createHash("sha256").update(acc.join("|")).digest("hex");
}

function savesSnapshot() {
  if (!exists(SAVES)) return { dir: SAVES, entries: [] };
  const entries = fs.readdirSync(SAVES).sort().map((name) => {
    const full = path.join(SAVES, name);
    const st = fs.statSync(full);
    return st.isDirectory()
      ? { name, kind: "dir", treeSha256: hashTree(full) }
      : { name, kind: "file", treeSha256: sha256File(full), bytes: st.size };
  });
  return { dir: SAVES, entries };
}

/** bundle 质量事实（用于 C/D 的验收断言，不替代 Agent C 的完整报告） */
function analyzeBundle(bundle) {
  const spec = bundle.worldSpec || {};
  const quests = spec.quests || [];
  const activities = spec.activities || [];
  const mappings = bundle.extensions?.learningMappings || bundle.extensions?.['learning-mappings'] || [];
  const purposes = activities.map((a) => a.purpose).filter(Boolean);
  const uniquePurposes = new Set(purposes);
  return {
    worldId: bundle.worldId,
    revision: bundle.worldRevision ?? 0,
    regions: (spec.regions || []).map((r) => r.regionId),
    quests: quests.map((q) => ({ questId: q.questId, objectiveIds: q.objectiveIds || [] })),
    questsWithoutObjectives: quests.filter((q) => !(q.objectiveIds || []).length).length,
    activities: activities.length,
    activitiesWithKp: activities.filter((a) => (a.knowledgePointIds || []).length > 0).length,
    learningMappings: mappings.length,
    purposeTotal: purposes.length,
    purposeUnique: uniquePurposes.size,
    premiseChars: String(spec.worldPremise || '').length,
    mainStoryChars: String(spec.mainStory || '').length,
    premiseLooksConcatenated: /；第|；第[一二三四五六七八九十]/.test(String(spec.worldPremise || '')),
    mainStoryLooksConcatenated: /；第|；第[一二三四五六七八九十]/.test(String(spec.mainStory || '')),
    title: spec.title ?? null,
  };
}

/* ------------------------------------------------------------------- tests */

function testA() {
  const worldId = 'world.rank-basin';
  const { rec, bundlePath } = worldRecord(worldId);
  const before = { sha256: sha256File(bundlePath), bytes: fs.statSync(bundlePath).size, mtimeMs: fs.statSync(bundlePath).mtimeMs };
  const validation = validateBundle(bundlePath);
  const bundle = readJson(bundlePath);
  const godot = godotShot(worldId, 'testA-linear-algebra');
  const after = { sha256: sha256File(bundlePath), bytes: fs.statSync(bundlePath).size, mtimeMs: fs.statSync(bundlePath).mtimeMs };
  const checks = {
    bundleUnchanged: before.sha256 === after.sha256,
    validationPass: validation.ok,
    godotLoaded: godot.ok,
    legacyMode: (bundle.extensions?.runtime?.mode ?? rec.mode) === 'legacy',
    revisionZero: (bundle.worldRevision ?? 0) === 0,
    regionsIntact: (bundle.worldSpec?.regions || []).length === 7,
    noRerun: before.mtimeMs === after.mtimeMs,
  };
  const payload = {
    test: 'A',
    title: '已有线性代数（《秩域》world.rank-basin）只读加载，不重做地图',
    ranAt: stamp(),
    worldId, bundlePath, record: rec,
    before, after, validation, godot,
    facts: {
      mode: bundle.extensions?.runtime?.mode ?? rec.mode,
      revision: bundle.worldRevision,
      regions: (bundle.worldSpec?.regions || []).length,
      npcs: (bundle.worldSpec?.npcs || []).length,
      quests: (bundle.worldSpec?.quests || []).length,
      activities: (bundle.worldSpec?.activities || []).length,
      assets: (bundle.assetManifest?.assets || []).length,
    },
    checks,
    ok: Object.values(checks).every(Boolean),
  };
  payload.evidencePath = writeEvidence('testA-linear-algebra', payload);
  return payload;
}

function testB() {
  const worldId = 'world.physics.mechanics';
  const { rec, bundlePath } = worldRecord(worldId);
  const before = { sha256: sha256File(bundlePath), bytes: fs.statSync(bundlePath).size, mtimeMs: fs.statSync(bundlePath).mtimeMs };
  const validation = validateBundle(bundlePath);
  const bundle = readJson(bundlePath);
  const godot = godotShot(worldId, 'testB-physics');
  const after = { sha256: sha256File(bundlePath), bytes: fs.statSync(bundlePath).size, mtimeMs: fs.statSync(bundlePath).mtimeMs };
  const mode = bundle.extensions?.runtime?.mode ?? rec.mode;
  const checks = {
    bundleUnchanged: before.sha256 === after.sha256,
    validationPass: validation.ok,
    godotLoaded: godot.ok,
    genericModeSameRuntime: mode === 'generic',
    revisionOne: (bundle.worldRevision ?? 0) === 1,
    noPhysicsSpecificRuntime: !fs.existsSync(path.join(ROOT, 'godot-client/scripts/physics')),
  };
  const payload = {
    test: 'B',
    title: '已有大学物理（world.physics.mechanics rev1）加载同一 Godot Runtime，无物理专属 Runtime',
    ranAt: stamp(),
    worldId, bundlePath, record: rec,
    before, after, validation, godot,
    facts: {
      mode,
      revision: bundle.worldRevision,
      regions: (bundle.worldSpec?.regions || []).length,
      npcs: (bundle.worldSpec?.npcs || []).length,
      quests: (bundle.worldSpec?.quests || []).length,
      activities: (bundle.worldSpec?.activities || []).length,
      assets: (bundle.assetManifest?.assets || []).length,
      runtimeEntry: 'godot-client/build/web/index.html?world=world.physics.mechanics',
    },
    checks,
    ok: Object.values(checks).every(Boolean),
  };
  payload.evidencePath = writeEvidence('testB-physics', payload);
  return payload;
}

function testC(force = true) {
  const input = path.join(FIXTURES, 'organic-chemistry.md');
  const outDir = path.join(BUILD, 'organic-chemistry');
  const args = ['generate', '--input', input, '--out', outDir, '--publish', '--json',
    '--subject-area', 'chemistry', '--education-level', 'undergraduate'];
  if (force) args.push('--force');
  const res = runNode(CLI, args);
  let result = null;
  try { result = JSON.parse(res.stdout); } catch { /* ignore */ }
  if (!result) {
    const payload = { test: 'C', ok: false, ranAt: stamp(), command: res.command, exitCode: res.exitCode, stderr: res.stderr.slice(-4000), stdoutTail: res.stdout.slice(-2000) };
    payload.evidencePath = writeEvidence('testC-new-course', payload);
    return payload;
  }
  const bundlePath = result.bundlePath;
  const bundle = exists(bundlePath) ? readJson(bundlePath) : null;
  const analysis = bundle ? analyzeBundle(bundle) : null;
  const godot = godotShot(result.worldId, 'testC-organic-chemistry');
  const checks = {
    generationOk: result.ok === true,
    notCached: result.cached === false,
    validationPass: result.validation?.ok === true && result.validation?.errors === 0,
    assetResolved: result.assets?.missing === 0 && result.assets?.resolvedRate === 1,
    qualityGatePass: (result.quality?.gateFail ?? 1) === 0,
    templateSelected: Boolean(result.template) && String(result.template).startsWith('tpl.'),
    newWorldId: result.worldId === C_WORLD,
    godotLoaded: godot.ok,
    chaptersParsed: (result.counts?.chapters ?? 0) >= 3,
    knowledgePointsParsed: (result.counts?.knowledgePoints ?? 0) >= 10,
    slotsBound: (analysis?.learningMappings ?? 0) > 0,
    questsTraceable: (analysis?.questsWithoutObjectives ?? 9) === 0,
    worldNarrative: (analysis?.premiseChars ?? 0) >= 40 && (analysis?.mainStoryChars ?? 0) >= 40
      && !analysis?.premiseLooksConcatenated && !analysis?.mainStoryLooksConcatenated,
    purposeDiversified: (analysis?.purposeUnique ?? 0) >= Math.min(5, analysis?.learningMappings ?? 0),
  };
  const payload = {
    test: 'C',
    title: '全新课程（有机化学，测试课程资料）从零完成 解析→选模板→LD/GD→槽绑定→bundle→校验→Godot 加载',
    ranAt: stamp(),
    input, outDir, command: res.command, exitCode: res.exitCode, elapsedMs: res.ms,
    result, analysis,
    godot,
    checks,
    ok: Object.values(checks).every(Boolean),
    failedChecks: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k),
  };
  payload.evidencePath = writeEvidence('testC-new-course', payload);
  return payload;
}

function testD() {
  const worldId = C_WORLD;
  const input = path.join(FIXTURES, 'organic-chemistry.chapter4.md');
  const { rec, bundlePath } = worldRecord(worldId);
  const beforeBundle = readJson(bundlePath);
  const beforeSha = sha256File(bundlePath);
  const beforeSaves = savesSnapshot();
  const outDir = path.join(BUILD, 'organic-chemistry.patch-ch4');
  const res = runNode(CLI, ['patch', '--world', worldId, '--input', input, '--out', outDir, '--json', '--force']);
  let result = null;
  try { result = JSON.parse(res.stdout); } catch { /* ignore */ }
  const afterSha = exists(bundlePath) ? sha256File(bundlePath) : null;
  const afterSaves = savesSnapshot();
  const patch = result?.patchPath && exists(result.patchPath) ? readJson(result.patchPath) : null;
  const ops = Array.isArray(patch?.operations) ? patch.operations : [];
  const addRegions = ops.filter((o) => o.op === 'add' && o.entityType === 'region').length;
  const addQuests = ops.filter((o) => o.op === 'add' && o.entityType === 'quest').length;
  const removeOps = ops.filter((o) => String(o.op || '').startsWith('remove') || String(o.op || '').startsWith('delete') || String(o.op || '').startsWith('replace') || String(o.op || '').startsWith('deprecate')).length;
  const checks = {
    patchOk: result?.ok === true,
    patchValidated: result?.validation?.ok === true,
    onlyAdditive: removeOps === 0,
    revisionIncremented: result?.targetRevision === (beforeBundle.worldRevision ?? 0) + 1,
    baseBundleUnchanged: beforeSha === afterSha,
    savesUnchanged: JSON.stringify(beforeSaves) === JSON.stringify(afterSaves),
    addsRegion: addRegions > 0,
    addsQuest: addQuests > 0,
  };
  const payload = {
    test: 'D',
    title: '已有课程新增章节：只生成 WorldPatch，旧地图/任务/存档不被重置',
    ranAt: stamp(),
    worldId, input, outDir, command: res.command, exitCode: res.exitCode, elapsedMs: res.ms,
    baseBundlePath: bundlePath,
    baseRevision: beforeBundle.worldRevision ?? 0,
    baseSha256: beforeSha,
    afterSha256: afterSha,
    result,
    patchSummary: {
      operations: ops.length,
      addRegions,
      addQuests,
      destructiveOps: removeOps,
      opTypes: Array.from(new Set(ops.map((o) => o.op))),
    },
    saves: { before: beforeSaves, after: afterSaves },
    checks,
    ok: Object.values(checks).every(Boolean),
    failedChecks: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k),
  };
  payload.evidencePath = writeEvidence('testD-chapter-patch', payload);
  return payload;
}

function testE() {
  const input = path.join(FIXTURES, 'organic-chemistry.md');
  const outDir = path.join(BUILD, 'organic-chemistry');
  const bundlePath = path.join(outDir, 'bundle.json');
  const beforeSha = exists(bundlePath) ? sha256File(bundlePath) : null;
  const beforeMtime = exists(bundlePath) ? fs.statSync(bundlePath).mtimeMs : null;
  const ledgerPath = path.join(outDir, 'token-ledger.jsonl');
  const ledgerBefore = exists(ledgerPath) ? fs.readFileSync(ledgerPath, 'utf8').split('\n').filter(Boolean).length : 0;
  const res = runNode(CLI, ['generate', '--input', input, '--out', outDir, '--json',
    '--subject-area', 'chemistry', '--education-level', 'undergraduate']);
  let result = null;
  try { result = JSON.parse(res.stdout); } catch { /* ignore */ }
  const afterSha = exists(bundlePath) ? sha256File(bundlePath) : null;
  const afterMtime = exists(bundlePath) ? fs.statSync(bundlePath).mtimeMs : null;
  const ledgerRows = exists(ledgerPath)
    ? fs.readFileSync(ledgerPath, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean)
    : [];
  const appended = ledgerRows.slice(ledgerBefore);
  const checks = {
    cached: result?.cached === true,
    noStageRerun: Array.isArray(result?.stages) && result.stages.length === 1 && result.stages[0].status === 'cached',
    bundleByteIdentical: beforeSha === afterSha,
    bundleNotRewritten: beforeMtime === afterMtime,
    reentryLogged: appended.some((r) => r.generationStage === 're-entry' && r.category === 're-entry'),
    noLlmCall: appended.every((r) => r.status === 'deterministic'),
    zeroElapsed: (result?.elapsedMs ?? 1) === 0,
  };
  const payload = {
    test: 'E',
    title: '重新进入已生成世界：命中缓存、0 次 LLM、0 次重新编译、token 记录可核对',
    ranAt: stamp(),
    input, outDir, command: res.command, exitCode: res.exitCode, elapsedMs: res.ms,
    result,
    bundle: { beforeSha256: beforeSha, afterSha256: afterSha, beforeMtime, afterMtime },
    ledger: {
      path: ledgerPath,
      rowsBefore: ledgerBefore,
      rowsAfter: ledgerRows.length,
      appended,
      tokenSummary: result?.tokenSummary ?? null,
    },
    checks,
    ok: Object.values(checks).every(Boolean),
    failedChecks: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k),
  };
  payload.evidencePath = writeEvidence('testE-cache-cost', payload);
  return payload;
}

/* -------------------------------------------------------------------- main */

const argv = process.argv.slice(2);
const only = (() => {
  const i = argv.indexOf('--test');
  return i >= 0 ? argv[i + 1] : 'all';
})();
const force = argv.includes('--force');

const RUNNERS = { A: () => testA(), B: () => testB(), C: () => testC(force || true), D: () => testD(), E: () => testE() };
const order = only === 'all' ? ['A', 'B', 'C', 'D', 'E'] : [only.toUpperCase()];

const summary = [];
for (const key of order) {
  if (!RUNNERS[key]) { console.error(`未知测试：${key}`); process.exitCode = 2; break; }
  const t0 = Date.now();
  let out;
  try {
    out = RUNNERS[key]();
  } catch (err) {
    out = { test: key, ok: false, error: String(err?.stack || err) };
  }
  summary.push({ test: key, ok: out.ok, ms: Date.now() - t0, evidence: out.evidencePath ?? null, failedChecks: out.failedChecks ?? null });
  console.log(`[acceptance] test ${key}: ${out.ok ? 'PASS' : 'FAIL'}${out.failedChecks?.length ? ` (failed: ${out.failedChecks.join(', ')})` : ''} → ${out.evidencePath ?? '-'}`);
}

const reportPath = writeEvidence('acceptance-summary', { ranAt: stamp(), only, force, summary, allPass: summary.every((s) => s.ok) });
console.log(`[acceptance] summary → ${reportPath}`);
process.exitCode = summary.every((s) => s.ok) ? 0 : 1;
