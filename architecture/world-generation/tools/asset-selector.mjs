/**
 * asset-selector.mjs — 资产选择（数据库检索，零 LLM、零幻觉）
 *
 * 流程：先读 architecture/asset-database/asset-index.json；
 * 若 tools/export_runtime_manifest.py 存在则由调用方（generate-world）优先调用它，
 * 本模块在缺失时降级：直接把目录记录转成 RuntimeAssetRecord，并在结果中标注 degraded。
 *
 * 不重复生成已有资产：同一 assetId 只登记一次；目录中不存在的请求进入 missing。
 */
import fs from 'node:fs';
import path from 'node:path';
import { repoRoot, slugFromId, readJson } from './lib/util.mjs';

/** 语义槽位 -> 目录内已核实存在的首选 assetId（点号形式，满足 assetId 正则）。 */
export const SLOT_PREFERRED = {
  'shell.wall': 'env.wall-01',
  'shell.floor': 'env.floor-tile-01',
  'shell.doorway': 'env.arch-01',
  'shell.pillar': 'env.pillar-01',
  'shell.window.wide': 'env.window-01',
  'shell.railing': 'env.railing-01',
  'lab.workbench': 'furn.workbench-01',
  'seating.task': 'furn.chair-01',
  'seating.lab': 'furn.stool-01',
  'storage.cabinet': 'furn.cabinet-01',
  'control.console': 'eq.control-console-01',
  'display.wall': 'eq.display-screen-01',
  'lab.scanner': 'eq.lab-equipment-01',
  'lab.analysis-bench': 'eq.lab-equipment-02',
  'lab.machine': 'eq.industrial-machine-01',
  'interaction.hologram': 'int.holographic-projector-01',
  'interaction.switch': 'int.switch-01',
  'interaction.quest': 'int.task-marker-01',
  'decor.plant': 'deco.plant-01',
  'decor.books': 'deco.books-01',
  'lighting.desk': 'deco.desk-lamp-01',
  'npc.teacher': 'char.teacher-01',
};

export function indexPath(root = repoRoot()) {
  return path.join(root, 'architecture', 'asset-database', 'asset-index.json');
}

export function exporterPath(root = repoRoot()) {
  return path.join(root, 'architecture', 'asset-database', 'tools', 'export_runtime_manifest.py');
}

export function hasExporter(root = repoRoot()) {
  return fs.existsSync(exporterPath(root));
}

export function loadIndex(indexFile = indexPath()) {
  const doc = readJson(indexFile);
  const assets = new Map();
  (doc.assets || []).forEach((a) => assets.set(a.assetId, a));
  return { doc, assets };
}

function slotMatches(asset, slot) {
  return Array.isArray(asset.compositionSlots) && asset.compositionSlots.includes(slot);
}

function tagScore(asset, keywords) {
  const hay = [
    ...(asset.semanticTags || []),
    asset.semanticRole || '',
    asset.assetName || '',
    ...(asset.compositionSlots || []),
  ].join(' ').toLowerCase();
  return keywords.reduce((acc, k) => (hay.includes(k.toLowerCase()) ? acc + 1 : acc), 0);
}

/**
 * 解析一组资产请求。
 * @param {Map<string,object>} index
 * @param {Array<{assetId?:string, slot?:string, role?:string, keywords?:string[]}>} requests
 */
export function resolveRequests(index, requests) {
  const selected = new Map();
  const missing = [];

  for (const req of requests) {
    let record = null;

    if (req.assetId && index.has(req.assetId)) {
      record = index.get(req.assetId);
    } else if (req.assetId && !index.has(req.assetId)) {
      missing.push({ request: req, reason: 'explicit assetId 不在目录中' });
      continue;
    } else if (req.slot && SLOT_PREFERRED[req.slot] && index.has(SLOT_PREFERRED[req.slot])) {
      record = index.get(SLOT_PREFERRED[req.slot]);
    } else if (req.slot) {
      const list = [...index.values()].filter((a) => slotMatches(a, req.slot));
      record = list.sort((a, b) => tagScore(b, req.keywords || []) - tagScore(a, req.keywords || []))[0] || null;
    } else if (req.keywords) {
      const list = [...index.values()];
      record = list.sort((a, b) => tagScore(b, req.keywords) - tagScore(a, req.keywords))[0] || null;
    }

    if (!record) {
      missing.push({ request: req, reason: '槽位/关键词在目录中无匹配' });
      continue;
    }
    selected.set(record.assetId, record);
  }

  return { selected, missing };
}

/** 目录记录 -> RuntimeAssetRecord（降级导出器产物；字段对齐 runtime-world-bundle-schema）。 */
export function toRuntimeRecord(asset) {
  const license = asset.license || {};
  const pivot = asset.pivot || {};
  return {
    id: asset.assetId,
    slug: slugFromId(asset.assetId),
    name: asset.assetName,
    category: asset.category,
    group: asset.category,
    slot: (asset.compositionSlots || [])[0] || asset.category,
    purpose: asset.semanticRole || '',
    tags: asset.semanticTags || [],
    license: {
      type: license.licenseType || 'unknown',
      copyright: license.copyright || '',
      source: license.source || '',
    },
    files: {
      glb: asset.filePath,
      preview: asset.previewPath || null,
      thumbnail: asset.thumbnailPath || null,
    },
    dimensions: {
      unit: 'm',
      size: asset.boundingBox?.size || asset.dimensions?.size || [1, 1, 1],
    },
    runtime: {
      scale: asset.runtimeScale ?? 1,
      yawDeg: 0,
      doubleSided: true,
      upAxis: 'Y',
      forwardAxis: pivot.forwardAxis || '+Z',
      origin: pivot.origin || [0, 0, 0],
      collision: asset.collisionType || 'box',
    },
    semanticTags: asset.semanticTags || [],
    compositionSlots: asset.compositionSlots || [],
    performance: { lod: 'high', estimatedTriangles: 0 },
  };
}

/**
 * 构建运行时 manifest（降级直读目录版）。
 * @param {Map<string,object>} index
 * @param {string[]} assetIds
 */
export function buildRuntimeManifest(index, assetIds, meta = {}) {
  const assets = [];
  const missing = [];
  for (const id of assetIds) {
    if (index.has(id)) assets.push(toRuntimeRecord(index.get(id)));
    else missing.push(id);
  }
  return {
    manifestVersion: 'runtime-manifest/1.0',
    generatedAt: meta.generatedAt || new Date().toISOString(),
    sourceIndex: meta.sourceIndex || 'architecture/asset-database/asset-index.json',
    exporter: meta.exporter || 'degraded-direct-index',
    assets,
    counts: {
      total: assets.length,
      byCategory: assets.reduce((acc, a) => {
        acc[a.category] = (acc[a.category] || 0) + 1;
        return acc;
      }, {}),
    },
    missingAssetIds: missing,
  };
}