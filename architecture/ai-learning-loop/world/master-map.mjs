/**
 * master-map.mjs — 全场景预制校园（Master Campus）地图编译与课程装填。
 *
 * 与 3 场所的 map-compiler 分开：
 *  - compileMasterMap() 接收一张固定总图（13+ 场所、16+ 连接），一次编译出全部
 *    区域 / 建筑 / 室内 / 路径 / 路块；几何不随课程变化。
 *  - applyMasterMap() 只把课程内容放进主线的 entry / practice / review 三处，
 *    其余建筑保留外观并锁门（portal.extensions.locked=true），供未来主线/支线解锁。
 */
import fs from 'node:fs';
import { worldGeometryHash } from './geometry-key.mjs';

export const masterKits = JSON.parse(fs.readFileSync(new URL('map-kits.json', import.meta.url), 'utf8'));

const tile = 2.5;
const plot = 15;
const directions = [
  { east: 1, south: 0, face: 'east', yaw: 90 },
  { east: 0, south: 1, face: 'south', yaw: 0 },
  { east: -1, south: 0, face: 'west', yaw: 270 },
  { east: 0, south: -1, face: 'north', yaw: 180 },
];

function label(value, maxLength = 45) {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, maxLength) : '';
}

function bounds(x, z, halfX, halfZ, height) {
  return { x: [x - halfX, x + halfX], z: [z - halfZ, z + halfZ], y: [0, height] };
}

function frontage(site, across, forward = 0) {
  return [site.gate[0] + site.front.east * forward + site.front.south * across, 0.08,
    site.gate[1] + site.front.south * forward - site.front.east * across];
}

function key(x, z) {
  return `${x},${z}`;
}

function layoutMasterSite(spec) {
  const kit = masterKits.buildings[spec.kit];
  if (!kit) throw new Error(`未知建筑套件: ${spec.kit}`);
  const siteId = spec.siteId || spec.role;
  const [x, z] = spec.grid.map(axis => axis * plot);
  const front = directions.find(direction => direction.face === spec.entrance) || directions[2];
  const [width, depth] = kit.footprint;
  const frontHalf = depth / 2;
  const [halfX, halfZ] = front.east ? [depth / 2, width / 2] : [width / 2, depth / 2];
  const gateDistance = Math.ceil((frontHalf + 1.6) / tile) * tile;
  const door = [x + front.east * frontHalf, 0.05, z + front.south * frontHalf];
  const gate = [x + front.east * gateDistance, z + front.south * gateDistance];
  const regionId = `region.course.${siteId}`;
  const buildingId = `building.course.${siteId}`;
  const enterable = spec.enterable === true || spec.role === 'practice';
  const interiorId = enterable ? `interior.course.${siteId}` : null;
  const footprint = bounds(x, z, halfX, halfZ, kit.height);
  const envelope = bounds(x, z, 9, 9, 12);
  const entrance = { id: `${buildingId}.door`, position: door, facing: front.face, width: 2.2 };
  const locked = !['entry', 'practice', 'review'].includes(spec.role);
  const buildingType = enterable ? 'enterable' : spec.kit === 'tower' ? 'landmark-building' : 'service';
  const regionType = enterable ? 'laboratory' : spec.role === 'entry' ? 'story' : 'teaching';
  const building = {
    buildingId, name: spec.name, type: buildingType, height: kit.height,
    footprint, floors: 1, entrances: spec.kit === 'tower' ? [] : [entrance], interiorId,
    assetRefs: [kit.asset],
    extensions: { prefabAssetId: kit.asset, orientationDeg: front.yaw, locked },
  };
  const region = {
    regionId, name: spec.name, type: regionType,
    bounds: envelope,
    polygon: envelope.x.flatMap((edge, index) => (index ? [...envelope.z].reverse() : envelope.z).map(end => [edge, end])),
    elevation: 0, mapColor: enterable ? '#9cbcb1' : '#c4c9ae', mapLabel: [x, z],
    teachingPurpose: spec.role === 'practice' ? '完成课程实践' : spec.role === 'entry' ? '课程导入与结果讲评' : '查阅补充材料与讨论',
    buildings: [buildingId], npcs: [], interactables: [], quests: [], landmarks: [], connections: [],
    extensions: { locked },
  };
  return { ...spec, siteId, kit, x, z, front, door, gate, region, building, interiorId, enterable, locked };
}

function route(start, end, sites, occupied) {
  const goal = key(...end);
  const queue = [start];
  const parents = new Map([[key(...start), null]]);
  for (let index = 0; index < queue.length; index++) {
    const point = queue[index];
    if (key(...point) === goal) {
      const result = [];
      for (let node = point; node; node = parents.get(key(...node))) result.push(node);
      return result.reverse();
    }
    const [x, z] = point;
    const directionsByReuse = [...directions].sort((a, b) =>
      Number(occupied.has(key(x + b.east * tile, z + b.south * tile)))
      - Number(occupied.has(key(x + a.east * tile, z + a.south * tile))));
    for (const { east, south } of directionsByReuse) {
      const next = [x + east * tile, z + south * tile];
      const [nx, nz] = next;
      const id = key(...next);
      if (parents.has(id) || Math.abs(nx) > 65 || Math.abs(nz) > 65) continue;
      if (sites.some(({ building: { footprint: b } }) => nx > b.x[0] - tile / 2 && nx < b.x[1] + tile / 2
        && nz > b.z[0] - tile / 2 && nz < b.z[1] + tile / 2)) continue;
      parents.set(id, point);
      queue.push(next);
    }
  }
  throw new Error('道路无法避开建筑并连接所有入口');
}

function roadPiece(point, neighbors, road) {
  const alongX = neighbors.some(index => index === 0 || index === 2);
  const alongZ = neighbors.some(index => index === 1 || index === 3);
  const position = [point[0], 0.038, point[1]];
  const offset = road.axisOffset ?? 0;
  if (neighbors.length >= 3) return { assetId: road.junction, position, yaw: 0, span: tile };
  if (alongX && alongZ) {
    const e = neighbors.includes(0);
    const s = neighbors.includes(1);
    const yaw = s ? (e ? 0 : 270) : (e ? 90 : 180);
    return { assetId: road.corner, position, yaw: (yaw + offset) % 360, span: tile };
  }
  return { assetId: road.straight, position, yaw: ((alongX ? 90 : 0) + offset) % 180, span: tile };
}

export function compileMasterMap(proposal) {
  const sites = proposal.sites.map(layoutMasterSite);
  const byRole = new Map(sites.filter(site => ['entry', 'practice', 'review'].includes(site.role)).map(site => [site.role, site]));
  const bySite = new Map(sites.map(site => [site.siteId, site]));
  for (const role of ['entry', 'practice', 'review']) {
    if (!byRole.has(role)) throw new Error(`总图缺少主线场所: ${role}`);
  }
  const road = masterKits.roads[proposal.roadKit];
  const cells = new Map();
  const paths = proposal.links.map(([from, to], index) => {
    const a = bySite.get(from);
    const b = bySite.get(to);
    if (!a || !b) throw new Error(`总图连接引用了不存在的场所: ${from} → ${to}`);
    const pathId = `path.course.${from}-${to}`;
    const points = route(a.gate, b.gate, sites, cells);
    if (points.length < 2) throw new Error(`两个场所的入口落在同一个道路格: ${from} → ${to}`);
    const fromScene = a.region.regionId;
    const toScene = b.region.regionId;
    a.region.connections.push({ to: toScene, via: pathId, type: 'walk' });
    b.region.connections.push({ to: fromScene, via: pathId, type: 'walk' });
    for (const [i, point] of points.entries()) {
      const id = key(...point);
      const cell = cells.get(id) ?? { point, neighbors: new Set() };
      for (const adjacent of [points[i - 1], points[i + 1]].filter(Boolean)) {
        cell.neighbors.add(directions.findIndex(({ east, south }) =>
          adjacent[0] - point[0] === east * tile && adjacent[1] - point[1] === south * tile));
      }
      cells.set(id, cell);
    }
    return {
      pathId, name: `${a.name} · ${b.name}`, kind: index === 0 ? 'main' : 'secondary',
      width: tile, points, from: fromScene, to: toScene,
      surface: proposal.roadKit === 'garden' ? 'stone-path' : 'stone-paved',
    };
  });
  for (const site of sites) {
    const gate = cells.get(key(...site.gate));
    if (gate) gate.neighbors.add((directions.indexOf(site.front) + 2) % 4);
  }
  const roadTiles = [...cells.values()].map(cell => roadPiece(cell.point, [...cell.neighbors], road));
  return { master: true, sites, byRole, bySite, paths, roadTiles };
}

function placeNpc(npc, location, position, facing = [0, 0, 1]) {
  npc.sceneId = location.regionId ?? location.interiorId;
  npc.position = position;
  npc.location = { scene: npc.sceneId, position };
  npc.facing = facing;
  location.npcs.push(npc.npcId);
}

function registerAssets(world, compiled) {
  const assets = new Map();
  const add = (id, usedIn, role) => {
    if (!id) return;
    const asset = assets.get(id) ?? {
      assetId: id, name: id, category: 'environment', role, usedIn: [], estimatedCount: 0, required: true,
    };
    if (!asset.usedIn.includes(usedIn)) asset.usedIn.push(usedIn);
    asset.estimatedCount++;
    assets.set(id, asset);
  };
  for (const site of compiled.sites) add(site.kit.asset, site.building.buildingId, 'building-prefab');
  for (const item of compiled.roadTiles) {
    const nearest = compiled.sites.reduce((best, site) =>
      Math.hypot(site.x - item.position[0], site.z - item.position[2])
        < Math.hypot(best.x - item.position[0], best.z - item.position[2]) ? site : best);
    add(item.assetId, nearest.region.regionId, 'road-kit');
  }
  for (const interior of world.interiors) {
    for (const item of interior.layoutObjects) add(item.assetId, interior.interiorId, 'room-furniture');
  }
  for (const item of world.interactables) for (const id of item.assetRefs || []) add(id, item.location.scene, 'interactable');
  for (const npc of world.npcs) add(npc.extensions?.characterAssetId, npc.sceneId, 'character');
  for (const item of world.extensions.scenery) add(item.asset, item.regionId, 'landscape');
  return [...assets.values()];
}

export function applyMasterMap(world, plan, compiled) {
  const { sites, byRole, paths, roadTiles, proposal } = compiled;
  const entrySite = byRole.get('entry');
  const practiceSite = byRole.get('practice');
  const reviewSite = byRole.get('review');
  const entry = entrySite.region;
  const review = reviewSite.region;
  if (!practiceSite.interiorId) throw new Error('主线实践场所必须可进入');
  const lesson = world.extensions.teaching.lessons[0];
  const stationId = lesson.stationBinding.interactableId;
  const guide = world.npcs.find(npc => npc.npcId === lesson.npcId);
  if (!guide) throw new Error('课程缺少主线导师 NPC');

  const rooms = new Map();
  for (const site of sites) {
    if (!site.interiorId) continue;
    rooms.set(site.siteId, {
      interiorId: site.interiorId, name: site.name, parentBuilding: site.building.buildingId,
      bounds: bounds(0, 0, site.kit.footprint[0] * 0.7, 6.5, 4.2),
      spawn: [0, 0.08, 4.1], exitPortal: `portal.course.${site.siteId}.exit`,
      npcs: [], interactables: [], quests: [],
      extensions: { floorColor: site.kit.floor, wallColor: site.kit.wall, locked: site.role !== 'practice' },
      layoutObjects: site.kit.furniture.map(([assetId, position], index) => ({
        id: `obj.course.${site.siteId}.${index + 1}`, kind: 'furniture', assetId, position,
      })),
    });
  }

  const portals = [];
  for (const site of sites) {
    if (!site.interiorId) continue;
    const locked = site.role !== 'practice';
    const inId = `portal.course.${site.siteId}.entry`;
    const outId = `portal.course.${site.siteId}.exit`;
    portals.push({
      portalId: inId, name: site.name,
      from: { scene: site.region.regionId, position: frontage(site, 0), facing: site.front.face },
      to: { scene: site.interiorId, spawn: `spawn.course.${site.siteId}.inside`, position: [0, 0.08, 4.1] },
      trigger: 'interact', interactionText: `进入${site.name}`, fadeSeconds: 0.24, exitPortalId: outId,
      extensions: { locked },
    });
    portals.push({
      portalId: outId, name: '返回室外',
      from: { scene: site.interiorId, position: [0, 0.08, 5.8], facing: 'south' },
      to: { scene: site.region.regionId, spawn: `spawn.course.${site.siteId}.return`, position: frontage(site, 0, 0.6) },
      trigger: 'interact', interactionText: '返回室外', fadeSeconds: 0.24, exitPortalId: inId,
      extensions: { locked },
    });
    site.region.connections.push({ type: 'portal', via: inId, to: site.interiorId });
  }

  const start = {
    scene: entry.regionId, position: frontage(entrySite, -3.9, 1),
    facing: [entrySite.front.south, 0, -entrySite.front.east],
  };
  const spawns = {
    'spawn.player.start': start, 'spawn.player.respawn': { ...start },
  };
  for (const site of sites) {
    if (!site.interiorId) continue;
    spawns[`spawn.course.${site.siteId}.inside`] = { scene: site.interiorId, position: [0, 0.08, 4.1], facing: [0, 0, -1] };
    spawns[`spawn.course.${site.siteId}.return`] = {
      scene: site.region.regionId, position: frontage(site, 0, 0.6),
      facing: [site.front.east, 0, site.front.south],
    };
  }

  world.spawnPoints = spawns;
  world.regions = sites.map(site => site.region);
  world.buildings = sites.map(site => site.building);
  world.interiors = [...rooms.values()];
  world.portals = portals;
  world.paths = paths;
  world.landmarks = [];

  const existingRegions = new Map(world.activities.map(activity => [activity.activityId, activity.regionId]));
  placeNpc(guide, entry, frontage(entrySite, -2.65, 0), [0, 0, 1]);
  guide.barks = [plan.hook];
  world.npcs.filter(npc => npc !== guide).forEach((npc, index) => {
    const study = index % 2 === 0;
    const site = study ? reviewSite : practiceSite;
    placeNpc(npc, site.region, frontage(site, study ? 2.8 + index * 0.95 : -2.8 - index * 0.7, -1.3));
  });

  const interactableScenes = new Map();
  let supplemental = 0;
  let orientation = 0;
  for (const item of world.interactables) {
    const primary = item.interactableId === stationId;
    const welcome = ['quest-board', 'map-stele'].includes(item.kind);
    const zone = primary ? rooms.get(practiceSite.siteId) : welcome ? entry : review;
    const position = primary ? [0, 0.08, -0.9] : welcome
      ? frontage(entrySite, 2.4 + orientation++ * 1.75, -0.6)
      : frontage(reviewSite, -2.9 - (supplemental % 3) * 1.55, -1.1 + Math.floor(supplemental++ / 3) * 2.1);
    item.location = { scene: zone.regionId ?? zone.interiorId, position };
    zone.interactables.push(item.interactableId);
    interactableScenes.set(item.interactableId, item.location);
  }

  const npcScenes = new Map(world.npcs.map(npc => [npc.npcId, npc.sceneId]));
  const oldScenes = new Map();
  const activities = new Map();
  for (const activity of world.activities) {
    activity.regionId = interactableScenes.get(activity.interactableId)?.scene
      ?? npcScenes.get(activity.npcId) ?? review.regionId;
    if (activity.activityId === lesson.stationBinding.worldActivityId) activity.regionId = practiceSite.interiorId;
    const previous = existingRegions.get(activity.activityId);
    if (previous) oldScenes.set(previous, activity.regionId);
    activities.set(activity.activityId, activity.regionId);
  }

  for (const slot of world.extensions.knowledgeSlots || []) {
    const location = interactableScenes.get(slot.consoleInteractableId);
    slot.regionId = location?.scene ?? review.regionId;
    slot.position = location?.position ?? frontage(reviewSite, -4);
  }

  for (const mapping of [...world.learningMappings, ...(world.knowledgePointCoverage || [])]) {
    const scenes = [...(mapping.interactableIds || []).map(id => interactableScenes.get(id)?.scene),
      ...(mapping.activityIds || []).map(id => activities.get(id))].filter(Boolean);
    mapping.regionIds = [...new Set(scenes.length ? scenes : mapping.regionIds.map(id => oldScenes.get(id) ?? review.regionId))];
  }

  for (const quest of world.quests) {
    quest.regionId = entry.regionId;
    quest.mapBadge = [guide.position[0], guide.position[2]];
    quest.rewards.unlockRegions = [];
    entry.quests.push(quest.questId);
  }

  const application = lesson.steps.find(step => step.kind === 'application');
  application.guidance = `沿校园路到「${practiceSite.name}」，在入口按 E，再操作「${lesson.stationBinding.stationName}」。`;

  const x = [Math.floor(Math.min(...sites.map(site => site.x - 10), ...roadTiles.map(item => item.position[0] - 4))),
    Math.ceil(Math.max(...sites.map(site => site.x + 10), ...roadTiles.map(item => item.position[0] + 4)))];
  const z = [Math.floor(Math.min(...sites.map(site => site.z - 10), ...roadTiles.map(item => item.position[2] - 4))),
    Math.ceil(Math.max(...sites.map(site => site.z + 10), ...roadTiles.map(item => item.position[2] + 4)))];
  const size = { x: x[1] - x[0], z: z[1] - z[0], y: 12 };
  Object.assign(world.worldScale, {
    bounds: { x, z, y: [0, 12] }, size, playableAreaSqM: size.x * size.z,
    outdoorRegionCount: sites.length, interiorCount: rooms.size, buildingCount: sites.length,
    targetPlaytimeMinutes: plan.duration, rationale: proposal.rationale,
  });
  world.coordinateSystem.origin = '地图设计网格中心';
  world.title = `${plan.title} · 学习世界`;
  world.worldPremise = plan.hook;
  world.mainStory = `从「${entrySite.name}」报到，沿固定校园路前往「${practiceSite.name}」完成实践，再回到「${reviewSite.name}」说明结果。其余院系楼暂未开放。`;
  world.mainConflict = plan.goal;
  world.mapTopology = {
    type: 'campus', description: proposal.rationale,
    mainAxis: [entrySite.name, practiceSite.name, reviewSite.name].join(' → '),
    branches: paths.map(item => item.name), loops: [paths.slice(0, 8).map(item => item.name).join(' / ')],
    gates: [`portal.course.${practiceSite.siteId}.entry`],
    whyNotBigger: '总图一次预制，课程只开放主线需要的三处场所，其余建筑留给后续章节或支线。',
  };
  const garden = proposal.roadKit === 'garden';
  world.terrain = {
    base: { id: 'terrain.base', name: '学院总图', y: 0, material: 'grass', color: garden ? '#9eae77' : '#92a58a' },
    layers: [],
  };
  world.navigation = {
    outdoor: {
      ...world.navigation.outdoor, navId: 'nav.course.outdoor', bounds: { x, z },
      walkable: [world.terrain.base.id, ...paths.map(item => item.pathId)],
      blocked: world.buildings.map(item => item.buildingId), bridges: [],
    },
    interiors: [...rooms.values()].map(room => ({
      navId: `nav.course.${room.interiorId.split('.').pop()}`, scene: room.interiorId,
      bounds: room.bounds, bakeMode: 'runtime-grid',
    })),
  };
  world.performanceBudget.loading = {
    ...world.performanceBudget.loading, preload: [entry.regionId],
    threaded: [...rooms.keys()].map(siteId => rooms.get(siteId).interiorId),
  };
  delete world.extensions.decor;
  world.extensions.map = { ...world.extensions.map, regions: world.regions.map(item => ({ id: item.regionId, name: item.name, type: item.type })) };
  world.extensions.scenery = sites.flatMap(site => {
    const stone = garden ? 'nat-stone-tall' : 'deco.plant-01';
    return [['furn-bench', 5.2, -0.1, 1.2], [stone, -5.2, -2.3, 1.1], ['nat-tree-broad', 6.7, -6, 1.35]]
      .map(([asset, across, forward, scale]) => {
        const [sx, , sz] = frontage(site, across, forward);
        return { asset, x: sx, z: sz, yaw: site.front.yaw, scale, regionId: site.region.regionId, coursePlaced: true };
      });
  });
  world.extensions.layoutRoadTiles = roadTiles;
  world.extensions.layoutFrontages = sites.map(site => ({
    door: site.door, gate: frontage(site, 0), width: site.role === 'entry' ? 4.2 : 3.2,
  }));
  const activeSites = {
    entry: entrySite.siteId, practice: practiceSite.siteId, review: reviewSite.siteId,
  };
  const lockedSites = sites.filter(site => site.locked).map(site => site.siteId);
  world.extensions.worldShell = {
    shellId: compiled.shellId, familyId: compiled.familyId, version: 'world-shell/1.0',
    geometryHash: compiled.shellHash, mode: 'fixed', master: true,
  };
  world.extensions.masterMap = {
    familyId: compiled.familyId, totalSites: sites.length, activeSites, lockedSites,
    sites: sites.map((item) => ({
      siteId: item.siteId, name: item.name, role: item.role, kit: item.kit,
      grid: [...item.grid], enterable: item.enterable === true, locked: item.locked === true,
    })),
    links: (compiled.proposal?.links || []).map((pair) => [...pair]),
  };
  world.extensions.mapDesign = {
    source: compiled.source, version: proposal.version, roadKit: proposal.roadKit, rationale: proposal.rationale,
    fallbackReason: compiled.fallbackReason ?? null, sites: proposal.sites, links: proposal.links,
    buildings: sites.length, paths: paths.length, roadTiles: roadTiles.length,
    shellId: compiled.shellId ?? null, shellHash: compiled.shellHash ?? null, fixed: Boolean(compiled.shellId),
    master: Boolean(compiled.master), familyId: compiled.familyId ?? null,
    activeSites, lockedSites,
  };
  world.extensions.geometryHash = worldGeometryHash(world);
  world.assetReferences = registerAssets(world, compiled);
  return world.extensions.mapDesign;
}
