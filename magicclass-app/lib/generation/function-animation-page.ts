/**
 * Deterministic animation page for function lessons.
 *
 * The classroom generator can describe a dynamic demo, but asking an LLM to
 * invent canvas math and timings produces fragile pages. This template gives
 * every function lesson the same dependable stage: a plotted curve, a moving
 * point, and a narrated secant-to-tangent (or parameter) animation. The page
 * also accepts `SET_WIDGET_STATE` messages so classroom actions can move it to
 * a named phase while the teacher speaks.
 */

export type FunctionAnimationMode = 'secant' | 'parameter';

export interface FunctionAnimationPageConfig {
  title: string;
  zh: boolean;
  mode: FunctionAnimationMode;
  /** Optional formula shown in the graph header, e.g. "f(x)=x²". */
  functionLabel?: string;
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[char] ?? char));
}

export function functionAnimationPage(config: FunctionAnimationPageConfig): string {
  const zh = config.zh;
  const title = esc(config.title);
  const functionLabel = esc(config.functionLabel ?? 'f(x) = x²');
  const data = JSON.stringify({ zh, mode: config.mode }).replace(/</g, '\\u003c');
  const modeLabel = zh ? '函数与导数 · 课堂动画' : 'Functions · classroom animation';
  const subtitle = zh
    ? '拖动滑块，或让动画自动播放，观察图像与斜率如何一起变化'
    : 'Drag the control or let the animation play, and watch the graph and slope move together';

  return String.raw`<!doctype html>
<html lang="${zh ? 'zh-CN' : 'en'}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
*{box-sizing:border-box}
:root{
  color-scheme:light;
  --paper:#faf8f2;--ink:#183a30;--muted:#61766b;--line:#d8e1d8;
  --green:#1d6b55;--green-soft:#e8f0e9;--orange:#df7b32;--blue:#2f6bdb;
  --gold:#b8871f;--red:#c94e42;--white:#fff;
  font-family:"Microsoft YaHei","PingFang SC","Segoe UI",system-ui,sans-serif;
}
html,body{height:100%}
body{margin:0;background:var(--paper);color:var(--ink);overflow:hidden}
main{height:100%;padding:clamp(18px,2.8vmin,32px) clamp(22px,3.6vmin,44px) clamp(14px,2.2vmin,24px);display:flex;flex-direction:column;gap:clamp(10px,1.8vmin,18px)}
header{display:flex;align-items:flex-end;justify-content:space-between;gap:18px;border-bottom:1px solid var(--line);padding-bottom:clamp(9px,1.4vmin,14px)}
.kicker{font-size:.73rem;letter-spacing:.18em;text-transform:uppercase;color:var(--orange);font-weight:700}
h1{margin:.18em 0 .12em;font-size:clamp(1.4rem,2.7vw,2.25rem);line-height:1.16;letter-spacing:-.02em}
.sub{margin:0;color:var(--muted);font-size:clamp(.82rem,1.3vw,.96rem)}
.live{display:flex;align-items:center;gap:8px;white-space:nowrap;border:1px solid #b9d3c2;background:#edf6ef;color:#1f654c;border-radius:999px;padding:7px 12px;font-size:.78rem;font-weight:700}
.live i{width:7px;height:7px;border-radius:50%;background:#2b9a72;box-shadow:0 0 0 5px rgba(43,154,114,.12);animation:pulse 1.8s infinite}
@keyframes pulse{50%{box-shadow:0 0 0 9px rgba(43,154,114,0)}}
.stage{flex:1;min-height:0;display:grid;grid-template-columns:minmax(0,1.55fr) minmax(310px,.78fr);gap:clamp(16px,2.4vmin,28px)}
.plot-card,.panel-card{background:var(--white);border:1px solid var(--line);border-radius:18px}
.plot-card{position:relative;min-height:0;overflow:hidden;padding:clamp(8px,1.2vmin,14px)}
.plot-meta{position:absolute;left:22px;top:16px;z-index:2;display:flex;align-items:center;gap:9px;color:var(--muted);font-size:.78rem}
.plot-meta b{color:var(--ink);font-size:.9rem}
.math{font-family:Georgia,"Times New Roman",serif;font-style:italic;letter-spacing:.01em}
svg#plot{width:100%;height:100%;display:block;min-height:0}
.caption{position:absolute;left:18px;right:18px;bottom:14px;z-index:2;display:flex;gap:10px;align-items:flex-start;padding:11px 14px;border:1px solid rgba(29,107,85,.16);border-radius:12px;background:rgba(250,248,242,.94);backdrop-filter:blur(8px);box-shadow:0 8px 24px rgba(24,58,48,.08)}
.caption .step{flex:none;display:grid;place-items:center;min-width:30px;height:30px;border-radius:9px;background:var(--green);color:#fff;font-weight:800;font-size:.78rem}
.caption p{margin:1px 0 0;font-size:clamp(.82rem,1.2vw,.95rem);line-height:1.45;color:#274c40}
.panel{display:flex;flex-direction:column;gap:12px;min-height:0;overflow:auto;padding-right:2px}
.tabs{display:flex;gap:7px;padding:4px;background:#edf1ea;border:1px solid #d8e1d8;border-radius:12px}
.tab{flex:1;border:0;border-radius:9px;padding:8px 6px;background:transparent;color:#5b7065;font:inherit;font-size:.78rem;font-weight:700;cursor:pointer}
.tab[aria-selected="true"]{background:var(--white);color:var(--green);box-shadow:0 1px 5px rgba(24,58,48,.1)}
.panel-card{padding:clamp(12px,1.8vmin,18px)}
.formula-label{font-size:.7rem;text-transform:uppercase;letter-spacing:.13em;color:var(--muted);font-weight:700}
.formula{min-height:2.4em;margin-top:7px;font-family:Georgia,"Times New Roman",serif;font-size:clamp(1.05rem,1.9vw,1.52rem);line-height:1.45;color:#153e31}
.formula sub,.formula sup{font-size:.62em}
.frac{display:inline-flex;flex-direction:column;vertical-align:-.35em;text-align:center;margin:0 .12em}
.frac span:first-child{border-bottom:1.5px solid currentColor;padding:0 .22em}
.values{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:13px}
.value{border:1px solid #e2e9e1;background:#fbfcf9;border-radius:10px;padding:8px 9px;min-width:0}
.value small{display:block;color:var(--muted);font-size:.67rem;letter-spacing:.03em}
.value b{display:block;margin-top:2px;font-size:1.06rem;font-variant-numeric:tabular-nums;color:var(--green)}
.value.hot{border-color:#e5c49e;background:#fff6ec}
.value.hot b{color:var(--orange)}
.explain{display:flex;gap:10px;align-items:flex-start}
.phase-dot{flex:none;width:8px;height:8px;margin-top:7px;border-radius:50%;background:var(--orange)}
.explain h2{margin:0 0 3px;font-size:.88rem;color:#214a3d}
.explain p{margin:0;font-size:.8rem;line-height:1.55;color:var(--muted)}
.controls{display:flex;align-items:center;gap:10px}
.replay{flex:none;border:1px solid #b9d3c2;background:#eef7f0;color:#1d654e;border-radius:10px;padding:8px 11px;font:inherit;font-size:.76rem;font-weight:800;cursor:pointer}
.replay:hover{background:#e2f0e6}
.range{flex:1;min-width:0;display:flex;flex-direction:column;gap:3px}
.range input{width:100%;accent-color:var(--green);cursor:pointer}
.range .ends{display:flex;justify-content:space-between;color:var(--muted);font-size:.64rem}
.steps{display:flex;gap:5px}
.steps span{flex:1;text-align:center;border-top:2px solid #dce6dc;padding-top:5px;color:#93a59a;font-size:.66rem;font-weight:700;transition:.2s}
.steps span.on{border-color:var(--green);color:var(--green)}
.hint{margin:0;color:#8a9b90;font-size:.68rem;line-height:1.45}
.is-highlight{animation:halo 1.1s ease}
@keyframes halo{0%,100%{filter:none}40%{filter:drop-shadow(0 0 7px rgba(223,123,50,.95))}}
@media(max-width:900px){.stage{grid-template-columns:1fr;overflow:auto}.panel{overflow:visible}.plot-card{min-height:46vh}h1{font-size:1.35rem}}
</style>
</head>
<body>
<main>
  <header>
    <div>
      <div class="kicker">${modeLabel}</div>
      <h1>${title}</h1>
      <p class="sub">${subtitle}</p>
    </div>
    <div class="live"><i></i><span id="live-label">${zh ? '自动播放中' : 'Playing'}</span></div>
  </header>

  <section class="stage">
    <div class="plot-card">
      <div class="plot-meta"><b class="math">${functionLabel}</b><span id="plot-note">${zh ? '点 A 固定，点 B 沿曲线移动' : 'A is fixed; B moves along the curve'}</span></div>
      <svg id="plot" viewBox="0 0 760 460" role="img" aria-label="${title}">
        <defs>
          <marker id="arrow" markerWidth="9" markerHeight="7" refX="8.5" refY="3.5" orient="auto"><polygon points="0 0, 9 3.5, 0 7" fill="#9aa9a0"/></marker>
          <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <g id="grid"></g>
        <g id="axes"></g>
        <path id="ghost-curve" fill="none" stroke="#b7c8bb" stroke-width="2" stroke-dasharray="7 6" opacity="0"></path>
        <path id="curve" fill="none" stroke="#2f6bdb" stroke-width="3.2"></path>
        <line id="tangent" x1="0" y1="0" x2="0" y2="0" stroke="#c79a2e" stroke-width="2.4" stroke-dasharray="8 5" opacity="0"></line>
        <line id="secant" x1="0" y1="0" x2="0" y2="0" stroke="#df7b32" stroke-width="2.4"></line>
        <line id="dx-line" x1="0" y1="0" x2="0" y2="0" stroke="#8fa196" stroke-width="1.2" stroke-dasharray="3 4"></line>
        <line id="dy-line" x1="0" y1="0" x2="0" y2="0" stroke="#8fa196" stroke-width="1.2" stroke-dasharray="3 4"></line>
        <circle id="point-a" r="6.5" fill="#c94e42" stroke="#fff" stroke-width="2.5"></circle>
        <circle id="point-b" r="7.5" fill="#df7b32" stroke="#fff" stroke-width="2.5"></circle>
        <text id="label-a" font-size="14" font-weight="700" fill="#c94e42">A</text>
        <text id="label-b" font-size="14" font-weight="700" fill="#df7b32">B</text>
        <text id="label-h" font-size="12" fill="#7a8d80"></text>
      </svg>
      <div class="caption"><div class="step" id="step-no">1</div><p id="caption-text"></p></div>
    </div>

    <aside class="panel">
      <div class="tabs" role="tablist">
        <button class="tab" role="tab" data-mode="secant" aria-selected="true">${zh ? '割线 → 切线' : 'Secant → tangent'}</button>
        <button class="tab" role="tab" data-mode="parameter" aria-selected="false">${zh ? '参数变化' : 'Parameter change'}</button>
      </div>

      <div class="panel-card">
        <div class="formula-label">${zh ? '当前关系' : 'Current relationship'}</div>
        <div class="formula" id="formula"></div>
        <div class="values">
          <div class="value"><small id="v1-label">h</small><b id="v1">1.20</b></div>
          <div class="value hot"><small id="v2-label">${zh ? '割线斜率 k' : 'Secant slope k'}</small><b id="v2">3.20</b></div>
        </div>
      </div>

      <div class="panel-card explain"><span class="phase-dot"></span><div><h2 id="phase-title"></h2><p id="phase-text"></p></div></div>

      <div class="controls">
        <button class="replay" id="replay">${zh ? '重播动画' : 'Replay'}</button>
        <div class="range"><input id="slider" type="range" min="0.02" max="1.2" step="0.01" value="1.2"><div class="ends"><span id="end-left"></span><span id="end-right"></span></div></div>
      </div>

      <div class="steps" id="steps"><span>1</span><span>2</span><span>3</span></div>
      <p class="hint">${zh ? '课堂播放时会自动进入对应阶段；也可以随时拖动滑块自己探索。' : 'Classroom playback moves through the phases automatically; drag the slider to explore.'}</p>
    </aside>
  </section>
</main>
<script>
(function () {
  var cfg = ${data};
  var zh = cfg.zh;
  var mode = cfg.mode === 'parameter' ? 'parameter' : 'secant';
  var X0 = 1;
  var y0 = 1;
  var curve = function (x) { return x * x; };
  var slopeAt = function (x) { return 2 * x; };
  var state = { h: 1.2, a: 1, phase: mode === 'parameter' ? 'expand' : 'secant', playing: false, raf: 0 };
  var W = 760, H = 460, L = 54, R = 24, T = 24, B = 52;
  var xmin = -2.5, xmax = 3.0, ymin = -1.0, ymax = 7.2;
  var $ = function (id) { return document.getElementById(id); };
  function tx(x) { return L + (x - xmin) / (xmax - xmin) * (W - L - R); }
  function ty(y) { return T + (ymax - y) / (ymax - ymin) * (H - T - B); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function fmt(v, n) { return Number(v).toFixed(n == null ? 2 : n); }

  function buildGrid() {
    var g = '';
    for (var x = -2; x <= 3; x += 1) {
      g += '<line x1="' + tx(x) + '" y1="' + ty(ymin) + '" x2="' + tx(x) + '" y2="' + ty(ymax) + '" stroke="#edf1ec" stroke-width="1"/>';
      g += '<text x="' + tx(x) + '" y="' + (ty(0) + 17) + '" fill="#98a79d" font-size="11" text-anchor="middle">' + x + '</text>';
    }
    for (var y = 1; y <= 7; y += 1) {
      g += '<line x1="' + tx(xmin) + '" y1="' + ty(y) + '" x2="' + tx(xmax) + '" y2="' + ty(y) + '" stroke="#edf1ec" stroke-width="1"/>';
      g += '<text x="' + (tx(0) - 9) + '" y="' + (ty(y) + 4) + '" fill="#98a79d" font-size="11" text-anchor="end">' + y + '</text>';
    }
    $('grid').innerHTML = g;
    $('axes').innerHTML =
      '<line x1="' + tx(xmin) + '" y1="' + ty(0) + '" x2="' + tx(xmax) + '" y2="' + ty(0) + '" stroke="#93a59a" stroke-width="1.6" marker-end="url(#arrow)"/>' +
      '<line x1="' + tx(0) + '" y1="' + ty(ymin) + '" x2="' + tx(0) + '" y2="' + ty(ymax) + '" stroke="#93a59a" stroke-width="1.6" marker-end="url(#arrow)"/>' +
      '<text x="' + (tx(xmax) - 4) + '" y="' + (ty(0) - 8) + '" fill="#7a8d80" font-size="12" text-anchor="end">x</text>' +
      '<text x="' + (tx(0) + 10) + '" y="' + (ty(ymax) + 13) + '" fill="#7a8d80" font-size="12">y</text>';
  }

  function drawCurve(a) {
    var d = '';
    for (var i = 0; i <= 240; i += 1) {
      var x = xmin + (i / 240) * (xmax - xmin);
      var y = a == null ? curve(x) : a * x * x;
      d += (i ? 'L' : 'M') + tx(x).toFixed(1) + ' ' + ty(y).toFixed(1);
    }
    return d;
  }

  function setVisible(id, on) { $(id).style.display = on ? '' : 'none'; }

  function render() {
    $('curve').setAttribute('d', drawCurve(mode === 'parameter' ? state.a : null));
    $('ghost-curve').setAttribute('d', drawCurve(1));
    $('ghost-curve').setAttribute('opacity', mode === 'parameter' ? '0.55' : '0');
    var isSecant = mode === 'secant';
    $('plot-note').textContent = isSecant
      ? (zh ? '点 A 固定，点 B 沿曲线移动' : 'A is fixed; B moves along the curve')
      : (zh ? '虚线是 a = 1 的参照' : 'The dashed curve is the a = 1 reference');
    setVisible('point-a', isSecant);
    setVisible('point-b', isSecant);
    setVisible('label-a', isSecant);
    setVisible('label-b', isSecant);
    setVisible('label-h', isSecant);
    setVisible('secant', isSecant);
    setVisible('dx-line', isSecant);
    setVisible('dy-line', isSecant);
    setVisible('tangent', true);
    if (isSecant) {
      var h = state.h;
      var bx = X0 + h;
      var by = curve(bx);
      var ax = tx(X0), ay = ty(y0);
      var bxs = tx(bx), bys = ty(by);
      $('secant').setAttribute('x1', ax);
      $('secant').setAttribute('y1', ay);
      $('secant').setAttribute('x2', bxs);
      $('secant').setAttribute('y2', bys);
      $('point-a').setAttribute('cx', ax);
      $('point-a').setAttribute('cy', ay);
      $('point-b').setAttribute('cx', bxs);
      $('point-b').setAttribute('cy', bys);
      $('label-a').setAttribute('x', ax + 10);
      $('label-a').setAttribute('y', ay - 10);
      $('label-b').setAttribute('x', bxs + 10);
      $('label-b').setAttribute('y', bys - 10);
      $('dx-line').setAttribute('x1', ax);
      $('dx-line').setAttribute('y1', bys);
      $('dx-line').setAttribute('x2', bxs);
      $('dx-line').setAttribute('y2', bys);
      $('dy-line').setAttribute('x1', bxs);
      $('dy-line').setAttribute('y1', ay);
      $('dy-line').setAttribute('x2', bxs);
      $('dy-line').setAttribute('y2', bys);
      $('label-h').setAttribute('x', (ax + bxs) / 2);
      $('label-h').setAttribute('y', bys + 19);
      $('label-h').textContent = 'h = ' + fmt(h);
      var slope = slopeAt(X0);
      var tx1 = clamp(X0 - 1.25, xmin, xmax);
      var tx2 = clamp(X0 + 1.25, xmin, xmax);
      $('tangent').setAttribute('x1', tx(tx1));
      $('tangent').setAttribute('y1', ty(slope * (tx1 - X0) + y0));
      $('tangent').setAttribute('x2', tx(tx2));
      $('tangent').setAttribute('y2', ty(slope * (tx2 - X0) + y0));
      $('tangent').setAttribute('opacity', state.phase === 'tangent' ? '1' : '0');
      $('tangent').setAttribute('filter', state.phase === 'tangent' ? 'url(#glow)' : 'none');
      var k = (curve(X0 + h) - y0) / h;
      $('formula').innerHTML = 'k(h) = <span class="frac"><span>f(x<sub>0</sub>+h) − f(x<sub>0</sub>)</span><span>h</span></span>';
      $('v1-label').textContent = 'h';
      $('v1').textContent = fmt(h);
      $('v2-label').textContent = zh ? '割线斜率 k' : 'Secant slope k';
      $('v2').textContent = fmt(k);
      $('phase-title').textContent = state.phase === 'tangent' ? (zh ? '极限位置：切线' : 'The limit: tangent') : state.phase === 'approach' ? (zh ? '让 h 继续变小' : 'Let h shrink') : (zh ? '先看割线' : 'Start with the secant');
      $('phase-text').textContent = state.phase === 'tangent'
        ? (zh ? '当 h → 0，割线的极限位置就是切线，切线斜率 f′(1) = 2。' : 'As h → 0 the secant tends to the tangent; its slope is f′(1) = 2.')
        : state.phase === 'approach'
          ? (zh ? 'h 越小，B 越靠近 A，割线斜率 k 越稳定地接近 2。' : 'As h shrinks, B approaches A and k settles toward 2.')
          : (zh ? 'B 沿曲线向 A 靠近，橙色割线会跟着转动。' : 'B moves along the curve toward A; the orange secant rotates with it.');
      $('caption-text').textContent = state.phase === 'tangent'
        ? (zh ? 'h → 0 时，割线的极限位置就是切线。' : 'As h → 0, the secant reaches the tangent.')
        : state.phase === 'approach'
          ? (zh ? 'h 越来越小，割线斜率越来越接近 2。' : 'Shrinking h brings the secant slope toward 2.')
          : (zh ? '先观察：B 向 A 靠近时，割线怎样转动？' : 'Watch how the secant rotates as B moves toward A.');
      $('step-no').textContent = state.phase === 'tangent' ? '3' : state.phase === 'approach' ? '2' : '1';
      $('steps').innerHTML = (zh ? ['割线', '逼近', '切线'] : ['Secant', 'Approach', 'Tangent']).map(function (s, i) {
        return '<span class="' + ((state.phase === 'tangent' ? 2 : state.phase === 'approach' ? 1 : 0) === i ? 'on' : '') + '">' + s + '</span>';
      }).join('');
      $('slider').min = '0.02'; $('slider').max = '1.2'; $('slider').step = '0.01'; $('slider').value = h;
      $('end-left').textContent = zh ? '靠近 A' : 'near A';
      $('end-right').textContent = zh ? '远离 A' : 'far from A';
    } else {
      var a = state.a;
      $('point-a').setAttribute('cx', tx(1.15)); $('point-a').setAttribute('cy', ty(a * 1.15 * 1.15));
      $('point-b').setAttribute('cx', tx(-1.2)); $('point-b').setAttribute('cy', ty(a * 1.44));
      $('tangent').setAttribute('opacity', '0');
      $('formula').innerHTML = 'y = a x<sup>2</sup>';
      $('v1-label').textContent = 'a';
      $('v1').textContent = fmt(a);
      $('v2-label').textContent = zh ? '开口方向' : 'Opening';
      $('v2').textContent = a >= 0 ? (zh ? '向上' : 'up') : (zh ? '向下' : 'down');
      $('phase-title').textContent = a < 0 ? (zh ? 'a < 0：图像翻折' : 'a < 0: the graph flips') : (zh ? '改变 a，图像怎样变？' : 'How does a change the graph?');
      $('phase-text').textContent = a < 0
        ? (zh ? 'a 变为负数，抛物线关于 x 轴翻折，开口向下。' : 'A negative a flips the parabola across the x-axis; it opens downward.')
        : (zh ? 'a 越大，抛物线开口越窄；a 越小，开口越宽。虚线是 a = 1 的参照。' : 'Larger a makes the parabola narrower; smaller a makes it wider. The dashed curve is a = 1.');
      $('caption-text').textContent = a < 0
        ? (zh ? 'a < 0 时，图像关于 x 轴翻折。' : 'When a < 0, the graph flips over the x-axis.')
        : (zh ? '参数 a 改变抛物线的开口宽窄。' : 'The parameter a changes how wide the parabola opens.');
      $('step-no').textContent = a < 0 ? '3' : a > 1.5 ? '2' : '1';
      $('steps').innerHTML = (zh ? ['a 较小', 'a 较大', 'a < 0'] : ['small a', 'large a', 'a < 0']).map(function (s, i) {
        return '<span class="' + ((a < 0 ? 2 : a > 1.5 ? 1 : 0) === i ? 'on' : '') + '">' + s + '</span>';
      }).join('');
      $('slider').min = '-1.5'; $('slider').max = '2.4'; $('slider').step = '0.01'; $('slider').value = a;
      $('end-left').textContent = zh ? 'a 小 / 翻折' : 'small / flipped';
      $('end-right').textContent = zh ? 'a 大' : 'large a';
    }
  }

  function stop() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = 0; state.playing = false;
  }

  function setLive(text) { $('live-label').textContent = text; }

  function animateSecant(from, to, duration, phase) {
    stop(); state.playing = true; state.phase = phase; setLive(zh ? '自动播放中' : 'Playing');
    var start = performance.now();
    function frame(now) {
      var t = clamp((now - start) / duration, 0, 1);
      state.h = from + (to - from) * ease(t);
      if (t > 0.72) state.phase = 'tangent';
      else if (t > 0.38) state.phase = 'approach';
      render();
      if (t < 1) state.raf = requestAnimationFrame(frame);
      else { state.raf = 0; state.playing = false; state.phase = 'tangent'; state.h = 0.001; render(); setLive(zh ? '播放完毕' : 'Ready'); }
    }
    state.raf = requestAnimationFrame(frame);
  }

  function animateParameter(from, to, duration, flip) {
    stop(); state.playing = true; state.phase = flip ? 'flip' : 'expand'; setLive(zh ? '自动播放中' : 'Playing');
    var start = performance.now();
    function frame(now) {
      var t = clamp((now - start) / duration, 0, 1);
      state.a = from + (to - from) * ease(t);
      render();
      if (t < 1) state.raf = requestAnimationFrame(frame);
      else { state.raf = 0; state.playing = false; setLive(zh ? '播放完毕' : 'Ready'); }
    }
    state.raf = requestAnimationFrame(frame);
  }

  function switchMode(next) {
    mode = next; stop();
    document.querySelectorAll('.tab').forEach(function (tab) {
      tab.setAttribute('aria-selected', String(tab.getAttribute('data-mode') === mode));
    });
    if (mode === 'parameter') { state.a = 1; state.phase = 'expand'; render(); animateParameter(0.35, 2.2, 6200, false); }
    else { state.h = 1.2; state.phase = 'secant'; render(); animateSecant(1.2, 0.02, 9000, 'secant'); }
  }

  function replay() {
    if (mode === 'parameter') animateParameter(-1.0, 2.2, 7600, false);
    else animateSecant(1.2, 0.02, 9000, 'secant');
  }

  $('replay').addEventListener('click', replay);
  $('slider').addEventListener('input', function (e) {
    stop(); var v = parseFloat(e.target.value);
    if (mode === 'parameter') state.a = v; else state.h = v;
    state.phase = mode === 'parameter' ? (v < 0 ? 'flip' : 'parameter') : (v < 0.12 ? 'tangent' : v < 0.6 ? 'approach' : 'secant');
    render(); setLive(zh ? '手动探索' : 'Manual');
  });
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.addEventListener('click', function () { switchMode(tab.getAttribute('data-mode')); });
  });

  window.addEventListener('message', function (event) {
    if (event.source !== window.parent) return;
    var d = event.data || {};
    var type = d.type || d.action;
    if (type === 'SET_WIDGET_STATE') {
      var s = d.state || (d.payload && d.payload.state) || {};
      var phase = s.phase || d.phase;
      if (phase === 'parameter' || phase === 'expand') switchMode('parameter');
      else if (phase === 'flip') { mode = 'parameter'; document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-mode') === 'parameter')); }); animateParameter(2.2, -1.1, 3600, true); }
      else if (phase === 'secant') { mode = 'secant'; document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-mode') === 'secant')); }); animateSecant(1.2, 0.6, 3800, 'secant'); }
      else if (phase === 'approach') { mode = 'secant'; document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-mode') === 'secant')); }); animateSecant(0.72, 0.06, 4200, 'approach'); }
      else if (phase === 'tangent') { mode = 'secant'; document.querySelectorAll('.tab').forEach(function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-mode') === 'secant')); }); stop(); state.h = 0.001; state.phase = 'tangent'; render(); setLive(zh ? '极限位置' : 'Tangent'); }
    } else if (type === 'HIGHLIGHT_ELEMENT') {
      var target = d.payload && d.payload.target || d.target;
      if (!target) return;
      var el = document.querySelector(target.charAt(0) === '#' ? target : '#' + target);
      if (el) { el.classList.remove('is-highlight'); void el.offsetWidth; el.classList.add('is-highlight'); }
    }
  });

  buildGrid();
  document.querySelectorAll('.tab').forEach(function (tab) {
    tab.setAttribute('aria-selected', String(tab.getAttribute('data-mode') === mode));
  });
  render();
  if (mode === 'parameter') animateParameter(0.35, 2.2, 6200, false);
  else animateSecant(1.2, 0.02, 9000, 'secant');
})();
</script>
</body>
</html>`;
}
