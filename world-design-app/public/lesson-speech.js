// Text is always spoken as plain text, never as SSML. Keep the written
// formula intact on the board, but give the synthesizer a pronounceable form.
export function spokenText(value) {
  return String(value ?? '').normalize('NFC')
    .replace(/[\x00-\x1f#`*_]/g, ' ')
    .replace(/(?:电流\s*)?\bI\s*=\s*U\s*[÷/]\s*R\b/gi,'电流等于电压除以电阻')
    .replace(/(?:电流\s*)?\bI\s*=\s*(?=\d)/g,'电流等于')
    .replace(/(?:周期\s*)?\bT\s*≈\s*2π√\(\s*L\s*\/\s*9\.81\s*\)/g,'周期约等于二派乘以，摆长除以九点八一之后的平方根')
    .replace(/v₀/g,'初速度').replace(/μ/g,'缪').replace(/π/g,'派')
    .replace(/(\d)\s*m\/s²/gi,'$1 米每二次方秒').replace(/(\d)\s*m\/s/gi,'$1 米每秒')
    .replace(/(\d)\s*(?:Ω|Ω)/g,'$1 欧姆').replace(/(\d)\s*°/g,'$1 度')
    .replace(/(\d)\s*V\b/gi,'$1 伏').replace(/(\d)\s*A\b/gi,'$1 安培')
    .replace(/(\d)\s*m\b/g,'$1 米').replace(/(\d)\s*s\b/g,'$1 秒')
    .replace(/\[\s*(\d+)\s*[,，]\s*(\d+)\s*([\])])/g,(_,a,b,end)=>end===']' ? `从${a}到${b}的闭区间` : `从${a}到${b}的左闭右开区间`)
    .replace(/\bleft\b/gi,'左边界').replace(/\bright\b/gi,'右边界').replace(/\bmid\b/gi,'中点')
    .replace(/<=|≤/g,'小于等于').replace(/>=|≥/g,'大于等于').replace(/≠|!==?/g,'不等于').replace(/===?/g,'等于')
    .replace(/</g,'小于').replace(/>/g,'大于').replace(/=/g,'等于')
    .replace(/≈/g,'约等于').replace(/²/g,'的平方').replace(/([0-9a-z)])\s*[-−]\s*(?=[\da-z])/gi,'$1减')
    .replace(/[-−](?=\d)/g,'负').replace(/\+/g,'加').replace(/×/g,'乘以').replace(/[÷/]/g,'除以')
    .replace(/⌊([^⌋]+)⌋/g,'$1，向下取整').replace(/[·→]/g,'，')
    .replace(/(\d)\.(\d+)/g,(_,whole,decimal)=>whole+'点'+[...decimal].map(d=>'零一二三四五六七八九'[d]).join(''))
    .replace(/\s+/g,' ').trim();
}

export function sentences(value, limit = 60) {
  limit=Math.max(2,Math.trunc(limit) || 60);
  const result = [];
  let rest = String(value ?? '').replace(/\s+/g,' ').trim();
  while (rest) {
    const part = rest.slice(0,limit);
    let n = part.search(/[。！？?；;]|!(?!=)/) + 1;
    if (!n && rest.length > limit) {
      n = Math.max(part.lastIndexOf('，'),part.lastIndexOf('、'),part.lastIndexOf(' '))+1;
      if (n < limit*.42) n = limit;
    }
    if (!n) n = part.length;
    if (/[\ud800-\udbff]/.test(rest[n-1]) && rest[n]) n--;
    while (/[”’」』）]/.test(rest[n] || '')) n++;
    const phrase = rest.slice(0,n).trim();
    if (phrase && !/^[，。、；：]+$/.test(phrase)) result.push(phrase);
    rest = rest.slice(n).trim();
  }
  return result;
}

// Interpolate clause highlights within one clip. Only the end of the
// audio can take the student to another sentence.
export function caption(host,line) {
  host.replaceChildren();
  let offset=0;
  for (const phrase of line.match(/[^，。！？、；：,!?]+[，。！？、；：,!?]*|./gu) || []) {
    const span=document.createElement('span');
    span.textContent=phrase;
    span.dataset.begin=offset/line.length;
    offset+=phrase.length;
    host.append(span);
  }
  position(host,0);
}
export function position(host,progress) {
  let current;
  for (const span of host.children) {
    if (progress>=Number(span.dataset.begin)) current=span;
    span.classList.remove('now');
  }
  current?.classList.add('now');
  return current;
}

const clips = new Map();
function localClip(text,voice) {
  const key = voice + '\n' + text;
  if (clips.has(key)) return clips.get(key);
  if (clips.size >= 10) clips.delete(clips.keys().next().value);
  const request = fetch('/api/ai-course/speech',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,voice}),
    signal:AbortSignal.timeout(8500),
  }).then(async res=>{
    if (!res.ok || !res.headers.get('Content-Type')?.startsWith('audio/')) throw Error('speech unavailable');
    return await res.blob();
  }).catch(()=>{ clips.delete(key); return null; });
  clips.set(key,request);
  return request;
}

const defaults = { voice:'Yaoyao', rate:1, muted:false, auto:true };
export function preferences() {
  let p;
  try { p = JSON.parse(localStorage.getItem('river-voice.v1')); } catch {}
  return {
    voice: ['Yaoyao','Kangkang','Huihui'].includes(p?.voice) ? p.voice : defaults.voice,
    rate: [.8,1,1.25,1.5,2].includes(p?.rate) ? p.rate : defaults.rate,
    muted:p?.muted === true, auto:p?.auto !== false,
  };
}
export function storePreferences(p) {
  try { localStorage.setItem('river-voice.v1',JSON.stringify(p)); } catch {}
}

// One session owns exactly one audible source. A late fetch or an old onended
// callback must never advance the new lesson after navigation or an interruption.
export class Speaker {
  constructor(settings, change = ()=>{}, position = ()=>{}) {
    this.settings = settings;
    this.loadClip = settings.loadClip || localClip;
    this.change = change;
    this.position = position;
    this.audio = new Audio();
    this.audio.preload = 'auto';
  }
  preload(line) {
    const text = spokenText(line);
    if (text && !this.settings.muted && !this.browserOnly) this.loadClip(text,this.settings.voice);
  }
  play(line) {
    this.stop();
    const text = spokenText(line);
    if (!text) return Promise.resolve('ended');
    return new Promise(resolve=>{
      const s = this.session = {resolve, text, paused:false, start:0, elapsed:0, kind:'loading'};
      this.change('loading');
      const ready = blob => {
        if (s !== this.session) return;
        if (blob) {
          s.url = URL.createObjectURL(blob);
          this.audio.src = s.url;
          this.audio.playbackRate = this.settings.rate;
          this.audio.onended = ()=>this.end(s,'ended');
          this.audio.onerror = ()=>{ if (s === this.session) this.fallback(s); };
          this.audio.ontimeupdate = ()=>{
            if (s === this.session && this.audio.duration > 0) this.position(this.audio.currentTime / this.audio.duration);
          };
          s.kind = 'audio';
          if (!s.paused) this.startAudio(s);
        } else this.fallback(s);
      };
      if (this.settings.muted || this.browserOnly) ready(null);
      else this.loadClip(text,this.settings.voice).then(ready);
    });
  }
  startAudio(s) {
    this.audio.play().then(()=>{
      if (this.session===s && !s.paused) this.change('audio');
    }).catch(error=>{
      if (s !== this.session || s.paused || error.name==='AbortError') return;
      if (error.name==='NotAllowedError') this.end(s,'blocked');
      else this.fallback(s);
    });
  }
  fallback(s) {
    if (this.session !== s || ['browser','silent','captions'].includes(s.kind)) return;
    if (!this.settings.muted) this.browserOnly = true;
    const voice = window.speechSynthesis?.getVoices().find(v=>v.localService && /^zh[-_](CN|Hans)/i.test(v.lang));
    if (!this.settings.muted && voice && window.SpeechSynthesisUtterance) {
      const u = s.utterance = new SpeechSynthesisUtterance(s.text);
      u.lang = voice.lang;
      u.voice = voice;
      u.rate = this.settings.rate;
      u.onend = ()=>this.end(s,'ended');
      u.onboundary = e=>{ if (this.session === s) this.position(e.charIndex/s.text.length); };
      u.onerror = ()=>{ if (this.session === s) this.captions(s); };
      s.kind='browser';
      if (!s.paused) this.startBrowser(s);
    } else this.captions(s);
  }
  startBrowser(s) {
    s.started = true;
    this.change('browser');
    window.speechSynthesis.speak(s.utterance);
    s.watch = setTimeout(()=>{
      if (s !== this.session || s.paused) return;
      s.utterance.onend = s.utterance.onerror = null;
      window.speechSynthesis.cancel();
      this.captions(s);
    }, 6500 + s.text.length*600/this.settings.rate);
  }
  captions(s) {
    s.kind = this.settings.muted ? 'silent' : 'captions';
    if (s.paused) return;
    this.change(s.kind);
    s.start = performance.now();
    const duration = Math.max(1800, s.text.length*225) / this.settings.rate;
    s.timer = setInterval(()=>{
      const progress = (s.elapsed + performance.now()-s.start) / duration;
      this.position(Math.min(1,progress));
      if (progress >= 1) this.end(s,'ended');
    },80);
  }
  pause() {
    const s=this.session;
    if (!s || s.paused) return;
    s.paused=true;
    if (s.kind==='audio') this.audio.pause();
    if (s.kind==='browser') window.speechSynthesis.pause();
    if (s.timer) { clearInterval(s.timer); s.elapsed += performance.now()-s.start; }
  }
  resume() {
    const s=this.session;
    if (!s || !s.paused) return;
    s.paused=false;
    if (s.kind==='audio') this.startAudio(s);
    else if (s.kind==='browser') {
      if (!s.started) this.startBrowser(s);
      else { window.speechSynthesis.resume(); this.change('browser'); }
    } else if (s.kind==='loading') this.change('loading');
    else this.captions(s);
  }
  end(s, reason) {
    if (this.session !== s) return;
    this.session=null;
    clearInterval(s.timer);
    clearTimeout(s.watch);
    if (s.utterance) {
      s.utterance.onend = s.utterance.onerror = null;
      window.speechSynthesis.cancel();
    }
    if (s.url) {
      this.audio.onended = this.audio.onerror = this.audio.ontimeupdate = null;
      this.audio.pause();
      this.audio.removeAttribute('src');
      this.audio.load();
      URL.revokeObjectURL(s.url);
    }
    s.resolve(reason);
  }
  stop() {
    if (this.session) this.end(this.session,'cancelled');
  }
}
