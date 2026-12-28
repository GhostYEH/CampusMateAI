import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generate } from '../lib/pipeline.mjs';
import { resolveWorldShell } from '../world/map-designer.mjs';

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'world-shell-'));
}

const PENDULUM = `# 单摆周期
学科：物理
课时：20 分钟

## 第一章 计时方法
### 知识点
- 单摆周期是摆球完成一次完整往返的时间，可以用秒表示。

## 第二章 测量摆长
### 知识点
- 摆长是悬点到摆球球心的距离，应把摆球半径计入长度。

## 第三章 保持条件
### 知识点
- 改变摆长时保持小摆角和摆球质量相同，比较每组得到的周期。
`;

const EVIDENCE = `# 历史材料如何区分出处
学科：历史
课时：20 分钟

## 第一章 阅读史料
### 1.1 同时代日记
- 当事人在事件发生期间写下的日记能提供亲历视角，但也会受作者所处位置影响。

### 1.2 回忆录
- 回忆录是在事后回顾个人经历的材料，记忆偏差和写作目的都可能影响细节。

### 1.3 交叉核对
- 用不同来源的材料互相核对，同一细节如果独立出现，证据通常更可靠。
`;

test('固定世界骨架按课程类型自动匹配', () => {
  const lab = resolveWorldShell({ subjectArea: 'physics' }, { practice: { kind: 'comparison' } }, 'fixed');
  assert.equal(lab.shellId, 'shell.campus-lab');
  const archive = resolveWorldShell({ subjectArea: 'history' }, { practice: { kind: 'classification' } }, 'fixed');
  assert.equal(archive.shellId, 'shell.archive-court');
  const general = resolveWorldShell({ subjectArea: 'language' }, { practice: { kind: 'classification' } }, 'fixed');
  assert.equal(general.shellId, 'shell.campus-general');
  assert.equal(resolveWorldShell({ subjectArea: 'physics' }, { practice: { kind: 'comparison' } }, 'random'), null);

  const masterLab = resolveWorldShell({ subjectArea: 'physics' }, { practice: { kind: 'comparison' } }, 'master');
  assert.equal(masterLab.shellId, 'shell.master.lab');
  assert.equal(masterLab.sites.length, 13);
  const masterArchive = resolveWorldShell({ subjectArea: 'history' }, { practice: { kind: 'classification' } }, 'master');
  assert.equal(masterArchive.shellId, 'shell.master.archive');
  const masterWorkshop = resolveWorldShell({ subjectArea: 'engineering' }, { practice: { kind: 'procedure' } }, 'master');
  assert.equal(masterWorkshop.shellId, 'shell.master.workshop');
  const masterGeneral = resolveWorldShell({ subjectArea: 'language' }, { practice: { kind: 'classification' } }, 'master');
  assert.equal(masterGeneral.shellId, 'shell.master.general');
  assert.equal(masterArchive.shellHash, masterLab.shellHash);
  assert.equal(masterWorkshop.shellHash, masterLab.shellHash);
  assert.equal(masterGeneral.shellHash, masterLab.shellHash);
});

test('不同课程共用同一张地图：几何与路径完全一致，内容不同', async () => {
  const root = tempDir();
  const pendulumInput = path.join(root, 'pendulum.md');
  const evidenceInput = path.join(root, 'evidence.md');
  fs.writeFileSync(pendulumInput, PENDULUM, 'utf8');
  fs.writeFileSync(evidenceInput, EVIDENCE, 'utf8');

  const pendulum = await generate(pendulumInput, {
    out: path.join(root, 'out-pendulum'),
    mode: 'deterministic',
    worldShell: 'shell.campus-general',
  });
  assert.equal(pendulum.ok, true, JSON.stringify(pendulum.error));

  const evidence = await generate(evidenceInput, {
    out: path.join(root, 'out-evidence'),
    mode: 'deterministic',
    worldShell: 'shell.campus-general',
  });
  assert.equal(evidence.ok, true, JSON.stringify(evidence.error));

  assert.equal(pendulum.worldShell, 'shell.campus-general');
  assert.equal(evidence.worldShell, 'shell.campus-general');
  assert.equal(pendulum.fixedMap, true);
  assert.equal(evidence.fixedMap, true);
  assert.equal(pendulum.geometryHash, evidence.geometryHash);

  const a = JSON.parse(fs.readFileSync(pendulum.bundlePath, 'utf8')).worldSpec;
  const b = JSON.parse(fs.readFileSync(evidence.bundlePath, 'utf8')).worldSpec;

  assert.deepEqual(a.paths.map((item) => ({ id: item.pathId, points: item.points })), b.paths.map((item) => ({ id: item.pathId, points: item.points })));
  assert.deepEqual(a.spawnPoints, b.spawnPoints);
  assert.deepEqual(a.regions.map((item) => item.bounds), b.regions.map((item) => item.bounds));
  assert.deepEqual(a.buildings.map((item) => item.footprint), b.buildings.map((item) => item.footprint));

  assert.notEqual(a.title, b.title);
  assert.notDeepEqual(a.quests.map((item) => item.title), b.quests.map((item) => item.title));
});

test('全场景预制校园：所有建筑到场，不同主线共用同一张总图，未用建筑锁门', async () => {
  const root = tempDir();
  const pendulumInput = path.join(root, 'pendulum.md');
  const evidenceInput = path.join(root, 'evidence.md');
  fs.writeFileSync(pendulumInput, PENDULUM, 'utf8');
  fs.writeFileSync(evidenceInput, EVIDENCE, 'utf8');

  const lab = await generate(pendulumInput, {
    out: path.join(root, 'out-master-lab'),
    mode: 'deterministic',
    worldShell: 'shell.master.lab',
  });
  assert.equal(lab.ok, true, JSON.stringify(lab.error));

  const archive = await generate(evidenceInput, {
    out: path.join(root, 'out-master-archive'),
    mode: 'deterministic',
    worldShell: 'shell.master.archive',
  });
  assert.equal(archive.ok, true, JSON.stringify(archive.error));

  assert.equal(lab.geometryHash, archive.geometryHash);
  assert.equal(lab.mapDesign.shellHash, archive.mapDesign.shellHash);
  assert.equal(lab.worldShell, 'shell.master.lab');
  assert.equal(archive.worldShell, 'shell.master.archive');

  const a = JSON.parse(fs.readFileSync(lab.bundlePath, 'utf8')).worldSpec;
  const b = JSON.parse(fs.readFileSync(archive.bundlePath, 'utf8')).worldSpec;

  assert.equal(a.buildings.length, 13);
  assert.equal(a.interiors.length, 9);
  assert.equal(a.paths.length, 17);
  assert.deepEqual(a.paths.map((item) => item.points), b.paths.map((item) => item.points));
  assert.deepEqual(a.spawnPoints, b.spawnPoints);

  const assets = new Set(a.buildings.flatMap((item) => item.assetRefs));
  for (const asset of ['arch.house-01', 'arch.library-01', 'arch.laboratory-01',
    'arch.research-center-01', 'arch.workshop-01', 'arch.tower-01']) {
    assert.equal(assets.has(asset), true, `缺少建筑资产 ${asset}`);
  }

  const unlocked = (world) => world.portals
    .filter((portal) => portal.extensions?.locked !== true)
    .map((portal) => portal.portalId);
  assert.deepEqual(unlocked(a), ['portal.course.lab-east.entry', 'portal.course.lab-east.exit']);
  assert.deepEqual(unlocked(b), ['portal.course.archive-northwest.entry', 'portal.course.archive-northwest.exit']);
  assert.equal(a.extensions.masterMap.activeSites.practice, 'lab-east');
  assert.equal(b.extensions.masterMap.activeSites.practice, 'archive-northwest');
  assert.equal(a.extensions.masterMap.totalSites, 13);
  assert.equal(b.extensions.masterMap.totalSites, 13);
});
