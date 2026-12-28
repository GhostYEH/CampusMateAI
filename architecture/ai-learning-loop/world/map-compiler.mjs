import { kits } from './map-designer.mjs';
import { worldGeometryHash } from './geometry-key.mjs';

const tile = 2.5;
const plot = 15;
const directions = [
  { east: 1, south: 0, face: 'east', yaw: 90 },
  { east: 0, south: 1, face: 'south', yaw: 0 },
  { east: -1, south: 0, face: 'west', yaw: 270 },
  { east: 0, south: -1, face: 'north', yaw: 180 },
];
const roomId = 'interior.course.practice';
const entranceId = 'portal.course.practice.entry';
const exitId = 'portal.course.practice.exit';
const roomSpawnId = 'spawn.course.inside';
const returnSpawnId = 'spawn.course.return';

function bounds(x, z, halfX, halfZ, height) {
  return { x: [x - halfX, x + halfX], z: [z - halfZ, z + halfZ], y: [0, height] };
}

function layoutSite(spec) {
  const kit = kits.buildings[spec.kit];
  const [x, z] = spec.grid.map(axis => axis * plot);
  const front = directions.find(direction => direction.face === spec.entrance);
  const [width, depth] = kit.footprint;
  const frontHalf = depth / 2;
  const [halfX, halfZ] = front.east ? [depth / 2, width / 2] : [width / 2, depth / 2];
  const gateDistance = Math.ceil((frontHalf + 1.6) / tile) * tile;
  const door = [x + front.east * frontHalf, 0.05, z + front.south * frontHalf];
  const gate = [x + front.east * gateDistance, z + front.south * gateDistance];
  const regionId = `region.course.${spec.role}`;
  const buildingId = `building.course.${spec.role}`;
  const footprint = bounds(x, z, halfX, halfZ, kit.height);
  const envelope = bounds(x, z, 9, 9, 12);
  const entrance = { id: `${buildingId}.door`, position: door, facing: front.face, width: 2.2 };
  const practice = spec.role === 'practice';
  const building = {
    buildingId, name: spec.name, type: practice ? 'enterable' : 'service', height: kit.height,
    footprint, floors: 1, entrances: [entrance], interiorId: practice ? roomId : null, assetRefs: [kit.asset],
    extensions: { prefabAssetId: kit.asset, orientationDeg: front.yaw },
  };
  const region = {
    regionId, name: spec.name, type: practice ? 'laboratory' : spec.role === 'entry' ? 'story' : 'teaching',
    bounds: envelope, polygon: envelope.x.flatMap((edge, index) => (index ? [...envelope.z].reverse() : envelope.z).map(end => [edge, end])),
    elevation: 0, mapColor: practice ? '#9cbcb1' : '#c4c9ae', mapLabel: [x, z],
    teachingPurpose: practice ? '完成课程实践' : spec.role === 'entry' ? '课程导入与结果讲评' : '查阅补充材料与讨论',
    buildings: [buildingId], npcs: [], interactables: [], quests: [], landmarks: [], connections: [],
  };
  return { ...spec, kit, x, z, front, door, gate, region, building };
}

function key(x, z) {
  return `${x},${z}`;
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
      if (parents.has(id) || Math.abs(nx) > 42.5 || Math.abs(nz) > 42.5) continue;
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

export function compileCourseMap(proposal) {
  const sites = proposal.sites.map(layoutSite);
  const byRole = new Map(sites.map(site => [site.role, site]));
  const road = kits.roads[proposal.roadKit];
  const cells = new Map();
  const paths = proposal.links.map(([from, to], index) => {
    const a = byRole.get(from);
    const b = byRole.get(to);
    const pathId = `path.course.${from}-${to}`;
    const points = route(a.gate, b.gate, sites, cells);
    if (points.length < 2) throw new Error('两个场所的入口落在同一个道路格');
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
    return { pathId, name: `${a.name} · ${b.name}`, kind: index === 0 ? 'main' : 'secondary',
      width: tile, points, from: fromScene, to: toScene, surface: proposal.roadKit === 'garden' ? 'stone-path' : 'stone-paved' };
  });
  for (const site of sites) {
    const gate = cells.get(key(...site.gate));
    gate.neighbors.add((directions.indexOf(site.front) + 2) % 4);
  }
  const roadTiles = [...cells.values()].map(cell => roadPiece(cell.point, [...cell.neighbors], road));
  return { sites, byRole, paths, roadTiles };
}

function frontage(site, across, forward = 0) {
  return [site.gate[0] + site.front.east * forward + site.front.south * across, 0.08,
    site.gate[1] + site.front.south * forward - site.front.east * across];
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
    const asset = assets.get(id) ?? { assetId: id, name: id, category: 'environment', role, usedIn: [], estimatedCount: 0, required: true };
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
  for (const item of world.interiors[0].layoutObjects) add(item.assetId, roomId, 'room-furniture');
  for (const item of world.interactables) for (const id of item.assetRefs || []) add(id, item.location.scene, 'interactable');
  for (const npc of world.npcs) add(npc.extensions?.characterAssetId, npc.sceneId, 'character');
  for (const item of world.extensions.scenery) add(item.asset, item.regionId, 'landscape');
  return [...assets.values()];
}

export function applyCourseMap(world, plan, compiled) {
  const { sites, byRole, proposal, paths, roadTiles } = compiled;
  const { region: entry } = byRole.get('entry');
  const { region: review } = byRole.get('review');
  const practice = byRole.get('practice');
  const lesson = world.extensions.teaching.lessons[0];
  const stationId = lesson.stationBinding.interactableId;
  const guide = world.npcs.find(npc => npc.npcId === lesson.npcId);
  const entrySite = byRole.get('entry');
  const reviewSite = byRole.get('review');
  const interiorSpawn = [0, 0.08, 4.1];
  const exitPosition = [0, 0.08, 5.8];
  const returnPosition = frontage(practice, 0, 0.6);
  const spawnPosition = frontage(entrySite, -3.9, 1);
  const room = {
    interiorId: roomId, name: practice.name, parentBuilding: practice.building.buildingId,
    bounds: bounds(0, 0, practice.kit.footprint[0] * 0.7, 6.5, 4.2), spawn: interiorSpawn, exitPortal: exitId,
    npcs: [], interactables: [], quests: [],
    extensions: { floorColor: practice.kit.floor, wallColor: practice.kit.wall },
    layoutObjects: practice.kit.furniture.map(([assetId, position], index) => ({
      id: `obj.course.practice.${index + 1}`, kind: 'furniture', assetId, position,
    })),
  };
  const inPortal = {
    portalId: entranceId, name: practice.name,
    from: { scene: practice.region.regionId, position: frontage(practice, 0), facing: practice.front.face },
    to: { scene: roomId, spawn: roomSpawnId, position: interiorSpawn }, trigger: 'interact',
    interactionText: `进入${practice.name}`, fadeSeconds: 0.24, exitPortalId: exitId,
  };
  const outPortal = {
    portalId: exitId, name: '返回室外', from: { scene: roomId, position: exitPosition, facing: 'south' },
    to: { scene: practice.region.regionId, spawn: returnSpawnId, position: returnPosition }, trigger: 'interact',
    interactionText: '返回室外', fadeSeconds: 0.24, exitPortalId: entranceId,
  };
  practice.region.connections.push({ type: 'portal', via: entranceId, to: roomId });
  const start = { scene: entry.regionId, position: spawnPosition, facing: [entrySite.front.south, 0, -entrySite.front.east] };
  world.spawnPoints = {
    'spawn.player.start': start, 'spawn.player.respawn': { ...start },
    [roomSpawnId]: { scene: roomId, position: interiorSpawn, facing: [0, 0, -1] },
    [returnSpawnId]: { scene: practice.region.regionId, position: returnPosition, facing: [practice.front.east, 0, practice.front.south] },
  };
  world.regions = sites.map(site => site.region);
  world.buildings = sites.map(site => site.building);
  world.interiors = [room];
  world.portals = [inPortal, outPortal];
  world.paths = paths;
  world.landmarks = [];
  const existingRegions = new Map(world.activities.map(activity => [activity.activityId, activity.regionId]));
  placeNpc(guide, entry, frontage(entrySite, -2.65, 0), [0, 0, 1]);
  guide.barks = [plan.hook];
  world.npcs.filter(npc => npc !== guide).forEach((npc, index) => {
    const study = index % 2 === 0;
    const site = study ? reviewSite : practice;
    placeNpc(npc, site.region, frontage(site, study ? 2.8 + index * 0.95 : -2.8 - index * 0.7, -1.3));
  });
  const interactableScenes = new Map();
  let supplemental = 0;
  let orientation = 0;
  for (const item of world.interactables) {
    const primary = item.interactableId === stationId;
    const welcome = ['quest-board', 'map-stele'].includes(item.kind);
    const zone = primary ? room : welcome ? entry : review;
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
    if (activity.activityId === lesson.stationBinding.worldActivityId) activity.regionId = roomId;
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
  application.guidance = `沿路到「${practice.name}」，在入口按 E，再操作「${lesson.stationBinding.stationName}」。`;
  const x = [Math.floor(Math.min(...sites.map(site => site.x - 10), ...roadTiles.map(item => item.position[0] - 4))),
    Math.ceil(Math.max(...sites.map(site => site.x + 10), ...roadTiles.map(item => item.position[0] + 4)))];
  const z = [Math.floor(Math.min(...sites.map(site => site.z - 10), ...roadTiles.map(item => item.position[2] - 4))),
    Math.ceil(Math.max(...sites.map(site => site.z + 10), ...roadTiles.map(item => item.position[2] + 4)))];
  const size = { x: x[1] - x[0], z: z[1] - z[0], y: 12 };
  Object.assign(world.worldScale, {
    bounds: { x, z, y: [0, 12] }, size, playableAreaSqM: size.x * size.z,
    outdoorRegionCount: sites.length, interiorCount: 1, buildingCount: sites.length, targetPlaytimeMinutes: plan.duration,
    rationale: proposal.rationale,
  });
  world.coordinateSystem.origin = '地图设计网格中心';
  world.title = `${plan.title} · 学习世界`;
  world.worldPremise = plan.hook;
  world.mainStory = `向课程导师报到，进入「${practice.name}」完成实践，回到导师处说明结果。`;
  world.mainConflict = plan.goal;
  world.mapTopology = {
    type: proposal.links.length === 3 ? 'loop' : 'linked-sites', description: proposal.rationale,
    mainAxis: [entrySite.name, practice.name, reviewSite.name].join(' → '),
    branches: paths.map(item => item.name), loops: proposal.links.length === 3 ? [paths.map(item => item.name).join(' / ')] : [],
    gates: [entranceId], whyNotBigger: '把步行距离集中在本节所用的学习场所之间。',
  };
  const garden = proposal.roadKit === 'garden';
  world.terrain = { base: { id: 'terrain.base', name: '学习园区', y: 0, material: 'grass', color: garden ? '#9eae77' : '#92a58a' }, layers: [] };
  world.navigation = {
    outdoor: { ...world.navigation.outdoor, navId: 'nav.course.outdoor', bounds: { x, z },
      walkable: [world.terrain.base.id, ...paths.map(item => item.pathId)], blocked: world.buildings.map(item => item.buildingId), bridges: [] },
    interiors: [{ navId: 'nav.course.practice', scene: roomId, bounds: room.bounds, bakeMode: 'runtime-grid' }],
  };
  world.performanceBudget.loading = { ...world.performanceBudget.loading, preload: [entry.regionId], threaded: [roomId] };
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
  world.extensions.worldShell = compiled.shellId ? {
    shellId: compiled.shellId, version: 'world-shell/1.0', geometryHash: compiled.shellHash, mode: 'fixed',
  } : { mode: 'per-lesson' };
  world.extensions.mapDesign = {
    source: compiled.source, version: proposal.version, roadKit: proposal.roadKit, rationale: proposal.rationale,
    fallbackReason: compiled.fallbackReason ?? null, sites: proposal.sites, links: proposal.links,
    buildings: sites.length, paths: paths.length, roadTiles: roadTiles.length,
    shellId: compiled.shellId ?? null, shellHash: compiled.shellHash ?? null, fixed: Boolean(compiled.shellId),
  };
  world.extensions.geometryHash = worldGeometryHash(world);
  world.assetReferences = registerAssets(world, compiled);
  return world.extensions.mapDesign;
}
