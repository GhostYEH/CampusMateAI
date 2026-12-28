#!/usr/bin/env node
/**
 * validate-world.mjs — 世界合同验证器（零依赖）
 *
 * 用法：
 *   node validate-world.mjs <world-spec.json> [--manifest <asset-manifest.json>] [--state <world-state.json>] [--patch <world-patch.json>] [--schema-dir <dir>] [--json]
 *
 * 规则分两层：
 *   1. JSON Schema 2020-12 子集（结构、类型、枚举、必填、引用）
 *   2. 语义规则（ID、坐标、资产、连接、任务环、NPC、教学映射、可达性、存档、补丁）
 *
 * 退出码：0 无错误；1 有错误；2 输入/参数错误。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const out = { positional: [], json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--json') out.json = true;
    else if (a === '--quiet') out.quiet = true;
    else if (a === '--manifest') out.manifest = argv[++i];
    else if (a === '--bundle') out.bundle = argv[++i];
    else if (a === '--state') out.state = argv[++i];
    else if (a === '--patch') out.patch = argv[++i];
    else if (a === '--schema-dir') out.schemaDir = argv[++i];
    else if (a === '--help' || a === '-h') out.help = true;
    else out.positional.push(a);
  }
  return out;
}

function readJson(file, label) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    console.error(`[FATAL] 无法读取 ${label}: ${file}\n${e.message}`);
    process.exit(2);
  }
}

function isObject(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function deepEqual(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function typeOf(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  if (Number.isInteger(v)) return 'integer';
  return typeof v;
}

function matchesType(v, t) {
  if (t === 'integer') return Number.isInteger(v);
  if (t === 'number') return typeof v === 'number' && Number.isFinite(v);
  if (t === 'object') return isObject(v);
  if (t === 'array') return Array.isArray(v);
  if (t === 'null') return v === null;
  return typeof v === t;
}

function createSchemaLoader(schemaDir) {
  const cache = new Map();
  function load(file) {
    const name = path.basename(file);
    if (!cache.has(name)) {
      const full = path.join(schemaDir, name);
      if (!fs.existsSync(full)) throw new Error(`Schema 文件不存在: ${full}`);
      cache.set(name, JSON.parse(fs.readFileSync(full, 'utf8')));
    }
    return cache.get(name);
  }
  return { load };
}

function resolvePointer(root, pointer) {
  if (!pointer || pointer === '/') return { value: root, ok: true };
  const parts = pointer.split('/').slice(1).map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'));
  let cur = root;
  for (const part of parts) {
    if (cur === null || cur === undefined) return { value: undefined, ok: false };
    if (Array.isArray(cur)) {
      const idx = Number(part);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return { value: undefined, ok: false };
      cur = cur[idx];
    } else if (isObject(cur)) {
      if (!Object.prototype.hasOwnProperty.call(cur, part)) return { value: undefined, ok: false };
      cur = cur[part];
    } else {
      return { value: undefined, ok: false };
    }
  }
  return { value: cur, ok: true };
}

function resolveRef(ref, baseFile, loader) {
  const hashIndex = ref.indexOf('#');
  const filePart = hashIndex === -1 ? ref : ref.slice(0, hashIndex);
  const pointer = hashIndex === -1 ? '' : ref.slice(hashIndex + 1);
  const targetFile = filePart === '' ? path.basename(baseFile) : path.basename(filePart);
  const root = loader.load(targetFile);
  const resolved = resolvePointer(root, pointer);
  if (!resolved.ok) throw new Error(`无法解析 $ref: ${ref}`);
  return { schema: resolved.value, file: targetFile };
}

function createValidator(schemaDir, errors, warnings) {
  const loader = createSchemaLoader(schemaDir);

  function schemaError(p, message) {
    errors.push({ code: 'SCHEMA', path: p, message });
  }

  function validateSchema(instance, schema, baseFile, p, depth = 0) {
    if (depth > 120) {
      schemaError(p, 'Schema 引用层级过深，可能存在循环');
      return;
    }
    if (schema === true || schema === undefined) return;
    if (schema === false) {
      schemaError(p, '该位置不允许出现任何值');
      return;
    }
    if (!isObject(schema)) return;

    if (schema.$ref) {
      try {
        const resolved = resolveRef(schema.$ref, baseFile, loader);
        validateSchema(instance, resolved.schema, resolved.file, p, depth + 1);
      } catch (e) {
        schemaError(p, e.message);
      }
      return;
    }

    if (schema.const !== undefined && !deepEqual(instance, schema.const)) {
      schemaError(p, `值必须等于常量 ${JSON.stringify(schema.const)}`);
      return;
    }

    if (schema.enum && !schema.enum.some((x) => deepEqual(instance, x))) {
      schemaError(p, `值 ${JSON.stringify(instance)} 不在允许枚举内: ${schema.enum.map((x) => JSON.stringify(x)).join(' | ')}`);
      return;
    }

    if (schema.type) {
      const types = Array.isArray(schema.type) ? schema.type : [schema.type];
      if (!types.some((t) => matchesType(instance, t))) {
        schemaError(p, `类型应为 ${types.join(' | ')}，实际为 ${typeOf(instance)}`);
        return;
      }
    }

    if (schema.oneOf) {
      const start = errors.length;
      let passCount = 0;
      for (const branch of schema.oneOf) {
        const before = errors.length;
        validateSchema(instance, branch, baseFile, p, depth + 1);
        const ok = errors.length === before;
        errors.length = before;
        if (ok) passCount += 1;
      }
      if (passCount !== 1) {
        errors.length = start;
        schemaError(p, `oneOf 要求恰好匹配一种分支，实际匹配 ${passCount} 种`);
      }
      return;
    }

    if (schema.anyOf) {
      let ok = false;
      for (const branch of schema.anyOf) {
        const before = errors.length;
        validateSchema(instance, branch, baseFile, p, depth + 1);
        if (errors.length === before) ok = true;
        errors.length = before;
        if (ok) break;
      }
      if (!ok) schemaError(p, 'anyOf 未匹配任何分支');
      return;
    }

    if (schema.allOf) {
      for (const branch of schema.allOf) validateSchema(instance, branch, baseFile, p, depth + 1);
      return;
    }

    if (schema.not) {
      const start = errors.length;
      validateSchema(instance, schema.not, baseFile, p, depth + 1);
      if (errors.length === start) {
        schemaError(p, 'not 禁止该值');
      } else {
        errors.length = start;
      }
      return;
    }

    if (typeof instance === 'string') {
      const len = [...instance].length;
      if (schema.minLength !== undefined && len < schema.minLength) schemaError(p, `字符串长度 ${len} < ${schema.minLength}`);
      if (schema.maxLength !== undefined && len > schema.maxLength) schemaError(p, `字符串长度 ${len} > ${schema.maxLength}`);
      if (schema.pattern) {
        let re;
        try {
          re = new RegExp(schema.pattern);
        } catch {
          re = null;
        }
        if (re && !re.test(instance)) schemaError(p, `字符串不匹配模式 ${schema.pattern}: ${instance}`);
      }
      if (schema.format === 'date-time') {
        if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(instance)) {
          warnings.push({ code: 'FORMAT', path: p, message: `不是标准 date-time: ${instance}` });
        }
      }
    }

    if (typeof instance === 'number') {
      if (schema.minimum !== undefined && instance < schema.minimum) schemaError(p, `${instance} < minimum ${schema.minimum}`);
      if (schema.maximum !== undefined && instance > schema.maximum) schemaError(p, `${instance} > maximum ${schema.maximum}`);
      if (schema.exclusiveMinimum !== undefined && instance <= schema.exclusiveMinimum) schemaError(p, `${instance} <= exclusiveMinimum ${schema.exclusiveMinimum}`);
      if (schema.exclusiveMaximum !== undefined && instance >= schema.exclusiveMaximum) schemaError(p, `${instance} >= exclusiveMaximum ${schema.exclusiveMaximum}`);
    }

    if (Array.isArray(instance)) {
      if (schema.minItems !== undefined && instance.length < schema.minItems) schemaError(p, `数组长度 ${instance.length} < ${schema.minItems}`);
      if (schema.maxItems !== undefined && instance.length > schema.maxItems) schemaError(p, `数组长度 ${instance.length} > ${schema.maxItems}`);
      if (schema.uniqueItems) {
        const seen = new Set();
        instance.forEach((item, idx) => {
          const key = JSON.stringify(item);
          if (seen.has(key)) schemaError(`${p}[${idx}]`, '数组元素重复');
          seen.add(key);
        });
      }
      if (schema.items) {
        instance.forEach((item, idx) => validateSchema(item, schema.items, baseFile, `${p}[${idx}]`, depth + 1));
      }
    }

    if (isObject(instance)) {
      if (schema.required) {
        for (const key of schema.required) {
          if (!Object.prototype.hasOwnProperty.call(instance, key)) {
            schemaError(`${p}.${key}`, `缺少必填字段 ${key}`);
          }
        }
      }
      const props = schema.properties || {};
      for (const key of Object.keys(instance)) {
        if (Object.prototype.hasOwnProperty.call(props, key)) {
          validateSchema(instance[key], props[key], baseFile, `${p}.${key}`, depth + 1);
          continue;
        }
        let matchedPattern = false;
        if (schema.patternProperties) {
          for (const [pattern, sub] of Object.entries(schema.patternProperties)) {
            let re;
            try {
              re = new RegExp(pattern);
            } catch {
              continue;
            }
            if (re.test(key)) {
              matchedPattern = true;
              validateSchema(instance[key], sub, baseFile, `${p}.${key}`, depth + 1);
            }
          }
        }
        if (!matchedPattern) {
          if (schema.additionalProperties === false) {
            schemaError(`${p}.${key}`, `不允许的字段 ${key}`);
          } else if (isObject(schema.additionalProperties)) {
            validateSchema(instance[key], schema.additionalProperties, baseFile, `${p}.${key}`, depth + 1);
          }
        }
      }
    }
  }

  return { validateSchema, loader };
}

/* ------------------------------------------------------------------ */
/* 语义分析                                                           */
/* ------------------------------------------------------------------ */

function semanticValidate(spec, manifest, errors, warnings) {
  const worldId = spec.worldId;
  const regions = Array.isArray(spec.regions) ? spec.regions : [];
  const interiors = Array.isArray(spec.interiors) ? spec.interiors : [];
  const buildings = Array.isArray(spec.buildings) ? spec.buildings : [];
  const paths = Array.isArray(spec.paths) ? spec.paths : [];
  const npcs = Array.isArray(spec.npcs) ? spec.npcs : [];
  const quests = Array.isArray(spec.quests) ? spec.quests : [];
  const activities = Array.isArray(spec.activities) ? spec.activities : [];
  const interactables = Array.isArray(spec.interactables) ? spec.interactables : [];
  const portals = Array.isArray(spec.portals) ? spec.portals : [];
  const landmarks = Array.isArray(spec.landmarks) ? spec.landmarks : [];
  const assetRefs = Array.isArray(spec.assetReferences) ? spec.assetReferences : [];
  const missingAssets = Array.isArray(spec.missingAssets) ? spec.missingAssets : [];
  const mappings = Array.isArray(spec.learningMappings) ? spec.learningMappings : [];
  const coverages = Array.isArray(spec.knowledgePointCoverage) ? spec.knowledgePointCoverage : [];
  const assessments = Array.isArray(spec.assessmentPlan) ? spec.assessmentPlan : [];
  const dialogues = Array.isArray(spec.dialogues) ? spec.dialogues : [];
  const worldBounds = spec.worldScale?.bounds || {};

  const err = (code, p, message) => errors.push({ code, path: p, message });
  const warn = (code, p, message) => warnings.push({ code, path: p, message });

  const byId = (arr, key) => {
    const map = new Map();
    arr.forEach((item, idx) => {
      const id = item?.[key];
      if (typeof id === 'string' && id !== '') map.set(id, { item, idx });
    });
    return map;
  };

  const regionMap = byId(regions, 'regionId');
  const interiorMap = byId(interiors, 'interiorId');
  const buildingMap = byId(buildings, 'buildingId');
  const pathMap = byId(paths, 'pathId');
  const npcMap = byId(npcs, 'npcId');
  const questMap = byId(quests, 'questId');
  const activityMap = byId(activities, 'activityId');
  const interactableMap = byId(interactables, 'interactableId');
  const portalMap = byId(portals, 'portalId');
  const landmarkMap = byId(landmarks, 'landmarkId');
  const assetDeclMap = byId(assetRefs, 'assetId');
  const dialogueMap = byId(dialogues, 'dialogueId');
  const assessmentMap = byId(assessments, 'assessmentId');
  const sceneMap = new Map([...regionMap, ...interiorMap]);
  const spawnMap = new Map();
  if (spec.spawnPoints && typeof spec.spawnPoints === 'object' && !Array.isArray(spec.spawnPoints)) {
    for (const [id, sp] of Object.entries(spec.spawnPoints)) spawnMap.set(id, sp);
  } else if (Array.isArray(spec.spawnPoints)) {
    spec.spawnPoints.forEach((sp) => { if (sp && sp.spawnId) spawnMap.set(sp.spawnId, sp); });
  }

  function requireScene(id, p, label) {
    if (typeof id !== 'string' || id === '') return null;
    if (!sceneMap.has(id)) {
      err('LINK-001', p, `${label} 指向不存在的场景: ${id}`);
      return null;
    }
    return sceneMap.get(id).item;
  }

  function requireId(map, id, p, label) {
    if (typeof id !== 'string' || id === '') return false;
    if (!map.has(id)) {
      err('LINK-002', p, `${label} 指向不存在的实体: ${id}`);
      return false;
    }
    return true;
  }

  function checkUnique(arr, key, p) {
    const seen = new Map();
    arr.forEach((item, idx) => {
      const id = item?.[key];
      if (typeof id !== 'string' || id === '') return;
      if (seen.has(id)) err('ID-001', `${p}[${idx}].${key}`, `ID 重复: ${id}（首次出现于 [${seen.get(id)}]）`);
      else seen.set(id, idx);
    });
  }

  [
    [regions, 'regionId', '$.regions'],
    [interiors, 'interiorId', '$.interiors'],
    [buildings, 'buildingId', '$.buildings'],
    [paths, 'pathId', '$.paths'],
    [npcs, 'npcId', '$.npcs'],
    [quests, 'questId', '$.quests'],
    [activities, 'activityId', '$.activities'],
    [interactables, 'interactableId', '$.interactables'],
    [portals, 'portalId', '$.portals'],
    [landmarks, 'landmarkId', '$.landmarks'],
    [assetRefs, 'assetId', '$.assetReferences'],
    [dialogues, 'dialogueId', '$.dialogues'],
    [assessments, 'assessmentId', '$.assessmentPlan'],
    [coverages, 'knowledgePointId', '$.knowledgePointCoverage'],
  ].forEach(([arr, key, p]) => checkUnique(arr, key, p));

  // 全局 ID 语义：同一命名空间前缀不得跨类型复用
  const globalIds = new Map();
  const registerGlobal = (id, type, p) => {
    if (typeof id !== 'string' || id === '') return;
    const prefix = id.split('.')[0];
    const key = `${prefix}:${id}`;
    if (globalIds.has(key)) {
      const prev = globalIds.get(key);
      if (prev.type !== type) err('ID-002', p, `ID 跨类型复用: ${id}（${prev.type} / ${type}）`);
    } else {
      globalIds.set(key, { type, p });
    }
  };
  regions.forEach((x, i) => registerGlobal(x.regionId, 'region', `$.regions[${i}]`));
  interiors.forEach((x, i) => registerGlobal(x.interiorId, 'interior', `$.interiors[${i}]`));
  buildings.forEach((x, i) => registerGlobal(x.buildingId, 'building', `$.buildings[${i}]`));
  paths.forEach((x, i) => registerGlobal(x.pathId, 'path', `$.paths[${i}]`));
  npcs.forEach((x, i) => registerGlobal(x.npcId, 'npc', `$.npcs[${i}]`));
  quests.forEach((x, i) => registerGlobal(x.questId, 'quest', `$.quests[${i}]`));
  activities.forEach((x, i) => registerGlobal(x.activityId, 'activity', `$.activities[${i}]`));
  interactables.forEach((x, i) => registerGlobal(x.interactableId, 'interactable', `$.interactables[${i}]`));
  portals.forEach((x, i) => registerGlobal(x.portalId, 'portal', `$.portals[${i}]`));
  landmarks.forEach((x, i) => registerGlobal(x.landmarkId, 'landmark', `$.landmarks[${i}]`));
  assessments.forEach((x, i) => registerGlobal(x.assessmentId, 'assessment', `$.assessmentPlan[${i}]`));

  // 坐标：所有 bounds / footprint 的 min<=max
  function checkBoundsObject(obj, p) {
    for (const axis of ['x', 'y', 'z']) {
      const range = obj[axis];
      if (!Array.isArray(range)) continue;
      if (range.length !== 2 || range.some((v) => typeof v !== 'number' || !Number.isFinite(v))) {
        err('COORD-001', `${p}.${axis}`, `${axis} 范围必须是两个有限数字`);
        continue;
      }
      if (range[0] > range[1]) err('COORD-001', `${p}.${axis}`, `${axis} min ${range[0]} > max ${range[1]}`);
    }
  }
  function scanBounds(node, p) {
    if (Array.isArray(node)) {
      node.forEach((v, i) => scanBounds(v, `${p}[${i}]`));
      return;
    }
    if (!isObject(node)) return;
    if ((Array.isArray(node.x) || Array.isArray(node.z)) && (Array.isArray(node.x) && Array.isArray(node.z))) {
      checkBoundsObject(node, p);
    }
    for (const [k, v] of Object.entries(node)) scanBounds(v, `${p}.${k}`);
  }
  scanBounds(spec.terrain, '$.terrain');
  scanBounds(regions, '$.regions');
  scanBounds(interiors, '$.interiors');
  scanBounds(buildings, '$.buildings');
  scanBounds(landmarks, '$.landmarks');

  const worldX = Array.isArray(worldBounds.x) ? worldBounds.x : null;
  const worldZ = Array.isArray(worldBounds.z) ? worldBounds.z : null;
  const worldY = Array.isArray(worldBounds.y) ? worldBounds.y : null;

  function checkWorldXZ(x, z, p, label) {
    if (worldX && (x < worldX[0] - 0.01 || x > worldX[1] + 0.01)) err('COORD-002', p, `${label} X=${x} 超出世界边界 [${worldX[0]},${worldX[1]}]`);
    if (worldZ && (z < worldZ[0] - 0.01 || z > worldZ[1] + 0.01)) err('COORD-002', p, `${label} Z=${z} 超出世界边界 [${worldZ[0]},${worldZ[1]}]`);
  }
  function checkWorldY(y, p, label) {
    if (worldY && (y < worldY[0] - 0.01 || y > worldY[1] + 0.01)) warn('COORD-003', p, `${label} Y=${y} 超出世界高度 [${worldY[0]},${worldY[1]}]`);
  }

  function checkScenePoint(sceneId, position, p, label) {
    const scene = sceneMap.get(sceneId)?.item;
    if (!scene) return;
    if (!Array.isArray(position) || position.length < 3) return;
    const [x, y, z] = position;
    checkWorldXZ(x, z, p, label);
    checkWorldY(y, p, label);
    const b = scene.bounds;
    if (b && Array.isArray(b.x) && Array.isArray(b.z)) {
      if (x < b.x[0] - 0.01 || x > b.x[1] + 0.01 || z < b.z[0] - 0.01 || z > b.z[1] + 0.01) {
        err('COORD-004', p, `${label} [${x},${z}] 不在场景 ${sceneId} 的 bounds 内`);
      }
    }
  }

  regions.forEach((r, i) => {
    const p = `$.regions[${i}]`;
    if (r.bounds) {
      for (const axis of ['x', 'z']) {
        const b = r.bounds[axis];
        const w = axis === 'x' ? worldX : worldZ;
        if (Array.isArray(b) && w && (b[0] < w[0] - 0.01 || b[1] > w[1] + 0.01)) {
          err('COORD-005', `${p}.bounds.${axis}`, `区域 ${r.regionId} 的 ${axis} 范围 [${b[0]},${b[1]}] 超出世界边界`);
        }
      }
    }
  });

  // 资产
  const manifestMap = new Map();
  if (manifest) {
    const list = Array.isArray(manifest.assets) ? manifest.assets : Array.isArray(manifest) ? manifest : [];
    list.forEach((a) => { if (a && a.id) manifestMap.set(a.id, a); });
  }
  const proceduralAllowed = (id) => typeof id === 'string' && (id.startsWith('procedural.') || id.startsWith('char.'));
  const declaredAssets = new Set(assetRefs.map((a) => a.assetId).filter(Boolean));

  function checkAssetId(id, p, label) {
    if (typeof id !== 'string' || id === '') return;
    if (manifestMap.size > 0 && !manifestMap.has(id) && !proceduralAllowed(id)) {
      err('ASSET-001', p, `${label} 的 assetId 不在 Asset Manifest: ${id}`);
    }
    if (!declaredAssets.has(id) && !proceduralAllowed(id)) {
      warn('ASSET-002', p, `${label} 的 assetId 未在 assetReferences 登记: ${id}`);
    }
  }

  function checkAssetRefs(list, p, label) {
    if (!Array.isArray(list)) return;
    list.forEach((ref, idx) => {
      if (typeof ref === 'string') checkAssetId(ref, `${p}[${idx}]`, label);
      else if (isObject(ref)) {
        if (ref.path || ref.url || ref.file || ref.src) err('ASSET-003', `${p}[${idx}]`, `${label} 资产引用不得包含文件路径字段`);
        checkAssetId(ref.assetId, `${p}[${idx}].assetId`, label);
      }
    });
  }

  assetRefs.forEach((a, i) => {
    checkAssetId(a.assetId, `$.assetReferences[${i}].assetId`, 'assetReference');
    if (Array.isArray(a.usedIn)) {
      a.usedIn.forEach((u, j) => {
        if (!sceneMap.has(u) && !buildingMap.has(u) && !landmarkMap.has(u)) {
          err('ASSET-004', `$.assetReferences[${i}].usedIn[${j}]`, `usedIn 指向不存在的场景/建筑/地标: ${u}`);
        }
      });
    }
  });

  buildings.forEach((b, i) => {
    checkAssetRefs(b.assetRefs, `$.buildings[${i}].assetRefs`, `建筑 ${b.buildingId}`);
    const fp = b.footprint;
    if (fp) {
      if (fp.x) {
        if (fp.x[0] < (worldX?.[0] ?? -Infinity) - 0.01 || fp.x[1] > (worldX?.[1] ?? Infinity) + 0.01) err('COORD-006', `$.buildings[${i}].footprint.x`, `建筑 ${b.buildingId} X 超出世界边界`);
      }
      if (fp.z) {
        if (fp.z[0] < (worldZ?.[0] ?? -Infinity) - 0.01 || fp.z[1] > (worldZ?.[1] ?? Infinity) + 0.01) err('COORD-006', `$.buildings[${i}].footprint.z`, `建筑 ${b.buildingId} Z 超出世界边界`);
      }
      if (fp.y && b.height !== undefined) {
        const span = fp.y[1] - fp.y[0];
        const matchesRoof = Math.abs(fp.y[1] - b.height) <= 0.01;
        const matchesSpan = Math.abs(span - b.height) <= 0.01;
        if (!matchesRoof && !matchesSpan) {
          warn('COORD-007', `$.buildings[${i}].height`, `建筑 ${b.buildingId} height=${b.height} 与 footprint.y 屋顶 ${fp.y[1]} / 跨度 ${span} 均不一致`);
        }
      }
    }
    if (b.entrance && fp) {
      const [ex, ey, ez] = b.entrance.position || [];
      if ([ex, ez].every((v) => typeof v === 'number')) {
        const dx = Math.min(Math.abs(ex - fp.x[0]), Math.abs(ex - fp.x[1]));
        const dz = Math.min(Math.abs(ez - fp.z[0]), Math.abs(ez - fp.z[1]));
        if (Math.min(dx, dz) > 0.75) warn('COORD-008', `$.buildings[${i}].entrance.position`, `建筑 ${b.buildingId} 入口不在 footprint 边界附近`);
        if (ey !== undefined && fp.y && (ey < fp.y[0] - 0.05 || ey > fp.y[1] + 0.05)) warn('COORD-008', `$.buildings[${i}].entrance.position`, `建筑 ${b.buildingId} 入口 Y 不在 footprint 高度内`);
      }
    }
    if (b.interiorId && !interiorMap.has(b.interiorId)) err('LINK-003', `$.buildings[${i}].interiorId`, `建筑 ${b.buildingId} 指向不存在的室内: ${b.interiorId}`);
  });

  interiors.forEach((it, i) => {
    checkAssetRefs(it.assetRefs, `$.interiors[${i}].assetRefs`, `室内 ${it.interiorId}`);
    if (!buildingMap.has(it.parentBuilding)) err('LINK-004', `$.interiors[${i}].parentBuilding`, `室内 ${it.interiorId} 的 parentBuilding 不存在: ${it.parentBuilding}`);
    else {
      const b = buildingMap.get(it.parentBuilding).item;
      if (b.interiorId !== it.interiorId) err('LINK-005', `$.interiors[${i}].parentBuilding`, `建筑 ${b.buildingId}.interiorId 未反向指向 ${it.interiorId}`);
    }
    if (it.exitPortal && !portalMap.has(it.exitPortal)) err('LINK-006', `$.interiors[${i}].exitPortal`, `室内 ${it.interiorId} 的 exitPortal 不存在: ${it.exitPortal}`);
    if (Array.isArray(it.spawn)) checkScenePoint(it.interiorId, it.spawn, `$.interiors[${i}].spawn`, `室内 ${it.interiorId} 出生点`);
    (it.layoutObjects || []).forEach((o, j) => {
      if (o.assetId) checkAssetId(o.assetId, `$.interiors[${i}].layoutObjects[${j}].assetId`, `室内布局对象 ${o.id}`);
      if (o.npcId && !npcMap.has(o.npcId)) err('LINK-007', `$.interiors[${i}].layoutObjects[${j}].npcId`, `布局对象 ${o.id} 指向不存在的 NPC: ${o.npcId}`);
    });
    (it.npcs || []).forEach((id, j) => requireId(npcMap, id, `$.interiors[${i}].npcs[${j}]`, '室内 NPC'));
    (it.interactables || []).forEach((id, j) => requireId(interactableMap, id, `$.interiors[${i}].interactables[${j}]`, '室内交互物'));
    (it.quests || []).forEach((id, j) => requireId(questMap, id, `$.interiors[${i}].quests[${j}]`, '室内任务'));
  });

  landmarks.forEach((l, i) => {
    checkAssetRefs(l.assetRefs, `$.landmarks[${i}].assetRefs`, `地标 ${l.landmarkId}`);
    if (Array.isArray(l.position)) {
      checkWorldXZ(l.position[0], l.position[2], `$.landmarks[${i}].position`, `地标 ${l.landmarkId}`);
      checkWorldY(l.position[1], `$.landmarks[${i}].position`, `地标 ${l.landmarkId}`);
    }
  });

  npcs.forEach((n, i) => {
    const p = `$.npcs[${i}]`;
    if (n.location) {
      requireScene(n.location.scene, `${p}.location.scene`, `NPC ${n.npcId}`);
      if (Array.isArray(n.location.position)) checkScenePoint(n.location.scene, n.location.position, `${p}.location.position`, `NPC ${n.npcId}`);
    }
    (n.questIds || []).forEach((id, j) => requireId(questMap, id, `${p}.questIds[${j}]`, 'NPC 任务'));
    if (n.interactionRules?.dialogueId && !dialogueMap.has(n.interactionRules.dialogueId)) {
      err('LINK-008', `${p}.interactionRules.dialogueId`, `NPC ${n.npcId} 指向不存在的对话: ${n.interactionRules.dialogueId}`);
    }
    if (n.dialogue) {
      if (!Array.isArray(n.dialogue.nodes) || !n.dialogue.nodes.some((x) => x.nodeId === n.dialogue.startNodeId)) {
        err('LINK-009', `${p}.dialogue.startNodeId`, `NPC ${n.npcId} 内联对话的 startNodeId 不存在`);
      }
    }
    if (n.characterAssetId) checkAssetId(n.characterAssetId, `${p}.characterAssetId`, `NPC ${n.npcId}`);
    if (n.requestedCharacterAssetId && !proceduralAllowed(n.requestedCharacterAssetId)) {
      const requested = missingAssets.some((m) => m.requestId === n.requestedCharacterAssetId);
      if (!requested) warn('ASSET-005', `${p}.requestedCharacterAssetId`, `NPC ${n.npcId} 请求的角色资产未在 missingAssets 登记: ${n.requestedCharacterAssetId}`);
    }
    if (n.characterAssetStatus && ['missing', 'placeholder'].includes(n.characterAssetStatus) && n.requestedCharacterAssetId) {
      const requested = missingAssets.some((m) => m.requestId === n.requestedCharacterAssetId);
      if (!requested) warn('ASSET-006', `${p}.requestedCharacterAssetId`, `NPC ${n.npcId} 使用占位但未登记缺失资产请求`);
    }
  });

  buildings.forEach((b, i) => {
    (b.assetRefs || []).forEach((ref, j) => {
      if (isObject(ref) && (ref.path || ref.url || ref.src)) err('ASSET-003', `$.buildings[${i}].assetRefs[${j}]`, '资产引用不得包含文件路径');
    });
  });

  const objectiveUniverse = new Set();
  quests.forEach((q) => (q.objectives || []).forEach((o) => { if (o && o.objectiveId) objectiveUniverse.add(o.objectiveId); }));
  mappings.forEach((m) => { if (m && m.objectiveId) objectiveUniverse.add(m.objectiveId); });
  assessments.forEach((a) => { if (a && a.objectiveId) objectiveUniverse.add(a.objectiveId); });

  quests.forEach((q, i) => {
    const p = `$.quests[${i}]`;
    const giverId = q.giver || q.giverNpcId;
    if (giverId) requireId(npcMap, giverId, `${p}.${q.giver ? 'giver' : 'giverNpcId'}`, '任务发布者');
    requireScene(q.regionId, `${p}.regionId`, `任务 ${q.questId}`);
    (q.objectiveIds || []).forEach((oid, j) => {
      const inline = (q.objectives || []).some((o) => o && o.objectiveId === oid);
      if (!inline && !objectiveUniverse.has(oid)) {
        err('LINK-015', `${p}.objectiveIds[${j}]`, `任务 ${q.questId} 的目标 ${oid} 未在任务 objectives、learningMappings 或 assessmentPlan 中定义`);
      }
    });
    (q.activityIds || []).forEach((id, j) => requireId(activityMap, id, `${p}.activityIds[${j}]`, '任务活动'));
    (q.prerequisites || []).forEach((pre, j) => {
      if (typeof pre === 'string' && pre.startsWith('quest.') && !questMap.has(pre)) warn('QUEST-001', `${p}.prerequisites[${j}]`, `前置任务不存在: ${pre}`);
      if (isObject(pre) && pre.type === 'quest-completed' && pre.questId && !questMap.has(pre.questId)) warn('QUEST-001', `${p}.prerequisites[${j}].questId`, `前置任务不存在: ${pre.questId}`);
    });
    (q.evidenceIds || []).forEach((id, j) => {
      const known = assessments.some((a) => a.evidenceId === id) || (q.evidence || []).some((e) => e.evidenceId === id);
      if (!known) warn('QUEST-002', `${p}.evidenceIds[${j}]`, `证据未在评估或任务内定义: ${id}`);
    });
    if ((q.activityIds || []).length === 0 && q.type !== 'tutorial') warn('QUEST-003', `${p}.activityIds`, `任务 ${q.questId} 没有活动`);
  });

  activities.forEach((a, i) => {
    const p = `$.activities[${i}]`;
    requireScene(a.regionId, `${p}.regionId`, `活动 ${a.activityId}`);
    if (a.npcId) requireId(npcMap, a.npcId, `${p}.npcId`, '活动 NPC');
    if (a.interactableId) requireId(interactableMap, a.interactableId, `${p}.interactableId`, '活动交互物');
    if (a.assessmentId) requireId(assessmentMap, a.assessmentId, `${p}.assessmentId`, '活动评估');
    if (!a.assessmentId && a.required !== false && !['dialogue', 'exploration'].includes(a.type)) {
      warn('TEACH-004', `${p}.assessmentId`, `活动 ${a.activityId} 类型为 ${a.type} 但没有评估`);
    }
  });

  interactables.forEach((it, i) => {
    const p = `$.interactables[${i}]`;
    requireScene(it.location?.scene, `${p}.location.scene`, `交互物 ${it.interactableId}`);
    if (it.location?.position) checkScenePoint(it.location.scene, it.location.position, `${p}.location.position`, `交互物 ${it.interactableId}`);
    if (it.activityId) requireId(activityMap, it.activityId, `${p}.activityId`, '交互物活动');
    checkAssetRefs(it.assetRefs, `${p}.assetRefs`, `交互物 ${it.interactableId}`);
  });

  portals.forEach((pt, i) => {
    const p = `$.portals[${i}]`;
    requireScene(pt.from?.scene, `${p}.from.scene`, `传送门 ${pt.portalId} 起点`);
    requireScene(pt.to?.scene, `${p}.to.scene`, `传送门 ${pt.portalId} 终点`);
    if (pt.from?.position) checkScenePoint(pt.from.scene, pt.from.position, `${p}.from.position`, `传送门 ${pt.portalId} 起点`);
    if (pt.to?.position) checkScenePoint(pt.to.scene, pt.to.position, `${p}.to.position`, `传送门 ${pt.portalId} 终点`);
    [['from', '起点'], ['to', '终点']].forEach(([epKey, label]) => {
      const ep = pt[epKey];
      if (ep && typeof ep.spawn === 'string' && ep.spawn !== '' && !spawnMap.has(ep.spawn)) {
        err('LINK-016', `${p}.${epKey}.spawn`, `传送门 ${pt.portalId} ${label}出生点 ${ep.spawn} 不存在于 spawnPoints`);
      }
    });
    if (pt.exitPortalId) {
      const back = portalMap.get(pt.exitPortalId);
      if (!back) err('LINK-010', `${p}.exitPortalId`, `传送门 ${pt.portalId} 的 exitPortalId 不存在: ${pt.exitPortalId}`);
      else if (back.item.exitPortalId !== pt.portalId) err('LINK-011', `${p}.exitPortalId`, `传送门 ${pt.portalId} 与 ${pt.exitPortalId} 未互相回指`);
    }
  });

  for (const [id, sp] of spawnMap) {
    const p = `$.spawnPoints.${id}`;
    if (!sp || typeof sp !== 'object') continue;
    if (!sceneMap.has(sp.scene)) {
      err('LINK-017', `${p}.scene`, `出生点 ${id} 所在场景不存在: ${sp.scene}`);
    }
    if (Array.isArray(sp.position)) checkScenePoint(sp.scene, sp.position, `${p}.position`, `出生点 ${id}`);
  }

  // 区域连接
  regions.forEach((r, i) => {
    (r.connections || []).forEach((c, j) => {
      const p = `$.regions[${i}].connections[${j}]`;
      requireScene(c.to, `${p}.to`, `区域 ${r.regionId} 连接`);
      if (!pathMap.has(c.via) && !portalMap.has(c.via)) err('LINK-012', `${p}.via`, `连接载体不存在: ${c.via}`);
      if (typeof c.via === 'string') {
        if (c.via.startsWith('portal.') && c.type !== 'portal') err('LINK-013', `${p}.type`, `portal 连接类型应为 portal，实际 ${c.type}`);
        if (c.via.startsWith('path.') && c.type === 'portal') err('LINK-013', `${p}.type`, `path 连接类型不应为 portal`);
      }
    });
  });

  // 路径。v1 允许 from/to 指向另一条路径或建筑入口，因此按连接锚点校验。
  const requirePathEndpoint = (id, p, label) => {
    if (typeof id !== 'string' || id === '') return;
    if (!sceneMap.has(id) && !pathMap.has(id) && !buildingMap.has(id) && !landmarkMap.has(id)) {
      err('LINK-014', p, `${label} 指向不存在的场景/路径/建筑锚点: ${id}`);
    }
  };
  paths.forEach((pt, i) => {
    const p = `$.paths[${i}]`;
    requirePathEndpoint(pt.from, `${p}.from`, `路径 ${pt.pathId} 起点`);
    requirePathEndpoint(pt.to, `${p}.to`, `路径 ${pt.pathId} 终点`);
    (pt.points || []).forEach((xy, j) => {
      if (Array.isArray(xy)) {
        checkWorldXZ(xy[0], xy[1], `${p}.points[${j}]`, `路径 ${pt.pathId} 点`);
      }
    });
  });

  // 任务依赖环
  const questEdges = new Map();
  quests.forEach((q) => {
    const edges = new Set();
    (q.prerequisiteQuestIds || []).forEach((id) => { if (questMap.has(id)) edges.add(id); });
    (q.prerequisites || []).forEach((pre) => {
      if (typeof pre === 'string' && questMap.has(pre)) edges.add(pre);
      if (isObject(pre) && pre.type === 'quest-completed' && pre.questId && questMap.has(pre.questId)) edges.add(pre.questId);
    });
    questEdges.set(q.questId, edges);
  });
  const color = new Map();
  const stack = [];
  function dfs(qid) {
    color.set(qid, 1);
    stack.push(qid);
    for (const dep of questEdges.get(qid) || []) {
      if (color.get(dep) === 1) {
        const cycle = [...stack.slice(stack.indexOf(dep)), dep].join(' -> ');
        err('QUEST-004', '$.quests', `任务依赖存在环: ${cycle}`);
      } else if (!color.get(dep)) {
        dfs(dep);
      }
    }
    stack.pop();
    color.set(qid, 2);
  }
  quests.forEach((q) => { if (!color.get(q.questId)) dfs(q.questId); });

  // 可达性
  if (regions.length > 0) {
    const graph = new Map();
    const addEdge = (a, b) => {
      if (!graph.has(a)) graph.set(a, new Set());
      graph.get(a).add(b);
    };
    regions.forEach((r) => {
      (r.connections || []).forEach((c) => {
        if (sceneMap.has(c.to)) addEdge(r.regionId, c.to);
      });
    });
    portals.forEach((pt) => {
      if (pt.from?.scene && pt.to?.scene) {
        addEdge(pt.from.scene, pt.to.scene);
        addEdge(pt.to.scene, pt.from.scene);
      }
    });
    const start = spec.spawnPoints?.['spawn.player.start']?.scene || regions[0].regionId;
    const visited = new Set([start]);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift();
      for (const next of graph.get(cur) || []) {
        if (!visited.has(next)) {
          visited.add(next);
          queue.push(next);
        }
      }
    }
    regions.forEach((r) => {
      if (!visited.has(r.regionId)) err('REACH-001', '$.regions', `区域不可达: ${r.regionId}（起点 ${start}）`);
    });
    interiors.forEach((it) => {
      if (!visited.has(it.interiorId)) warn('REACH-002', '$.interiors', `室内不可达: ${it.interiorId}`);
    });
    quests.forEach((q) => {
      if (q.regionId && !visited.has(q.regionId)) err('REACH-003', '$.quests', `任务 ${q.questId} 所在区域不可达: ${q.regionId}`);
    });
  }

  // 教学映射完整性
  const mappingsByObjective = new Map();
  mappings.forEach((m) => {
    if (!mappingsByObjective.has(m.objectiveId)) mappingsByObjective.set(m.objectiveId, []);
    mappingsByObjective.get(m.objectiveId).push(m);
  });
  assessments.forEach((a, i) => {
    if (!mappingsByObjective.has(a.objectiveId)) {
      warn('TEACH-001', `$.assessmentPlan[${i}].objectiveId`, `评估 ${a.assessmentId} 的目标 ${a.objectiveId} 没有 learningMapping`);
    }
  });
  mappings.forEach((m, i) => {
    const p = `$.learningMappings[${i}]`;
    requireId(assessmentMap, m.assessmentId, `${p}.assessmentId`, '学习映射评估');
    if (m.companionAssessmentId) requireId(assessmentMap, m.companionAssessmentId, `${p}.companionAssessmentId`, '伴随评估');
    (m.questIds || []).forEach((id, j) => requireId(questMap, id, `${p}.questIds[${j}]`, '映射任务'));
    (m.activityIds || []).forEach((id, j) => requireId(activityMap, id, `${p}.activityIds[${j}]`, '映射活动'));
    (m.regionIds || []).forEach((id, j) => requireScene(id, `${p}.regionIds[${j}]`, '映射区域'));
    (m.npcIds || []).forEach((id, j) => requireId(npcMap, id, `${p}.npcIds[${j}]`, '映射 NPC'));
    (m.interactableIds || []).forEach((id, j) => requireId(interactableMap, id, `${p}.interactableIds[${j}]`, '映射交互物'));
    const evidenceKnown = assessments.some((a) => a.evidenceId === m.evidenceId) || quests.some((q) => (q.evidenceIds || []).includes(m.evidenceId));
    if (!evidenceKnown) warn('TEACH-005', `${p}.evidenceId`, `映射证据未在评估或任务中定义: ${m.evidenceId}`);
  });

  const mappedKp = new Set();
  mappings.forEach((m) => (m.knowledgePointIds || []).forEach((kp) => mappedKp.add(kp)));
  activities.forEach((a) => (a.knowledgePointIds || []).forEach((kp) => mappedKp.add(kp)));
  coverages.forEach((c, i) => {
    const p = `$.knowledgePointCoverage[${i}]`;
    requireId(assessmentMap, c.assessmentId, `${p}.assessmentId`, '知识点覆盖评估');
    (c.activityIds || []).forEach((id, j) => requireId(activityMap, id, `${p}.activityIds[${j}]`, '知识点覆盖活动'));
    if (!mappedKp.has(c.knowledgePointId)) warn('TEACH-006', `${p}.knowledgePointId`, `知识点 ${c.knowledgePointId} 未出现在任何映射或活动中`);
  });
  activities.forEach((a, i) => {
    (a.knowledgePointIds || []).forEach((kp, j) => {
      if (!mappedKp.has(kp)) warn('TEACH-007', `$.activities[${i}].knowledgePointIds[${j}]`, `知识点 ${kp} 未被覆盖检查引用`);
    });
  });

  // 区域/室内是否有承载内容
  regions.forEach((r, i) => {
    const hasActivity = activities.some((a) => a.regionId === r.regionId);
    const hasQuest = quests.some((q) => q.regionId === r.regionId);
    const hasBuilding = buildings.some((b) => (r.buildings || []).includes(b.buildingId));
    if (!hasActivity && !hasQuest && !hasBuilding && !['hub', 'story', 'transition'].includes(r.type)) {
      warn('TEACH-008', `$.regions[${i}]`, `区域 ${r.regionId} 没有任务、活动或建筑`);
    }
  });
  interiors.forEach((it, i) => {
    const hasActivity = activities.some((a) => a.regionId === it.interiorId);
    const hasNpc = (it.npcs || []).length > 0;
    const hasInteractable = (it.interactables || []).length > 0;
    if (!hasActivity && !hasNpc && !hasInteractable) warn('TEACH-009', `$.interiors[${i}]`, `室内 ${it.interiorId} 没有活动、NPC 或交互物`);
  });

  // 计数
  const ws = spec.worldScale || {};
  const countChecks = [
    ['outdoorRegionCount', regions.length, '$.worldScale.outdoorRegionCount', '室外区域'],
    ['interiorCount', interiors.length, '$.worldScale.interiorCount', '室内'],
    ['buildingCount', buildings.length, '$.worldScale.buildingCount', '建筑'],
  ];
  countChecks.forEach(([key, actual, p, label]) => {
    if (ws[key] !== undefined && ws[key] !== actual) warn('COUNT-001', p, `${label}计数 ${ws[key]} != 实际 ${actual}`);
  });

  // 引用了不存在场景的 spawn / NPC / interactable 已在上面检查。
  // 存档与补丁由外部函数处理。
  return {
    counts: {
      regions: regions.length,
      interiors: interiors.length,
      buildings: buildings.length,
      paths: paths.length,
      npcs: npcs.length,
      quests: quests.length,
      activities: activities.length,
      interactables: interactables.length,
      portals: portals.length,
      landmarks: landmarks.length,
      assetReferences: assetRefs.length,
      missingAssets: missingAssets.length,
      learningMappings: mappings.length,
      assessmentPlan: assessments.length,
    },
    maps: { regionMap, interiorMap, buildingMap, pathMap, npcMap, questMap, activityMap, interactableMap, portalMap, landmarkMap, dialogueMap, assessmentMap, sceneMap, spawnMap },
  };
}

/* ------------------------------------------------------------------ */
/* 存档与补丁                                                         */
/* ------------------------------------------------------------------ */

function validateState(state, spec, worldMaps, errors, warnings) {
  const err = (code, p, message) => errors.push({ code, path: p, message });
  const warn = (code, p, message) => warnings.push({ code, path: p, message });
  if (state.worldId !== spec.worldId) err('STATE-001', '$.state.worldId', `存档 worldId ${state.worldId} 与世界 ${spec.worldId} 不一致`);
  const specRevision = spec.revision ?? 0;
  if (typeof state.worldRevision === 'number') {
    if (state.worldRevision > specRevision) err('STATE-002', '$.state.worldRevision', `存档 revision ${state.worldRevision} 大于世界 revision ${specRevision}`);
    else if (state.worldRevision < specRevision) warn('STATE-003', '$.state.worldRevision', `存档 revision ${state.worldRevision} 小于世界 revision ${specRevision}，需要迁移`);
  }
  const { sceneMap, questMap, activityMap, assessmentMap, regionMap, interiorMap } = worldMaps;
  if (state.player?.scene && !sceneMap.has(state.player.scene)) err('STATE-004', '$.state.player.scene', `玩家场景不存在: ${state.player.scene}`);
  for (const [key, value] of Object.entries(state.quests || {})) if (!questMap.has(key)) err('STATE-005', `$.state.quests.${key}`, `存档任务不存在: ${key}`);
  for (const [key, value] of Object.entries(state.activities || {})) if (!activityMap.has(key)) err('STATE-006', `$.state.activities.${key}`, `存档活动不存在: ${key}`);
  for (const [key, value] of Object.entries(state.assessments || {})) if (!assessmentMap.has(key)) err('STATE-007', `$.state.assessments.${key}`, `存档评估不存在: ${key}`);
  for (const [key, value] of Object.entries(state.regions || {})) if (!regionMap.has(key) && !interiorMap.has(key)) err('STATE-008', `$.state.regions.${key}`, `存档区域不存在: ${key}`);
  const objectives = new Set();
  (spec.learningMappings || []).forEach((m) => objectives.add(m.objectiveId));
  (spec.assessmentPlan || []).forEach((a) => objectives.add(a.objectiveId));
  (spec.quests || []).forEach((q) => (q.objectiveIds || []).forEach((id) => objectives.add(id)));
  (state.learning?.objectives || []).forEach((o, i) => {
    if (!objectives.has(o.objectiveId)) warn('STATE-009', `$.state.learning.objectives[${i}].objectiveId`, `学习目标未在世界中定义: ${o.objectiveId}`);
  });
}

function collectionFor(entityType, spec) {
  const mapping = {
    region: ['regions', 'regionId', true],
    path: ['paths', 'pathId', true],
    building: ['buildings', 'buildingId', true],
    interior: ['interiors', 'interiorId', true],
    landmark: ['landmarks', 'landmarkId', true],
    npc: ['npcs', 'npcId', true],
    dialogue: ['dialogues', 'dialogueId', true],
    quest: ['quests', 'questId', true],
    activity: ['activities', 'activityId', true],
    interactable: ['interactables', 'interactableId', true],
    assessment: ['assessmentPlan', 'assessmentId', true],
    assetReference: ['assetReferences', 'assetId', true],
    portal: ['portals', 'portalId', true],
    spawnPoint: ['spawnPoints', null, false],
    terrain: ['terrain', null, false],
    navigation: ['navigation', null, false],
    chapter: ['chapters', 'chapterId', true],
    learningMapping: ['learningMappings', 'objectiveId', true],
  };
  const entry = mapping[entityType];
  if (!entry) return null;
  const [key, idKey, isArray] = entry;
  return { key, idKey, isArray, value: spec[key] };
}

function validatePatch(patch, spec, errors, warnings) {
  const err = (code, p, message) => errors.push({ code, path: p, message });
  const warn = (code, p, message) => warnings.push({ code, path: p, message });
  if (patch.worldId !== spec.worldId) err('PATCH-001', '$.patch.worldId', `补丁 worldId ${patch.worldId} 与世界 ${spec.worldId} 不一致`);
  if (typeof patch.baseRevision === 'number' && typeof patch.targetRevision === 'number' && patch.targetRevision !== patch.baseRevision + 1) {
    err('PATCH-002', '$.patch.targetRevision', `targetRevision 必须等于 baseRevision + 1`);
  }
  const ops = Array.isArray(patch.operations) ? patch.operations : [];
  ops.forEach((op, i) => {
    const p = `$.patch.operations[${i}]`;
    const col = collectionFor(op.entityType, spec);
    if (!col) {
      err('PATCH-003', `${p}.entityType`, `不支持的实体类型: ${op.entityType}`);
      return;
    }
    const exists = col.isArray
      ? (col.value || []).some((x) => x?.[col.idKey] === op.entityId)
      : op.entityType === 'spawnPoint'
        ? Boolean(spec.spawnPoints?.[op.entityId])
        : op.entityType === 'terrain'
          ? Boolean(spec.terrain)
          : op.entityType === 'navigation'
            ? Boolean(spec.navigation)
            : Boolean(spec[col.key]);
    if (op.op === 'add') {
      if (op.value === undefined) err('PATCH-004', `${p}.value`, 'add 操作必须带 value');
      if (exists) err('PATCH-005', `${p}.entityId`, `add 的实体已存在: ${op.entityId}`);
    } else if (op.op === 'update') {
      if (!exists) err('PATCH-006', `${p}.entityId`, `update 的实体不存在: ${op.entityId}`);
      if (op.value === undefined && !op.path) err('PATCH-007', `${p}.value`, 'update 必须带 value 或 path');
    } else if (op.op === 'unlock') {
      if (op.entityType !== 'region') err('PATCH-008', `${p}.entityType`, 'unlock 只适用于 region');
      if (!exists) err('PATCH-006', `${p}.entityId`, `unlock 的区域不存在: ${op.entityId}`);
      if (!op.condition) err('PATCH-009', `${p}.condition`, 'unlock 必须带 condition');
    } else if (op.op === 'deprecate') {
      if (!exists) err('PATCH-006', `${p}.entityId`, `deprecate 的实体不存在: ${op.entityId}`);
      if (!op.replacedBy) warn('PATCH-010', `${p}.replacedBy`, 'deprecate 建议提供 replacedBy');
    } else if (op.op === 'replace') {
      if (!exists) err('PATCH-006', `${p}.entityId`, `replace 的实体不存在: ${op.entityId}`);
      if (op.value === undefined) err('PATCH-004', `${p}.value`, 'replace 必须带 value');
    }
  });
}

/* ------------------------------------------------------------------ */
/* CLI                                                                */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* RuntimeWorldBundle 校验（--bundle 模式）                            */
/* ------------------------------------------------------------------ */

const BUNDLE_VERSION = 'runtime-world-bundle/1.0';

/** 与 compile-bundle.mjs 保持一致的稳定序列化：对象键排序、数组保序。 */
function canonicalBundleValue(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalBundleValue).join(',') + ']';
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return '{' + keys.map((k) => JSON.stringify(k) + ':' + canonicalBundleValue(value[k])).join(',') + '}';
  }
  return JSON.stringify(value === undefined ? null : value);
}

function specHashOf(spec) {
  return crypto.createHash('sha256').update(canonicalBundleValue(spec), 'utf8').digest('hex');
}

function collectSpawnMap(spec) {
  const map = new Map();
  if (!isObject(spec) || !spec.spawnPoints) return map;
  if (Array.isArray(spec.spawnPoints)) {
    spec.spawnPoints.forEach((sp) => { if (sp && sp.spawnId) map.set(sp.spawnId, sp); });
  } else if (isObject(spec.spawnPoints)) {
    for (const [id, sp] of Object.entries(spec.spawnPoints)) map.set(id, sp);
  }
  return map;
}

function validateBundle(bundle, errors, warnings) {
  const err = (code, p, message) => errors.push({ code, path: p, message });
  const warn = (code, p, message) => warnings.push({ code, path: p, message });

  if (!isObject(bundle)) {
    err('BUNDLE-000', '$', 'bundle 必须是 JSON 对象');
    return;
  }

  const BUNDLE_REQUIRED = [
    'bundleVersion', 'worldId', 'courseId', 'chapterId', 'worldRevision',
    'schemaVersion', 'worldSpec', 'assetManifest', 'entryScene',
    'interiorSceneMap', 'generatedAt', 'specHash', 'appliedPatches',
  ];
  for (const key of BUNDLE_REQUIRED) {
    if (!Object.prototype.hasOwnProperty.call(bundle, key)) err('BUNDLE-001', '$.' + key, '缺少必填字段 ' + key);
  }

  if (bundle.bundleVersion !== BUNDLE_VERSION) {
    err('BUNDLE-002', '$.bundleVersion', 'bundleVersion 必须等于 ' + BUNDLE_VERSION + '，实际 ' + JSON.stringify(bundle.bundleVersion));
  }

  const spec = bundle.worldSpec;
  if (isObject(spec)) {
    if (bundle.worldId !== spec.worldId) {
      err('BUNDLE-003', '$.worldId', 'bundle.worldId ' + bundle.worldId + ' 与 worldSpec.worldId ' + spec.worldId + ' 不一致');
    }
    if (bundle.courseId !== spec.courseId) {
      err('BUNDLE-004', '$.courseId', 'bundle.courseId ' + bundle.courseId + ' 与 worldSpec.courseId ' + spec.courseId + ' 不一致');
    }
    if (bundle.chapterId !== spec.chapterId) {
      err('BUNDLE-005', '$.chapterId', 'bundle.chapterId ' + bundle.chapterId + ' 与 worldSpec.chapterId ' + spec.chapterId + ' 不一致');
    }
    const specRevision = typeof spec.revision === 'number' ? spec.revision : 0;
    if (bundle.worldRevision !== specRevision) {
      err('BUNDLE-006', '$.worldRevision', 'bundle.worldRevision ' + bundle.worldRevision + ' 与 worldSpec.revision ' + specRevision + ' 不一致');
    }
    if (bundle.schemaVersion !== spec.schemaVersion) {
      err('BUNDLE-007', '$.schemaVersion', 'bundle.schemaVersion ' + bundle.schemaVersion + ' 与 worldSpec.schemaVersion ' + spec.schemaVersion + ' 不一致');
    }
  }

  const manifest = isObject(bundle.assetManifest) ? bundle.assetManifest : null;
  const assets = manifest && Array.isArray(manifest.assets) ? manifest.assets : [];
  const assetIdSet = new Map();
  const slugSet = new Map();
  assets.forEach((a, i) => {
    if (a && typeof a.id === 'string' && a.id !== '') {
      if (assetIdSet.has(a.id)) err('BUNDLE-008', '$.assetManifest.assets[' + i + '].id', 'asset id 重复: ' + a.id);
      else assetIdSet.set(a.id, i);
    }
    if (a && typeof a.slug === 'string' && a.slug !== '') {
      if (slugSet.has(a.slug)) err('BUNDLE-009', '$.assetManifest.assets[' + i + '].slug', 'asset slug 重复: ' + a.slug);
      else slugSet.set(a.slug, i);
    }
    const glb = a && a.files && typeof a.files.glb === 'string' ? a.files.glb : '';
    if (glb) {
      if (!/^models\//.test(glb)) {
        warn('ASSET-004', '$.assetManifest.assets[' + i + '].files.glb', '资产 ' + (a.id || a.slug) + ' 使用旧源仓库引用路径 ' + glb + '；规范运行时路径应为 models/<slug>.glb（导出器重写后移除）');
      }
      const glbBase = glb.split('/').pop();
      if (typeof a.slug === 'string' && a.slug !== '' && glbBase !== a.slug + '.glb') {
        err('ASSET-005', '$.assetManifest.assets[' + i + '].files.glb', '资产 ' + (a.id || a.slug) + ' 的 glb basename ' + glbBase + ' 与 slug ' + a.slug + ' 不一致');
      }
    }
  });

  if (isObject(spec)) {
    const refs = Array.isArray(spec.assetReferences) ? spec.assetReferences : [];
    refs.forEach((ref, i) => {
      const id = ref && ref.assetId;
      if (typeof id === 'string' && id !== '' && !assetIdSet.has(id)) {
        err('BUNDLE-010', '$.worldSpec.assetReferences[' + i + '].assetId', 'assetReference ' + id + ' 在 assetManifest 中不存在');
      }
    });
  }

  const spawnMap = collectSpawnMap(spec);
  const entry = bundle.entryScene;
  if (entry === null || entry === undefined) {
    err('BUNDLE-019', '$.entryScene', 'entryScene 缺失或为 null；编译器必须注入入口场景与出生点');
  } else if (isObject(entry)) {
    if (typeof entry.spawnId === 'string' && entry.spawnId !== '' && !spawnMap.has(entry.spawnId)) {
      err('BUNDLE-011', '$.entryScene.spawnId', '入口出生点 ' + entry.spawnId + ' 不存在于 worldSpec.spawnPoints');
    } else if (spawnMap.has(entry.spawnId)) {
      const sp = spawnMap.get(entry.spawnId);
      if (sp.scene && entry.sceneKey && sp.scene !== entry.sceneKey) {
        err('BUNDLE-012', '$.entryScene', 'entryScene.sceneKey ' + entry.sceneKey + ' 与出生点 ' + entry.spawnId + ' 的 scene ' + sp.scene + ' 不一致');
      }
    }
  }

  const interiors = isObject(spec) && Array.isArray(spec.interiors) ? spec.interiors : [];
  const interiorIds = new Set(interiors.map((x) => x && x.interiorId).filter(Boolean));
  const sceneKeySet = Array.isArray(bundle.sceneKeys) ? new Set(bundle.sceneKeys) : null;
  const interiorMap = isObject(bundle.interiorSceneMap) ? bundle.interiorSceneMap : {};
  for (const id of interiorIds) {
    if (!Object.prototype.hasOwnProperty.call(interiorMap, id)) {
      err('BUNDLE-013', '$.interiorSceneMap.' + id, '室内 ' + id + ' 未在 interiorSceneMap 中映射');
    }
  }
  for (const [key, value] of Object.entries(interiorMap)) {
    if (!interiorIds.has(key)) warn('BUNDLE-014', '$.interiorSceneMap.' + key, '映射键 ' + key + ' 不属于任何 worldSpec.interiors');
    if (sceneKeySet && typeof value === 'string' && !sceneKeySet.has(value)) {
      err('BUNDLE-015', '$.interiorSceneMap.' + key, '室内 ' + key + ' 映射到场景键 ' + value + '，不在 sceneKeys 全集内');
    }
  }

  if (isObject(spec)) {
    const recomputed = specHashOf(spec);
    if (typeof bundle.specHash === 'string' && bundle.specHash !== '' && recomputed !== bundle.specHash) {
      err('BUNDLE-016', '$.specHash', 'specHash 不匹配：存储 ' + bundle.specHash + '，重算 ' + recomputed);
    }
  }

  const patches = Array.isArray(bundle.appliedPatches) ? bundle.appliedPatches : [];
  let prevRevision = null;
  patches.forEach((p, i) => {
    const rev = p && p.revision;
    if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 0) {
      err('BUNDLE-017', '$.appliedPatches[' + i + '].revision', '补丁 revision 必须为非负整数，实际 ' + JSON.stringify(rev));
      return;
    }
    if (prevRevision !== null && rev <= prevRevision) {
      err('BUNDLE-018', '$.appliedPatches[' + i + '].revision', '补丁 revision 非严格单调递增: ' + prevRevision + ' → ' + rev);
    }
    prevRevision = rev;
  });
}

function usage() {
  console.log(`世界合同验证器

用法:
  node validate-world.mjs <world-spec.json> [options]

选项:
  --manifest <file>   Asset Manifest（可选；设置后检查资产存在性）
  --bundle <file>      RuntimeWorldBundle（编译器唯一输出）；校验快照身份、跨引用、specHash 与补丁单调
  --state <file>      存档 WorldState（可选）
  --patch <file>      世界补丁 WorldPatch（可选；也接受数组）
  --schema-dir <dir>  Schema 目录（默认与本脚本同目录）
  --json              输出机器可读 JSON 报告
  --quiet             只输出错误/警告摘要
`);
}

function printReport(report, quiet) {
  if (!quiet) {
    console.log(`World: ${report.worldId || '(unknown)'}  Schema: ${report.schemaVersion || '(unknown)'}`);
    console.log(`错误: ${report.errors.length}  警告: ${report.warnings.length}`);
    if (report.counts) {
      console.log(`实体: ${Object.entries(report.counts).map(([k, v]) => `${k}=${v}`).join('  ')}`);
    }
  }
  for (const e of report.errors) console.log(`[ERROR ${e.code}] ${e.path}: ${e.message}`);
  for (const w of report.warnings) console.log(`[WARN  ${w.code}] ${w.path}: ${w.message}`);
  if (!quiet) console.log(report.ok ? 'RESULT: PASS' : 'RESULT: FAIL');
}

function runBundleMode(args, schemaDir) {
  const bundlePath = path.resolve(args.bundle);
  const bundle = readJson(bundlePath, 'RuntimeWorldBundle');
  const errors = [];
  const warnings = [];
  const { validateSchema, loader } = createValidator(schemaDir, errors, warnings);

  try {
    const bundleSchema = loader.load('runtime-world-bundle-schema.json');
    validateSchema(bundle, bundleSchema, 'runtime-world-bundle-schema.json', '$');
  } catch (e) {
    errors.push({ code: 'BUNDLE-LOAD', path: '$', message: e.message });
  }

  validateBundle(bundle, errors, warnings);

  const spec = isObject(bundle) ? bundle.worldSpec : null;
  let maps = null;
  let counts = null;
  if (isObject(spec)) {
    try {
      const specSchema = loader.load('world-spec-schema.json');
      const specValidator = createValidator(schemaDir, errors, warnings);
      specValidator.validateSchema(spec, specSchema, 'world-spec-schema.json', '$.worldSpec');
    } catch (e) {
      errors.push({ code: 'SCHEMA-LOAD', path: '$.worldSpec', message: e.message });
    }
    try {
      const result = semanticValidate(spec, bundle.assetManifest, errors, warnings);
      maps = result.maps;
      counts = result.counts;
    } catch (e) {
      errors.push({ code: 'SEMANTIC-CRASH', path: '$.worldSpec', message: e.message });
    }
  }

  const report = {
    ok: errors.length === 0,
    worldId: isObject(spec) ? spec.worldId : (isObject(bundle) ? bundle.worldId : undefined),
    schemaVersion: isObject(spec) ? spec.schemaVersion : (isObject(bundle) ? bundle.schemaVersion : undefined),
    bundlePath,
    schemaDir,
    counts,
    errors,
    warnings,
  };

  if (args.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report, args.quiet);
  process.exit(errors.length === 0 ? 0 : 1);
}


function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    process.exit(0);
  }
  const schemaDir = path.resolve(args.schemaDir || SCRIPT_DIR);

  if (args.bundle) {
    runBundleMode(args, schemaDir);
    return;
  }

  if (args.positional.length === 0) {
    usage();
    process.exit(2);
  }

  const specPath = path.resolve(args.positional[0]);
  const spec = readJson(specPath, 'WorldSpec');

  const errors = [];
  const warnings = [];
  const { validateSchema, loader } = createValidator(schemaDir, errors, warnings);

  let schemaOk = false;
  try {
    const rootSchema = loader.load('world-spec-schema.json');
    validateSchema(spec, rootSchema, 'world-spec-schema.json', '$');
    schemaOk = errors.length === 0;
  } catch (e) {
    errors.push({ code: 'SCHEMA-LOAD', path: '$', message: e.message });
  }

  let manifest = null;
  if (args.manifest) {
    manifest = readJson(path.resolve(args.manifest), 'Asset Manifest');
  }

  let maps = null;
  let counts = null;
  if (schemaOk) {
    try {
      const result = semanticValidate(spec, manifest, errors, warnings);
      maps = result.maps;
      counts = result.counts;
    } catch (e) {
      errors.push({ code: 'SEMANTIC-CRASH', path: '$', message: e.message });
    }
  } else {
    warnings.push({ code: 'SEMANTIC-SKIP', path: '$', message: 'Schema 未通过，跳过语义检查' });
  }

  if (args.state) {
    const state = readJson(path.resolve(args.state), 'WorldState');
    const stateErrors = [];
    const stateWarnings = [];
    try {
      const stateSchema = loader.load('world-state-schema.json');
      const stateValidator = createValidator(schemaDir, stateErrors, stateWarnings);
      stateValidator.validateSchema(state, stateSchema, 'world-state-schema.json', '$.state');
      errors.push(...stateErrors);
      warnings.push(...stateWarnings);
      if (stateErrors.length === 0 && maps) {
        validateState(state, spec, maps, errors, warnings);
      }
    } catch (e) {
      errors.push({ code: 'STATE-LOAD', path: '$.state', message: e.message });
    }
  }

  if (args.patch) {
    const patchInput = readJson(path.resolve(args.patch), 'WorldPatch');
    const patches = Array.isArray(patchInput) ? patchInput : [patchInput];
    try {
      const patchSchemaRef = resolveRef('world-state-schema.json#/$defs/WorldPatch', 'world-state-schema.json', loader);
      const patchValidator = createValidator(schemaDir, errors, warnings);
      patches.forEach((patch, i) => {
        const before = errors.length;
        patchValidator.validateSchema(patch, patchSchemaRef.schema, 'world-state-schema.json', `$.patches[${i}]`);
        if (errors.length === before) validatePatch(patch, spec, errors, warnings);
      });
    } catch (e) {
      errors.push({ code: 'PATCH-LOAD', path: '$.patch', message: e.message });
    }
  }

  const report = {
    ok: errors.length === 0,
    worldId: spec.worldId,
    schemaVersion: spec.schemaVersion,
    specPath,
    schemaDir,
    counts,
    errors,
    warnings,
  };

  if (args.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report, args.quiet);

  process.exit(errors.length === 0 ? 0 : 1);
}

main();
