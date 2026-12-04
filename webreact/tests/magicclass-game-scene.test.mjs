/**
 * 课堂小游戏的播放态识别契约。
 *
 * 游戏内容由 AI 生成、服务端渲染；Web 只判断这一页是不是可播放的小游戏，
 * 不能把普通互动场景误认成游戏，也不能在没有游戏正文时假装可玩。
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  classroomGameGoal,
  isClassroomGameScene,
} from "../src/features/magicclass/classroomGameScene.js";

const game = (overrides = {}) => ({
  id: "game1",
  type: "interactive",
  title: "小游戏 · 第一段讲解",
  content: {
    type: "interactive",
    widgetType: "game",
    widgetConfig: {
      type: "game",
      gameKind: "knowledge-path",
      title: "光程差闯关",
      goal: "按讲解顺序点亮 3 个知识点",
      steps: [
        { label: "概念", detail: "双缝干涉形成明暗条纹。" },
        { label: "条件", detail: "光程差为波长整数倍时出现亮条纹。" },
        { label: "反例", detail: "半波长奇数倍时出现暗条纹。" },
      ],
    },
    html: "<!doctype html><html><body><button>再玩一次</button></body></html>",
    ...overrides,
  },
});

test("a rendered knowledge-path scene is recognized as a playable game page", () => {
  const scene = game();
  assert.equal(isClassroomGameScene(scene), true);
  assert.equal(classroomGameGoal(scene), "按讲解顺序点亮 3 个知识点");
});

test("a normal interactive scene or a game without a runtime is not playable", () => {
  assert.equal(isClassroomGameScene({ type: "interactive", content: { type: "interactive", widgetType: "diagram", html: "<main/>" } }), false);
  assert.equal(isClassroomGameScene(game({ html: "" })), false);
  assert.equal(isClassroomGameScene(game({ widgetConfig: { type: "game", gameKind: "knowledge-path" } })), false);
  assert.equal(isClassroomGameScene({ type: "slide", content: { type: "slide", canvas: {} } }), false);
});

test("the goal falls back to the game title when the model omitted a goal", () => {
  const scene = game({ widgetConfig: { type: "game", gameKind: "knowledge-path", title: "光程差闯关", steps: [{ label: "一", detail: "第一步。" }, { label: "二", detail: "第二步。" }] } });
  assert.equal(classroomGameGoal(scene, "第一段讲解"), "按讲解顺序点亮「光程差闯关」的知识点");
});
