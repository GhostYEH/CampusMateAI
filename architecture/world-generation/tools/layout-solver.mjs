/**
 * layout-solver.mjs — 确定性布局求解器
 *
 * 职责：把语义计划（区域/建筑/室内/NPC/交互物/地标）映射为合法 ID、bounds 内坐标、
 * 连通路径、出生点、传送门与室内布局对象。
 *
 * 硬约束：
 *  - 纯程序化，固定 seed（由 worldId 稳定散列）；同输入同输出；不调用 LLM，不生成代码。
 *  - 所有坐标落在世界 bounds 与所属场景 bounds 内；区域之间经 path/portal 连通。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  hashString, mulberry32, clamp, insideBounds, parseArgs, readJson, writeJson,
} from './lib/util.mjs';

const ROLE_COLORS = {
  hub: '#DDE6C9',
  lab: '#E6EFEA',
  annex: '#E8E0F0',
};

/** 世界硬边界：x[-30,30] y[0,10] z[-34,38]（米）。 */
export const WORLD_BOUNDS = {
  x: [-30, 30],
  y: [0, 10],
  z: [-34, 38],
};

/** 角色 -> 纵向行（z 范围）。行序：hub 南、lab 中、annex 北。 */
const ROW_Z = {
  hub: [12, 36],
  lab: [-14, 10],
  annex: [-32, -16],
};

function rowBounds(role, sequence) {
  const z = ROW_Z[role] || ROW_Z.hub;
  const x = role === 'hub' ? [-26, 26] : [-18, 18];
  return { x, y: [0, 6], z: [...z] };
}

function polygonFromBounds(b) {
  return [
    [b.x[0], b.z[0]],
    [b.x[1], b.z[0]],
    [b.x[1], b.z[1]],
    [b.x[0], b.z[1]],
  ];
}

function regionCenter(b) {
  return { x: (b.x[0] + b.x[1]) / 2, z: (b.z[0] + b.z[1]) / 2 };
}

/**
 * @param {object} plan
 * @param {Array} plan.regions   [{regionId, role, chapterId, sequence}]
 * @param {Array} plan.buildings [{buildingId, regionId, interiorId, chapterId}]
 * @param {Array} plan.interiors [{interiorId, parentBuilding, chapterId, zones:[{zoneId,type}]}]
 * @param {Array} plan.npcs      [{npcId, regionId, role, chapterId}]
 * @param {Array} plan.interactables [{interactableId, scene, kind, chapterId}]
 * @param {Array} plan.landmarks [{landmarkId, regionId, kind}]
 * @param {object} options {seed?, worldBounds?}
 */
export function solveLayout(plan, options = {}) {
  const worldId = plan.worldId || 'world.unnamed';
  const seed = options.seed ?? hashString(worldId);
  const rand = mulberry32(seed);
  const worldBounds = options.worldBounds || WORLD_BOUNDS;

  const regions = [];
  const regionById = new Map();
  const rowOrder = [];

  (plan.regions || []).forEach((r, i) => {
    const bounds = rowBounds(r.role, r.sequence ?? i);
    const center = regionCenter(bounds);
    const region = {
      regionId: r.regionId,
      bounds,
      polygon: polygonFromBounds(bounds),
      mapLabel: [Math.round(center.x), Math.round(center.z)],
      mapColor: ROLE_COLORS[r.role] || '#E6EFEA',
      connections: [],
      role: r.role,
      chapterId: r.chapterId,
    };
    regions.push(region);
    regionById.set(r.regionId, region);
    rowOrder.push(r.regionId);
  });

  // 区域间主路：按行序串联，沿 x=0 中心线。
  const paths = [];
  for (let i = 0; i < rowOrder.length - 1; i += 1) {
    const a = regionById.get(rowOrder[i]);
    const b = regionById.get(rowOrder[i + 1]);
    const pathId = i === 0 ? 'path.main' : `path.branch-${i}`;
    const points = [
      [0, a.bounds.z[0] + 2],
      [0, (a.bounds.z[0] + b.bounds.z[1]) / 2],
      [0, b.bounds.z[1] - 2],
    ];
    paths.push({
      pathId,
      name: i === 0 ? '主路' : `支路 ${i}`,
      kind: i === 0 ? 'main' : 'secondary',
      width: i === 0 ? 6 : 4,
      surface: 'stone',
      points,
      from: a.regionId,
      to: b.regionId,
      bidirectional: true,
      traversal: 'walk',
      maxSlopeDeg: 8,
    });
    a.connections.push({
      to: b.regionId, via: pathId, type: 'walk', direction: 'bidirectional',
      lengthMeters: Math.round(Math.abs(a.bounds.z[0] - b.bounds.z[1])),
    });
    b.connections.push({
      to: a.regionId, via: pathId, type: 'walk', direction: 'bidirectional',
      lengthMeters: Math.round(Math.abs(a.bounds.z[0] - b.bounds.z[1])),
    });
  }

  // 建筑与室内。
  const buildings = [];
  const interiors = [];
  const interiorById = new Map();
  const buildingById = new Map();

  (plan.buildings || []).forEach((bld) => {
    const region = regionById.get(bld.regionId);
    const rb = region ? region.bounds : WORLD_BOUNDS;
    const x0 = clamp(-9, rb.x[0] + 1, rb.x[1] - 1);
    const x1 = clamp(9, rb.x[0] + 1, rb.x[1] - 1);
    const zSouth = clamp(rb.z[0] + 3, rb.z[0] + 1, rb.z[1] - 1);
    const zNorth = clamp(rb.z[1] - 1, rb.z[0] + 1, rb.z[1] - 1);
    const footprint = { x: [x0, x1], y: [0.3, 6.3], z: [zSouth, zNorth] };
    const building = {
      buildingId: bld.buildingId,
      regionId: bld.regionId,
      interiorId: bld.interiorId,
      footprint,
      height: 6.3,
      entrance: {
        position: [0, 0.3, zNorth],
        facing: 'south',
        width: 2.4,
      },
      floors: 1,
      collision: 'shell',
      mapColor: region?.mapColor || '#E6EFEA',
      chapterId: bld.chapterId,
    };
    buildings.push(building);
    buildingById.set(bld.buildingId, building);
  });

  (plan.interiors || []).forEach((it) => {
    const interior = {
      interiorId: it.interiorId,
      parentBuilding: it.parentBuilding,
      bounds: { x: [-10, 10], y: [0, 4.5], z: [-8, 8] },
      spawn: [8, 0, 0],
      zones: (it.zones || []).map((z, idx) => ({
        zoneId: z.zoneId,
        name: z.name || z.type,
        type: z.type,
        bounds: zoneBounds(z.type, idx),
      })),
      layoutObjects: [],
      chapterId: it.chapterId,
    };
    interiors.push(interior);
    interiorById.set(it.interiorId, interior);
  });

  // 室内布局对象：门（东墙）、控制台（中北）、工作台（西）。
  interiors.forEach((interior) => {
    interior.layoutObjects.push(
      {
        id: `obj.${interior.interiorId.replace(/\W/g, '.')}.door`,
        label: '入口门', kind: 'door',
        rect: [8, 10, -1, 1], position: [9, 0], assetId: 'env.arch-01',
      },
      {
        id: `obj.${interior.interiorId.replace(/\W/g, '.')}.console`,
        label: '实验控制台', kind: 'console',
        rect: [-3, 3, -6, -2], position: [0, -4], assetId: 'int.holographic-projector-01',
      },
      {
        id: `obj.${interior.interiorId.replace(/\W/g, '.')}.bench`,
        label: '工作台', kind: 'table',
        rect: [-7, -1, -5, -2], position: [-4, -3.5], assetId: 'furn.workbench-01',
      },
    );
  });

  // NPC / 交互物 / 地标：场景内确定性偏移。
  const npcs = [];
  (plan.npcs || []).forEach((n) => {
    const region = regionById.get(n.regionId);
    const b = region ? region.bounds : WORLD_BOUNDS;
    const r1 = rand() - 0.5;
    const r2 = rand() - 0.5;
    const x = clamp(Math.round((regionCenter(b).x + r1 * 8) * 10) / 10, b.x[0] + 2, b.x[1] - 2);
    const z = clamp(Math.round((regionCenter(b).z + r2 * 6) * 10) / 10, b.z[0] + 2, b.z[1] - 2);
    npcs.push({
      npcId: n.npcId,
      location: { scene: n.regionId, position: [x, 0, z], facing: 'north' },
      chapterId: n.chapterId,
    });
  });

  const interactables = [];
  (plan.interactables || []).forEach((it) => {
    const interior = interiorById.get(it.scene);
    const region = regionById.get(it.scene);
    if (interior) {
      interactables.push({
        interactableId: it.interactableId,
        location: { scene: it.scene, position: [0, 0, -4], facing: 'south' },
        chapterId: it.chapterId,
      });
    } else if (region) {
      const b = region.bounds;
      interactables.push({
        interactableId: it.interactableId,
        location: {
          scene: it.scene,
          position: [0, 0, Math.round((b.z[0] + 3) * 10) / 10],
          facing: 'north',
        },
        chapterId: it.chapterId,
      });
    }
  });

  const landmarks = [];
  (plan.landmarks || []).forEach((lm) => {
    const region = regionById.get(lm.regionId);
    const b = region ? region.bounds : WORLD_BOUNDS;
    landmarks.push({
      landmarkId: lm.landmarkId,
      kind: lm.kind || 'arch',
      position: [0, 0, Math.round((b.z[0] + (b.z[1] - b.z[0]) * 0.4) * 10) / 10],
      footprint: { x: [-2, 2], y: [0, 5], z: [b.z[0] + 4, b.z[0] + 8] },
      chapterId: lm.chapterId,
    });
  });

  // 出生点与传送门。
  const spawnPoints = {};
  const portals = [];
  const hub = regionById.get(rowOrder[0]);
  if (hub) {
    spawnPoints['spawn.player.start'] = {
      scene: hub.regionId,
      position: [0, 0, hub.bounds.z[1] - 2],
      facing: [0, 0, -1],
      spawnType: 'player-start',
      description: '世界南侧入口出生点。',
    };
  }

  buildings.forEach((bld) => {
    const interior = interiorById.get(bld.interiorId);
    if (!interior) return;
    const region = regionById.get(bld.regionId);
    const entrySpawn = `spawn.${bld.interiorId}.interior`;
    const exitSpawn = `spawn.${bld.buildingId}.exit`;
    spawnPoints[entrySpawn] = {
      scene: interior.interiorId,
      position: [...interior.spawn],
      facing: [-1, 0, 0],
      spawnType: 'portal-target',
    };
    spawnPoints[exitSpawn] = {
      scene: region.regionId,
      position: [...bld.entrance.position],
      facing: [0, 0, 1],
      spawnType: 'portal-target',
    };
    const entryPortal = `portal.${bld.buildingId}.entry`;
    const exitPortal = `portal.${bld.interiorId}.exit`;
    portals.push(
      {
        portalId: entryPortal,
        name: `${bld.buildingId} 入口`,
        from: { scene: region.regionId, position: [...bld.entrance.position], facing: 'south' },
        to: { scene: interior.interiorId, spawn: entrySpawn, position: [...interior.spawn] },
        trigger: 'interact',
        interactionText: '进入建筑',
        fadeSeconds: 0.3,
        exitPortalId: exitPortal,
      },
      {
        portalId: exitPortal,
        name: `${interior.interiorId} 出口`,
        from: { scene: interior.interiorId, position: [9, 0, 0], facing: 'east' },
        to: { scene: region.regionId, spawn: exitSpawn, position: [...bld.entrance.position] },
        trigger: 'interact',
        interactionText: '离开建筑',
        fadeSeconds: 0.3,
        exitPortalId: entryPortal,
      },
    );
    region.connections.push({
      to: interior.interiorId, via: entryPortal, type: 'portal', direction: 'bidirectional',
    });
  });

  // 导航面。
  const navigation = {
    outdoor: {
      navId: 'nav.outdoor',
      sceneKey: 'world.outdoor',
      bounds: worldBounds,
      cellSize: 0.25, cellHeight: 0.2, agentRadius: 0.45, agentHeight: 1.8,
      stepHeight: 0.35, maxSlopeDeg: 30,
      walkable: ['terrain.base', ...paths.map((p) => p.pathId)],
      blocked: buildings.map((b) => b.buildingId),
      bridges: [],
      bakeMode: 'editor-offline',
    },
    interiors: interiors.map((it) => ({
      navId: `nav.${it.interiorId}`,
      sceneKey: it.interiorId,
      bounds: it.bounds,
      agentRadius: 0.4, stepHeight: 0.3, maxSlopeDeg: 30,
    })),
    pathfinding: {
      npcStatic: true,
      companionAgent: 'NavigationAgent3D',
      player: 'CharacterBody3D.move_and_slide',
      avoidDynamic: false,
    },
  };

  const outdoorRegionCount = regions.length;
  const layout = {
    worldBounds,
    worldScale: {
      bounds: worldBounds,
      size: [worldBounds.x[1] - worldBounds.x[0], worldBounds.y[1] - worldBounds.y[0], worldBounds.z[1] - worldBounds.z[0]],
      playableAreaSqM: (worldBounds.x[1] - worldBounds.x[0]) * (worldBounds.z[1] - worldBounds.z[0]),
      outdoorRegionCount,
      interiorCount: interiors.length,
      buildingCount: buildings.length,
    },
    regions, paths, buildings, interiors, npcs, interactables, landmarks,
    spawnPoints, portals, navigation,
  };

  // 自检：所有场景点必须在 bounds 内。
  assertLayout(layout);
  return layout;
}

function zoneBounds(type, idx) {
  if (type === 'entry') return { x: [6, 10], y: [0, 0], z: [-4, 4] };
  if (type === 'experiment') return { x: [-4, 4], y: [0, 0], z: [-6, -2] };
  return { x: [-4, 4], y: [0, 0], z: [-4, 4] };
}

function assertLayout(layout) {
  const sceneBounds = new Map();
  layout.regions.forEach((r) => sceneBounds.set(r.regionId, r.bounds));
  layout.interiors.forEach((it) => sceneBounds.set(it.interiorId, it.bounds));

  const checkPoint = (sceneId, position, label) => {
    const b = sceneBounds.get(sceneId);
    if (!b || !Array.isArray(position) || position.length < 3) return;
    const [x, , z] = position;
    if (!insideBounds(b, x, z)) {
      throw new Error(`layout-solver: ${label} [${x},${z}] 不在场景 ${sceneId} bounds 内`);
    }
  };
  Object.entries(layout.spawnPoints).forEach(([id, s]) => checkPoint(s.scene, s.position, `spawn ${id}`));
  layout.npcs.forEach((n) => checkPoint(n.location.scene, n.location.position, `npc ${n.npcId}`));
  layout.interactables.forEach((it) => checkPoint(it.location.scene, it.location.position, `interactable ${it.interactableId}`));
  layout.portals.forEach((p) => {
    checkPoint(p.from.scene, p.from.position, `portal ${p.portalId} from`);
    checkPoint(p.to.scene, p.to.position, `portal ${p.portalId} to`);
  });
}

/** 独立 CLI：node layout-solver.mjs --plan plan.json [--out layout.json] */
function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.plan) {
    console.error('用法: layout-solver.mjs --plan <plan.json> [--out <layout.json>] [--seed <n>]');
    process.exit(2);
  }
  const plan = readJson(path.resolve(args.plan));
  if (args.seed) plan.seed = Number(args.seed);
  const layout = solveLayout(plan, { seed: plan.seed });
  if (args.out) writeJson(path.resolve(args.out), layout);
  else console.log(JSON.stringify(layout, null, 2));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();