/**
 * 生成完成后的自动小游戏插入。
 *
 * 小游戏不是由教师在工作台里手动挑选：一节课堂生成完成、进入播放之前，
 * 这里读取刚保存的舞台文档，在每段连续讲解之后插入一页与知识点匹配的
 * 小游戏。写入仍走现有编辑命令契约，因此顺序、revision 与幂等语义不变。
 */
import * as api from "../../data/api.js";
import { planAutoClassroomGames } from "./classroomGameScene.js";
import { sceneCreateCommand } from "./editorModel.js";

function sceneList(stage) {
  return Array.isArray(stage?.document?.scenes) ? stage.document.scenes : [];
}

function commandsFor(inserts) {
  return inserts.map(({ afterSceneId, draft }) => sceneCreateCommand("interactive", {
    title: draft.title,
    afterSceneId,
    content: draft.content,
  }));
}

export async function ensureAutoClassroomGames(courseId, workspaceId, stageId, options = {}) {
  if (!stageId) return { inserted: 0, reason: "missing_stage" };
  const getStage = options.getStage || api.getMagicClassStage;
  const applyCommands = options.applyCommands || api.applyMagicClassStageCommands;

  let stage = await getStage(courseId, workspaceId, stageId);
  let inserts = planAutoClassroomGames(sceneList(stage));
  if (!inserts.length) return { inserted: 0 };

  let revision = Number(stage?.revision);
  if (!Number.isInteger(revision) || revision < 1) return { inserted: 0, reason: "missing_revision" };

  try {
    await applyCommands(courseId, workspaceId, stageId, {
      commands: commandsFor(inserts),
      revision,
      idempotencyKey: `auto-games:${stageId}:${revision}`,
    });
    return { inserted: inserts.length };
  } catch (error) {
    if (error?.response?.status !== 409) throw error;
    // 另一个并发写入先一步改了 revision。重新读取后再规划一次：
    // 如果对方已经插入了同一批小游戏，这里会得到空计划，不再重复插页。
    stage = await getStage(courseId, workspaceId, stageId);
    inserts = planAutoClassroomGames(sceneList(stage));
    revision = Number(stage?.revision);
    if (!inserts.length || !Number.isInteger(revision) || revision < 1) {
      return { inserted: 0, adopted: true };
    }
    await applyCommands(courseId, workspaceId, stageId, {
      commands: commandsFor(inserts),
      revision,
      idempotencyKey: `auto-games:${stageId}:${revision}`,
    });
    return { inserted: inserts.length, retried: true };
  }
}
