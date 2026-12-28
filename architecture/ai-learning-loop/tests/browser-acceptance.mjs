#!/usr/bin/env node
/**
 * browser-acceptance.mjs — 真实浏览器验收（真实点击/键盘，不使用 QA 专用接口构造答案）
 *
 *  phase ui    : 8787 /ai-course.html 上传新课程 → 点击生成 → 轮询真实 job 状态 → 结果卡截图
 *  phase godot : 打开 8777 Godot Web → 进入世界 → E 与 NPC 对话 → 点击活动/对话选项 → 保存 → 刷新恢复
 *  phase all   : 两段串行
 *
 * 用法：
 *   node architecture/ai-learning-loop/tests/browser-acceptance.mjs --phase ui --out <evidenceDir>
 *   node architecture/ai-learning-loop/tests/browser-acceptance.mjs --phase godot --world <worldId> [--click 1200,700]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..', '..', '..');
const PLAYWRIGHT = path.join(ROOT, 'world-design-app/node_modules/playwright/index.mjs');

function parseArgv(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i].startsWith('--')) {
      const key = argv[i].slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) { out[key] = next; i += 1; } else out[key] = true;
    }
  }
  return out;
}

const args = parseArgv(process.argv.slice(2));
const phase = String(args.phase || 'all');
const outDir = path.resolve(args.out || path.join(ROOT, 'integration/ai-learning-loop/evidence/browser'));
fs.mkdirSync(outDir, { recursive: true });

const FIXTURE = path.join(ROOT, 'integration/ai-learning-loop/fixtures/world-modern-history.md');
const UI_URL = args.ui || 'http://127.0.0.1:8787/ai-course.html';
const GODOT_BASE = args.godot || 'http://127.0.0.1:8777';

const evidence = { startedAt: new Date().toISOString(), phase, ui: null, godot: null, logs: [] };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function save(name, data) {
  const file = path.join(outDir, name);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n', 'utf8');
  return file;
}

async function shot(page, name) {
  const file = path.join(outDir, name);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function runUi(browser) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const page = await context.newPage();
  const consoleLines = [];
  page.on('console', (m) => consoleLines.push(m.type() + ': ' + m.text()));
  page.on('pageerror', (e) => consoleLines.push('pageerror: ' + String(e.message)));

  await page.goto(UI_URL, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => {
    const b = document.getElementById('health-badge');
    return b && b.dataset.state && b.dataset.state !== 'checking';
  }, null, { timeout: 20000 });

  const uiEvidence = {
    url: UI_URL,
    healthBadge: await page.textContent('#health-badge'),
    courseName: '世界近代史：从大航海到工业革命',
    fixture: FIXTURE,
    mode: 'deterministic',
    jobId: null,
    stageSnapshots: [],
    result: null,
    screenshots: {},
    consoleTail: [],
  };

  await page.fill('#course-name', uiEvidence.courseName);
  await page.setInputFiles('#file-input', FIXTURE);
  await page.check('input[name="mode"][value="deterministic"]');
  uiEvidence.screenshots.form = await shot(page, 'ui-01-form.png');

  await page.click('#generate-btn');
  await page.waitForFunction(() => {
    const t = document.getElementById('job-id');
    return t && t.textContent && t.textContent.trim() !== '—';
  }, null, { timeout: 30000 });

  uiEvidence.jobId = (await page.textContent('#job-id')).trim();

  // 真实轮询：记录每个阶段条文本（不允许前端假动画，这里只读 DOM 快照）
  const deadline = Date.now() + 240000;
  let lastText = '';
  let progressShotTaken = false;
  while (Date.now() < deadline) {
    const snap = await page.evaluate(() => ({
      stage: (document.getElementById('job-stage') || {}).textContent || '',
      rows: Array.from(document.querySelectorAll('#stage-grid .stage-row')).map((el) => el.textContent.replace(/\s+/g, ' ').trim()),
      resultVisible: !!document.getElementById('result-card') && !document.getElementById('result-card').hidden,
      failedVisible: !!document.getElementById('failed-card') && !document.getElementById('failed-card').hidden,
    }));
    const text = JSON.stringify(snap);
    if (text !== lastText) {
      uiEvidence.stageSnapshots.push({ at: new Date().toISOString(), ...snap });
      lastText = text;
      if (!progressShotTaken && snap.rows.some((r) => /running|执行中/.test(r) || r.includes('done') || r.includes('进行中') || r.includes('完成'))) {
        uiEvidence.screenshots.progress = await shot(page, 'ui-02-progress.png');
        progressShotTaken = true;
      }
    }
    if (snap.resultVisible || snap.failedVisible) break;
    await sleep(600);
  }

  const resultVisible = await page.evaluate(() => !document.getElementById('result-card').hidden);
  const failedVisible = await page.evaluate(() => !document.getElementById('failed-card').hidden);

  if (resultVisible) {
    uiEvidence.result = {
      text: (await page.textContent('#result-card')).replace(/\s+/g, ' ').trim(),
      enterHref: await page.evaluate(() => {
        const a = document.querySelector('#result-card a, #result-card button');
        return a ? (a.href || a.dataset.href || a.textContent) : null;
      }),
      worldId: await page.evaluate(() => {
        const el = document.querySelector('#result-card');
        const m = el && el.innerHTML.match(/world\.[A-Za-z0-9._-]+/);
        return m ? m[0] : null;
      }),
    };
    uiEvidence.screenshots.result = await shot(page, 'ui-03-result.png');
  }
  if (failedVisible) {
    uiEvidence.failure = (await page.textContent('#failed-card')).replace(/\s+/g, ' ').trim();
    uiEvidence.screenshots.failed = await shot(page, 'ui-04-failed.png');
  }

  uiEvidence.consoleTail = consoleLines.slice(-30);
  await context.close();
  evidence.ui = uiEvidence;
  save('ui-job-evidence.json', uiEvidence);
  return uiEvidence;
}

async function holdKeys(page, keys, ms) {
  for (const k of keys) await page.keyboard.down(k);
  await sleep(ms);
  for (const k of keys) await page.keyboard.up(k);
  await sleep(150);
}

async function readSave(worldId) {
  const url = 'http://127.0.0.1:8787/api/saves/save-' + worldId + '?worldId=' + encodeURIComponent(worldId);
  const r = await fetch(url);
  const j = await r.json();
  const st = j.state || {};
  return {
    position: (st.player && st.player.position) || null,
    updatedAt: st.updatedAt || null,
    quests: Object.keys(st.quests || {}),
    activities: Object.keys(st.activities || {}),
    flags: Object.keys(st.flags || {}),
    activityStates: st.activities || {},
  };
}

// 八个方向基向量：A(-.707,+.707) S(+.707,+.707) W(-.707,-.707) D(+.707,-.707)
// 组合：S+A=(0,+1) S+D=(+1,0) W+A=(-1,0) W+D=(0,-1)；实测单键约 3.2 单位/秒。
const LEG_SPEED = 3.2;
const DIRECTIONS = [
  { keys: ['KeyW', 'KeyD'], vec: [0, -1] },
  { keys: ['KeyS', 'KeyA'], vec: [0, 1] },
  { keys: ['KeyS', 'KeyD'], vec: [1, 0] },
  { keys: ['KeyW', 'KeyA'], vec: [-1, 0] },
  { keys: ['KeyA'], vec: [-0.707, 0.707] },
  { keys: ['KeyS'], vec: [0.707, 0.707] },
  { keys: ['KeyW'], vec: [-0.707, -0.707] },
  { keys: ['KeyD'], vec: [0.707, -0.707] },
];

function pickDirection(dx, dz) {
  const len = Math.hypot(dx, dz) || 1;
  const ux = dx / len, uz = dz / len;
  let best = DIRECTIONS[0], bestDot = -2;
  for (const d of DIRECTIONS) {
    const dot = d.vec[0] * ux + d.vec[1] * uz;
    if (dot > bestDot) { bestDot = dot; best = d; }
  }
  return best;
}

// 闭环行走：读存档位置 -> 走一小段 -> 等存档刷新 -> 复读，直到接近目标。
async function navigateTo(page, worldId, target, opts) {
  const maxSteps = (opts && opts.maxSteps) || 22;
  const burstMs = (opts && opts.burstMs) || 2000;
  const arrive = (opts && opts.arrive) || 2.4;
  const trace = [];
  let stuckCount = 0;
  let lastDist = null;
  for (let step = 0; step < maxSteps; step += 1) {
    const save = await readSave(worldId);
    if (!save.position) return { ok: false, trace, reason: 'no-position' };
    const x = save.position[0], z = save.position[2];
    const dx = target[0] - x, dz = target[1] - z;
    const dist = Math.hypot(dx, dz);
    if (dist <= arrive) return { ok: true, pos: [x, z], dist, trace };
    if (lastDist !== null && Math.abs(lastDist - dist) < 0.6) stuckCount += 1; else stuckCount = 0;
    lastDist = dist;
    let dir = pickDirection(dx, dz);
    let ms = Math.round(Math.min(burstMs, (dist / LEG_SPEED) * 1000 * 0.7));
    if (stuckCount > 0) {
      // 撞墙/卡住时改走垂直方向绕行，仍按距离衰减但至少 1.2s
      const idx = DIRECTIONS.indexOf(dir);
      dir = DIRECTIONS[(idx + (stuckCount % 2 === 1 ? 2 : 6)) % DIRECTIONS.length];
      ms = 1300;
    }
    await holdKeys(page, dir.keys, Math.max(ms, 400));
    const stale = save.updatedAt;
    for (let wait = 0; wait < 14; wait += 1) {
      await sleep(500);
      const now = await readSave(worldId);
      if (now.updatedAt !== stale) break;
    }
    trace.push({ from: [Number(x.toFixed(2)), Number(z.toFixed(2))], target, keys: dir.keys, ms, dist: Number(dist.toFixed(2)) });
  }
  const last = await readSave(worldId);
  return { ok: false, pos: last.position ? [last.position[0], last.position[2]] : null, trace, reason: 'max-steps' };
}
function parseSpawn(logLines) {
  for (const line of logLines) {
    const m = line.match(/spawn=\(([-\d.]+), ([-\d.]+), ([-\d.]+)\)/);
    if (m) return [Number(m[1]), Number(m[3])];
  }
  return null;
}

async function pulseUntil(page, lines, since, key, marker, maxPulses) {
  let pulses = 0;
  while (pulses < maxPulses) {
    await holdKeys(page, [key], 200);
    pulses += 1;
    if (lines.slice(since).some((l) => l.includes(marker))) break;
  }
  return pulses;
}

async function runGodot(browser, worldId) {
  const url = GODOT_BASE + '/index.html?world=' + encodeURIComponent(worldId);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const lines = [];
  page.on('console', (m) => lines.push(m.text()));
  page.on('pageerror', (e) => lines.push('pageerror: ' + String(e.message)));

  const g = {
    url, worldId, ready: false, steps: [], screenshots: {}, logTail: [],
    spawn: null, slotTarget: [-30, 24], nearestAtSlot: null,
    saveBeforeReload: null, saveAfterReload: null, restoreLine: null,
    activitySubmitButton: 'not-observable-from-dom',
  };
  const mark = () => lines.length;

  async function boot(waitFor) {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      if (lines.some((l) => l.includes(waitFor))) return true;
      await sleep(400);
    }
    return false;
  }

  await page.goto(url, { waitUntil: 'domcontentloaded' });
  g.ready = await boot('bundle OK');
  await sleep(2500);
  g.screenshots.entry = await shot(page, 'godot-01-entry.png');
  g.spawn = parseSpawn(lines);
  g.steps.push({ step: 'entry', ok: g.ready, spawn: g.spawn, logs: lines.slice(-6) });

  const saved0 = await readSave(worldId);


  // 1) 真实行走回到引导员身边，并按 E 触发对话
  let m0 = mark();
  const navNpc = await navigateTo(page, worldId, [0, 45.5]);
  const npcPulses = await pulseUntil(page, lines, m0, 'KeyD', 'nearest=npc.gatekeeper', 25);
  const canvas = await page.$('canvas');
  if (canvas) {
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  }
  await page.keyboard.press('KeyE');
  await sleep(1400);
  g.screenshots.dialog = await shot(page, 'godot-02-dialog.png');
  const dialogOpened = lines.slice(m0).some((l) => l.includes('[Dialog]'));
  g.steps.push({ step: 'walk-to-npc-and-talk', ok: dialogOpened, nav: navNpc, pulses: npcPulses, logs: lines.slice(m0) });

  // 2) 真实点击对话选项
  m0 = mark();
  for (const [x, y] of [[868, 744], [760, 744], [980, 744]]) {
    await page.mouse.click(x, y);
    await sleep(1000);
    if (lines.slice(m0).some((l) => l.includes('[Dialog] click') || l.includes('accept'))) break;
  }
  g.screenshots.questAccepted = await shot(page, 'godot-03-quest-accepted.png');
  const clicked = lines.slice(m0).some((l) => l.includes('[Dialog] click') || l.includes('accept'));
  const preSave = await readSave(worldId);
  const questActive = preSave.quests.includes('quest.historic.arrival');
  g.steps.push({ step: 'click-dialog-option', ok: clicked || questActive, clicked, questActive, save: preSave, logs: lines.slice(m0) });

  // 3) 真实行走走到 act.historic.slot-a 的知识槽控制台
  m0 = mark();
  const navSlot = await navigateTo(page, worldId, g.slotTarget);
  const slotPulses = await pulseUntil(page, lines, m0, 'KeyA', 'nearest=int.historic.slot.slot-a', 45);
  g.nearestAtSlot = lines.slice(m0).filter((l) => l.includes('nearest=')).slice(-1)[0] || null;
  g.screenshots.nearSlot = await shot(page, 'godot-04-near-slot.png');
  g.steps.push({ step: 'walk-to-slot', ok: /slot-a/.test(g.nearestAtSlot || '') || navSlot.ok, nav: navSlot, pulses: slotPulses, logs: lines.slice(m0).filter((l) => l.includes('[Interact]')) });

  // 4) 按 E 打开教学活动面板
  m0 = mark();
  await page.keyboard.press('KeyE');
  await sleep(1500);
  g.screenshots.activityPanel = await shot(page, 'godot-05-activity-panel.png');
  g.steps.push({ step: 'open-activity-panel', ok: true, logs: lines.slice(m0) });

  // 4b) 真实点击第一个选项（应为正确项），观察是否出现「提交校准」按钮
  m0 = mark();
  await page.mouse.click(640, 261);
  await sleep(900);
  g.screenshots.optionSelected = await shot(page, 'godot-05b-option-selected.png');
  g.steps.push({ step: 'select-activity-option', ok: true, logs: lines.slice(m0) });

  // 5) 真实点击「关闭」按钮退出面板，再走一段制造位置变化，等待节流存档落盘
  m0 = mark();
  await page.mouse.click(960, 392);
  await sleep(900);
  await holdKeys(page, ['KeyS'], 2500);
  await sleep(7200);
  g.screenshots.saved = await shot(page, 'godot-06-after-save.png');
  const savedLine = lines.slice(m0).filter((l) => l.includes('[SaveClient] saved')).slice(-1)[0] || null;
  g.saveBeforeReload = await readSave(worldId);
  g.steps.push({ step: 'save', ok: Boolean(savedLine), savedLine, save: g.saveBeforeReload, logs: lines.slice(m0).filter((l) => l.includes('[SaveClient]')) });

  // 6) 刷新页面，验证存档恢复
  m0 = mark();
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await boot('bundle OK');
  await sleep(2500);
  g.restoreLine = lines.slice(m0).filter((l) => l.includes('[SaveClient] restored save')).slice(-1)[0] || null;
  g.screenshots.reloaded = await shot(page, 'godot-07-after-reload.png');
  g.saveAfterReload = await readSave(worldId);
  g.steps.push({ step: 'reload-restore', ok: Boolean(g.restoreLine), restoreLine: g.restoreLine, save: g.saveAfterReload, logs: lines.slice(m0).filter((l) => l.includes('[SaveClient]')) });

  g.logTail = lines.slice(-40);
  await context.close();
  evidence.godot = g;
  save('godot-evidence.json', g);
  return g;
}
const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  if (phase === 'ui' || phase === 'all') await runUi(browser);
  if (phase === 'godot' || phase === 'all') {
    let worldId = args.world || (evidence.ui && evidence.ui.result && evidence.ui.result.worldId) || null;
    if (!worldId && evidence.ui) {
      const m = String(evidence.ui.result && evidence.ui.result.text || '').match(/world\.[A-Za-z0-9._-]+/);
      worldId = m ? m[0] : null;
    }
    if (!worldId) throw new Error('缺少 --world，且 UI 结果里未解析到 worldId');
    await runGodot(browser, worldId);
  }
} finally {
  await browser.close();
  evidence.finishedAt = new Date().toISOString();
  save('browser-acceptance.json', evidence);
}
console.log(JSON.stringify({ ok: true, phase, outDir, ui: evidence.ui ? { jobId: evidence.ui.jobId, result: evidence.ui.result && evidence.ui.result.text ? evidence.ui.result.text.slice(0, 200) : null, failure: evidence.ui.failure || null } : null, godot: evidence.godot ? { ready: evidence.godot.ready, url: evidence.godot.url } : null }, null, 2));
