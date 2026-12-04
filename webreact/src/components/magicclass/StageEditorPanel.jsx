import "../../styles/magicclass-classroom.css";
import React from "react";
import { Button, Panel, SectionHeading } from "../Primitives.jsx";
import { Icon } from "../Icon.jsx";
import * as api from "../../data/api.js";
import StagePlayerPanel from "./StagePlayerPanel.jsx";
import StageCanvasPreview from "../../magicclass/edit/StageCanvasPreview.jsx";
import {
  MAX_COMMANDS_PER_REQUEST,
  SCENE_TYPE_LABELS,
  SCENE_TYPES,
  createCommandBuffer,
  describeEditorError,
  sceneCreateCommand,
  sceneDeleteCommand,
  sceneDuplicateCommand,
  sceneMoveCommand,
  sceneUpdateCommand,
  slideElementMoveCommand,
  slideElementAddCommand,
  slideElementDeleteCommand,
  slideElementTransformCommand,
  slideElementUpdateCommand,
} from "../../features/magicclass/editorModel.js";
import {
  ClassroomGameError,
  buildClassroomGameScene,
  existingGameForSlide,
  gameInsertionOptions,
  isClassroomGameScene,
  slideKnowledgePoints,
} from "../../features/magicclass/classroomGameScene.js";

/**
 * Stage 编辑器：场景目录的增删改排序。
 *
 * 关键约束都在这里落地：
 *
 * - 提交的是**命令列表**（`createCommandBuffer`），不是整份文档；
 * - 保存用**一次读取到的 revision**；409 表示手上的副本过期，必须重新读取而不是
 *   原样重放命令；
 * - 切换课程/workspace/stage 后，迟到的响应不得写进新上下文（epoch 守卫）；
 * - 只有服务端真实上报 `editor` 能力时才渲染（由父组件决定），离线时不出现
 *   可点击的编辑入口。
 */
export default function StageEditorPanel({ courseId, workspaceId, stageId, onSaved }) {
  const buffer = React.useRef(createCommandBuffer());
  const epoch = React.useRef(0);
  const idempotencyKey = React.useRef(null);
  const [view, setView] = React.useState(null);
  const [selectedSceneId, setSelectedSceneId] = React.useState("");
  const [loading, setLoading] = React.useState(true);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [notice, setNotice] = React.useState("");
  const [editingScene, setEditingScene] = React.useState(null);
  const [sceneDraft, setSceneDraft] = React.useState("");
  const [sceneLoading, setSceneLoading] = React.useState(false);
  const [addType, setAddType] = React.useState("slide");
  // 正在播放的场景：播放器自己按 scene_id 恢复位置，编辑器只负责记下这一个 id。
  const [playingSceneId, setPlayingSceneId] = React.useState("");
  const [selectedElementId, setSelectedElementId] = React.useState("");
  // 小游戏草稿只在本页内存里：生成/重试不会先写服务端，也就不会重复插页；
  // 真正写入课件仍然走既有的命令缓冲与「保存」。
  const [gameDraft, setGameDraft] = React.useState(null);
  const [gameAfterSceneId, setGameAfterSceneId] = React.useState("");
  const [gameError, setGameError] = React.useState("");
  const [gameNotice, setGameNotice] = React.useState("");

  const scopeKey = `${courseId}:${workspaceId}:${stageId}`;

  const load = React.useCallback(async () => {
    const mine = (epoch.current += 1);
    setLoading(true);
    setError("");
    try {
      // 编辑画布和目录必须来自同一次完整 stage 读取。若把 outline 与 document
      // 分别读取，另一个作者恰好保存时会把 A 版本的目录和 B 版本的画布拼在一起。
      const stagePayload = await api.getMagicClassStage(courseId, workspaceId, stageId);
      if (mine !== epoch.current) return; // 迟到的响应：切课/切 workspace 后必须丢弃
      const sourceDocument = stagePayload?.document && typeof stagePayload.document === "object"
        ? stagePayload.document
        : {};
      const document = {
        ...sourceDocument,
        stage: sourceDocument.stage || {
          id: stagePayload?.id || stageId,
          name: stagePayload?.title || "未命名内容",
        },
        // `document.scenes` is authoritative. In particular, `actions` is the
        // complete playback/edit timeline, while the outline only exposes an
        // action count for navigation. Never merge that summary back here.
        scenes: Array.isArray(sourceDocument.scenes) ? sourceDocument.scenes : [],
      };
      const outline = {
        stageId: stagePayload?.id || stageId,
        workspaceId: stagePayload?.workspace_id || workspaceId,
        title: stagePayload?.title || document.stage?.name || "未命名内容",
        revision: Number(stagePayload?.revision) || 0,
      };
      buffer.current.setBase(
        document,
        outline.revision,
      );
      idempotencyKey.current = null;
      setSelectedSceneId((current) => document.scenes.some((scene) => scene.id === current)
        ? current
        : (document.scenes[0]?.id || ""));
      setView({ outline, document: buffer.current.preview() });
    } catch (failure) {
      if (mine !== epoch.current) return;
      setError(describeEditorError(failure).message);
      setView(null);
    } finally {
      if (mine === epoch.current) setLoading(false);
    }
  }, [courseId, workspaceId, stageId]);

  React.useEffect(() => {
    buffer.current = createCommandBuffer();
    idempotencyKey.current = null;
    setPlayingSceneId("");
    setEditingScene(null);
    setSceneDraft("");
    setNotice("");
    setGameDraft(null);
    setGameAfterSceneId("");
    setGameError("");
    setGameNotice("");
    void load();
    // scopeKey 变化即"换了一份被编辑的内容"：必须重建缓冲，否则会把上一个
    // workspace 的命令提交到这里。
    return () => {
      // Invalidate any read still in flight when the panel unmounts or its
      // course/workspace/stage context changes.
      epoch.current += 1;
    };
  }, [scopeKey, load]);

  const scenes = React.useMemo(() => view?.document?.scenes || [], [view?.document?.scenes]);
  React.useEffect(() => {
    setSelectedSceneId((current) => scenes.some((scene) => scene.id === current)
      ? current
      : (scenes[0]?.id || ""));
  }, [scenes]);

  React.useEffect(() => {
    // 切到另一页时，上一页的游戏草稿不能跟过来：它属于上一张讲解页。
    setGameDraft(null);
    setGameError("");
    setGameNotice("");
  }, [selectedSceneId]);

  function run(command) {
    setError("");
    setNotice("");
    try {
      buffer.current.run(command);
      setView((current) => (current ? { ...current, document: buffer.current.preview() } : current));
      return true;
    } catch (failure) {
      // 本地不接受的命令绝不发出去，也就不会出现"界面改了服务端没改"。
      setError(failure.message || "这条编辑无法应用。");
      return false;
    }
  }

  function moveSlideElement(elementId, left, top) {
    if (!selectedScene?.id) return false;
    return run(slideElementMoveCommand(selectedScene.id, elementId, left, top));
  }

  function transformSlideElement(elementId, geometry) {
    if (!selectedScene?.id) return false;
    return run(slideElementTransformCommand(selectedScene.id, elementId, geometry));
  }

  function updateTextElement(elementId, content) {
    if (!selectedScene?.id) return false;
    return run(slideElementUpdateCommand(selectedScene.id, elementId, content));
  }

  function addSlideElement(type) {
    if (!selectedScene?.id) return false;
    const id = `local_element_${Date.now()}_${type}`;
    const element = type === "text"
      ? { id, type, left: 120, top: 96, width: 260, height: 72, rotate: 0, content: "<p>双击编辑文本</p>" }
      : { id, type: "shape", left: 160, top: 140, width: 220, height: 120, rotate: 0, viewBox: [100, 100], path: "M 0 0 H 100 V 100 H 0 Z", fill: "#dbeafe" };
    if (run(slideElementAddCommand(selectedScene.id, element))) {
      setSelectedElementId(id);
      return true;
    }
    return false;
  }

  function deleteSelectedElement() {
    if (!selectedScene?.id || !selectedElementId) return false;
    if (run(slideElementDeleteCommand(selectedScene.id, selectedElementId))) {
      setSelectedElementId("");
      return true;
    }
    return false;
  }

  async function editScene(sceneId) {
    const mine = epoch.current;
    setSceneLoading(true);
    setError("");
    try {
      // Full stage reads normally make this local. Keep the scene endpoint as
      // a compatibility fallback for older/partial stage responses.
      let scene = view?.document?.scenes?.find((entry) => entry.id === sceneId) || null;
      if (!scene) scene = await api.getMagicClassStageScene(courseId, workspaceId, stageId, sceneId);
      if (mine !== epoch.current) return;
      setEditingScene(scene);
      setSceneDraft(JSON.stringify({ title: scene.title, content: scene.content }, null, 2));
    } catch (failure) {
      setError(failure?.response?.data?.message || failure?.message || "读取场景内容失败。");
    } finally {
      setSceneLoading(false);
    }
  }

  function saveSceneDraft() {
    let parsed;
    try {
      parsed = JSON.parse(sceneDraft);
    } catch {
      setError("场景内容必须是合法 JSON。");
      return;
    }
    if (!parsed || typeof parsed !== "object" || typeof parsed.title !== "string" || !parsed.content || typeof parsed.content !== "object") {
      setError("场景编辑器需要 title 与 content 字段。");
      return;
    }
    if (parsed.content.type !== editingScene?.type) {
      setError("content.type 必须保持原场景类型不变。");
      return;
    }
    if (run(sceneUpdateCommand(editingScene.id, { title: parsed.title, content: parsed.content }))) {
      setEditingScene(null);
      setSceneDraft("");
      setNotice("场景内容已加入待保存编辑。");
    }
  }

  function generateGame() {
    if (!selectedScene) return;
    setGameError("");
    setGameNotice("");
    try {
      const draft = buildClassroomGameScene(selectedScene);
      const positions = gameInsertionOptions(scenes, selectedScene.id);
      setGameDraft(draft);
      setGameAfterSceneId(positions.suggestedValue);
    } catch (failure) {
      setGameDraft(null);
      setGameError(failure instanceof ClassroomGameError ? failure.message : "小游戏生成失败，请重试。");
    }
  }

  function insertGame() {
    if (!gameDraft) return;
    const inserted = run(sceneCreateCommand("interactive", {
      title: gameDraft.title,
      afterSceneId: gameAfterSceneId || undefined,
      content: gameDraft.content,
    }));
    if (!inserted) return;
    setGameDraft(null);
    setGameError("");
    setGameNotice("小游戏已加入待保存编辑，点击「保存」后写入课件。");
  }

  function undo() {
    buffer.current.undo();
    setView((current) => (current ? { ...current, document: buffer.current.preview() } : current));
  }

  function redo() {
    buffer.current.redo();
    setView((current) => (current ? { ...current, document: buffer.current.preview() } : current));
  }

  function discard() {
    buffer.current.reset();
    void load();
  }

  async function save() {
    if (!buffer.current.isDirty()) return;
    setBusy(true);
    setError("");
    setNotice("");
    idempotencyKey.current = idempotencyKey.current || api.newIdempotencyKey();
    const batches = buffer.current.takeBatches(MAX_COMMANDS_PER_REQUEST);
    try {
      let last = null;
      for (const commands of batches) {
        // 每一批都用**当前** revision：服务端每成功一次就 +1，用旧的会立刻 409。
        last = await api.applyMagicClassStageCommands(courseId, workspaceId, stageId, {
          commands,
          revision: buffer.current.revision,
          idempotencyKey: idempotencyKey.current,
        });
        buffer.current.setRevision(last.revision);
      }
      idempotencyKey.current = null;
      setNotice(`已保存（应用 ${batches.reduce((total, batch) => total + batch.length, 0)} 条编辑）`);
      await load();
      onSaved?.(last);
    } catch (failure) {
      const described = describeEditorError(failure);
      // 幂等键冲突说明这次提交与上一次不是同一个请求：换键，否则会一直冲突。
      if (described.kind === "idempotency") idempotencyKey.current = null;
      if (described.kind === "commandRejected" && described.path) {
        setError(`${described.message}（${described.path}）`);
      } else {
        setError(described.message);
      }
      // 409：手上的副本过期，重新读取是唯一能继续的动作。
      if (described.kind === "conflict") await load();
    } finally {
      setBusy(false);
    }
  }

  const outline = view?.outline;
  const selectedScene = scenes.find((scene) => scene.id === selectedSceneId) || scenes[0] || null;
  const dirty = Boolean(view) && buffer.current.isDirty();
  const gamePlan = React.useMemo(() => {
    if (!selectedScene || selectedScene.type !== "slide") return null;
    return {
      points: slideKnowledgePoints(selectedScene),
      existing: existingGameForSlide(scenes, selectedScene.id),
      positions: gameInsertionOptions(scenes, selectedScene.id),
    };
  }, [scenes, selectedScene]);
  const suggestedGameLabel = gamePlan
    ? gamePlan.positions.options.find((option) => option.value === gamePlan.positions.suggestedValue)?.label || ""
    : "";
  const selectedGamePositionLabel = gamePlan
    ? gamePlan.positions.options.find((option) => option.value === gameAfterSceneId)?.label || ""
    : "";
  const existingGameIndex = gamePlan?.existing
    ? scenes.findIndex((scene) => scene.id === gamePlan.existing.id)
    : -1;

  return <Panel className="magicclass-stage-editor">
    <SectionHeading
      title="场景编辑"
      detail={outline ? `${outline.title} · ${scenes.length} 个场景${dirty ? " · 未保存" : ""}` : "读取中"}
    />

    {notice ? <p className="magicclass-hint" role="status">{notice}</p> : null}
    {error ? <p className="magicclass-hint magicclass-hint--error" role="alert">{error}</p> : null}

    <div className="magicclass-stage-editor__toolbar">
      <label className="magicclass-stage-editor__type">
        <span>新建</span>
        <select value={addType} onChange={(event) => setAddType(event.target.value)} aria-label="新场景类型">
          {SCENE_TYPES.map((type) => <option key={type} value={type}>{SCENE_TYPE_LABELS[type] || type}</option>)}
        </select>
      </label>
      <Button type="button" onClick={() => run(sceneCreateCommand(addType, { title: `新${SCENE_TYPE_LABELS[addType] || addType}` }))}>
        添加场景
      </Button>
      <Button type="button" variant="secondary" disabled={!selectedScene} onClick={() => addSlideElement("text")}>添加文本</Button>
      <Button type="button" variant="secondary" disabled={!selectedScene} onClick={() => addSlideElement("shape")}>添加矩形</Button>
      <Button type="button" variant="quiet" disabled={!selectedElementId || busy} onClick={deleteSelectedElement}>删除元素</Button>
      <Button type="button" variant="secondary" disabled={!buffer.current.canUndo()} onClick={undo}>撤销</Button>
      <Button type="button" variant="secondary" disabled={!buffer.current.canRedo()} onClick={redo}>重做</Button>
      <Button type="button" disabled={!dirty || busy} onClick={save}>{busy ? "保存中…" : "保存"}</Button>
      <Button type="button" variant="quiet" disabled={!dirty || busy} onClick={discard}>放弃更改</Button>
    </div>

    {loading ? <p className="magicclass-hint">正在读取场景…</p>
      : scenes.length ? <div className="magicclass-stage-editor__workspace">
        <ol className="magicclass-scene-list">
        {scenes.map((scene, index) => <li
          className={`magicclass-scene-item${selectedScene?.id === scene.id ? " is-selected" : ""}`}
          key={scene.id}
        >
          <span className="magicclass-scene-item__order">{index + 1}</span>
          <span className="magicclass-scene-item__type">
            {isClassroomGameScene(scene) ? "小游戏" : SCENE_TYPE_LABELS[scene.type] || scene.type}
          </span>
          <button type="button" className="magicclass-scene-item__select" aria-label={`预览场景：${scene.title}`} aria-pressed={selectedScene?.id === scene.id} onClick={() => setSelectedSceneId(scene.id)}><span className="row-copy"><strong>{scene.title}</strong>
            <small>{Array.isArray(scene.actions) && scene.actions.length ? `${scene.actions.length} 个动作` : "暂无动作"}</small>
          </span></button>
          <Button type="button" variant="quiet" disabled={index === 0} onClick={() => run(sceneMoveCommand(scene.id, index - 1))}>上移</Button>
          <Button type="button" variant="quiet" disabled={index === scenes.length - 1} onClick={() => run(sceneMoveCommand(scene.id, index + 1))}>下移</Button>
          <Button type="button" variant="quiet" onClick={() => setPlayingSceneId(scene.id)}>播放</Button>
          <Button type="button" variant="quiet" disabled={sceneLoading} onClick={() => editScene(scene.id)}>编辑内容</Button>
          <Button type="button" variant="quiet" onClick={() => run(sceneDuplicateCommand(scene.id))}>复制</Button>
          <Button type="button" variant="quiet" onClick={() => run(sceneDeleteCommand(scene.id))}>删除</Button>
        </li>)}
        </ol>
        <StageCanvasPreview
          scene={selectedScene}
          onMoveElement={moveSlideElement}
          onTransformElement={transformSlideElement}
          onUpdateTextElement={updateTextElement}
          onSelectElement={setSelectedElementId}
        />
      </div>
      : <div className="magicclass-home__empty magicclass-home__empty--wide">
        <Icon name="PhLayout" size={26} />
        <div><strong>这份内容还没有场景</strong><p>添加一个场景后即可继续编辑。</p></div>
      </div>}

    {selectedScene ? <section className="magicclass-game-studio" aria-label="课堂小游戏">
      <SectionHeading title="课堂小游戏" detail="把这一页的知识点做成课件顺序里的一页，学生翻到即可游玩。" />
      {gameNotice ? <p className="magicclass-hint" role="status">{gameNotice}</p> : null}
      {gameError ? <p className="magicclass-hint magicclass-hint--error" role="alert">{gameError}</p> : null}
      {selectedScene.type !== "slide"
        ? isClassroomGameScene(selectedScene)
          ? <p className="magicclass-hint">
            这是一页课堂小游戏，来源讲解页：{selectedScene.content.widgetConfig?.sourceSlideTitle || "未记录"}。
          </p>
          : <p className="magicclass-hint">先在左侧选中一张讲解页，再生成与之匹配的小游戏。</p>
        : gamePlan?.existing
          ? <div className="magicclass-game-studio__existing">
            <p className="magicclass-hint">
              这一页已有小游戏：第 {existingGameIndex + 1} 页《{gamePlan.existing.title}》。同一张讲解页不会重复插页。
            </p>
            <Button type="button" variant="secondary" onClick={() => setSelectedSceneId(gamePlan.existing.id)}>定位游戏页</Button>
          </div>
          : gameDraft
            ? <div className="magicclass-game-studio__draft">
              <div className="magicclass-game-studio__row">
                <label className="magicclass-game-studio__position">
                  <span>插入位置</span>
                  <select value={gameAfterSceneId} onChange={(event) => setGameAfterSceneId(event.target.value)} aria-label="小游戏插入位置">
                    {gamePlan.positions.options.map((option) => <option key={option.value || "start"} value={option.value}>{option.label}</option>)}
                  </select>
                </label>
                <span className="magicclass-hint">建议：{suggestedGameLabel}</span>
              </div>
              <p className="magicclass-hint">当前选择：{selectedGamePositionLabel}。预览只用于确认内容，学生看到的是沙箱里的同一份游戏。</p>
              <div className="magicclass-game-studio__preview">
                <iframe title="小游戏预览" sandbox="allow-scripts" srcDoc={gameDraft.content.html} />
              </div>
              <div className="magicclass-stage-editor__toolbar">
                <Button type="button" onClick={insertGame}>插入到课件</Button>
                <Button type="button" variant="secondary" onClick={generateGame}>重新生成</Button>
                <Button type="button" variant="quiet" onClick={() => { setGameDraft(null); setGameError(""); }}>取消</Button>
              </div>
            </div>
            : <div className="magicclass-game-studio__generate">
              <p className="magicclass-hint">
                {gamePlan.points.length >= 2
                  ? `已从这一页识别出 ${gamePlan.points.length} 个知识点。建议插入位置：${suggestedGameLabel}。`
                  : "这一页还没有足够的连续知识点，先补充讲解内容再生成小游戏。"}
              </p>
              <Button type="button" icon="PhGameController" disabled={gamePlan.points.length < 2} onClick={generateGame}>生成小游戏</Button>
            </div>}
    </section> : null}

    {editingScene ? <section className="magicclass-scene-content-editor" aria-label="场景内容编辑器">
      <SectionHeading title={`编辑：${editingScene.title}`} detail="服务端会再次执行 DSL 校验；保存前可继续撤销。" />
      <textarea
        aria-label="场景 DSL 内容"
        value={sceneDraft}
        onChange={(event) => setSceneDraft(event.target.value)}
        rows={16}
        spellCheck="false"
      />
      <div className="magicclass-stage-editor__toolbar">
        <Button type="button" onClick={saveSceneDraft}>应用编辑</Button>
        <Button type="button" variant="quiet" onClick={() => { setEditingScene(null); setSceneDraft(""); }}>取消</Button>
      </div>
    </section> : null}

    {/* 播放器只在服务端给出播放计划时才有内容；unsupported 场景会显示缺什么。 */}
    {playingSceneId ? <StagePlayerPanel
      courseId={courseId}
      workspaceId={workspaceId}
      stageId={stageId}
      startSceneId={playingSceneId}
      onClose={() => setPlayingSceneId("")}
    /> : null}
  </Panel>;
}
