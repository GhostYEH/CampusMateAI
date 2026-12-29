// Browser-only adapters. Godot owns NPC identity, dialogue and quest progress.
import {Speaker,preferences} from './lesson-speech.js';
import {localVisit, travelUrl} from './world-visits.js';

// The Web shell hides its cover only after Godot has drawn the island.
// Dissolve that same cover over the first frame, never over a blank canvas.
const cover = document.getElementById('status');
const params = new URLSearchParams(location.search);
if (cover && params.get('meet') === '1') {
  // The exported shell adds .garden after verifying the selected bundle.
  // Keep its normal loading screen if an older world has no lesson notes.
  import('./course-notebook.js').then(({ showTravelNotes }) => {
    const ready = new MutationObserver(attach);
    function attach() {
      if (!cover.hidden && !window.learningWorldBundle) return;
      ready.disconnect();
      const studio = window.learningWorldBundle?.worldSpec?.extensions?.teaching?.studio;
      showTravelNotes(cover, studio, params.get('motion') === 'off');
    }
    ready.observe(cover, { attributes: true, attributeFilter: ['class', 'hidden'] });
    attach();
  }).catch(() => { /* The exported player still has its own loading screen. */ });
}
if (window.parent !== window && cover) {
  const still = params.get('motion') === 'off';
  if (still) cover.getAnimations({subtree:true}).forEach(animation => animation.cancel());
  if (!still && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const arrival = new MutationObserver(() => {
      if (!cover.hidden) return;
      arrival.disconnect();
      cover.style.display = 'grid';
      cover.style.pointerEvents = 'none';
      const fade = cover.animate([{opacity:1}, {opacity:0}], {duration:650, easing:'ease-in-out'});
      fade.finished.finally(() => cover.style.removeProperty('display'));
    });
    arrival.observe(cover, {attributes:true, attributeFilter:['hidden']});
  }
}
const prefs={...preferences(),muted:false};
const speaker=new Speaker(prefs);
let active=0;
const voice=window.riverVoice={
  state:'idle',
  async say(text) {
    const token=++active;
    voice.state='speaking';
    const result=await speaker.play(text);
    if(token===active) voice.state=result;
  },
  pause() {
    if(voice.state==='speaking'){speaker.pause();voice.state='paused';}
  },
  resume() {
    if(voice.state==='paused'){speaker.resume();voice.state='speaking';}
  },
  stop() {active++;speaker.stop();voice.state='idle';},
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)voice.pause();});

// Only the editable line is native HTML, so Chinese IME, paste and mobile
// keyboards work in the canvas. Its position and lifetime belong to Godot.
let field, pending = '';
window.riverInput = {
  open(hint, limit) {
    this.close();
    field = document.createElement('input');
    field.type = 'text';
    field.maxLength = limit;
    field.autocomplete = 'off';
    field.placeholder = hint;
    field.setAttribute('aria-label',hint);
    field.style.cssText = 'position:fixed;z-index:10;box-sizing:border-box;padding:0 12px;'+
      'background:#fffff9;color:#173b40;border:2px solid #307e72;border-radius:9px;'+
      'outline-color:#237466;font:18px system-ui;user-select:text';
    field.addEventListener('keydown',event=>{
      event.stopPropagation();
      if (event.isComposing || event.keyCode===229 || event.repeat) return;
      if (event.key==='Enter' || event.key==='Escape') {
        pending=event.key;
        event.preventDefault();
      }
    });
    field.addEventListener('keyup',event=>event.stopPropagation());
    document.body.append(field);
    field.focus({preventScroll:true});
    return true;
  },
  layout(x,y,w,h) {
    if(!field) return;
    const view=document.getElementById('canvas').getBoundingClientRect();
    Object.assign(field.style,{left:(view.left+x*view.width)+'px',top:(view.top+y*view.height)+'px',
      width:(w*view.width)+'px',height:(h*view.height)+'px',fontSize:Math.max(16,Math.min(22,h*view.height*.52))+'px'});
  },
  set(value) { if(field){field.value=value;field.focus({preventScroll:true});} },
  read() { return field?.value || ''; },
  take() { const key=pending;pending='';return key; },
  close() {
    pending='';
    if (!field) return;
    field.remove();
    field=null;
    document.getElementById('canvas')?.focus({preventScroll:true});
  },
};
window.addEventListener('pagehide',()=>voice.stop());

const pendingKey = 'hewang-job-' + new URL(location.href).searchParams.get('world');
let travelling = false;
window.riverTravel = {
  visit(entry) {
    try { return localVisit(entry,localStorage); } catch { return ''; }
  },
  pending(id) {
    try {
      if (id === undefined) return sessionStorage.getItem(pendingKey) || '';
      if (id) sessionStorage.setItem(pendingKey,id);
      else sessionStorage.removeItem(pendingKey);
    } catch { /* Browsers may disable storage. The active job still runs. */ }
    return '';
  },
  async go(id, meet) {
    const dest = travelUrl(id,meet);
    if (!dest || travelling) return;
    travelling = true;
    // SaveClient writes its local snapshot synchronously. Give its server
    // mirror time to catch up without trapping a visitor on a slow network.
    await Promise.race([Promise.resolve(window.learningWorldSaveQueue).catch(()=>{}),
      new Promise(resolve=>setTimeout(resolve,1600))]);
    window.location.assign(dest);
  },
};
window.addEventListener('pageshow',()=>{travelling=false;});
