/**
 * 「在课件里插入小游戏」的 Web 侧契约。
 *
 * 小游戏复用 `interactive` 场景与沙箱播放，因此这里钉住的是生成物必须满足的
 * 可保存、可重开、可识别条件：知识点顺序来自讲解页、插入位置默认紧跟讲解页、
 * 同一讲解页不会重复插页、HTML 自包含且不依赖外部资源。
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  ClassroomGameError,
  buildClassroomGameSceneForBlock,
  classroomGameGoal,
  isClassroomGameScene,
  planAutoClassroomGames,
  slideKnowledgePoints,
} from "../src/features/magicclass/classroomGameScene.js";
import { applyCommandLocally, sceneCreateCommand } from "../src/features/magicclass/editorModel.js";

const slide = (id = "s1", title = "杨氏双缝干涉") => ({
  id,
  type: "slide",
  title,
  order: 0,
  content: {
    type: "slide",
    slide: {
      title,
      subtitle: "从单缝到双缝",
      sections: [
        { heading: "概念解释", bullets: ["双缝干涉是两列相干光在屏幕上叠加形成明暗条纹。", "条纹间距由波长、缝距和屏距共同决定。"] },
        { heading: "推导步骤", bullets: ["先写出光程差与条纹级次的关系。", "再把已知量代入间距公式。"] },
      ],
    },
    canvas: { elements: [] },
  },
});

const quiz = {
  id: "s9", type: "quiz", title: "随堂测验", order: 2,
  content: { type: "quiz", questions: [] },
};

test("knowledge points follow the slide's teaching order, including every bullet", () => {
  const points = slideKnowledgePoints(slide());
  assert.equal(points.length, 4);
  assert.match(points[0].detail, /明暗条纹/);
  assert.match(points[3].detail, /间距公式/);
  assert.ok(points.every((point) => point.label && point.detail));
});

test("canvas-only slides still yield ordered points without inventing content", () => {
  const scene = {
    id: "s2", type: "slide", title: "画布讲义", order: 0,
    content: {
      type: "slide",
      canvas: {
        elements: [
          { type: "text", left: 40, top: 300, content: "<p>第三步：检查单位。</p>" },
          { type: "text", left: 40, top: 100, content: "<p>第一步：写出光程差。</p>" },
          { type: "text", left: 40, top: 200, content: "<p>第二步：代入公式。</p>" },
          { type: "shape", left: 0, top: 0 },
        ],
      },
    },
  };
  assert.deepEqual(slideKnowledgePoints(scene).map((point) => point.detail), [
    "第一步：写出光程差。", "第二步：代入公式。", "第三步：检查单位。",
  ]);
});

test("generating a game produces a self-contained interactive scene tied to the slide", () => {
  const draft = buildClassroomGameSceneForBlock([slide()]);
  assert.match(draft.title, /^小游戏 · /);
  assert.equal(draft.content.type, "interactive");
  assert.equal(draft.content.widgetType, "game");
  assert.equal(draft.content.widgetConfig.gameKind, "knowledge-path");
  assert.equal(draft.content.widgetConfig.sourceSlideId, "s1");
  assert.equal(draft.content.widgetConfig.points.length, 4);
  assert.equal(typeof draft.content.html, "string");
  assert.match(draft.content.html, /按顺序点亮/);
  assert.match(draft.content.html, /明暗条纹/);
  assert.doesNotMatch(draft.content.html, /<script[^>]+src=/i);
  assert.doesNotMatch(draft.content.html, /https?:\/\//);
  assert.doesNotMatch(draft.content.html, /allow-same-origin/);
  assert.match(draft.content.html, /再玩一次/);
  assert.match(draft.content.html, /aria-live/);
  assert.ok(draft.content.html.length <= 8192, "部署端会限制单条字符串长度，游戏必须能完整保存");
  assert.equal(isClassroomGameScene({ type: "interactive", content: draft.content }), true);
  assert.match(classroomGameGoal({ type: "interactive", content: draft.content }), /按讲解顺序/);
});

test("a single lecture before a quiz gets exactly one game, and replanning adds none", () => {
  const first = slide("s1", "第一段讲解");
  const inserts = planAutoClassroomGames([first, quiz]);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].afterSceneId, "s1");
  const withGame = applyCommandLocally(
    { dslVersion: "0.3.0", stage: { id: "stg_1", name: "课堂" }, scenes: [first, quiz] },
    { ...sceneCreateCommand("interactive", { title: inserts[0].draft.title, afterSceneId: "s1", content: inserts[0].draft.content }), localId: "game_1" },
  );
  assert.deepEqual(withGame.scenes.map((scene) => scene.id), ["s1", "game_1", "s9"]);
  assert.deepEqual(planAutoClassroomGames(withGame.scenes), []);
});

test("six substantive points still fit the deployment's single-string cap", () => {
  const long = "这是一个用来检验小游戏内联 HTML 长度上限的讲解句子，包含概念、条件、例子和结论。";
  const scene = slide();
  scene.content.slide.sections = [{ heading: "讲解", bullets: Array.from({ length: 6 }, (_, index) => `${index + 1}. ${long}`) }];
  const draft = buildClassroomGameSceneForBlock([scene]);
  assert.equal(draft.content.widgetConfig.points.length, 6);
  assert.ok(draft.content.html.length <= 8192, `实际长度 ${draft.content.html.length}`);
});

test("embedded game data cannot terminate the JSON script element", () => {
  const scene = slide();
  scene.content.slide.sections[0].bullets[0] = "比较 a < b 时先看符号。";
  const draft = buildClassroomGameSceneForBlock([scene]);
  assert.doesNotMatch(draft.content.html, /a < b/);
  assert.match(draft.content.html, /a \\u003c b/);
});

test("auto planning inserts one game after each consecutive lecture block", () => {
  const first = slide("s1", "第一段讲解");
  const second = { ...slide("s2", "第二段讲解"), order: 1 };
  const activity = { id: "s3", type: "interactive", title: "动手实验", order: 2, content: { type: "interactive", html: "<main/>" } };
  const inserts = planAutoClassroomGames([first, second, activity, quiz]);
  assert.equal(inserts.length, 1);
  assert.equal(inserts[0].afterSceneId, "s2", "默认插在整段讲解之后、动手活动之前");
  assert.equal(inserts[0].draft.content.widgetConfig.autoGenerated, true);
  assert.equal(inserts[0].draft.content.widgetConfig.autoBlockId, "s1->s2");
  assert.deepEqual(inserts[0].draft.content.widgetConfig.sourceSlideIds, ["s1", "s2"]);
});

test("auto planning never duplicates an existing game and skips thin lecture blocks", () => {
  const first = slide("s1", "第一段讲解");
  const second = { ...slide("s2", "第二段讲解"), order: 1 };
  const existing = {
    id: "game1", type: "interactive", title: "小游戏", order: 2,
    content: buildClassroomGameSceneForBlock([first, second]).content,
  };
  assert.deepEqual(planAutoClassroomGames([first, second, existing, quiz]), []);
  const thin = {
    id: "thin", type: "slide", title: "封面", order: 0,
    content: { type: "slide", canvas: { elements: [{ type: "text", content: "<p>只有一句。</p>" }] } },
  };
  assert.deepEqual(planAutoClassroomGames([thin, quiz]), []);
});

test("auto planning caps the number of games in a long deck", () => {
  const scenes = [];
  for (let index = 0; index < 8; index += 1) {
    scenes.push({ ...slide(`s${index}`, `讲解 ${index}`), order: index });
    if (index % 2 === 1) scenes.push({ ...quiz, id: `q${index}`, order: index });
  }
  const inserts = planAutoClassroomGames(scenes, { limit: 2 });
  assert.equal(inserts.length, 2);
});

test("a slide without two knowledge points reports a clear error instead of faking a game", () => {
  const scene = slide();
  scene.content.slide.sections = [];
  scene.content.slide.subtitle = "";
  scene.content.canvas = { elements: [{ type: "text", content: "只有一句话。" }] };
  assert.throws(
    () => buildClassroomGameSceneForBlock([scene]),
    (error) => error instanceof ClassroomGameError && error.code === "knowledge_points_required",
  );
});
