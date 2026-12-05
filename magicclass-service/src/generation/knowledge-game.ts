/**
 * AI-authored classroom games.
 *
 * Two shapes are accepted, and the caller prefers the first:
 *
 * 1. `authored-html` — the model writes one self-contained HTML document. This
 *    is the open path: the model picks the mechanic (drag, physics, cards,
 *    chain, anything) instead of being squeezed into one template. The html is
 *    still validated for size, external references and host-window access
 *    before it reaches the player, and the player renders it in a sandbox
 *    without `allow-same-origin`, so a broken or hostile page cannot touch the
 *    host document.
 *
 * 2. `knowledge-path` — the model only writes teaching content (title, goal and
 *    2–6 ordered steps) and this module renders a fixed runtime. It survives as
 *    the deterministic fallback: when the authored html is missing or fails
 *    validation, the lesson still gets a playable page.
 *
 * The fallback is what keeps an open generator safe: the model is allowed to
 * fail, but never allowed to leave a lesson without anything to play.
 */

export const KNOWLEDGE_GAME_WIDGET = 'game';
export const KNOWLEDGE_GAME_KIND = 'knowledge-path';
export const AUTHORED_GAME_KIND = 'authored-html';
export const KNOWLEDGE_GAME_STEP_LIMIT = 6;
export const AUTHORED_GAME_HTML_LIMIT = 200_000;

export interface KnowledgeGameStep {
  label: string;
  detail: string;
}

export interface KnowledgeGameConfig {
  type: typeof KNOWLEDGE_GAME_WIDGET;
  gameKind: typeof KNOWLEDGE_GAME_KIND;
  title: string;
  goal: string;
  steps: KnowledgeGameStep[];
}

export interface GameSourceConfig {
  title?: unknown;
  goal?: unknown;
  steps?: unknown;
}

function record(raw: unknown): raw is Record<string, unknown> {
  return raw !== null && typeof raw === 'object' && !Array.isArray(raw);
}

function text(raw: unknown, limit: number): string {
  if (typeof raw !== 'string') return '';
  const value = raw.trim();
  return value.length <= limit ? value : '';
}

/** Validate the model's game payload; invalid games are dropped, never guessed. */
export function readKnowledgeGameConfig(raw: unknown): KnowledgeGameConfig | null {
  if (!record(raw) || raw.type !== KNOWLEDGE_GAME_WIDGET || raw.gameKind !== KNOWLEDGE_GAME_KIND) return null;
  const title = text(raw.title, 80);
  const goal = text(raw.goal, 200);
  const stepsInput = Array.isArray(raw.steps) ? raw.steps : [];
  if (!title || !goal || stepsInput.length < 2 || stepsInput.length > KNOWLEDGE_GAME_STEP_LIMIT) return null;
  const steps: KnowledgeGameStep[] = [];
  const labels = new Set<string>();
  for (const step of stepsInput) {
    if (!record(step)) return null;
    const label = text(step.label, 32);
    const detail = text(step.detail, 200);
    if (!label || !detail || labels.has(label)) return null;
    labels.add(label);
    steps.push({ label, detail });
  }
  return { type: KNOWLEDGE_GAME_WIDGET, gameKind: KNOWLEDGE_GAME_KIND, title, goal, steps };
}

function escapeForEmbeddedJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** Patterns an authored page may not contain: they all imply reaching outside the sandbox. */
const AUTHORED_GAME_BLOCKED = [
  { re: /(?:src|href)\s*=\s*["']?https?:\/\//i, reason: 'external-reference' },
  { re: /<iframe\b/i, reason: 'nested-frame' },
  { re: /window\.(?:parent|top)\b/i, reason: 'host-window-access' },
] as const;

export interface AuthoredGameConfig {
  type: typeof KNOWLEDGE_GAME_WIDGET;
  gameKind: typeof AUTHORED_GAME_KIND;
  title: string;
  goal: string;
  html: string;
}

/**
 * Validate a model-authored game page. Returning null (rather than repairing)
 * keeps the decision honest: the caller falls back to the fixed runtime, so an
 * unusable page never reaches the player and never silently becomes a blank
 * frame.
 */
export function readAuthoredGameConfig(raw: unknown): AuthoredGameConfig | null {
  if (!record(raw) || raw.type !== KNOWLEDGE_GAME_WIDGET || raw.gameKind !== AUTHORED_GAME_KIND) return null;
  const title = text(raw.title, 80);
  const goal = text(raw.goal, 200);
  if (!title || !goal) return null;
  if (typeof raw.html !== 'string') return null;
  const html = raw.html.trim();
  if (!html || html.length > AUTHORED_GAME_HTML_LIMIT) return null;
  // A fragment cannot be played on its own; require a document shell.
  if (!/<html[\s>]/i.test(html) && !/<body[\s>]/i.test(html)) return null;
  for (const rule of AUTHORED_GAME_BLOCKED) {
    if (rule.re.test(html)) return null;
  }
  return { type: KNOWLEDGE_GAME_WIDGET, gameKind: AUTHORED_GAME_KIND, title, goal, html };
}

/** Materialize the model's own page, or null to let the caller fall back. */
export function materializeAuthoredGame(content: Record<string, unknown>): Record<string, unknown> | null {
  if (content.widgetType !== KNOWLEDGE_GAME_WIDGET) return null;
  const config = readAuthoredGameConfig(content.widgetConfig);
  if (!config) return null;
  return {
    ...content,
    widgetType: KNOWLEDGE_GAME_WIDGET,
    widgetConfig: config,
    html: config.html,
  };
}

/**
 * Render the closed runtime. The model supplies no HTML, URLs or scripts, so
 * the result is deterministic, self-contained and safe for the scene sandbox.
 */
export function knowledgeGameHtml(config: KnowledgeGameConfig): string {
  const data = {
    title: config.title,
    goal: config.goal,
    steps: config.steps,
  };
  const json = escapeForEmbeddedJson(data);
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>课堂小游戏</title><style>*{box-sizing:border-box}body{margin:0;background:#153b34;color:#f2f1e8;font:16px/1.5 "Noto Sans SC","PingFang SC","Hiragino Sans GB","Microsoft YaHei",system-ui,sans-serif}main{max-width:980px;min-height:100vh;margin:auto;padding:clamp(14px,3vw,30px);display:grid;align-content:center;gap:14px}.e{margin:0;color:#dab27a;font-size:12px;font-weight:800;letter-spacing:.14em}h1{margin:0;font-size:clamp(22px,4vw,36px);line-height:1.18;overflow-wrap:anywhere}.g,.tip{margin:0;color:#b8c9bf;font-size:14px}.tip{color:#dab27a;font-size:13px}.h{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:9px 11px;border:1px solid #4a6b60;border-radius:10px;background:#1c4a41;font-size:12px;color:#b8c9bf}.h b{color:#f2f1e8;font-size:15px}.h progress{flex:1 1 160px;height:8px;border:0;border-radius:9px;overflow:hidden;background:#2d5a50}.h progress::-webkit-progress-value{background:#dab27a}.h progress::-moz-progress-bar{background:#dab27a}.board{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(132px,100%),1fr));gap:10px}.c{min-height:clamp(80px,15vh,120px);padding:12px 10px;border:1px solid #5c7a6f;border-radius:10px;background:#234541;color:#f2f1e8;font:inherit;font-weight:700;text-align:left;cursor:pointer;overflow-wrap:anywhere}.c:hover:not(:disabled){border-color:#dab27a}.c:focus-visible{outline:2px solid #dab27a;outline-offset:2px}.c:disabled{cursor:default}.c.ok{background:#dab27a;border-color:#dab27a;color:#153b34}.c.no{border-color:#e9a28f;animation:shake .3s}@keyframes shake{30%{transform:translateX(-5px)}70%{transform:translateX(5px)}}.n{display:block;margin-bottom:6px;color:#dab27a;font-size:10px;letter-spacing:.14em}.c.ok .n{color:#153b34}.f{min-height:2.5em;margin:0;padding:9px 11px;border-left:3px solid #dab27a;background:#1c4a41;font-size:14px}.f.bad{border-color:#e9a28f;color:#ffd8ce}.r{display:grid;gap:8px;padding:18px;border:1px solid #dab27a;border-radius:12px;background:#1c4a41}.r[hidden]{display:none}.r h2,.r p{margin:0}.score{color:#dab27a;font-size:32px;font-weight:900}#again{justify-self:start;min-height:40px;padding:7px 16px;border:0;border-radius:8px;background:#dab27a;color:#153b34;font:inherit;font-weight:800;cursor:pointer}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}@media(max-width:520px){main{align-content:start;padding:12px;gap:12px}.c{min-height:72px}.h{gap:8px 12px}.h progress{order:3;flex:1 1 100%}body.done .g,body.done .tip{display:none}body.done .h{order:1}body.done #r{order:2}body.done .board{order:3}body.done .f{order:4;display:none}}@media(prefers-reduced-motion:reduce){.c.no{animation:none}}</style></head><body><main><header><p class=e>知识闯关</p><h1 id=t></h1><p class=g id=g></p><p class=tip>按这一页讲解的先后顺序点击卡片。点对进入下一步，点错扣 1 点生命，生命耗尽挑战结束。</p></header><section class=h aria-label=游戏状态><span>进度 <b id=p>0 / 0</b></span><progress id=bar value=0 max=1 aria-label=闯关进度></progress><span>生命 <b id=l>♥♥♥</b></span><span>得分 <b id=s>0</b></span></section><div id=b class=board role=group aria-label=知识卡片></div><p id=f class=f role=status aria-live=polite>先找出讲解里的第 1 个知识点。</p><section id=r class=r hidden><h2 id=rt></h2><p id=rs class=score></p><p id=rd></p><button id=again type=button>再玩一次</button></section><p id=sr class=sr aria-live=assertive></p></main><script type=application/json id=data>${json}</script><script>
(()=>{const $=id=>document.getElementById(id),d=JSON.parse($('data').textContent),st=Array.isArray(d.steps)?d.steps:[];let S;const el=(t,c,x)=>{const n=document.createElement(t);if(c)n.className=c;if(x!=null)n.textContent=x;return n},hud=()=>{$('p').textContent=S.n+' / '+st.length;$('bar').max=Math.max(1,st.length);$('bar').value=S.n;$('s').textContent=score();$('l').textContent=S.life>0?'♥'.repeat(S.life)+'♡'.repeat(3-S.life):'♡♡♡'},score=()=>Math.max(0,S.n*100-S.miss*25),end=won=>{S.done=1;document.body.classList.add('done');document.querySelectorAll('.c').forEach(b=>b.disabled=1);const sec=Math.max(1,Math.round((Date.now()-S.t0)/1000));$('r').hidden=0;$('rt').textContent=won?'通关！':'生命耗尽，挑战结束';$('rs').textContent='本次得分 '+score();$('rd').textContent=won?'你按讲解顺序点亮了全部 '+st.length+' 个知识点，用时 '+sec+' 秒。':'已经点亮 '+S.n+' / '+st.length+' 个知识点。再玩一次可以重新挑战。';$('sr').textContent=$('rt').textContent+'，'+$('rs').textContent;$('r').scrollIntoView({block:'nearest'})},pick=(i,b)=>{if(!S||S.done)return;if(i===S.n){S.n++;b.classList.add('ok');b.disabled=1;b.firstChild.textContent='第 '+S.n+' 步 ✓';$('f').classList.remove('bad');$('f').textContent='正确！'+st[i].detail;$('sr').textContent='正确，已点亮第 '+S.n+' 个知识点。';hud();if(S.n>=st.length)end(1)}else{S.miss++;S.life=Math.max(0,S.life-1);b.classList.add('no');b.disabled=1;setTimeout(()=>{if(S&&!S.done){b.classList.remove('no');b.disabled=0}},650);$('f').classList.add('bad');$('f').textContent='顺序不对。先想一想第 '+(S.n+1)+' 步讲的是什么。';$('sr').textContent='顺序不对，还剩 '+S.life+' 点生命。';hud();if(!S.life)end(0)}},start=()=>{S={n:0,life:3,miss:0,t0:Date.now(),done:0};$('r').hidden=1;document.body.classList.remove('done');window.scrollTo(0,0);$('f').classList.remove('bad');$('f').textContent='先找出讲解里的第 1 个知识点。';$('b').replaceChildren();const order=st.map((_,i)=>i);for(let i=order.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]}order.forEach(i=>{const b=el('button','c'),n=el('span','n','待点亮'),x=el('span',null,st[i].label);b.type='button';b.append(n,x);b.onclick=()=>pick(i,b);$('b').append(b)});hud()};$('t').textContent=d.title||'知识路径';$('g').textContent=d.goal||'按讲解顺序点亮这一页的知识点。';$('again').onclick=start;start()})();
</script></body></html>`;
}

/** Read a game activity from an interactive scene and render its runtime. */
export function materializeKnowledgeGame(content: Record<string, unknown>): Record<string, unknown> | null {
  if (content.widgetType !== KNOWLEDGE_GAME_WIDGET) return null;
  const config = readKnowledgeGameConfig(content.widgetConfig);
  if (!config) return null;
  return {
    ...content,
    widgetType: KNOWLEDGE_GAME_WIDGET,
    widgetConfig: config,
    html: knowledgeGameHtml(config),
  };
}
