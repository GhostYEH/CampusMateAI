/**
 * WorldState 结构性校验（主合同：architecture/schema/world-state-schema.json）。
 * 本期做字段级结构校验：必需字段、ID/版本/时间格式、worldRevision 整数、
 * 路径身份一致性与基础枚举；不引入第三方 JSON Schema 依赖。
 * 返回 { ok, errors: [{ field, message }] }。
 */

const WORLD_ID_RE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9][a-z0-9-]*)*$/;
const ID_RE = /^[a-z][a-z0-9]*(?:[.-][a-z0-9][a-z0-9-]*)+$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const STATE_SCHEMA_RE = /^world-state\/(1\.0|2\.0)$/;

const QUEST_STATUS = ['locked', 'available', 'active', 'completed', 'failed'];
const ACTIVITY_STATUS = ['locked', 'available', 'in-progress', 'completed', 'failed'];
const ASSESSMENT_STATUS = ['not-started', 'in-progress', 'passed', 'failed', 'review'];
const OBJECTIVE_STATUS = ['not-started', 'learning', 'passed', 'needs-review'];
const KP_STATUS = ['not-started', 'learning', 'mastered', 'needs-review'];

function isObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value);
}

function isValidDateTime(value) {
  return typeof value === 'string' && !Number.isNaN(Date.parse(value)) && value.includes('T');
}

function isVec3(value) {
  return Array.isArray(value) && value.length === 3 && value.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/**
 * @param {any} state 待校验 WorldState
 * @param {{ expectedWorldId?: string, expectedSaveId?: string }} identity 路径身份约束
 */
export function validateWorldState(state, identity = {}) {
  const errors = [];
  const add = (field, message) => errors.push({ field, message });

  if (!isObject(state)) {
    add('state', '请求体必须是 WorldState 对象');
    return { ok: false, errors };
  }

  const required = [
    'schemaVersion', 'worldId', 'worldVersion', 'worldRevision', 'stateVersion',
    'saveId', 'createdAt', 'updatedAt', 'player', 'quests', 'regions',
    'activities', 'assessments', 'evidence', 'flags', 'learning', 'appliedPatches',
  ];
  for (const field of required) {
    if (!(field in state)) add(field, `缺少必需字段 ${field}`);
  }

  if (typeof state.schemaVersion === 'string' && !STATE_SCHEMA_RE.test(state.schemaVersion)) {
    add('schemaVersion', `schemaVersion 必须匹配 world-state/1.0 或 world-state/2.0，收到 ${state.schemaVersion}`);
  }
  if (typeof state.worldId === 'string' && !WORLD_ID_RE.test(state.worldId)) {
    add('worldId', `worldId 格式非法：${state.worldId}`);
  }
  if (typeof state.worldVersion === 'string' && !SEMVER_RE.test(state.worldVersion)) {
    add('worldVersion', `worldVersion 必须是 semver（如 1.0.0），收到 ${state.worldVersion}`);
  }
  if (!Number.isInteger(state.worldRevision) || state.worldRevision < 0) {
    add('worldRevision', `worldRevision 必须是 ≥0 的整数，收到 ${JSON.stringify(state.worldRevision)}`);
  }
  if (typeof state.stateVersion === 'string' && !SEMVER_RE.test(state.stateVersion)) {
    add('stateVersion', `stateVersion 必须是 semver（如 1.0.0），收到 ${state.stateVersion}`);
  }
  if (typeof state.saveId !== 'string' || state.saveId.length < 3 || state.saveId.length > 120) {
    add('saveId', 'saveId 必须是 3–120 字符的字符串');
  }
  if (state.createdAt !== undefined && !isValidDateTime(state.createdAt)) {
    add('createdAt', 'createdAt 必须是 ISO-8601 date-time');
  }
  if (state.updatedAt !== undefined && !isValidDateTime(state.updatedAt)) {
    add('updatedAt', 'updatedAt 必须是 ISO-8601 date-time');
  }

  // 路径身份一致性
  if (identity.expectedWorldId && state.worldId !== identity.expectedWorldId) {
    add('worldId', `worldId 与路径不一致：body=${state.worldId}，path=${identity.expectedWorldId}`);
  }
  if (identity.expectedSaveId && state.saveId !== identity.expectedSaveId) {
    add('saveId', `saveId 与路径不一致：body=${state.saveId}，path=${identity.expectedSaveId}`);
  }

  // player
  if (state.player !== undefined) {
    if (!isObject(state.player)) {
      add('player', 'player 必须是对象');
    } else {
      if (!state.player.scene) add('player.scene', 'player.scene 为必填');
      else if (!ID_RE.test(state.player.scene)) add('player.scene', `player.scene 不是合法实体 ID：${state.player.scene}`);
      if (!isVec3(state.player.position)) add('player.position', 'player.position 必须是 [x,y,z] 数值数组');
      if (state.player.inventory !== undefined && !Array.isArray(state.player.inventory)) add('player.inventory', 'player.inventory 必须是数组');
      if (state.player.badges !== undefined && !Array.isArray(state.player.badges)) add('player.badges', 'player.badges 必须是数组');
    }
  }

  // 字典型状态：键为实体 ID，值做基础枚举校验
  const dictChecks = [
    ['quests', 'status', QUEST_STATUS],
    ['activities', 'status', ACTIVITY_STATUS],
    ['assessments', 'status', ASSESSMENT_STATUS],
  ];
  for (const [dict, field, enumValues] of dictChecks) {
    if (state[dict] === undefined) continue;
    if (!isObject(state[dict])) {
      add(dict, `${dict} 必须是对象字典`);
      continue;
    }
    for (const [key, value] of Object.entries(state[dict])) {
      if (!ID_RE.test(key)) add(`${dict}.${key}`, `键 ${key} 不是合法实体 ID`);
      if (!isObject(value)) {
        add(`${dict}.${key}`, '值必须是对象');
        continue;
      }
      if (value.status !== undefined && !enumValues.includes(value.status)) {
        add(`${dict}.${key}.status`, `status=${value.status} 不在枚举 ${enumValues.join('/')} 内`);
      }
    }
  }

  if (state.regions !== undefined) {
    if (!isObject(state.regions)) add('regions', 'regions 必须是对象字典');
    else for (const [key, value] of Object.entries(state.regions)) {
      if (!ID_RE.test(key)) add(`regions.${key}`, `键 ${key} 不是合法实体 ID`);
      if (isObject(value)) {
        if (typeof value.unlocked !== 'boolean') add(`regions.${key}.unlocked`, 'unlocked 必须是布尔值');
        if (typeof value.visited !== 'boolean') add(`regions.${key}.visited`, 'visited 必须是布尔值');
      }
    }
  }

  if (state.evidence !== undefined) {
    if (!isObject(state.evidence)) add('evidence', 'evidence 必须是对象字典');
    else for (const [key, value] of Object.entries(state.evidence)) {
      if (!ID_RE.test(key)) add(`evidence.${key}`, `键 ${key} 不是合法实体 ID`);
      if (isObject(value) && typeof value.collected !== 'boolean') add(`evidence.${key}.collected`, 'collected 必须是布尔值');
    }
  }

  if (state.flags !== undefined) {
    if (!isObject(state.flags)) add('flags', 'flags 必须是对象');
    else for (const [key, value] of Object.entries(state.flags)) {
      if (!['boolean', 'number', 'string'].includes(typeof value)) add(`flags.${key}`, 'flags 值必须是布尔/数字/字符串');
    }
  }

  // learning
  if (state.learning !== undefined) {
    if (!isObject(state.learning)) {
      add('learning', 'learning 必须是对象');
    } else {
      if (!Array.isArray(state.learning.objectives)) add('learning.objectives', 'learning.objectives 必须是数组');
      else state.learning.objectives.forEach((obj, i) => {
        if (!isObject(obj)) { add(`learning.objectives[${i}]`, '目标必须是对象'); return; }
        if (!obj.objectiveId) add(`learning.objectives[${i}].objectiveId`, 'objectiveId 为必填');
        if (obj.status !== undefined && !OBJECTIVE_STATUS.includes(obj.status)) add(`learning.objectives[${i}].status`, `status=${obj.status} 非法`);
      });
      if (state.learning.knowledgePoints !== undefined && !isObject(state.learning.knowledgePoints)) {
        add('learning.knowledgePoints', 'knowledgePoints 必须是对象字典');
      }
      if (!isObject(state.learning.summary)) add('learning.summary', 'learning.summary 为必填对象');
    }
  }

  if (state.appliedPatches !== undefined) {
    if (!Array.isArray(state.appliedPatches)) add('appliedPatches', 'appliedPatches 必须是数组');
    else state.appliedPatches.forEach((patch, i) => {
      if (!isObject(patch)) { add(`appliedPatches[${i}]`, '补丁记录必须是对象'); return; }
      if (!patch.patchId) add(`appliedPatches[${i}].patchId`, 'patchId 为必填');
      if (!Number.isInteger(patch.revision) || patch.revision < 0) add(`appliedPatches[${i}].revision`, 'revision 必须是 ≥0 整数');
      if (!isValidDateTime(patch.appliedAt)) add(`appliedPatches[${i}].appliedAt`, 'appliedAt 必须是 ISO-8601 date-time');
    });
  }

  return { ok: errors.length === 0, errors };
}