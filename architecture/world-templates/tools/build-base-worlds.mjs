import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TEMPLATES } from "./template-defs.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE_ROOT = path.resolve(__dirname, "..");
const PROJECT_ROOT = path.resolve(TEMPLATE_ROOT, "..", "..");
const ASSET_INDEX_PATH = path.join(PROJECT_ROOT, "architecture", "asset-database", "asset-index.json");
const OUT_ROOT = path.join(TEMPLATE_ROOT, "base-worlds");
const GODOT_TEMPLATE_DIR = path.join(PROJECT_ROOT, "godot-client", "data", "templates");

const assetIndex = JSON.parse(fs.readFileSync(ASSET_INDEX_PATH, "utf8"));
const assetById = Object.fromEntries(assetIndex.assets.map((asset) => [asset.assetId, asset]));

const CATEGORY_MAP = {
  "building-prefab": "environment",
  "prop-module": "environment",
  "terrain/prop": "nature",
  building: "environment",
  structure: "environment",
  furniture: "furniture",
  equipment: "equipment",
  interactive: "interactive",
  decoration: "decoration",
  character: "character",
  nature: "nature"
};

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function idFor(def, kind, key) {
  return `${kind}.${def.prefix}.${key}`;
}

function regionId(def, key) {
  return idFor(def, "region", key);
}

function interiorId(def, key) {
  return idFor(def, "interior", key);
}

function inRegion(region, position) {
  return position[0] >= region.bounds.x[0] && position[0] <= region.bounds.x[1]
    && position[2] >= region.bounds.z[0] && position[2] <= region.bounds.z[1];
}

function sceneRegionFor(def, sceneKey) {
  if (def.regions.some((region) => region.key === sceneKey)) return regionId(def, sceneKey);
  const interior = def.interiors.find((item) => item.key === sceneKey);
  if (!interior) throw new Error(`Unknown scene key ${sceneKey} in ${def.templateId}`);
  return regionId(def, interior.parentKey === "library" ? "library-court" : interior.parentKey === "research" ? "research-court" : interior.parentKey === "mechanics" ? "mechanics-yard" : interior.parentKey === "analysis" ? "analysis-yard" : interior.parentKey === "workshop" ? "main-workshop" : interior.parentKey === "material" ? "material-yard" : interior.parentKey === "archive" ? "archive-quarter" : interior.parentKey === "council" ? "council-quarter" : interior.parentKey === "field" ? "field-station" : interior.parentKey === "eco" ? "eco-lab" : interior.parentKey === "terminal" ? "terminal-hall" : "server-bay");
}

function regionForPosition(def, position) {
  const region = def.regions.find((item) => inRegion(item, position));
  return region ? regionId(def, region.key) : regionId(def, def.regions[0].key);
}

function addAssetUse(registry, assetId, usedIn, role, placementRule = "") {
  if (!assetId) return;
  const asset = assetById[assetId];
  if (!asset) throw new Error(`Missing asset in index: ${assetId}`);
  if (!registry[assetId]) {
    registry[assetId] = {
      assetId,
      name: asset.assetName || assetId,
      category: CATEGORY_MAP[asset.assetType] || "decoration",
      usedIn: new Set(),
      role: role || asset.assetType,
      estimatedCount: 0,
      placementRule: placementRule || "按模板锚点摆放"
    };
  }
  registry[assetId].usedIn.add(usedIn);
  registry[assetId].estimatedCount += 1;
  if (role) registry[assetId].role = role;
  if (placementRule) registry[assetId].placementRule = placementRule;
}

function buildTerrain(def) {
  const layers = def.regions.map((region) => ({
    id: idFor(def, "terrain", region.key),
    name: `${region.name}台地`,
    y: region.type === "extension" ? 0.1 : 0.2,
    bounds: {
      x: region.bounds.x,
      z: region.bounds.z,
      y: [region.type === "extension" ? 0.1 : 0.2, region.type === "extension" ? 0.1 : 0.2]
    },
    surface: region.type === "extension" ? "gravel" : region.type === "story" || region.type === "hub" ? "stone-tile" : "grass",
    color: region.color
  }));
  return {
    base: {
      id: "terrain.base",
      name: `${def.title}基面`,
      y: 0,
      material: def.templateId === "tpl.nexus" ? "dark-grid" : def.templateId === "tpl.nature" ? "meadow" : "stone-grass",
      color: def.colors.ground
    },
    layers
  };
}

function buildInteriors(def, registry) {
  return def.interiors.map((interior) => {
    const id = interiorId(def, interior.key);
    const parent = def.buildings.find((building) => building.key === interior.parentKey);
    if (!parent) throw new Error(`Interior ${interior.key} has no parent building`);
    const halfW = interior.size[0] / 2;
    const halfD = interior.size[1] / 2;
    const layoutObjects = [];
    const doorSide = interior.furniture.find((item) => item.asset.startsWith("env.door"));
    const doorX = doorSide ? doorSide.x : halfW - 1.2;
    layoutObjects.push({
      id: idFor(def, "obj", `${interior.key}.exit`),
      label: "出口门",
      kind: "door",
      rect: [doorX - 0.8, doorX + 0.8, -1.2, 1.2],
      position: [doorX, 0],
      assetId: doorSide ? doorSide.asset : "env.door-01",
      rotationDeg: 90,
      scale: 1
    });
    interior.furniture.forEach((item, index) => {
      layoutObjects.push({
        id: idFor(def, "obj", `${interior.key}.${index + 1}`),
        label: item.label || `家具 ${index + 1}`,
        kind: "furniture",
        position: [item.x, item.z],
        assetId: item.asset,
        rotationDeg: item.yaw,
        scale: 1
      });
      addAssetUse(registry, item.asset, id, "interior-furniture", "沿墙/工位摆放，保留 1.2m 通行带");
    });
    return {
      interiorId: id,
      name: interior.name,
      parentBuilding: parent.id,
      sceneKey: id,
      bounds: { x: [-halfW, halfW], z: [-halfD, halfD], y: [0, interior.height] },
      spawn: interior.spawn,
      exitPortal: `portal.${def.prefix}.${interior.key}.exit`,
      zones: interior.zones,
      layoutObjects,
      npcs: interior.npcKey ? [def.npcs.find((npc) => npc.key === interior.npcKey || npc.id === interior.npcKey).id] : [],
      interactables: [],
      quests: [`quest.${def.prefix}.arrival`, `quest.${def.prefix}.calibration`],
      assetRefs: [...new Set(interior.furniture.map((item) => item.asset))],
      extensions: {
        theme: def.theme,
        roomType: interior.key,
        fogColor: def.colors.skyHorizon
      }
    };
  });
}

function buildBuildings(def, registry) {
  return def.buildings.map((building) => {
    const assetRefs = [];
    if (building.prefab) {
      assetRefs.push(building.prefab);
      addAssetUse(registry, building.prefab, building.id, "building-prefab", "按 footprint 缩放并贴合地面");
    } else {
      for (const asset of ["env.wall-low-01", "env.wall-01", "env.door-01"]) {
        if (assetById[asset]) {
          assetRefs.push(asset);
          addAssetUse(registry, asset, building.id, "kiosk-parts", "程序化岗亭构件");
        }
      }
    }
    const halfW = building.size[0] / 2;
    const halfD = building.size[1] / 2;
    return {
      buildingId: building.id,
      name: building.name,
      type: building.interior ? "enterable" : building.key === "tower" ? "landmark-building" : "service",
      footprint: {
        x: [round(building.center[0] - halfW), round(building.center[0] + halfW)],
        z: [round(building.center[1] - halfD), round(building.center[1] + halfD)],
        y: [0, building.height]
      },
      height: building.height,
      floors: 1,
      entrances: [{
        id: `${building.id}.door`,
        position: [building.entrance[0], 0.2, building.entrance[1]],
        facing: building.facing,
        width: 2.2
      }],
      interiorId: building.interior ? interiorId(def, building.interior) : null,
      theme: building.theme,
      assetRefs,
      extensions: {
        prefabAssetId: building.prefab,
        mapColor: building.color,
        scaleMode: "fit-footprint"
      }
    };
  });
}

function buildNpcs(def, registry) {
  return def.npcs.map((npc) => {
    const scene = def.regions.some((region) => region.key === npc.scene)
      ? regionId(def, npc.scene)
      : interiorId(def, npc.scene);
    if (npc.charAsset) addAssetUse(registry, npc.charAsset, scene, "npc-character", "NPC 外观，按角色朝向站立");
    return {
      npcId: npc.id,
      name: npc.name,
      title: npc.title,
      role: npc.role,
      sceneId: scene,
      position: npc.position,
      facing: npc.facing,
      appearance: {
        bodyColor: npc.color,
        accentColor: npc.accent,
        silhouette: npc.role === "teacher" ? "scholar" : npc.role === "guide" ? "guide" : "worker"
      },
      dialogueTopics: npc.topics,
      barks: npc.barks,
      questIds: npc.role === "quest-giver" ? [`quest.${def.prefix}.arrival`] : npc.role === "guide" ? [`quest.${def.prefix}.calibration`] : [],
      extensions: {
        characterAssetId: npc.charAsset,
        intro: npc.intro
      }
    };
  });
}

function buildSlots(def, registry) {
  return def.slots.map((slot) => {
    const regionKey = def.slotRegions[slot.key];
    const position = def.slotPositions[slot.key];
    const consoleId = `int.${def.prefix}.slot.${slot.key}`;
    for (const asset of ["int.interactive-pedestal-01", "eq.display-screen-01", "deco.prop-01"]) {
      if (assetById[asset]) addAssetUse(registry, asset, regionId(def, regionKey), "slot-console", "知识槽控制台，面朝道路");
    }
    return {
      key: slot.key,
      slotId: slot.id,
      label: slot.label,
      kind: slot.kind,
      accepts: slot.accepts,
      purpose: slot.purpose,
      regionId: regionId(def, regionKey),
      position,
      capacity: slot.key === "slot-climax" ? 1 : 2,
      interactionKind: "inspect-activate",
      consoleInteractableId: consoleId,
      status: "empty",
      probe: slot.probe,
      extensions: {
        templateId: def.templateId,
        bindingSchema: "knowledge-binding/1.0",
        acceptsRepresentations: ["text", "diagram", "formula", "timeline", "code", "case"],
        patchPolicy: "expand-region-first"
      }
    };
  });
}

function buildInteractables(def, slots) {
  const list = [
    {
      interactableId: `int.${def.prefix}.quest-board`,
      name: "基础循环任务板",
      kind: "quest-board",
      location: { scene: regionId(def, def.regions[0].key), position: [def.boardPosition[0], 0.2, def.boardPosition[2]] },
      assetRefs: ["eq.display-screen-01", "env.pillar-01"].filter((asset) => assetById[asset]),
      interaction: "inspect",
      activityId: `act.${def.prefix}.map`,
      state: "available",
      extensions: { purpose: "显示模板基础循环与当前进度" }
    },
    {
      interactableId: `int.${def.prefix}.map-stele`,
      name: "模板地图碑",
      kind: "map-stele",
      location: { scene: regionId(def, def.regions[1].key), position: [def.mapPosition[0], 0.2, def.mapPosition[2]] },
      assetRefs: ["int.holographic-projector-01", "env.pillar-01"].filter((asset) => assetById[asset]),
      interaction: "inspect",
      activityId: `act.${def.prefix}.map`,
      state: "available",
      extensions: { purpose: "展示 7 个区域、2 座可进入建筑与 3 条知识支路" }
    },
    {
      interactableId: `int.${def.prefix}.extension-marker`,
      name: "扩展地块标记",
      kind: "extension-marker",
      location: { scene: regionId(def, def.regions[6].key), position: [def.extensionMarker[0], 0.1, def.extensionMarker[2]] },
      assetRefs: ["env.pillar-01", "deco.prop-01"].filter((asset) => assetById[asset]),
      interaction: "inspect",
      activityId: `act.${def.prefix}.extension`,
      state: "available",
      extensions: { purpose: "WorldPatch 扩展入口；显示可新增区域/建筑/槽位" }
    }
  ];
  for (const slot of slots) {
    list.push({
      interactableId: slot.consoleInteractableId,
      name: `${slot.label}控制台`,
      kind: "knowledge-slot-console",
      location: { scene: slot.regionId, position: [slot.position[0], 0.2, slot.position[2]] },
      assetRefs: ["int.interactive-pedestal-01", "eq.display-screen-01"].filter((asset) => assetById[asset]),
      interaction: "inspect",
      activityId: `act.${def.prefix}.${slot.key}`,
      state: slot.key === "slot-climax" ? "locked" : "available",
      extensions: { slotId: slot.slotId, probe: slot.probe, unlockRule: slot.key === "slot-climax" ? "all-3-slots-active" : "always" }
    });
  }
  return list;
}

function buildActivities(def, slots) {
  const list = [
    {
      activityId: `act.${def.prefix}.map`,
      title: `${def.title}基础循环`,
      type: "dialogue",
      mode: "exploration",
      regionId: regionId(def, def.regions[0].key),
      npcId: def.npcs[0].id,
      interactableId: `int.${def.prefix}.map-stele`,
      objectiveIds: [],
      knowledgePointIds: [],
      gameDesignTaskIds: [],
      required: true,
      interaction: { type: "dialogue", actions: ["talk", "inspect-map", "enter-building"], validator: "template.orientation" },
      assessmentId: null,
      note: "模板基础循环：与引导员对话、查看地图碑、进入任一建筑。"
    },
    {
      activityId: `act.${def.prefix}.extension`,
      title: "扩展地块检查",
      type: "inspection",
      mode: "exploration",
      regionId: regionId(def, def.regions[6].key),
      interactableId: `int.${def.prefix}.extension-marker`,
      objectiveIds: [],
      knowledgePointIds: [],
      gameDesignTaskIds: [],
      required: false,
      interaction: { type: "inspection", actions: ["inspect"], validator: "template.extension-marker" },
      assessmentId: null,
      note: "展示 WorldPatch 可接入位置；不产生学习证据。"
    }
  ];
  for (const npc of def.npcs) {
    list.push({
      activityId: `act.${def.prefix}.npc.${npc.key}`,
      title: `${npc.name} · ${npc.title}`,
      type: "dialogue",
      mode: "exploration",
      regionId: sceneRegionFor(def, npc.scene),
      npcId: npc.id,
      objectiveIds: [],
      knowledgePointIds: [],
      gameDesignTaskIds: [],
      required: npc.role === "quest-giver" || npc.role === "guide",
      interaction: { type: "dialogue", actions: ["talk", "ask-topic"], validator: "dialogue.flags" },
      assessmentId: null,
      note: npc.intro
    });
  }
  for (const slot of slots) {
    list.push({
      activityId: `act.${def.prefix}.${slot.key}`,
      title: `${slot.label}校准`,
      type: "inspection",
      mode: "exploration",
      regionId: slot.regionId,
      interactableId: slot.consoleInteractableId,
      objectiveIds: [],
      knowledgePointIds: [],
      gameDesignTaskIds: [],
      required: slot.key !== "slot-climax",
      interaction: { type: "inspection", actions: ["inspect", "activate-slot"], validator: "template.slot-probe" },
      assessmentId: null,
      note: slot.probe.prompt
    });
  }
  return list;
}

function buildQuests(def, slots) {
  return [
    {
      questId: `quest.${def.prefix}.arrival`,
      title: "抵达与导览",
      type: "main",
      giver: def.npcs[0].id,
      regionId: regionId(def, def.regions[0].key),
      prerequisites: [],
      objectiveIds: [],
      activityIds: [`act.${def.prefix}.map`, `act.${def.prefix}.slot-a`],
      evidenceIds: [],
      completion: "与引导员交谈，查看地图碑，进入任意一座可进入建筑。",
      rewards: { unlockRegions: [], unlockQuests: [`quest.${def.prefix}.calibration`], items: ["item.template-badge"] },
      mapBadge: [def.mapPosition[0], def.mapPosition[2] + 2]
    },
    {
      questId: `quest.${def.prefix}.calibration`,
      title: "模板校准",
      type: "main",
      giver: def.npcs[1].id,
      regionId: regionId(def, def.regions[1].key),
      prerequisites: [`quest.${def.prefix}.arrival`],
      objectiveIds: [],
      activityIds: slots.map((slot) => `act.${def.prefix}.${slot.key}`),
      evidenceIds: [],
      completion: "点亮三处教学知识槽，再到终审终端完成模板校准。",
      rewards: { unlockRegions: [], unlockQuests: [], items: ["item.template-calibrated"] },
      mapBadge: [def.slotPositions["slot-climax"][0], def.slotPositions["slot-climax"][2] + 2]
    }
  ];
}

function buildPortals(def) {
  const portals = [];
  for (const building of def.buildings) {
    if (!building.interior) continue;
    const interior = def.interiors.find((item) => item.key === building.interior);
    if (!interior) throw new Error(`Missing interior ${building.interior}`);
    const parentRegion = def.regions.find((region) => inRegion(region, [building.entrance[0], 0, building.entrance[1]]));
    if (!parentRegion) throw new Error(`Entrance of ${building.key} is outside regions`);
    const entryId = `portal.${def.prefix}.${building.key}.entry`;
    const exitId = `portal.${def.prefix}.${interior.key}.exit`;
    portals.push({
      portalId: entryId,
      name: `${building.name}入口`,
      from: { scene: regionId(def, parentRegion.key), position: [building.entrance[0], 0.2, building.entrance[1]], facing: "north" },
      to: { scene: interiorId(def, interior.key), spawn: `spawn.${def.prefix}.${interior.key}`, position: interior.spawn },
      trigger: "interact",
      interactionText: `进入${building.name}`,
      fadeSeconds: 0.3,
      exitPortalId: exitId
    });
    portals.push({
      portalId: exitId,
      name: `${interior.name}出口`,
      from: { scene: interiorId(def, interior.key), position: [interior.size[0] / 2 - 1.2, 0, 0], facing: "east" },
      to: { scene: regionId(def, parentRegion.key), spawn: `spawn.${def.prefix}.outdoor`, position: [building.entrance[0], 0.2, building.entrance[1] + 1.2] },
      trigger: "interact",
      interactionText: "返回户外",
      fadeSeconds: 0.3,
      exitPortalId: entryId
    });
  }
  return portals;
}

function buildSpawnPoints(def) {
  const spawn = {
    "spawn.player.start": {
      scene: regionId(def, def.regions[0].key),
      position: [0, 0, def.regions[0].bounds.z[1] - 4],
      facing: [0, 0, -1]
    },
    "spawn.player.respawn": {
      scene: regionId(def, def.regions[0].key),
      position: [0, 0, def.regions[0].bounds.z[1] - 4],
      facing: [0, 0, -1]
    },
    [`spawn.${def.prefix}.start`]: {
      scene: regionId(def, def.regions[0].key),
      position: def.regions[0].bounds ? [0, 0, def.regions[0].bounds.z[1] - 4] : [0, 0, 44],
      facing: [0, 0, -1]
    },
    [`spawn.${def.prefix}.respawn`]: {
      scene: regionId(def, def.regions[0].key),
      position: [0, 0, def.regions[0].bounds.z[1] - 4],
      facing: [0, 0, -1]
    },
    [`spawn.${def.prefix}.outdoor`]: {
      scene: regionId(def, def.regions[0].key),
      position: [0, 0, def.regions[0].bounds.z[1] - 6],
      facing: [0, 0, -1]
    }
  };
  for (const interior of def.interiors) {
    spawn[`spawn.${def.prefix}.${interior.key}`] = {
      scene: interiorId(def, interior.key),
      position: interior.spawn,
      facing: [-1, 0, 0]
    };
  }
  return spawn;
}

function buildNavigation(def, buildings) {
  const outdoorBounds = { x: [-56, 56], z: [-56, 56] };
  const walkable = def.regions.map((region) => idFor(def, "terrain", region.key));
  walkable.push(...def.paths.map((path) => path.id));
  const blocked = buildings.map((building) => building.buildingId);
  return {
    outdoor: {
      navId: `nav.${def.prefix}.outdoor`,
      scene: "res://scenes/template/TemplateWorld.tscn",
      bounds: outdoorBounds,
      cellSize: 0.25,
      cellHeight: 0.2,
      agentRadius: 0.45,
      agentHeight: 1.8,
      stepHeight: 0.35,
      maxSlopeDeg: 30,
      walkable,
      blocked,
      bridges: [],
      bakeMode: "runtime-grid"
    },
    interiors: def.interiors.map((interior) => ({
      navId: `nav.${def.prefix}.${interior.key}`,
      scene: "res://scenes/template/TemplateInterior.tscn",
      bounds: { x: [-interior.size[0] / 2, interior.size[0] / 2], z: [-interior.size[1] / 2, interior.size[1] / 2] },
      agentRadius: 0.4,
      stepHeight: 0.3,
      maxSlopeDeg: 30
    }))
  };
}

function buildAssetReferences(registry) {
  return Object.values(registry)
    .map((asset) => ({
      assetId: asset.assetId,
      name: asset.name,
      category: asset.category,
      usedIn: [...asset.usedIn],
      role: asset.role,
      estimatedCount: Math.max(1, asset.estimatedCount),
      placementRule: asset.placementRule,
      required: true
    }))
    .sort((a, b) => a.assetId.localeCompare(b.assetId));
}

function buildRegionConnections(def) {
  const graph = new Map(def.regions.map((region) => [regionId(def, region.key), new Map()]));
  const add = (a, b, via, type = "walk") => {
    if (!a || !b || a === b) return;
    if (!graph.has(a)) graph.set(a, new Map());
    if (!graph.has(b)) graph.set(b, new Map());
    graph.get(a).set(`${b}|${via}`, { to: b, via, type });
    graph.get(b).set(`${a}|${via}`, { to: a, via, type });
  };
  for (const path of def.paths) {
    const pathRegions = [];
    for (const point of path.points) {
      const region = def.regions.find((item) => inRegion(item, [point[0], 0, point[1]]));
      if (region && pathRegions[pathRegions.length - 1] !== region.key) pathRegions.push(region.key);
    }
    if (pathRegions.length === 0) {
      pathRegions.push(path.from, path.to);
    }
    if (pathRegions[0] !== path.from) pathRegions.unshift(path.from);
    if (pathRegions[pathRegions.length - 1] !== path.to) pathRegions.push(path.to);
    for (let i = 0; i < pathRegions.length - 1; i += 1) {
      add(regionId(def, pathRegions[i]), regionId(def, pathRegions[i + 1]), path.id, path.kind === "main" ? "walk" : "walk");
    }
  }
  return graph;
}

function buildSpec(def) {
  const registry = {};
  const buildings = buildBuildings(def, registry);
  const interiors = buildInteriors(def, registry);
  const slots = buildSlots(def, registry);
  const npcs = buildNpcs(def, registry);
  const interactables = buildInteractables(def, slots);
  const activities = buildActivities(def, slots);
  const quests = buildQuests(def, slots);
  const portals = buildPortals(def);
  const spawnPoints = buildSpawnPoints(def);
  const connections = buildRegionConnections(def);

  for (const npc of def.npcs) {
    if (npc.charAsset) addAssetUse(registry, npc.charAsset, sceneRegionFor(def, npc.scene), "npc-character");
  }
  for (const scenery of def.scenery) {
    addAssetUse(registry, scenery.asset, regionForPosition(def, [scenery.x, 0, scenery.z]), "scenery", "避开道路与建筑入口，成组摆放");
  }
  for (const asset of ["int.interactive-pedestal-01", "eq.display-screen-01", "int.holographic-projector-01", "env.pillar-01", "deco.prop-01"]) {
    if (assetById[asset]) addAssetUse(registry, asset, interactables[0].location.scene, "interactable", "交互物构件");
  }

  const ground = def.regions.map((region) => ({ id: idFor(def, "terrain", region.key), name: region.name, type: region.type }));
  const mainAxis = def.regions.map((region) => region.name).join(" → ");
  const spec = {
    schemaVersion: "world-spec/1.0",
    worldId: def.worldId,
    worldVersion: "1.0.0",
    title: def.title,
    englishTitle: def.englishTitle,
    language: "zh-CN",
    worldTheme: `${def.title} · ${def.theme}`,
    worldPremise: def.premise,
    worldIdentity: def.identity,
    mainStory: def.story,
    playerRole: def.playerRole,
    mainConflict: def.conflict,
    learningMotivation: def.motivation,
    tone: def.tone,
    targetAudience: def.audience,
    coordinateSystem: {
      engine: "Godot 4",
      renderer: "gl_compatibility",
      units: "meter",
      upAxis: "Y",
      forwardAxis: "+Z",
      handedness: "right-handed (Godot)",
      origin: `${def.title}南门出生点中心地面，Y=0`,
      axes: { x: "+X 东，-X 西", z: "+Z 南，-Z 北", y: "+Y 上" },
      assetConvention: "asset forward +Z, origin center-bottom, minY=0"
    },
    worldScale: {
      bounds: { x: [-56, 56], z: [-56, 56], y: [0, 12] },
      size: { x: 112, z: 112, y: 12 },
      playableAreaSqM: 9100,
      outdoorRegionCount: def.regions.length,
      interiorCount: def.interiors.length,
      buildingCount: def.buildings.length,
      targetPlaytimeMinutes: 20,
      walkSpeed: 4.5,
      runSpeed: 6.2,
      fastTravel: false,
      rationale: "112×112 m 容纳 7 个区域、2 座可进入建筑与 1 条主环线；基础循环 20 分钟内完成，不把时间浪费在空跑。"
    },
    mapTopology: {
      type: "hub-and-spoke-with-loop",
      description: "开放主地图（7 个室外区域）+ 2 个可进入室内场景；室内通过传送门切换，模板校准状态跨场景保留。",
      mainAxis,
      branches: def.regions.filter((region) => region.type === "teaching").map((region) => `中央枢纽 → ${region.name}`),
      loops: ["教学支路之间保留一条环路，避免回头路"],
      gates: ["quest.arrival → 地图碑与两座建筑", "quest.calibration → 三处教学槽 + 终审终端"],
      whyNotBigger: "模板只承担“空间自检 + 知识槽校准”；更大的地图属于具体课程生成阶段，由 WorldPatch 扩展。"
    },
    regions: def.regions.map((region) => {
      const rid = regionId(def, region.key);
      return {
        regionId: rid,
        name: region.name,
        type: region.type,
        bounds: { x: region.bounds.x, z: region.bounds.z, y: [0.2, 12] },
        polygon: [
          [region.bounds.x[0], region.bounds.z[0]],
          [region.bounds.x[1], region.bounds.z[0]],
          [region.bounds.x[1], region.bounds.z[1]],
          [region.bounds.x[0], region.bounds.z[1]]
        ],
        elevation: 0.2,
        mapColor: region.color,
        mapLabel: [0, region.bounds.z[0] + 2],
        teachingPurpose: region.teaching,
        gamePurpose: region.game,
        buildings: def.buildings.filter((building) => regionForPosition(def, [building.center[0], 0, building.center[1]]) === rid).map((building) => building.id),
        npcs: def.npcs.filter((npc) => def.regions.some((item) => item.key === npc.scene) && regionId(def, npc.scene) === rid).map((npc) => npc.id),
        interactables: interactables.filter((item) => item.location.scene === rid).map((item) => item.interactableId),
        quests: quests.filter((quest) => quest.regionId === rid).map((quest) => quest.questId),
        landmarks: [],
        entryCondition: region.type === "story" ? "新游戏开始。" : "从相邻区域步行进入。",
        exitCondition: region.type === "climax" ? "完成三处知识槽后激活终审。" : "可随时离开。",
        connections: [...(connections.get(rid)?.values() || [])],
        extensions: { key: region.key }
      };
    }),
    terrain: buildTerrain(def),
    paths: def.paths.map((path) => ({
      pathId: path.id,
      name: path.name,
      kind: path.kind,
      width: path.width,
      points: path.points.map(([x, z]) => [x, 0.2, z]),
      from: regionId(def, path.from),
      to: regionId(def, path.to),
      surface: def.templateId === "tpl.nexus" ? "data-grid" : def.templateId === "tpl.nature" ? "gravel-trail" : path.kind === "main" ? "stone-paved" : "packed-earth",
      extensions: { traffic: path.kind === "main" ? "player+npc" : "player" }
    })),
    buildings,
    interiors,
    landmarks: [
      {
        landmarkId: `landmark.${def.prefix}.hub`,
        name: `${def.title}中央地标`,
        type: "concept",
        regionId: regionId(def, def.regions[1].key),
        position: [0, 0.2, def.regions[1].bounds.z[0] + 8],
        assetRefs: ["env.pillar-01", "deco.prop-01"].filter((asset) => assetById[asset]),
        narrativeMeaning: "模板方向枢纽；三条教学支路从脚下展开。"
      },
      {
        landmarkId: `landmark.${def.prefix}.climax`,
        name: "终审地标",
        type: "terminal",
        regionId: regionId(def, def.climaxRegion),
        position: [0, 0.2, def.slotPositions["slot-climax"][2] + 1.5],
        assetRefs: ["int.interactive-pedestal-01", "deco.prop-01"].filter((asset) => assetById[asset]),
        narrativeMeaning: "模板校准终端；三处知识槽全部点亮后响应。"
      }
    ],
    npcs,
    quests,
    activities,
    interactables,
    spawnPoints,
    portals,
    navigation: buildNavigation(def, buildings),
    assetReferences: buildAssetReferences(registry),
    missingAssets: [],
    learningMappings: [],
    knowledgePointCoverage: [],
    assessmentPlan: [],
    telemetry: [
      { event: "world.enter", payload: ["worldId", "sessionId", "timestamp"] },
      { event: "region.enter", payload: ["regionId", "fromRegionId", "timestamp"] },
      { event: "npc.talk", payload: ["npcId", "dialogueNode", "timestamp"] },
      { event: "slot.activate", payload: ["slotId", "slotKind", "correct", "attempt", "timestamp"] },
      { event: "portal.enter", payload: ["portalId", "fromScene", "toScene", "timestamp"] },
      { event: "template.calibrated", payload: ["templateId", "activeSlotCount", "timestamp"] }
    ],
    performanceBudget: {
      renderer: "gl_compatibility",
      platform: "web",
      targetFps: 60,
      minFps: 30,
      resolution: { design: "1280×720", max: "1920×1080" },
      drawCalls: { outdoorMax: 160, interiorMax: 100, visibleMax: 220 },
      triangles: { visibleMax: 150000, totalSceneMax: 350000 },
      textures: { maxSize: 1024, memoryMB: 40 },
      memory: { totalMB: 220, glbMB: 40 },
      shadows: { enabled: true, mapSize: 1024, maxDistance: 40, casters: ["directional-key"], smallProps: false, npcBlobShadow: true },
      antiAliasing: { msaa: "disabled", screenSpace: "fxaa" },
      postProcessing: { ssao: false, ssr: false, volumetricFog: false, bloom: "low", dof: "fake-depth-only" },
      loading: { preload: def.regions.slice(0, 2).map((region) => regionId(def, region.key)), threaded: def.interiors.map((interior) => interiorId(def, interior.key)), unloadOnExit: true },
      instancing: { multiMesh: def.scenery.map((item) => item.asset).filter((asset, index, arr) => arr.indexOf(asset) === index).slice(0, 8), mergeStatic: true },
      ui: { label3d: "only interactables/NPC names", maxVisibleLabels: 12 }
    },
    artDirection: {
      styleName: def.title.includes("枢纽") ? "Stylized Digital Abstract 2.5D" : "Polished Stylized Isometric 2.5D",
      qualityTier: "Balanced Quality",
      camera: {
        projection: "orthogonal",
        azimuthDeg: 45,
        elevationDeg: 35.264,
        orthoSize: 24,
        followPlayer: true,
        rotate: false,
        offset: [16, 16.8, 16],
        lookAtOffset: [0, 0.8, 0],
        near: 0.1,
        far: 220
      },
      palette: {
        skyTop: def.colors.skyTop,
        skyHorizon: def.colors.skyHorizon,
        ground: def.colors.ground,
        path: def.colors.path,
        structure: def.colors.structure,
        accent: def.colors.accent,
        gold: def.colors.gold,
        regionDefault: def.colors.regionDefault
      },
      lighting: {
        key: def.templateId === "tpl.nexus" ? "cool white 0xE8F6FF, intensity 2.2, from (4,9,6)" : "warm 0xFFF0D6, intensity 2.9, from (5,9,6)",
        fill: def.templateId === "tpl.nexus" ? "cyan 0x3ED0C0, intensity 0.8" : "cool 0xBFE4DD, intensity 0.55",
        rim: `${def.colors.gold} intensity 0.5`,
        background: def.colors.skyHorizon,
        ground: def.colors.ground,
        shadows: "PCFSoft, opacity 0.26"
      },
      materials: { defaultMetallic: 0, defaultRoughness: 0.78, metalMetallic: 0.35, metalRoughness: 0.48, glassAlpha: 0.66, textureMaxSize: 1024 },
      iconography: def.slots.reduce((acc, slot, index) => {
        acc[slot.kind] = `${slot.label} · ${slot.accepts.join("/")}`;
        return acc;
      }, {})
    },
    buildNotes: {
      godotVersion: "4.x",
      renderer: "gl_compatibility",
      webExport: true,
      sceneTree: {
        "res://scenes/template/TemplateWorld.tscn": "数据驱动模板世界根场景",
        "res://scripts/template/TemplateWorld.gd": "读取 WorldSpec 并构建户外/建筑/室内/NPC/交互",
        "res://data/templates/index.json": "模板清单",
        [`res://data/templates/${def.templateId}.json`]: "本模板的运行时 WorldSpec"
      },
      implementationOrder: [
        "1. 读取 WorldSpec 并构建地形、区域台地与道路。",
        "2. 按 prefab 资产构建建筑与碰撞，入口放置传送门。",
        "3. 构建室内房间、家具、NPC 与出口传送门。",
        "4. 放置知识槽控制台、地图碑与终审终端。",
        "5. 验证基础循环：对话 → 地图 → 进入建筑 → 激活三槽 → 终审。"
      ],
      acceptanceTests: [
        "从出生点沿主路可走到中央枢纽与终审区域，全程无卡点。",
        "两座可进入建筑均可进入与返回，返回位置正确。",
        "至少 5 名 NPC 可对话，至少 4 个知识槽可交互。",
        "三处教学知识槽全部激活后，终审终端才可激活。",
        "Web 1280×720 下基础循环可完成。"
      ]
    },
    provenance: {
      designedAt: "2026-12-06",
      designer: "Template System — base world builder",
      inputs: [
        { type: "Template Definition", path: `architecture/world-templates/tools/${def.prefix}.mjs`, id: def.templateId, date: "2026-12-06", note: "模板空间与槽位定义" },
        { type: "Asset Index", path: "architecture/asset-database/asset-index.json", id: "asset-index", date: "2026-12-06", note: "138 个可用 GLB" }
      ],
      missingInputs: [],
      warnings: ["基础世界不绑定具体课程；知识槽保持 empty，等待知识绑定器填充。"]
    },
    reconciliation: [],
    extensions: {
      template: {
        templateId: def.templateId,
        prefix: def.prefix,
        version: "1.0.0",
        subjectAreas: def.subjectAreas,
        grammar: def.grammar,
        biome: def.biome,
        playableLoop: ["与引导员对话", "查看地图碑", "进入至少一座建筑", "点亮三处教学知识槽", "在终审终端完成模板校准"],
        baseWorld: true,
        courseContentBound: false
      },
      knowledgeSlots: slots,
      scenery: def.scenery,
      decor: def.decor,
      map: {
        regions: ground,
        palette: def.colors,
        hubRegionId: regionId(def, def.regions[1].key),
        extensionRegionId: regionId(def, def.regions[6].key)
      },
      extensionPolicy: {
        padRegionId: regionId(def, def.regions[6].key),
        allowedPatchOps: ["add-region", "add-building", "expand-interior", "add-knowledge-slot", "add-npc"],
        maxNewRegions: 3,
        maxNewBuildings: 2,
        maxNewSlotsPerRegion: 2,
        requireAdjacency: true
      }
    }
  };
  return spec;
}

function buildTemplateManifest(def, spec) {
  return {
    templateId: def.templateId,
    version: "1.0.0",
    title: def.title,
    englishTitle: def.englishTitle,
    subtitle: def.identity,
    theme: def.theme,
    grammar: def.grammar,
    biome: def.biome,
    subjectAreas: def.subjectAreas,
    colors: def.colors,
    counts: {
      regions: spec.regions.length,
      buildings: spec.buildings.length,
      interiors: spec.interiors.length,
      npcs: spec.npcs.length,
      knowledgeSlots: spec.extensions.knowledgeSlots.length,
      paths: spec.paths.length,
      interactables: spec.interactables.length
    },
    playableLoop: spec.extensions.template.playableLoop,
    specPath: `res://data/templates/${def.templateId}.json`,
    entryScene: "res://scenes/template/TemplateWorld.tscn",
    baseWorld: true
  };
}

fs.mkdirSync(OUT_ROOT, { recursive: true });
fs.mkdirSync(GODOT_TEMPLATE_DIR, { recursive: true });

const manifests = [];
for (const def of TEMPLATES) {
  const spec = buildSpec(def);
  const templateDir = path.join(OUT_ROOT, def.prefix);
  fs.mkdirSync(templateDir, { recursive: true });
  fs.writeFileSync(path.join(templateDir, "world-spec.json"), JSON.stringify(spec, null, 2) + "\n", "utf8");
  const manifest = buildTemplateManifest(def, spec);
  fs.writeFileSync(path.join(templateDir, "template.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  fs.writeFileSync(path.join(GODOT_TEMPLATE_DIR, `${def.templateId}.json`), JSON.stringify(spec, null, 2) + "\n", "utf8");
  manifests.push(manifest);
  console.log(`built ${def.templateId}: regions=${spec.regions.length} buildings=${spec.buildings.length} interiors=${spec.interiors.length} npcs=${spec.npcs.length} slots=${spec.extensions.knowledgeSlots.length} assets=${spec.assetReferences.length}`);
}

fs.writeFileSync(path.join(GODOT_TEMPLATE_DIR, "index.json"), JSON.stringify({ version: "1.0.0", templates: manifests }, null, 2) + "\n", "utf8");
console.log(`wrote ${manifests.length} templates to ${GODOT_TEMPLATE_DIR}`);
