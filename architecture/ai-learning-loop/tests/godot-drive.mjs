import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const PLAYWRIGHT = path.join(ROOT, 'world-design-app/node_modules/playwright/index.mjs');
const outDir = path.join(ROOT, 'integration', 'ai-learning-loop', 'evidence', 'browser');
fs.mkdirSync(outDir, { recursive: true });

const argv = process.argv.slice(2);
let worldId = 'world.world-modern-history';
const cmds = [];
let i = 0;
while (i < argv.length) {
  const k = argv[i++];
  if (k === '--world') { worldId = argv[i++]; continue; }
  if (k === '--ready') { cmds.push({ cmd: 'ready' }); continue; }
  if (k === '--shot') { cmds.push({ cmd: 'shot', name: argv[i++] }); continue; }
  if (k === '--click') { const [x, y] = argv[i++].split(',').map(Number); cmds.push({ cmd: 'click', x, y }); continue; }
  if (k === '--key') { cmds.push({ cmd: 'key', key: argv[i++] }); continue; }
  if (k === '--hold') { const key = argv[i++]; const ms = Number(argv[i++]); cmds.push({ cmd: 'hold', key, ms }); continue; }
  if (k === '--wait') { cmds.push({ cmd: 'wait', ms: Number(argv[i++]) }); continue; }
  if (k === '--walkuntil') { const key = argv[i++]; const target = argv[i++]; const max = Number(argv[i++]); cmds.push({ cmd: 'walkuntil', key, target, max }); continue; }  if (k === '--apipos') { cmds.push({ cmd: 'apipos' }); continue; }
  if (k === '--ls') { cmds.push({ cmd: 'ls' }); continue; }
  if (k === '--pos') { cmds.push({ cmd: 'pos' }); continue; }
  if (k === '--upload') { cmds.push({ cmd: 'upload', file: argv[i++] }); continue; }
  throw new Error('unknown arg ' + k);
}

const { chromium } = await import(pathToFileURL(PLAYWRIGHT).href);
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const lines = [];
page.on('console', (m) => lines.push(m.text()));
page.on('pageerror', (e) => lines.push('pageerror: ' + String(e.message)));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = { worldId, steps: [] };
let cursor = 0;

await page.goto((process.env.HEWAN_STUDIO_URL || 'http://127.0.0.1:18948') + '/play/index.html?world=' + encodeURIComponent(worldId), { waitUntil: 'domcontentloaded' });

for (const c of cmds) {
  const before = cursor;
  if (c.cmd === 'ready') {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      if (lines.some((l) => l.includes('bundle OK'))) break;
      await sleep(400);
    }
    await sleep(2500);
    report.steps.push({ step: 'ready', newLogs: lines.slice(before) });
  } else if (c.cmd === 'shot') {
    const f = path.join(outDir, c.name + '.png');
    await page.screenshot({ path: f, fullPage: false });
    report.steps.push({ step: c.name, shot: f, newLogs: lines.slice(before) });
  } else if (c.cmd === 'click') {
    await page.mouse.click(c.x, c.y);
    await sleep(900);
    report.steps.push({ step: `click ${c.x},${c.y}`, newLogs: lines.slice(before) });
  } else if (c.cmd === 'key') {
    await page.keyboard.press(c.key);
    await sleep(900);
    report.steps.push({ step: `key ${c.key}`, newLogs: lines.slice(before) });
  } else if (c.cmd === 'hold') {
    const keys = c.key.split('+');
    for (const k of keys) await page.keyboard.down(k);
    await sleep(c.ms);
    for (const k of keys) await page.keyboard.up(k);
    await sleep(700);
    report.steps.push({ step: `hold ${c.key} ${c.ms}ms`, newLogs: lines.slice(before) });
  } else if (c.cmd === 'wait') {
    await sleep(c.ms);
    report.steps.push({ step: `wait ${c.ms}ms`, newLogs: lines.slice(before) });
  } else if (c.cmd === 'walkuntil') {
    const keys = c.key.split('+');
    let pulses = 0;
    while (pulses < c.max) {
      for (const k of keys) await page.keyboard.down(k);
      await sleep(250);
      for (const k of keys) await page.keyboard.up(k);
      await sleep(120);
      pulses += 1;
      if (lines.slice(before).some((l) => l.includes('nearest=' + c.target))) break;
    }
    await sleep(600);
    report.steps.push({ step: `walkuntil ${c.target} pulses=${pulses}`, newLogs: lines.slice(before), pulses });  } else if (c.cmd === 'apipos') {
    const u = 'http://127.0.0.1:8787/api/saves/save-' + worldId + '?worldId=' + encodeURIComponent(worldId);
    let out = { pos: null };
    try {
      const r = await fetch(u);
      const j = await r.json();
      const st = j.state || {};
      out = { pos: st.player && st.player.position, updatedAt: st.updatedAt, quests: Object.keys(st.quests || {}), activities: Object.keys(st.activities || {}), flags: Object.keys(st.flags || {}) };
    } catch (e) { out = { error: String(e.message) }; }
    console.log('  APIPOS ' + JSON.stringify(out));
    report.steps.push({ step: 'apipos', ...out, newLogs: lines.slice(before) });  } else if (c.cmd === 'ls') {
    const keys = await page.evaluate(() => Object.keys(localStorage));
    const dump = {};
    for (const key of keys) {
      const raw = await page.evaluate((k) => localStorage.getItem(k), key);
      dump[key] = String(raw).slice(0, 160);
    }
    console.log('  LS ' + JSON.stringify(dump));
    report.steps.push({ step: 'ls', keys, newLogs: lines.slice(before) });  } else if (c.cmd === 'pos') {
    const raw = await page.evaluate((key) => localStorage.getItem(key), 'godot-save-' + worldId);
    let pos = null; let q = null; let a = null;
    try {
      const s = JSON.parse(raw || '{}');
      pos = s.player && s.player.position; q = s.quests ? Object.keys(s.quests).length : 0; a = s.activities ? Object.keys(s.activities).length : 0;
    } catch (e) { pos = 'parse-fail'; }
    console.log('  POS ' + JSON.stringify(pos) + ' quests=' + q + ' activities=' + a);
    report.steps.push({ step: 'pos', pos, quests: q, activities: a, newLogs: lines.slice(before) });  } else if (c.cmd === 'upload') {
    await page.setInputFiles('#file-input', c.file);
    report.steps.push({ step: 'upload ' + c.file, newLogs: lines.slice(before) });
  }
  cursor = lines.length;
  const last = report.steps[report.steps.length - 1];
  const interesting = (last.newLogs || []).filter((l) => /\[(Interact|Dialog|Quest|QuestRuntime|Activity|SaveClient|Teaching|Scene)\]/.test(l));
  if (interesting.length) console.log('  ' + interesting.join('\n  '));
}

fs.writeFileSync(path.join(outDir, 'godot-drive.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('DONE steps=' + report.steps.length + ' logLines=' + lines.length);
await browser.close();