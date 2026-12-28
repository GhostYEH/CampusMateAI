/**
 * 主合同 ↔ 存储投影 双向映射。
 *
 * 权威主合同：architecture/schema/world-state-schema.json（WorldState）。
 * 本模块只做投影转换，不重新定义主合同字段语义（CONTRACT_FREEZE §4.2 / §4.3）。
 *
 * 落盘文档结构：
 *   { envelope, state: <权威 WorldState>, projection: <本模块派生投影> }
 * 读回时优先返回 state（主合同原样），projection 仅作派生账本与兼容视图。
 */

function clone(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function questProgress(objectiveStates) {
  const entries = Object.values(objectiveStates || {});
  if (!entries.length) return 0;
  const done = entries.filter((o) => o?.status === 'completed').length;
  return Math.round((done / entries.length) * 100) / 100;
}

/** 主合同 WorldState → Persistence 存储投影。 */
export function toProjection(state) {
  const player = state.player || {};
  const learning = state.learning || {};

  const quests = Object.entries(state.quests || {}).map(([questId, q]) => ({
    questId,
    status: q?.status ?? 'locked',
    objectives: Object.fromEntries(
      Object.entries(q?.objectiveStates || {}).map(([oid, o]) => [oid, o?.status === 'completed']),
    ),
    progress: questProgress(q?.objectiveStates),
    startedAt: q?.startedAt ?? null,
    completedAt: q?.completedAt ?? null,
    attempts: Number.isInteger(q?.attempts) ? q.attempts : 0,
  }));

  const evidenceRefs = Object.entries(state.evidence || {})
    .filter(([, e]) => e?.collected === true)
    .map(([evidenceId, e]) => ({
      evidenceId,
      collectedAt: e?.collectedAt ?? null,
      valid: typeof e?.valid === 'boolean' ? e.valid : null,
    }));

  return {
    contract: 'world-state-projection',
    stateVersion: state.stateVersion,
    identity: {
      userId: 'local-user',
      worldId: state.worldId,
      saveId: state.saveId,
      courseId: learning.courseId ?? null,
      chapterId: learning.chapterId ?? null,
    },
    world: {
      worldId: state.worldId,
      worldVersion: state.worldVersion,
      worldRevision: state.worldRevision,
      schemaVersion: state.schemaVersion,
    },
    revision: state.worldRevision,
    createdAt: state.createdAt,
    updatedAt: state.updatedAt,
    player: {
      sceneId: player.scene ?? null,
      spawnPointId: player.spawnPointId ?? null,
      position: clone(player.position) ?? null,
      facing: clone(player.facing) ?? null,
      inventory: clone(player.inventory) ?? [],
      badges: clone(player.badges) ?? [],
      playtimeSeconds: Number.isFinite(player.playtimeSeconds) ? player.playtimeSeconds : 0,
      checkpointId: player.checkpointId ?? null,
    },
    quests,
    regions: clone(state.regions) || {},
    activities: clone(state.activities) || {},
    assessments: clone(state.assessments) || {},
    evidenceRefs,
    flags: clone(state.flags) || {},
    learningLinks: {
      courseId: learning.courseId ?? null,
      chapterId: learning.chapterId ?? null,
      objectiveIds: (learning.objectives || []).map((o) => o?.objectiveId).filter(Boolean),
      knowledgePointIds: Object.keys(learning.knowledgePoints || {}),
      lastUpdatedAt: learning.lastUpdatedAt ?? null,
    },
    appliedPatches: clone(state.appliedPatches) || [],
    stats: {
      playTimeSeconds: Number.isFinite(player.playtimeSeconds) ? player.playtimeSeconds : 0,
      saveCount: 1,
      lastPlayedAt: state.updatedAt ?? null,
    },
  };
}

function questsFromProjection(quests) {
  return Object.fromEntries(
    (quests || []).map((q) => [
      q.questId,
      {
        status: q.status,
        objectiveStates: Object.fromEntries(
          Object.entries(q.objectives || {}).map(([oid, done]) => [
            oid,
            { status: done ? 'completed' : 'active' },
          ]),
        ),
        ...(q.startedAt ? { startedAt: q.startedAt } : {}),
        ...(q.completedAt ? { completedAt: q.completedAt } : {}),
        ...(Number.isInteger(q.attempts) ? { attempts: q.attempts } : {}),
      },
    ]),
  );
}

function evidenceFromProjection(evidenceRefs) {
  return Object.fromEntries(
    (evidenceRefs || []).map((r) => [
      r.evidenceId,
      { collected: true, ...(r.collectedAt ? { collectedAt: r.collectedAt } : {}), ...(r.valid === null || r.valid === undefined ? {} : { valid: r.valid }) },
    ]),
  );
}

/**
 * 落盘文档 → 主合同 WorldState。
 * 优先返回内嵌的权威 state；仅当文档是旧的纯投影格式时，从 projection 重建。
 */
export function fromProjection(doc) {
  if (doc?.state && typeof doc.state === 'object') {
    return clone(doc.state);
  }
  const p = doc?.projection || {};
  const identity = p.identity || {};
  const world = p.world || {};
  const player = p.player || {};
  const learningLinks = p.learningLinks || {};

  return {
    schemaVersion: world.schemaVersion ?? 'world-state/1.0',
    worldId: identity.worldId,
    worldVersion: world.worldVersion,
    worldRevision: Number.isInteger(p.revision) ? p.revision : (world.worldRevision ?? 0),
    stateVersion: p.stateVersion ?? '1.0.0',
    saveId: identity.saveId,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    player: {
      ...(player.spawnPointId ? { spawnPointId: player.spawnPointId } : {}),
      scene: player.sceneId,
      position: player.position,
      ...(player.facing ? { facing: player.facing } : {}),
      inventory: player.inventory || [],
      badges: player.badges || [],
      ...(Number.isFinite(player.playtimeSeconds) ? { playtimeSeconds: player.playtimeSeconds } : {}),
      ...(player.checkpointId ? { checkpointId: player.checkpointId } : {}),
    },
    quests: questsFromProjection(p.quests),
    regions: p.regions || {},
    activities: p.activities || {},
    assessments: p.assessments || {},
    evidence: evidenceFromProjection(p.evidenceRefs),
    flags: p.flags || {},
    learning: {
      ...(learningLinks.courseId ? { courseId: learningLinks.courseId } : {}),
      ...(learningLinks.chapterId ? { chapterId: learningLinks.chapterId } : {}),
      objectives: [],
      knowledgePoints: {},
      summary: {},
      ...(learningLinks.lastUpdatedAt ? { lastUpdatedAt: learningLinks.lastUpdatedAt } : {}),
    },
    appliedPatches: p.appliedPatches || [],
  };
}