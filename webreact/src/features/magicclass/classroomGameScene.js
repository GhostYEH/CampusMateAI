/**
 * 课堂小游戏的场景模型。
 *
 * 小游戏不是新的 DSL 场景类型：它是一页 `interactive` 场景，内容和隔离播放
 * 都复用现有契约——`widgetType: "game"` + 自包含的内联 HTML，由服务端校验并以
 * `sandbox-html` 放进最小沙箱 iframe。这样保存、重新打开、目录与翻页顺序都不需要
 * 新接口，也不会把游戏脚本带进可信 DOM。
 *
 * 这里只做三件纯计算的事：
 * 1. 从一张讲解页里按教学顺序抽取知识点；
 * 2. 生成与知识点匹配的原创 HTML5 小游戏；
 * 3. 计算建议插入位置，并识别同一张讲解页已有的小游戏，避免重复插页。
 */

export const GAME_WIDGET_TYPE = "game";
export const GAME_KIND = "knowledge-path";
export const GAME_SOURCE = "campusmate-game-template/1";
export const GAME_STEP_LIMIT = 6;

export class ClassroomGameError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "ClassroomGameError";
    this.code = code;
  }
}

function text(value) {
  return typeof value === "string" ? value.trim() : "";
}

export function stripHtml(value) {
  return String(value ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|li|div|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(?:39|x27);/gi, "'")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .trim();
}

function compact(value) {
  return text(stripHtml(value)).replace(/\s+/g, " ");
}

function shortLabel(value, max = 22) {
  const source = compact(value);
  if (source.length <= max) return source;
  return `${source.slice(0, Math.max(1, max - 1))}…`;
}

function uniqueLabels(points) {
  const seen = new Map();
  return points.map((point, index) => {
    const base = point.label || `知识点 ${index + 1}`;
    const count = (seen.get(base) || 0) + 1;
    seen.set(base, count);
    return { ...point, label: count === 1 ? base : `${base} · ${count}` };
  });
}

/** 按讲解顺序从一张 slide 场景抽取 2–6 个知识点。 */
export function slideKnowledgePoints(scene, { limit = GAME_STEP_LIMIT } = {}) {
  if (scene?.type !== "slide" || scene?.content?.type !== "slide") return [];
  const content = scene.content;
  const outline = content.slide && typeof content.slide === "object" ? content.slide : {};
  const points = [];

  const push = (rawLabel, rawDetail) => {
    const label = compact(rawLabel);
    const fullDetail = compact(rawDetail) || label;
    if (!label || !fullDetail) return;
    const normalized = fullDetail.replace(/\s+/g, "").toLowerCase();
    if (points.some((point) => point.normalized === normalized)) return;
    const detail = fullDetail.length > 180 ? `${fullDetail.slice(0, 179)}…` : fullDetail;
    points.push({ label: label, detail: detail, normalized: normalized });
  };

  const sections = Array.isArray(outline.sections) ? outline.sections : [];
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const heading = compact(section.heading);
    const bullets = Array.isArray(section.bullets) ? section.bullets : [];
    const usable = bullets.map(compact).filter(Boolean);
    if (usable.length) {
      for (const bullet of usable) push(shortLabel(bullet), bullet);
    } else if (heading) {
      push(shortLabel(heading), heading);
    }
  }

  if (points.length < 2) {
    // 历史讲义/导入课件可能只有画布文字。按画布上的阅读顺序（先左后上）读取，
    // 让游戏顺序与学生在讲解页上看到的顺序一致。部署端会把 `content.slide`
    // 合成为画布，所以这里必须从 `<li>`/`<p>` 行里取知识点，而不是把整段
    // 正文当成一个卡片。
    const elements = Array.isArray(content.canvas?.elements) ? content.canvas.elements : [];
    const sceneTitle = compact(outline.title) || compact(content.title) || compact(scene.title);
    const textElements = elements
      .filter((element) => element?.type === "text")
      .sort((left, right) => {
        const leftX = Number(left.left), rightX = Number(right.left);
        if (Number.isFinite(leftX) && Number.isFinite(rightX) && Math.abs(leftX - rightX) > 120) return leftX - rightX;
        return Number(left.top || 0) - Number(right.top || 0);
      });
    const collected = [];
    for (const element of textElements) {
      const rawLines = stripHtml(element.content).split(/\n+/).map(compact).filter(Boolean);
      let lines = rawLines;
      // 有的模板把整段正文放在一个 <p> 里；按句号拆开才不会把整段当成一张卡。
      if (rawLines.length === 1) {
        const sentences = rawLines[0].split(/(?<=[。！？!?；;])/).map(compact).filter(Boolean);
        if (sentences.length >= 2) lines = sentences;
      }
      for (const line of lines) collected.push({ line, isList: lines.length > 1 });
    }
    const listLines = collected.filter((entry) => entry.isList);
    // 有列表正文时，列表就是知识点；标题和栏目名（单行）不参与游戏。
    // 没有列表时（逐条文本框的历史讲义）才把单行文本当作知识点。
    const chosen = listLines.length >= 2
      ? listLines
      : collected.filter((entry) => entry.line !== sceneTitle && entry.line.length >= 4);
    for (const entry of chosen) {
      push(shortLabel(entry.line), entry.line);
      if (points.length >= limit) break;
    }
  }

  if (points.length < 2) {
    const fallbackText = [outline.subtitle, content.body, content.text, content.markdown, content.title]
      .map(compact).filter(Boolean).join("。");
    const sentences = fallbackText.split(/(?<=[。！？!?；;])/).map((part) => part.trim()).filter(Boolean);
    for (const sentence of sentences) {
      push(shortLabel(sentence), sentence);
      if (points.length >= limit) break;
    }
  }

  return uniqueLabels(points.slice(0, limit)).map(({ label, detail }) => ({ label, detail }));
}

export function isClassroomGameScene(scene) {
  const content = scene?.content;
  if (scene?.type !== "interactive" || content?.type !== "interactive") return false;
  const config = content.widgetConfig;
  return content.widgetType === GAME_WIDGET_TYPE && config?.type === GAME_WIDGET_TYPE
    && config?.gameKind === GAME_KIND && typeof content.html === "string" && content.html.trim().length > 0;
}

export function classroomGameGoal(scene, fallbackTitle = "") {
  if (!isClassroomGameScene(scene)) return "";
  return text(scene.content.widgetConfig?.goal)
    || `按讲解顺序点亮「${text(scene.content.widgetConfig?.sourceSlideTitle) || text(fallbackTitle) || "本节知识"}」的知识点`;
}

export function gameSceneTitle(slideTitle) {
  const source = text(slideTitle) || "本节知识";
  return `小游戏 · ${source.length > 24 ? `${source.slice(0, 23)}…` : source}`;
}

function escapeForEmbeddedJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}

/**
 * 原创 HTML5 小游戏：按讲解顺序点亮知识卡片。
 *
 * 不依赖外部资源、模型或 OpenGame 运行时；整个游戏就在这一页 HTML 里，
 * 因此保存后重新打开仍能离线游玩，分数只存在于当前 iframe 的这次游玩。
 */
export function buildClassroomGameHtml({ title, sourceTitle, points }) {
  const data = {
    title: text(title) || "知识路径",
    sourceTitle: text(sourceTitle) || "",
    steps: points.map((point) => ({ label: point.label, detail: point.detail })),
  };
  const json = escapeForEmbeddedJson(data);
  // 整个游戏必须放在一页内联 HTML 里：部署端可能把单条字符串限制在 8 KB，
  // 因此这里输出紧凑版本，而不是把可读的源码排版直接塞进课件。
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>课堂小游戏</title><style>*{box-sizing:border-box}body{margin:0;background:#153b34;color:#f2f1e8;font:16px/1.5 system-ui,"Microsoft YaHei",sans-serif}main{max-width:980px;min-height:100vh;margin:auto;padding:clamp(14px,3vw,30px);display:grid;align-content:center;gap:14px}.e{margin:0;color:#dab27a;font-size:12px;font-weight:800;letter-spacing:.14em}h1{margin:0;font-size:clamp(22px,4vw,36px);line-height:1.18;overflow-wrap:anywhere}.g,.tip{margin:0;color:#b8c9bf;font-size:13px}.tip{color:#dab27a;font-size:12px}.h{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 11px;border:1px solid #4a6b60;border-radius:10px;background:#1c4a41;font-size:12px;color:#b8c9bf}.h b{color:#f2f1e8;font-size:15px}.h progress{flex:1 1 160px;height:8px;border:0;border-radius:9px;overflow:hidden;background:#2d5a50}.h progress::-webkit-progress-value{background:#dab27a}.h progress::-moz-progress-bar{background:#dab27a}.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:10px}.c{min-height:clamp(80px,15vh,120px);padding:12px 10px;border:1px solid #5c7a6f;border-radius:10px;background:#234541;color:#f2f1e8;font:inherit;font-weight:700;text-align:left;cursor:pointer;overflow-wrap:anywhere}.c:hover:not(:disabled){border-color:#dab27a}.c:focus-visible{outline:2px solid #dab27a;outline-offset:2px}.c:disabled{cursor:default}.c.ok{background:#dab27a;border-color:#dab27a;color:#153b34}.c.no{border-color:#e9a28f;animation:shake .3s}@keyframes shake{30%{transform:translateX(-5px)}70%{transform:translateX(5px)}}.n{display:block;margin-bottom:6px;color:#dab27a;font-size:10px;letter-spacing:.14em}.c.ok .n{color:#153b34}.f{min-height:2.5em;margin:0;padding:9px 11px;border-left:3px solid #dab27a;background:#1c4a41;font-size:13px}.f.bad{border-color:#e9a28f;color:#ffd8ce}.r{display:grid;gap:8px;padding:18px;border:1px solid #dab27a;border-radius:12px;background:#1c4a41}.r[hidden]{display:none}.r h2,.r p{margin:0}.score{color:#dab27a;font-size:32px;font-weight:900}#again{justify-self:start;min-height:40px;padding:7px 16px;border:0;border-radius:8px;background:#dab27a;color:#153b34;font:inherit;font-weight:800;cursor:pointer}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}@media(max-width:520px){main{align-content:start}.c{min-height:72px}}</style></head><body><main><header><p class=e>课堂小游戏</p><h1 id=t></h1><p class=g id=g></p><p class=tip>按这一页讲解的先后顺序点击卡片。点对进入下一步，点错扣 1 点生命。</p></header><section class=h aria-label=游戏状态><span>进度 <b id=p>0 / 0</b></span><progress id=bar value=0 max=1 aria-label=闯关进度></progress><span>生命 <b id=l>♥♥♥</b></span><span>得分 <b id=s>0</b></span></section><div id=b class=board role=group aria-label=知识卡片></div><p id=f class=f role=status aria-live=polite>先找出讲解里的第 1 个知识点。</p><section id=r class=r hidden><h2 id=rt></h2><p id=rs class=score></p><p id=rd></p><button id=again type=button>再玩一次</button></section><p id=sr class=sr aria-live=assertive></p></main><script type=application/json id=data>${json}</script><script>
(()=>{const $=id=>document.getElementById(id),d=JSON.parse($('data').textContent),st=Array.isArray(d.steps)?d.steps:[];let S;const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n},hud=()=>{$('p').textContent=S.n+' / '+st.length;$('bar').max=Math.max(1,st.length);$('bar').value=S.n;$('s').textContent=score();$('l').textContent=S.life>0?'♥'.repeat(S.life)+'♡'.repeat(3-S.life):'♡♡♡'},score=()=>Math.max(0,S.n*100-S.miss*25-Math.floor((Date.now()-S.t0)/1000)),end=won=>{S.done=1;document.querySelectorAll('.c').forEach(b=>b.disabled=1);const sec=Math.max(1,Math.round((Date.now()-S.t0)/1000));$('r').hidden=0;$('rt').textContent=won?'通关！':'生命耗尽，挑战结束';$('rs').textContent='本次得分 '+score();$('rd').textContent=won?'你按讲解顺序点亮了全部 '+st.length+' 个知识点，用时 '+sec+' 秒。':'已经点亮 '+S.n+' / '+st.length+' 个知识点。再玩一次可以重新挑战。';$('sr').textContent=$('rt').textContent+'，'+$('rs').textContent;$('r').scrollIntoView({block:'nearest'})},pick=(i,b)=>{if(!S||S.done)return;if(i===S.n){S.n++;b.classList.add('ok');b.disabled=1;b.firstChild.textContent='第 '+S.n+' 步 ✓';$('f').classList.remove('bad');$('f').textContent='正确！'+st[i].detail;$('sr').textContent='正确，已点亮第 '+S.n+' 个知识点。';hud();if(S.n>=st.length)end(1)}else{S.miss++;S.life=Math.max(0,S.life-1);b.classList.add('no');b.disabled=1;setTimeout(()=>{if(S&&!S.done){b.classList.remove('no');b.disabled=0}},650);$('f').classList.add('bad');$('f').textContent='顺序不对。先想一想第 '+(S.n+1)+' 步讲的是什么。';$('sr').textContent='顺序不对，还剩 '+S.life+' 点生命。';hud();if(!S.life)end(0)}},start=()=>{S={n:0,life:3,miss:0,t0:Date.now(),done:0};$('r').hidden=1;$('f').classList.remove('bad');$('f').textContent='先找出讲解里的第 1 个知识点。';$('b').replaceChildren();const order=st.map((_,i)=>i);for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}order.forEach(i=>{const b=el('button','c'),n=el('span','n','待点亮'),x=el('span',null,st[i].label);b.type='button';b.append(n,x);b.onclick=()=>pick(i,b);$('b').append(b)});hud()};$('t').textContent=d.title||'知识路径';$('g').textContent=d.sourceTitle?'目标：按顺序点亮「'+d.sourceTitle+'」的 '+st.length+' 个知识点。':'目标：按顺序点亮这一页的 '+st.length+' 个知识点。';$('again').onclick=start;start()})();
</script></body></html>`;
}

function slideSourceTitle(scene) {
  return text(scene?.content?.slide?.title) || text(scene?.content?.title) || text(scene?.title) || "本节知识";
}

function pointsAcrossSlides(slides) {
  const points = [];
  const seen = new Set();
  for (const slide of slides) {
    for (const point of slideKnowledgePoints(slide)) {
      const key = point.detail.replace(/\s+/g, "").toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      points.push(point);
      if (points.length >= GAME_STEP_LIMIT) break;
    }
    if (points.length >= GAME_STEP_LIMIT) break;
  }
  return points;
}

/** 由一段连续讲解页生成一页小游戏；知识点按讲解顺序合并、去重。 */
export function buildClassroomGameSceneForBlock(slides) {
  if (!Array.isArray(slides) || !slides.length || slides.some((scene) => scene?.type !== "slide" || scene?.content?.type !== "slide")) {
    throw new ClassroomGameError("slide_required", "小游戏必须绑定连续的讲解页。");
  }
  const points = pointsAcrossSlides(slides);
  if (points.length < 2) {
    throw new ClassroomGameError(
      "knowledge_points_required",
      "这段讲解没有足够的连续知识点，先补充讲解内容再生成小游戏。",
    );
  }
  const first = slides[0];
  const last = slides[slides.length - 1];
  const sourceTitle = slideSourceTitle(first);
  const sourceSlideIds = slides.map((scene) => scene.id);
  const autoBlockId = `${first.id}->${last.id}`;
  return {
    title: gameSceneTitle(sourceTitle),
    content: {
      type: "interactive",
      widgetType: GAME_WIDGET_TYPE,
      widgetConfig: {
        type: GAME_WIDGET_TYPE,
        gameKind: GAME_KIND,
        source: GAME_SOURCE,
        autoGenerated: true,
        autoBlockId,
        sourceSlideId: last.id,
        sourceSlideIds,
        sourceSlideTitle: sourceTitle,
        goal: `按讲解顺序点亮「${sourceTitle}」${slides.length > 1 ? `等 ${slides.length} 段讲解` : ""}的 ${points.length} 个知识点`,
        points,
      },
      html: buildClassroomGameHtml({ title: "知识路径", sourceTitle, points }),
    },
  };
}

function gameBlockId(scene) {
  return isClassroomGameScene(scene) ? text(scene.content.widgetConfig?.autoBlockId) : "";
}

/**
 * 自动课程游戏的插入计划：每一段连续讲解之后放一页小游戏，
 * 位置就是「下一知识点 / 动手活动 / 正式测验之前」。
 *
 * 生成端只调用这个纯函数，因此同一份课件重复规划（页面刷新、重试）
 * 不会得到不同的插入位置，也不会给同一段讲解插第二页游戏。
 */
export function planAutoClassroomGames(scenes, { limit = 3 } = {}) {
  if (!Array.isArray(scenes) || !scenes.length) return [];
  const existingBlocks = new Set(scenes.map(gameBlockId).filter(Boolean));
  const existingSources = new Set(scenes
    .filter(isClassroomGameScene)
    .map((scene) => text(scene.content.widgetConfig?.sourceSlideId))
    .filter(Boolean));
  const inserts = [];
  let index = 0;
  while (index < scenes.length && inserts.length < limit) {
    if (scenes[index]?.type !== "slide") {
      index += 1;
      continue;
    }
    let end = index;
    while (end + 1 < scenes.length && scenes[end + 1]?.type === "slide") end += 1;
    const block = scenes.slice(index, end + 1);
    const blockId = `${block[0].id}->${block[block.length - 1].id}`;
    if (!existingBlocks.has(blockId) && !block.some((slide) => existingSources.has(slide.id))) {
      try {
        const draft = buildClassroomGameSceneForBlock(block);
        inserts.push({ afterSceneId: block[block.length - 1].id, blockId, draft });
        existingBlocks.add(blockId);
      } catch (error) {
        if (!(error instanceof ClassroomGameError)) throw error;
      }
    }
    index = end + 1;
  }
  return inserts;
}
