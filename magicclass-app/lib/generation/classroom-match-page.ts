import type { MatchBoard } from './classroom-match';

// The student's sandbox loads no external assets. Only the escaped JSON varies
// by lesson. The same document is saved with the scene and survives export.
const graph = `<svg viewBox="0 0 480 288" role="img" aria-label="y = 2x, y = x²">
  <defs><pattern id="grid" width="60" height="50" patternUnits="userSpaceOnUse" x="20" y="48"><path d="M60 0H0V50" fill="none" stroke="#e0e6df"/></pattern></defs>
  <rect width="480" height="288" fill="url(#grid)"/>
  <path id="region" d="M80 248L320 48Q200 248 80 248Z" fill="#a5d7af" opacity="0"/>
  <g stroke="#79887e" fill="none"><path d="M18 248H462M80 273V15"/></g>
  <path d="M50 273L356 18" fill="none" stroke="#157469" stroke-width="3.5"/>
  <path d="M38 241.875Q189.8 286.325 341.6 10.38" fill="none" stroke="#a35731" stroke-width="3.5"/>
  <g id="slice" opacity="0"><path d="M200 148V198" stroke="#6652a3" stroke-dasharray="4 3" stroke-width="3"/><circle cx="200" cy="148" r="4" fill="#157469"/><circle cx="200" cy="198" r="4" fill="#a35731"/></g>
  <g fill="#263d34" font-size="14"><text x="456" y="240">x</text><text x="63" y="18">y</text><text x="55" y="53">4</text><text x="55" y="153">2</text>
  <text x="76" y="269">0</text><text x="196" y="269">1</text><text x="316" y="269">2</text><text x="436" y="269">3</text></g>
  <g fill="#263d34"><circle cx="80" cy="248" r="3.5"/><circle cx="320" cy="48" r="3.5"/></g>
</svg>`;

const style = `
*{box-sizing:border-box}
:root{color-scheme:light;font:16px/1.5 system-ui,"Microsoft YaHei",sans-serif;color:#203c33;background:#faf9f5}
body{margin:0}main{max-width:1000px;margin:auto;padding:clamp(14px,3vmin,36px)}
header{border-bottom:1px solid #d5ddd5;padding-bottom:12px;margin-bottom:16px}
.meta{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:.86rem;color:#51675c}
.meta strong{color:#805031}h1{margin:.25em 0 0;font-size:clamp(1.3rem,3vw,2.15rem);line-height:1.24}
h2{font-size:clamp(1.05rem,2vw,1.42rem);margin:0 0 .2em}p{margin:.25em 0}
#instruction{color:#52665b;font-size:.92rem}.layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(210px,.42fr);gap:clamp(14px,2.4vw,30px)}
.tray,.actions,.legend{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.tray{margin:12px 0}.legend{color:#345c53;font-size:.9rem;margin:0 0 8px}.legend span+span{color:#97512e}
button{font:inherit;color:inherit;cursor:pointer;min-height:44px;padding:7px 14px;border:1px solid #aab9ad;border-radius:10px;background:white;overflow-wrap:anywhere}
button:focus-visible{outline:3px solid #6e54aa;outline-offset:2px}
button[aria-pressed=true],button.primary{background:#245c4f;color:white;border-color:#245c4f}
button:disabled{cursor:default}.chip{font-weight:650;touch-action:none}.chip:disabled{opacity:.58}
.surface{background:#fff;border:1px solid #c9d5ca;border-radius:14px;padding:12px}
.plot{position:relative;isolation:isolate;margin:auto;max-width:580px}.plot svg{width:100%;display:block}
.targets{display:grid;gap:9px}.target{background:#fbfcfa;border-style:dashed;text-align:start;min-width:0}
.target.is-aimed,.target:hover:enabled{border-color:#247864;background:#ecf4eb}
.target.is-locked{background:#dceee1;border:1px solid #96bda2;color:#184c37}
.plot .target{position:absolute;transform:translate(-50%,-50%);min-width:44px;padding:2px 6px;text-align:center;background:#fffefa;font-size:.84rem}
.plot .target.is-locked{background:#e0efe4}
aside{align-self:start;background:#f0f3ec;border:1px solid #d2dccf;border-radius:14px;padding:16px;overflow-wrap:anywhere}
#feedback{margin:.6em 0 1em;color:#325747}#feedback.wrong{color:#8a3b20}
#score{font-weight:700;color:#235c48}.actions{margin-top:12px}
#ghost{position:fixed;display:none;pointer-events:none;z-index:3;transform:translate(-50%,-110%);padding:5px 10px;background:#245c4f;color:white;border-radius:8px}
sub,sup{font-size:.72em;line-height:0}
@media(max-width:650px){.layout{grid-template-columns:1fr}main{padding:12px}.surface{padding:6px}.plot .target{font-size:.78rem}}
@media(max-height:520px){main{padding-block:8px}header{margin-bottom:8px}}
`;

const runtime = `
const data = JSON.parse(document.getElementById('match-config').textContent);
const byId = (id) => document.getElementById(id);
const say = (zh,en) => data.zh ? zh : en;
const esc = (value) => String(value).replace(/[&<>"]/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[char]));
const rich = (value) => esc(value)
  .replace(/[₀-₉]+/g, (run) => '<sub>' + [...run].map((char) => char.normalize('NFKC')).join('') + '</sub>')
  .replace(/[⁰-⁹]+/g, (run) => '<sup>' + [...run].map((char) => char.normalize('NFKC')).join('') + '</sup>');
let roundIndex = 0, selected = null, done = false, drag = null;
let locks = new Map(), history = [], errors = 0, total = 0;
const current = () => data.rounds[roundIndex];
const button = (label, cls) => {
  const el = document.createElement('button');
  el.type = 'button'; el.className = cls; el.innerHTML = rich(label); return el;
};
function feedback(text, wrong = false) {
  byId('feedback').innerHTML = rich(text);
  byId('feedback').classList.toggle('wrong',wrong);
  if (data.graph) byId('slice').setAttribute('opacity',wrong && roundIndex === 0 ? '1':'0');
}
function hint() {
  return say('拖动标签，或先选标签再点位置。','Drag a label, or select a label and then a target.');
}
function update() {
  const round = current();
  const complete = locks.size === round.labels.length;
  byId('round').textContent = say('第 ','Round ') + (roundIndex+1) + ' / ' + data.rounds.length;
  byId('progress').textContent = say('已匹配 ','Matched ') + locks.size + ' / ' + round.labels.length;
  byId('undo').disabled = !history.length || done;
  byId('next').hidden = !complete || done;
  byId('next').textContent = roundIndex+1 === data.rounds.length ? say('查看结果','See result') : say('下一轮','Next round');
  for (const node of byId('tray').children) {
    const i = Number(node.dataset.label);
    node.disabled = done || locks.has(i);
    node.setAttribute('aria-pressed',String(selected === i));
  }
  for (const node of byId('targets').children) {
    const j = Number(node.dataset.target);
    const match = [...locks].find(([,v]) => v === j);
    node.disabled = done || Boolean(match);
    node.classList.toggle('is-locked', Boolean(match));
    node.innerHTML = match ? (data.graph ? '✓ ' : rich(round.targets[j])+' · ✓ ') + rich(round.labels[match[0]]) : rich(round.targets[j]);
    node.setAttribute('aria-label', round.targets[j] + (match ? ' · '+round.labels[match[0]] : ''));
  }
}
function choose(i, keyboard) {
  if (done || locks.has(i)) return;
  selected = selected === i ? null : i;
  feedback(selected === null ? hint() : current().labels[i] + ' · ' + say('选择对应位置','Choose its target'));
  update();
  if (keyboard && selected !== null) byId('targets').querySelector('button:enabled')?.focus();
}
function place(i,j,keyboard) {
  if (i === null || done || locks.has(i) || [...locks.values()].includes(j)) return;
  const round = current();
  const ok = round.answers[i] === j;
  history.push({i,ok});
  if (ok) {
    locks.set(i,j); selected = null;
    feedback(say('放对了。','Correct. ') + round.reasons[i]);
  } else {
    errors++; selected = i;
    feedback(say('再试一次。','Try again. ') + (round.hint || round.reasons[i]),true);
  }
  update();
  if (keyboard && ok) (byId('tray').querySelector('button:enabled') || byId('next')).focus();
}
function hit(x,y) {
  const el = document.elementFromPoint(x,y);
  const direct = el?.closest('[data-target]');
  if (direct) return direct.disabled ? null : Number(direct.dataset.target);
  if (!data.graph || roundIndex !== 0 || !byId('plot').contains(el)) return null;
  const rect = byId('plot').getBoundingClientRect();
  const gx = ((x-rect.left)/rect.width*480-80)/120;
  if (gx <= 0.05 || gx >= 1.95) return null;
  const py = (y-rect.top)/rect.height*288;
  const distances = [Math.abs(py-(248-100*gx)),Math.abs(py-(248-50*gx*gx))];
  const j = distances[0] < distances[1] ? 0 : 1;
  return distances[j]*rect.height/288 <= 15 ? j : null;
}
function startRound() {
  const r = current();
  selected=null; locks=new Map(); history=[]; errors=0;
  byId('prompt').innerHTML=rich(r.prompt);
  byId('score').textContent=''; feedback(hint());
  byId('tray').replaceChildren(); byId('targets').replaceChildren();
  for (const i of r.labels.keys()) {
    const chip=button(r.labels[i],'chip');
    chip.dataset.label=String(i);
    chip.onclick=e=>choose(i,e.detail===0);
    chip.onpointerdown=e=>{
      if (!e.isPrimary || e.button !== 0) return;
      chip.setPointerCapture(e.pointerId);
      drag={i,id:e.pointerId,x:e.clientX,y:e.clientY,active:false};
    };
    chip.onpointermove=e=>{
      if (!drag || drag.id!==e.pointerId || drag.i!==i) return;
      if (!drag.active && Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<7) return;
      drag.active=true; selected=i; update();
      const ghost=byId('ghost');
      ghost.innerHTML=rich(r.labels[i]); ghost.style.display='block';
      ghost.style.left=e.clientX+'px'; ghost.style.top=e.clientY+'px';
      const j=hit(e.clientX,e.clientY);
      for (const t of byId('targets').children) t.classList.toggle('is-aimed',j===Number(t.dataset.target));
    };
    chip.onpointerup=e=>{
      if (!drag || drag.id!==e.pointerId) return;
      if (drag.active) {
        const j=hit(e.clientX,e.clientY);
        // The click following this drag belongs to the drop, not a second selection.
        chip.addEventListener('click',ignoreDragClick,{capture:true,once:true});
        setTimeout(()=>chip.removeEventListener('click',ignoreDragClick,true),0);
        if (j!==null) place(i,j,false);
      }
      endDrag();
    };
    chip.onpointercancel=endDrag;
    byId('tray').append(chip);
  }
  const indices = Array.from(r.targets.keys());
  // Rotate the descriptions so reading both columns from the top cannot solve the game.
  if (!data.graph) indices.push(indices.shift());
  for (const j of indices) {
    const target=button(r.targets[j],'target');
    target.dataset.target=String(j); target.id='match-target-'+j;
    target.onclick=e=>{
      if(selected===null) feedback(hint());
      else place(selected,j,e.detail===0);
    };
    if (data.graph) {
      const [x,y]=roundIndex===0 ? [[164,178],[260,135.5]][j] : [80+j*120,248];
      target.style.left=x/480*100+'%'; target.style.top=y/288*100+'%';
    }
    byId('targets').append(target);
  }
  update();
}
function ignoreDragClick(e) { e.stopImmediatePropagation(); }
function endDrag() {
  drag=null; byId('ghost').style.display='none';
  for(const t of byId('targets').children) t.classList.remove('is-aimed');
}
byId('undo').onclick=()=>{
  const last=history.pop();
  if(!last || done) return;
  if(last.ok) locks.delete(last.i);
  selected=last.i; feedback(hint()); update();
};
byId('next').onclick=()=>{
  if (done || locks.size !== current().labels.length) return;
  total+=Math.max(0,100-errors*20);
  if(roundIndex+1 < data.rounds.length) { roundIndex++; startRound(); byId('tray').querySelector('button')?.focus(); return; }
  done=true; update();
  byId('score').textContent=say('得分 ','Score ')+total+' / '+100*data.rounds.length;
  feedback(data.conclusion || say('所有概念都已匹配，可继续课堂练习。','Every pair is matched. Continue with the lesson.'));
  if(data.graph) byId('region').setAttribute('opacity','1');
  byId('replay').focus();
};
byId('replay').onclick=()=>{
  done=false; total=0; roundIndex=0;
  if(data.graph) byId('region').setAttribute('opacity','0');
  startRound(); byId('tray').querySelector('button')?.focus();
};
if(data.graph) byId('plot').onclick=e=>{
  if(e.target.closest('button') || selected===null) return;
  const j=hit(e.clientX,e.clientY); if(j!==null) place(selected,j,false);
};
byId('title').innerHTML=rich(data.title);
startRound();
`;

export function matchPageHtml(board: MatchBoard) {
  const json = JSON.stringify(board).replace(/</g, '\\u003c');
  const word = (zh: string, en: string) => board.zh ? zh : en;
  const targets = '<div class="targets" id="targets"></div>';
  return `<!doctype html><html lang="${board.zh ? 'zh-CN' : 'en'}"><head><meta charset="utf-8">
<meta name="maic-match-layout" content="responsive"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>${style}</style></head><body><main>
<header><div class="meta"><strong>${word('课堂小游戏','Classroom game')}</strong><span id="round"></span></div><h1 id="title"></h1></header>
<div class="layout"><section><h2 id="prompt"></h2><p id="instruction">${word('先选标签，再点位置；也可直接拖放。','Select a label and its target, or drag it into place.')}</p><div class="tray" id="tray"></div>
<div class="surface">${board.graph ? '<div class="legend"><span>━ y = 2x</span><span>━ y = x²</span></div><div class="plot" id="plot">'+graph+targets+'</div>' : targets}</div></section>
<aside><strong id="progress"></strong><div aria-live="polite" aria-atomic="true"><p id="feedback"></p><p id="score"></p></div>
<div class="actions"><button id="undo">${word('撤销','Undo')}</button><button id="replay">${word('重玩','Replay')}</button><button class="primary" id="next" hidden></button></div></aside></div></main>
<div id="ghost" aria-hidden="true"></div><script type="application/json" id="match-config">${json}</script><script>${runtime}</script></body></html>`;
}
