/**
 * 课堂小游戏的播放态识别。
 *
 * 游戏由 AI 在生成课堂时决定是否加入、放在哪里，并由服务端把结构化游戏数据
 * 渲染成自包含 HTML。Web 只负责识别这一页、显示目标并复用沙箱 iframe 播放，
 * 不在这里生成或改写游戏内容。
 */

export const GAME_WIDGET_TYPE = "game";
export const GAME_KIND = "knowledge-path";

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function isClassroomGameScene(scene) {
  const content = scene?.content;
  if (scene?.type !== "interactive" || content?.type !== "interactive") return false;
  const config = content.widgetConfig;
  return content.widgetType === GAME_WIDGET_TYPE
    && config?.type === GAME_WIDGET_TYPE
    && config?.gameKind === GAME_KIND
    && typeof config?.title === "string" && config.title.trim().length > 0
    && Array.isArray(config?.steps) && config.steps.length >= 2
    && typeof content.html === "string"
    && content.html.trim().length > 0;
}

export function classroomGameGoal(scene, fallbackTitle = "") {
  if (!isClassroomGameScene(scene)) return "";
  return text(scene.content.widgetConfig?.goal)
    || `按讲解顺序点亮「${text(scene.content.widgetConfig?.title) || text(fallbackTitle) || "本节知识"}」的知识点`;
}
