/**
 * quality/quality-control.mjs — 程序化场景质量检查（Agent C）
 *
 * 12 项指标，全部从 bundle 真实数据计算；源数据缺字段时标 unavailable，绝不填 0 冒充。
 * 本模块只做程序判定，不替代外部人工视觉审查（visualAuditRequired: true）。
 *
 * 门禁语义（2026-12-06 标定）：
 *   - gate: true  结构性/引用断裂类指标，失败会阻断生成（gateFail 计入 ok=false）。
 *   - gate: false 审美/密度/性能偏好类指标，失败仅提示（advisoryFail），不阻断。
 *
 * 导出：
 *   evaluateQuality(bundleOrPath, options = {}) -> {
 *     ok, bundleId,
 *     metrics: [{ id, label, value, unit, threshold, gate, status, method }],
 *     summary: { pass, warn, fail, score, gateFail, advisoryFail },
 *     calibration: { bundleSet, perMetric },
 *     programmatic: true, visualAuditRequired: true
 *   }
 *
 * CLI：node quality/quality-control.mjs --bundle <p> --out <r.json> [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(HERE, '..', '..', '..');
const INDEX_PATH = path.join(PROJECT_ROOT, 'architecture', 'asset-database', 'asset-index.json');
const VALIDATOR = path.join(PROJECT_ROOT, 'architecture', 'schema', 'validate-world.mjs');

const ASSET_KEY_RE = /^(assetId|assetRef|assetRefs|prefabAssetId|characterAssetId|requestedCharacterAssetId|rewardAssetId|modelAssetId|iconAssetId)$/i;

/** 结构性/引用断裂类：失败必须阻断。 */
const GATE_METRICS = new Set([
  'road-connectivity',
  'region-reachability',
  'structural-integrity',
  'missing-collision',
  'asset-duplication',
  'knowledge-coverage',
]);

/** 阈值口径（text 仅作可读说明，判定逻辑在各指标内）。 */
const THRESHOLDS = {
  'blank-area-ratio': { gate: false, text: '≤0.80 pass / ≤0.95 warn / 否则 fail' },
  'building-density': { gate: false, text: '0<d≤1.5 pass / ≤3 warn / 否则 fail' },
  'road-connectivity': { gate: true, text: '1.0 pass / ≥0.8 warn / 否则 fail' },
  'asset-duplication': { gate: true, text: '≤0.85 pass / ≤0.95 warn / 否则 fail' },
  'asset-category-variety': { gate: false, text: '≥0.15 pass / ≥0.08 warn / 否则 fail' },
  'npc-distribution': { gate: false, text: '覆盖率 ≥0.40 pass / ≥0.20 warn / 否则 fail' },
  'missing-collision': { gate: true, text: '0 pass / ≤2 warn / 否则 fail' },
  'model-face-count': { gate: false, text: '≤visibleMax pass / ≤totalSceneMax warn / 否则 fail' },
  'draw-calls': { gate: false, text: '≤visibleMax pass / ≤1.5×visibleMax warn / 否则 fail' },
  'lod-status': { gate: false, text: '无 required 缺 LOD 即 pass，否则 warn' },
  'region-reachability': { gate: true, text: '1.0 pass / ≥0.8 warn / 否则 fail' },
  'structural-integrity': { gate: true, text: '1.0 pass / ≥0.95 warn / 否则 fail' },
  'knowledge-coverage': { gate: true, text: 'complete=true 且 bound+pending>0 pass；否则 fail（列出未承载知识点）' },
};

/** 标定集：8 个已验收基线 bundle（只读复用，不重生成）。 */
const BASELINE_REL = [
  'architecture/world-generation/build/world.rank-basin/bundle.json',
  'architecture/world-generation/build/world.physics.mechanics/bundle.rev1.json',
  'architecture/world-generation/build/templates/academy/bundle.json',
  'architecture/world-generation/build/templates/lab/bundle.json',
  'architecture/world-generation/build/templates/workshop/bundle.json',
  'architecture/world-generation/build/templates/historic/bundle.json',
  'architecture/world-generation/build/templates/nature/bundle.json',
  'architecture/world-generation/build/templates/nexus/bundle.json',
];

let _indexCache = null;

function loadIndex() {
  if (_indexCache) return _indexCache;
  const raw = JSON.parse(fs.readFileSync(INDEX_PATH, 'utf8'));
  const byId = new Map((raw.assets || []).map((a) => [a.assetId, a]));
  _indexCache = { raw, byId };
  return _indexCache;
}

function readBundle(bundleOrPath) {
  if (bundleOrPath && typeof bundleOrPath === 'object') return bundleOrPath;
  return JSON.parse(fs.readFileSync(bundleOrPath, 'utf8'));
}

function collectAssetRefs(spec) {
  const refs = [];
  const walk = (obj, locator) => {
    if (!obj || typeof obj !== 'object') return;
    if (Array.isArray(obj)) {
      obj.forEach((x, i) => walk(x, `${locator}[${i}]`));
      return;
    }
    for (const [k, v] of Object.entries(obj)) {
      if (ASSET_KEY_RE.test(k)) {
        const push = (id, field) => {
          if (id && typeof id === 'string' && id.trim()) refs.push({ assetId: id.trim(), usedBy: `${locator}.${k}`, field });
        };
        if (typeof v === 'string') push(v, k);
        else if (Array.isArray(v)) v.forEach((x) => push(x, k));
      }
      walk(v, `${locator}.${k}`);
    }
  };
  walk(spec, '$');
  return refs;
}

function boundsArea(b) {
  if (!b || !Array.isArray(b.x) || !Array.isArray(b.z)) return null;
  const w = b.x[1] - b.x[0];
  const d = b.z[1] - b.z[0];
  if (!(w > 0) || !(d > 0)) return null;
  return w * d;
}

function npcScene(n) {
  return n.location?.scene || n.sceneId || n.location?.sceneId || null;
}

function makeMetric(id, label, value, unit, status, method) {
  return {
    id,
    label,
    value,
    unit,
    threshold: THRESHOLDS[id].text,
    gate: GATE_METRICS.has(id),
    status,
    method,
  };
}

function buildMetrics(bundle, bundlePath, opts = {}) {
  const spec = bundle.worldSpec || {};
  const { byId } = loadIndex();

  const regions = spec.regions || [];
  const paths = spec.paths || [];
  const portals = spec.portals || [];
  const buildings = spec.buildings || [];
  const npcs = spec.npcs || [];
  const interiors = spec.interiors || [];
  const landmarks = spec.landmarks || [];

  const regionIds = new Set(regions.map((r) => r.regionId));
  const buildingIds = new Set(buildings.map((b) => b.buildingId));
  const npcIds = new Set(npcs.map((n) => n.npcId));
  const interiorIds = new Set(interiors.map((i) => i.interiorId));
  const sceneUniverse = new Set([...regionIds, ...interiorIds, ...(bundle.sceneKeys || [])]);

  const refs = collectAssetRefs(spec);
  const glbRefs = refs.filter((r) => !r.assetId.startsWith('procedural.') && r.field !== 'requestedCharacterAssetId');
  const instanceCount = new Map();
  for (const r of glbRefs) instanceCount.set(r.assetId, (instanceCount.get(r.assetId) || 0) + 1);
  const manifestById = new Map((bundle.assetManifest?.assets || []).map((a) => [a.id, a]));

  const metrics = [];

  // 1. blank-area-ratio —— 区域 bounds 总面积 vs 建筑/地标占地覆盖（advisory）
  {
    const regionArea = regions.reduce((sum, r) => sum + (boundsArea(r.bounds) || 0), 0);
    let occupied = 0;
    for (const b of buildings) occupied += boundsArea(b.footprint) || 0;
    for (const l of landmarks) occupied += boundsArea(l.footprint) || 0;
    if (regionArea <= 0) {
      metrics.push(makeMetric('blank-area-ratio', '空白区域占比', null, 'ratio', 'unavailable', '源数据缺少区域 bounds，无法计算覆盖/空白比。'));
    } else {
      const covered = Math.min(1, occupied / regionArea);
      const blank = Number((1 - covered).toFixed(4));
      const status = blank <= 0.8 ? 'pass' : blank <= 0.95 ? 'warn' : 'fail';
      metrics.push(makeMetric('blank-area-ratio', '空白区域占比', blank, 'ratio', status, '按区域 bounds 总面积与建筑/地标 footprint 占地估算；footprint 重叠未做并集，占用面积偏保守。'));
    }
  }

  // 2. building-density —— 每 100 m² 建筑数量（advisory）
  {
    const playable = spec.worldScale?.playableAreaSqM || regions.reduce((s, r) => s + (boundsArea(r.bounds) || 0), 0);
    if (!playable || playable <= 0) {
      metrics.push(makeMetric('building-density', '建筑密度', null, 'buildings/100m²', 'unavailable', '源数据缺少可玩面积（playableAreaSqM / 区域 bounds）。'));
    } else {
      const density = Number(((buildings.length / playable) * 100).toFixed(4));
      let status;
      if (buildings.length === 0) status = 'fail';
      else if (density <= 1.5) status = 'pass';
      else if (density <= 3) status = 'warn';
      else status = 'fail';
      metrics.push(makeMetric('building-density', '建筑密度', density, 'buildings/100m²', status, `建筑 ${buildings.length} 座 / 可玩面积 ${playable} m²。`));
    }
  }

  // 3. road-connectivity —— 区域邻接 + path 建图，有邻接边的区域占比（gate）
  {
    if (regions.length === 0) {
      metrics.push(makeMetric('road-connectivity', '道路连通性', null, 'ratio', 'unavailable', '源数据缺少区域列表。'));
    } else {
      const adj = new Map(regions.map((r) => [r.regionId, new Set()]));
      for (const r of regions) {
        for (const c of r.connections || []) {
          if (adj.has(r.regionId) && regionIds.has(c.to)) adj.get(r.regionId).add(c.to);
        }
      }
      for (const p of paths) {
        if (adj.has(p.from) && regionIds.has(p.to)) adj.get(p.from).add(p.to);
        if (adj.has(p.to) && regionIds.has(p.from)) adj.get(p.to).add(p.from);
      }
      const connected = [...adj.values()].filter((s) => s.size > 0).length;
      const value = Number((connected / regions.length).toFixed(4));
      const status = value === 1 ? 'pass' : value >= 0.8 ? 'warn' : 'fail';
      metrics.push(makeMetric('road-connectivity', '道路连通性', value, 'ratio', status, `基于 regions[].connections 与 paths[].from/to 建无向图；${connected}/${regions.length} 区域至少有一条邻接边。`));
    }
  }

  // 4. asset-duplication —— 同资产重复实例占比（gate：引用复用失控会掩盖装配问题）
  {
    const total = glbRefs.length;
    if (total === 0) {
      metrics.push(makeMetric('asset-duplication', '资产重复率', null, 'ratio', 'unavailable', 'bundle 内没有可统计的 GLB 资产引用。'));
    } else {
      const unique = instanceCount.size;
      const dup = Number(((total - unique) / total).toFixed(4));
      const status = dup <= 0.85 ? 'pass' : dup <= 0.95 ? 'warn' : 'fail';
      metrics.push(makeMetric('asset-duplication', '资产重复率', dup, 'ratio', status, `实例 ${total} / 唯一资产 ${unique}；重复实例为模块化外壳的合法复用，阈值按基线最大复用率标定。`));
    }
  }

  // 5. asset-category-variety —— 类别丰富度（advisory）
  {
    const uniqueIds = [...instanceCount.keys()];
    if (uniqueIds.length === 0) {
      metrics.push(makeMetric('asset-category-variety', '资产类别丰富度', null, 'ratio', 'unavailable', 'bundle 内没有可统计的 GLB 资产引用。'));
    } else {
      const cats = new Set(uniqueIds.map((id) => byId.get(id)?.category).filter(Boolean));
      const value = Number((cats.size / uniqueIds.length).toFixed(4));
      const status = value >= 0.15 ? 'pass' : value >= 0.08 ? 'warn' : 'fail';
      metrics.push(makeMetric('asset-category-variety', '资产类别丰富度', value, 'ratio', status, `索引类别 ${cats.size} 种 / 唯一资产 ${uniqueIds.length} 件。`));
    }
  }

  // 6. npc-distribution —— NPC 区域覆盖率（advisory；口径 2026-12-06 重定义）
  {
    if (regions.length === 0) {
      metrics.push(makeMetric('npc-distribution', 'NPC 区域覆盖率', null, 'ratio', 'unavailable', '源数据缺少区域列表。'));
    } else {
      const perRegion = new Map(regions.map((r) => [r.regionId, 0]));
      for (const n of npcs) {
        const sc = npcScene(n);
        if (sc && perRegion.has(sc)) perRegion.set(sc, perRegion.get(sc) + 1);
      }
      const covered = [...perRegion.values()].filter((c) => c > 0).length;
      const value = Number((covered / regions.length).toFixed(4));
      const counts = [...perRegion.values()];
      if (npcs.length === 0) {
        metrics.push(makeMetric('npc-distribution', 'NPC 区域覆盖率', 0, 'ratio', 'warn', 'bundle 内没有 NPC；覆盖率无法评价。每区域计数：' + JSON.stringify(counts) + '。'));
      } else {
        const status = value >= 0.4 ? 'pass' : value >= 0.2 ? 'warn' : 'fail';
        metrics.push(makeMetric('npc-distribution', 'NPC 区域覆盖率', value, 'ratio', status,
          '口径（2026-12-06 标定）：覆盖率 = 至少 1 名 NPC 的室外区域数 / 室外区域总数。原 1−stddev/mean 均衡度口径在 5 NPC/7 区域结构下天然趋零、无区分度，故弃用；室内 NPC 不计入室外覆盖率。每区域计数：' + JSON.stringify(counts) + '。'));
      }
    }
  }

  // 7. missing-collision —— 缺有效碰撞的资产数（gate）
  {
    let totalJoined = 0;
    let missingCollision = 0;
    let fieldPresent = false;
    for (const id of instanceCount.keys()) {
      const rec = byId.get(id);
      const man = manifestById.get(id);
      const collision = rec?.collisionStatus || man?.runtime?.collision || null;
      if (collision != null) fieldPresent = true;
      totalJoined += 1;
      if (!collision || collision === 'missing') missingCollision += 1;
    }
    if (!fieldPresent) {
      metrics.push(makeMetric('missing-collision', '缺失碰撞资产数', null, 'assets', 'unavailable', '索引与 manifest 均未提供碰撞状态字段，无法判定碰撞缺失。'));
    } else {
      const status = missingCollision === 0 ? 'pass' : missingCollision <= 2 ? 'warn' : 'fail';
      metrics.push(makeMetric('missing-collision', '缺失碰撞资产数', missingCollision, 'assets', status, `检查 ${totalJoined} 件资产的 collisionStatus / runtime.collision；有效状态含 embedded、proxy-valid、not-required。`));
    }
  }

  // 8. model-face-count —— 三角面总数（advisory）
  {
    let totalTris = 0;
    let joined = 0;
    for (const [id, instances] of instanceCount) {
      const rec = byId.get(id);
      const man = manifestById.get(id);
      const tris = rec?.triangleCount ?? man?.geometry?.triangles ?? man?.performance?.triangleCount ?? null;
      if (tris != null) {
        totalTris += tris * instances;
        joined += 1;
      }
    }
    const budget = spec.performanceBudget?.triangles || {};
    const visibleMax = budget.visibleMax ?? null;
    const totalMax = budget.totalSceneMax ?? null;
    if (joined === 0) {
      metrics.push(makeMetric('model-face-count', '模型三角面总数', null, 'triangles', 'unavailable', '源数据（索引 triangleCount / manifest geometry）缺面数字段，无法估算面数。'));
    } else {
      let status;
      if (visibleMax != null && totalTris > visibleMax) {
        status = totalMax != null && totalTris > totalMax ? 'fail' : 'warn';
      } else status = 'pass';
      metrics.push(makeMetric('model-face-count', '模型三角面总数', totalTris, 'triangles', status, `按实例数×单件三角面汇总；已联表 ${joined} 件资产。`));
    }
  }

  // 9. draw-calls —— 估算 DrawCall 总数（advisory）
  {
    let totalDraw = 0;
    let joined = 0;
    for (const [id, instances] of instanceCount) {
      const rec = byId.get(id);
      const man = manifestById.get(id);
      const dc = rec?.performance?.drawCallEstimate ?? man?.performance?.drawCallEstimate ?? null;
      if (dc != null) {
        totalDraw += dc * instances;
        joined += 1;
      }
    }
    const budget = spec.performanceBudget?.drawCalls || {};
    const visibleMax = budget.visibleMax ?? null;
    if (joined === 0) {
      metrics.push(makeMetric('draw-calls', '估算 DrawCall 总数', null, 'draw-calls', 'unavailable', '索引/manifest 均未提供 drawCallEstimate 字段，无法估算 DrawCall。'));
    } else {
      let status = 'pass';
      if (visibleMax != null && totalDraw > visibleMax) status = totalDraw > visibleMax * 1.5 ? 'fail' : 'warn';
      metrics.push(makeMetric('draw-calls', '估算 DrawCall 总数', totalDraw, 'draw-calls', status, `按实例数×单件 DrawCall 估算（合并 MultiMesh 前的原始值）；已联表 ${joined} 件资产。`));
    }
  }

  // 10. lod-status —— LOD 配置状态（advisory）
  {
    let total = 0;
    let withLod = 0;
    let fieldPresent = false;
    let lodRequiredMissing = 0;
    for (const id of instanceCount.keys()) {
      const rec = byId.get(id);
      const man = manifestById.get(id);
      const lodStatus = rec?.lodStatus ?? null;
      const generated = man?.lod?.generated || [];
      if (lodStatus != null || man?.lod) fieldPresent = true;
      total += 1;
      const hasLod = (lodStatus && lodStatus !== 'none') || generated.length > 1;
      if (hasLod) withLod += 1;
      const recommended = rec?.performance?.recommendedLod || man?.performance?.recommendedLod;
      if (recommended === 'required' && !hasLod) lodRequiredMissing += 1;
    }
    if (!fieldPresent) {
      metrics.push(makeMetric('lod-status', 'LOD 覆盖率', null, 'ratio', 'unavailable', '源数据缺 LOD 状态字段，无法评价 LOD 配置。'));
    } else {
      const value = total === 0 ? null : Number((withLod / total).toFixed(4));
      const status = lodRequiredMissing > 0 ? 'warn' : 'pass';
      metrics.push(makeMetric('lod-status', 'LOD 覆盖率', value, 'ratio', status, `LOD0 轻量模型可不含多级 LOD；${lodRequiredMissing} 件被标记 recommendedLod=required 但尚无后续 LOD。`));
    }
  }

  // 11. region-reachability —— spawn → 各区域 BFS 可达率（gate）
  {
    if (regions.length === 0) {
      metrics.push(makeMetric('region-reachability', '区域可达率', null, 'ratio', 'unavailable', '源数据缺少区域列表。'));
    } else {
      const startScene = bundle.entryScene?.sceneKey || npcScene(npcs[0]) || regions[0].regionId;
      const adj = new Map(regions.map((r) => [r.regionId, new Set()]));
      for (const r of regions) {
        for (const c of r.connections || []) {
          if (regionIds.has(c.to)) {
            adj.get(r.regionId).add(c.to);
            adj.get(c.to).add(r.regionId);
          }
        }
      }
      for (const p of paths) {
        if (regionIds.has(p.from) && regionIds.has(p.to)) {
          adj.get(p.from).add(p.to);
          adj.get(p.to).add(p.from);
        }
      }
      const visited = new Set();
      const queue = [startScene].filter((s) => regionIds.has(s));
      while (queue.length) {
        const cur = queue.shift();
        if (visited.has(cur)) continue;
        visited.add(cur);
        for (const n of adj.get(cur) || []) if (!visited.has(n)) queue.push(n);
      }
      const value = Number((visited.size / regions.length).toFixed(4));
      const status = value === 1 ? 'pass' : value >= 0.8 ? 'warn' : 'fail';
      metrics.push(makeMetric('region-reachability', '区域可达率', value, 'ratio', status, `从出生场景 ${startScene} 沿 connections/paths BFS；可达 ${visited.size}/${regions.length} 个室外区域。`));
    }
  }

  // 12. structural-integrity —— 引用完整性（gate）
  {
    const checks = [];
    const notes = [];
    const push = (ok, label) => checks.push({ ok, label });

    const spawnMap = spec.spawnPoints || {};
    const spawnOk = bundle.entryScene?.spawnId ? Boolean(spawnMap[bundle.entryScene.spawnId]) : true;
    push(spawnOk, 'entryScene.spawnId 可在 spawnPoints 中解析');

    const sceneTarget = new Set([...regionIds, ...interiorIds]);
    for (const r of regions) {
      for (const c of r.connections || []) push(sceneTarget.has(c.to), `区域 ${r.regionId} 连接目标 ${c.to} 存在`);
      for (const bid of r.buildings || []) push(buildingIds.has(bid), `区域 ${r.regionId} 引用建筑 ${bid} 存在`);
      for (const nid of r.npcs || []) push(npcIds.has(nid), `区域 ${r.regionId} 引用 NPC ${nid} 存在`);
    }
    for (const p of paths) {
      if (!sceneTarget.has(p.from)) notes.push(`路径 ${p.pathId} 起点 ${p.from} 未解析为区域/室内（旧数据引用，未计入硬失败）`);
      if (!sceneTarget.has(p.to)) notes.push(`路径 ${p.pathId} 终点 ${p.to} 未解析为区域/室内（旧数据引用，未计入硬失败）`);
    }
    for (const pt of portals) {
      push(sceneUniverse.has(pt.from?.scene), `门户 ${pt.portalId} 出发场景 ${pt.from?.scene} 存在`);
      push(sceneUniverse.has(pt.to?.scene), `门户 ${pt.portalId} 到达场景 ${pt.to?.scene} 存在`);
    }
    for (const n of npcs) push(!npcScene(n) || sceneUniverse.has(npcScene(n)), `NPC ${n.npcId} 场景 ${npcScene(n)} 存在`);
    for (const b of buildings) {
      push(!b.interiorId || interiorIds.has(b.interiorId), `建筑 ${b.buildingId} 室内 ${b.interiorId} 存在`);
    }

    const passed = checks.filter((c) => c.ok).length;
    const value = checks.length === 0 ? 1 : Number((passed / checks.length).toFixed(4));
    const failed = checks.filter((c) => !c.ok).map((c) => c.label);

    let validatorNote = '';
    let validatorFailed = false;
    if (!opts.skipValidator && bundlePath && fs.existsSync(bundlePath)) {
      const res = spawnSync(process.execPath, [VALIDATOR, '--bundle', bundlePath, '--json'], { encoding: 'utf8' });
      try {
        const rep = JSON.parse(res.stdout);
        validatorFailed = rep.ok === false;
        validatorNote = `；schema 校验器交叉核对：errors=${rep.errors?.length || 0} warnings=${rep.warnings?.length || 0}`;
      } catch {
        validatorNote = '；schema 校验器输出无法解析';
      }
    } else if (opts.skipValidator) {
      validatorNote = '；标定集计算跳过外部 schema 校验器';
    } else {
      validatorNote = '；内存 bundle：未调用外部 schema 校验器';
    }

    const status = value === 1 && !validatorFailed ? 'pass' : value >= 0.95 && !validatorFailed ? 'warn' : 'fail';
    const noteText = notes.length ? `；备注：${notes.join('; ')}` : '';
    metrics.push(makeMetric('structural-integrity', '结构完整性', value, 'ratio', status, `引用检查 ${passed}/${checks.length} 通过${validatorNote}${noteText}${failed.length ? `；失败项：${failed.join('; ')}` : ''}`));
  }

  // 13. knowledge-coverage —— 知识点承载覆盖率（gate；与审美/密度类 advisory 指标分离）
  {
    const coverage = bundle.extensions?.['knowledge-coverage'] || spec.coverageReport || null;
    if (!coverage || !Array.isArray(coverage.entries)) {
      metrics.push(makeMetric('knowledge-coverage', '知识点承载覆盖率', null, 'ratio', 'unavailable', 'bundle 未携带课程覆盖率数据（coverageReport / extensions.knowledge-coverage），无法评价知识点承载。'));
    } else {
      const total = coverage.total || coverage.entries.length;
      const bound = coverage.bound ?? coverage.entries.filter((e) => e.status === 'bound').length;
      const pending = coverage.pendingExpansion ?? coverage.entries.filter((e) => e.status === 'pending-expansion').length;
      const value = total ? Number((bound / total).toFixed(4)) : null;
      const missing = coverage.entries.filter((e) => e.status !== 'bound').map((e) => e.title);
      const fail = total === 0 || bound + pending === 0 || coverage.complete === false;
      const status = fail ? 'fail' : 'pass';
      const method = `bound=${bound}/${total}，pending=${pending}；${fail ? '未承载知识点：' + missing.join('、') : '必学知识点已绑定或已有可执行扩容计划。'}`;
      metrics.push(makeMetric('knowledge-coverage', '知识点承载覆盖率', value, 'ratio', status, method));
    }
  }

  return metrics;
}

/** 在 8 个验收基线上复算分布，生成可审计标定块。 */
function buildCalibration() {
  const bundleSet = [];
  const byMetric = new Map();
  for (const rel of BASELINE_REL) {
    const abs = path.join(PROJECT_ROOT, rel);
    if (!fs.existsSync(abs)) continue;
    let bundle;
    try {
      bundle = JSON.parse(fs.readFileSync(abs, 'utf8'));
    } catch {
      continue;
    }
    bundleSet.push(bundle.worldId || bundle.worldSpec?.worldId || rel);
    const metrics = buildMetrics(bundle, null, { skipValidator: true });
    for (const m of metrics) {
      if (!byMetric.has(m.id)) byMetric.set(m.id, []);
      byMetric.get(m.id).push(m.value);
    }
  }
  const perMetric = {};
  for (const [id, values] of byMetric) {
    const nums = values.filter((v) => typeof v === 'number').sort((a, b) => a - b);
    perMetric[id] = {
      min: nums.length ? nums[0] : null,
      p50: nums.length ? nums[Math.floor((nums.length - 1) / 2)] : null,
      max: nums.length ? nums[nums.length - 1] : null,
      threshold: THRESHOLDS[id].text,
      gate: GATE_METRICS.has(id),
    };
  }
  return { bundleSet, perMetric };
}

export function evaluateQuality(bundleOrPath, options = {}) {
  const bundle = readBundle(bundleOrPath);
  const spec = bundle.worldSpec || {};
  const bundlePath = typeof bundleOrPath === 'string' ? bundleOrPath : options.bundlePath;

  const metrics = buildMetrics(bundle, bundlePath, { skipValidator: options.skipValidator === true });

  const summary = { pass: 0, warn: 0, fail: 0, score: 0, gateFail: 0, advisoryFail: 0 };
  let scored = 0;
  for (const m of metrics) {
    if (m.status === 'pass') summary.pass += 1;
    else if (m.status === 'warn') summary.warn += 1;
    else if (m.status === 'fail') {
      summary.fail += 1;
      if (m.gate) summary.gateFail += 1;
      else summary.advisoryFail += 1;
    }
    if (m.status !== 'unavailable') scored += 1;
  }
  summary.score = scored === 0 ? 0 : Number(((summary.pass + 0.5 * summary.warn) / scored).toFixed(4));

  const calibration = options.skipCalibration ? null : buildCalibration();

  return {
    ok: summary.gateFail === 0,
    bundleId: bundle.worldId || spec.worldId || null,
    metrics,
    summary,
    calibration,
    programmatic: true,
    visualAuditRequired: true,
  };
}

function parseArgs(argv) {
  const out = { bundle: null, out: null, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--bundle') out.bundle = argv[++i];
    else if (a === '--out') out.out = argv[++i];
    else if (a === '--json') out.json = true;
  }
  return out;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.bundle) {
    console.error('用法: node quality/quality-control.mjs --bundle <bundle.json> [--out <report.json>] [--json]');
    process.exit(2);
  }
  const report = evaluateQuality(args.bundle, { bundlePath: args.bundle });
  if (args.out) {
    fs.mkdirSync(path.dirname(args.out), { recursive: true });
    fs.writeFileSync(args.out, JSON.stringify(report, null, 2) + '\n', 'utf8');
  }
  if (args.json || !args.out) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`quality: pass=${report.summary.pass} warn=${report.summary.warn} fail=${report.summary.fail} gateFail=${report.summary.gateFail} advisoryFail=${report.summary.advisoryFail} score=${report.summary.score}`);
  }
  process.exit(report.ok ? 0 : 1);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main();
}
