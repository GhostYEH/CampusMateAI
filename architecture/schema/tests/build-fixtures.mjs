#!/usr/bin/env node
/**
 * build-fixtures.mjs — 由真实 photosynthesis bundle 派生负样本夹具。
 * 可重复执行：每次从编译器产物重新克隆并变异，不手改夹具字节。
 * 除 bad-spec-hash 外，变异后按编译器同一套稳定序列化重算 specHash，
 * 使每个夹具只暴露其目标缺陷，避免哈希噪声干扰断言。
 *
 * 用法：node architecture/schema/tests/build-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..', '..', '..');
const SRC_BUNDLE = path.join(REPO_ROOT, 'architecture/world-generation/build/world.photosynthesis-001/bundle.json');
const OUT_DIR = path.join(HERE, 'fixtures');

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

/** 与 compile-bundle.mjs / validate-world.mjs 一致的稳定序列化：对象键排序、数组保序。 */
function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

function rehash(bundle) {
  bundle.specHash = crypto.createHash('sha256').update(canonical(bundle.worldSpec), 'utf8').digest('hex');
}

const base = JSON.parse(fs.readFileSync(SRC_BUNDLE, 'utf8'));
const fixtures = {};

// 1. 坏 bundleVersion 常量
{
  const b = clone(base);
  b.bundleVersion = 'runtime-world-bundle/9.9';
  rehash(b);
  fixtures['bad-bundle-version.json'] = b;
}

// 2. specHash 重算不匹配（本夹具保留被篡改的哈希，不重算）
{
  const b = clone(base);
  b.specHash = '0'.repeat(64);
  fixtures['bad-spec-hash.json'] = b;
}

// 3. assetReference 指向 manifest 中不存在的资产
{
  const b = clone(base);
  b.worldSpec.assetReferences[0].assetId = 'env.missing-99';
  rehash(b);
  fixtures['bad-asset-missing.json'] = b;
}

// 4. quest 发布者指向不存在的 NPC
{
  const b = clone(base);
  b.worldSpec.quests[0].giver = 'npc.nobody';
  rehash(b);
  fixtures['bad-quest-npc.json'] = b;
}

// 5. 传送门端点指向不存在的 spawn
{
  const b = clone(base);
  b.worldSpec.portals[0].to.spawn = 'spawn.nobody';
  rehash(b);
  fixtures['bad-portal-spawn.json'] = b;
}

// 6. 室内未在 interiorSceneMap 中映射
{
  const b = clone(base);
  delete b.interiorSceneMap['interior.chloroplast-lab'];
  rehash(b);
  fixtures['bad-interior-unmapped.json'] = b;
}

// 7. worldRevision 与 worldSpec.revision 不一致
{
  const b = clone(base);
  b.worldRevision = 99;
  rehash(b);
  fixtures['bad-revision-mismatch.json'] = b;
}

// 8. appliedPatches revision 非严格单调递增
{
  const b = clone(base);
  b.appliedPatches = [
    { patchId: 'patch.a', revision: 2, appliedAt: '2026-12-06T02:00:00.000Z' },
    { patchId: 'patch.b', revision: 1, appliedAt: '2026-12-06T03:00:00.000Z' },
  ];
  rehash(b);
  fixtures['bad-patch-nonmonotonic.json'] = b;
}

// 9. entryScene.spawnId 不存在于 spawnPoints
{
  const b = clone(base);
  b.entryScene.spawnId = 'spawn.nobody';
  rehash(b);
  fixtures['bad-entry-spawn.json'] = b;
}

// 10. bundle.worldId 与 worldSpec.worldId 不一致
{
  const b = clone(base);
  b.worldId = 'world.other-course';
  rehash(b);
  fixtures['bad-worldid-mismatch.json'] = b;
}

// 11. bundle.courseId 与 worldSpec.courseId 不一致
{
  const b = clone(base);
  b.courseId = 'course.other';
  rehash(b);
  fixtures['bad-courseid-mismatch.json'] = b;
}

// 12. bundle.chapterId 与 worldSpec.chapterId 不一致
{
  const b = clone(base);
  b.chapterId = 'chap.other';
  rehash(b);
  fixtures['bad-chapterid-mismatch.json'] = b;
}

// 13. assetId 双分隔符 → 违反 A1 段模式
{
  const b = clone(base);
  b.assetManifest.assets[0].id = 'nat..bush';
  rehash(b);
  fixtures['bad-id-double-sep.json'] = b;
}

// 14. glb 走旧 approved/ 路径且 basename 与 slug 不符 → ASSET-005
{
  const b = clone(base);
  b.assetManifest.assets[0].files.glb = 'approved/environment/wrong-name.glb';
  rehash(b);
  fixtures['bad-glb-approved.json'] = b;
}

// 15. runtime.collision 为数字 → 违反 A2 oneOf
{
  const b = clone(base);
  b.assetManifest.assets[0].runtime.collision = 5;
  rehash(b);
  fixtures['bad-collision-number.json'] = b;
}

// 16. entryScene 为 null → BUNDLE-019
{
  const b = clone(base);
  b.entryScene = null;
  rehash(b);
  fixtures['bad-entryscene-null.json'] = b;
}

// 17. 正样本：连字符 assetId + collision object + models/ glb
{
  const b = clone(base);
  const oldId = b.assetManifest.assets[0].id;
  const a = b.assetManifest.assets[0];
  a.id = 'nat-rock-a';
  a.slug = 'nat-rock-a';
  a.files.glb = 'models/nat-rock-a.glb';
  a.runtime.collision = { type: 'box', size: [1, 1, 1] };
  a.sourceAssetId = oldId;
  a.aliases = [oldId];
  // 同步 worldSpec 内全部对旧 id 的引用，避免悬空引用级联报错
  const repl = (v) => {
    if (typeof v === 'string') return v === oldId ? 'nat-rock-a' : v;
    if (Array.isArray(v)) return v.map(repl);
    if (v && typeof v === 'object') { for (const k of Object.keys(v)) v[k] = repl(v[k]); }
    return v;
  };
  repl(b.worldSpec);
  rehash(b);
  fixtures['good-hyphen-asset.json'] = b;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [name, doc] of Object.entries(fixtures)) {
  fs.writeFileSync(path.join(OUT_DIR, name), JSON.stringify(doc, null, 2) + '\n', 'utf8');
  console.log('[fixture] ' + name);
}
console.log('共写出 ' + Object.keys(fixtures).length + ' 个夹具到 ' + OUT_DIR);
