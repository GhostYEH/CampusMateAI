import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const reactRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => readFile(path.join(reactRoot, file), "utf8");

const AGENT_ENTRIES = [
  ["期末复习", "/agent/final-review"],
  ["课程研究", "/agent/course-research"],
  ["通知事务", "/agent/notice-workflow"],
];

test("React campus guide exposes the three agent workbench entries", async () => {
  const hero = await read("src/components/campus/CampusGuide.jsx");

  for (const [label, href] of AGENT_ENTRIES) {
    assert.match(hero, new RegExp(href.replace(/\//g, "\\/")), `缺少入口路径 ${href}`);
    assert.match(hero, new RegExp(`label: "${label}"`), `缺少入口文案 ${label}`);
  }
  assert.match(hero, /aria-label="校园直达"/);
  assert.match(hero, /directLinks\.map\(entry => <button/);
  assert.match(hero, /onNavigate\(entry\.path\)/);
});

test("React home actually mounts the hero with a working navigate handler", async () => {
  const homePage = await read("src/pages/HomePage.jsx");

  assert.match(homePage, /import SylvaCampusOverview/);
  assert.match(homePage, /<SylvaCampusOverview/);
  assert.match(homePage, /onNavigate=\{handleNavigate\}/);
  assert.match(homePage, /function handleNavigate\(path\) \{ navigate\(path\); \}/);
});

test("React app registers the agent workbench routes", async () => {
  const app = await read("src/App.jsx");

  for (const [, href] of AGENT_ENTRIES) {
    assert.match(app, new RegExp(`path="${href.replace(/\//g, "\\/")}"`), `缺少路由 ${href}`);
  }
});

test("React footer links every agent workbench", async () => {
  const footer = await read("src/components/HomeFooter.jsx");

  assert.match(footer, /Agent 工作台/);
  for (const [label, href] of AGENT_ENTRIES) {
    assert.match(footer, new RegExp(`\\["${label}", "${href.replace(/\//g, "\\/")}"\\]`), `页脚缺少 ${label}`);
  }
});

test("map keeps the former toolbar destinations inside the guide", async () => {
  const shell = await read("src/components/AppShell.jsx");
  const guide = await read("src/components/campus/CampusGuide.jsx");
  assert.match(shell, /!isCampusMap && <FloatingNav/);
  assert.match(guide, /navItems\.filter/);
  assert.match(guide, /selectPanel\("direct"\)/);
});
