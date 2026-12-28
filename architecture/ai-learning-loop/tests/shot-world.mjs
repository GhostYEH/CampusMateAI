#!/usr/bin/env node
/**
 * shot-world.mjs — 真实 Godot Web 运行时加载证据采集（无头 Chromium + swiftshader）。
 *
 * 用法：
 *   node architecture/ai-learning-loop/tests/shot-world.mjs --world <worldId> --name <label> [--out <dir>]
 *        [--wait 12000] [--url http://127.0.0.1:8777]
 *
 * 产出：
 *   <out>/<label>.png            真实帧截图
 *   <out>/<label>.log.json       控制台日志 + 判定结果（loaded / errors / worldLines）
 *
 * 判定（loaded=true 的条件）：
 *   - 无 pageerror；
 *   - 控制台出现 WorldAdapter / bundle / outdoor ready / mode= 之一；
 *   - 截图文件大小 > 20KB（排除纯黑/空帧）。
 *
 * 只读：不修改任何世界数据，不重启服务。
 */
import { chromium } from '../../../world-design-app/node_modules/playwright/index.mjs';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const a = { wait: 12000, url: 'http://127.0.0.1:8777', out: null, name: null, world: null };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (k === '--world') a.world = argv[++i];
    else if (k === '--name') a.name = argv[++i];
    else if (k === '--out') a.out = argv[++i];
    else if (k === '--wait') a.wait = Number(argv[++i]);
    else if (k === '--url') a.url = argv[++i];
  }
  return a;
}

const args = parseArgs(process.argv.slice(2));
if (!args.world || !args.name) {
  console.error('用法: node shot-world.mjs --world <worldId> --name <label> [--out <dir>] [--wait ms]');
  process.exit(2);
}

const OUT = resolve(args.out || resolve(__dirname, '..', '..', '..', 'integration/ai-learning-loop/evidence/screenshots'));
mkdirSync(OUT, { recursive: true });

const url = `${args.url}/index.html?world=${encodeURIComponent(args.world)}`;
const png = resolve(OUT, `${args.name}.png`);
const logPath = resolve(OUT, `${args.name}.log.json`);

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=swiftshader', '--disable-gpu-sandbox', '--no-sandbox'],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const logs = [];
const errors = [];
page.on('console', (msg) => {
  const line = `[${msg.type()}] ${msg.text()}`;
  logs.push(line);
  if (msg.type() === 'error') errors.push(line);
});
page.on('pageerror', (err) => errors.push(`[pageerror] ${String(err)}`));

const started = Date.now();
let gotoError = null;
try {
  await page.goto(url, { waitUntil: 'load', timeout: 45000 });
  await page.waitForTimeout(args.wait);
  await page.screenshot({ path: png, fullPage: false });
} catch (err) {
  gotoError = String(err?.message || err);
}
let bytes = 0;
try { bytes = statSync(png).size; } catch { bytes = 0; }
await browser.close();

const worldLines = logs.filter((l) => /WorldAdapter|bundle|outdoor ready|mode=|SaveClient|worldId/i.test(l));
const loaded = !gotoError && errors.filter((e) => e.includes('[pageerror]')).length === 0 && worldLines.length > 0 && bytes > 20 * 1024;

const report = {
  ok: loaded,
  worldId: args.world,
  label: args.name,
  url,
  screenshot: png,
  screenshotBytes: bytes,
  elapsedMs: Date.now() - started,
  gotoError,
  pageErrors: errors.filter((e) => e.includes('[pageerror]')),
  consoleErrors: errors.filter((e) => e.includes('[error]')),
  worldLines: worldLines.slice(0, 40),
  loading: /Loading|下载|progress/i.test(logs.join('\n')),
  capturedAt: new Date().toISOString(),
};
writeFileSync(logPath, JSON.stringify(report, null, 2), 'utf8');
console.log(JSON.stringify({ ok: loaded, worldId: args.world, screenshot: png, bytes, log: logPath, worldLines: worldLines.slice(0, 6) }, null, 2));
process.exitCode = loaded ? 0 : 1;

