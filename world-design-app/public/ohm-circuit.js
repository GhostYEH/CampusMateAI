// Sole input is the resistance of the platform's fixed 6 V ideal circuit.
// Current markers run from the positive terminal to the negative terminal.
import {measurement} from './classroom-models.js';

export const currentAt=r=>parseFloat(measurement('ohm-current',r));
const gradient=(id,stops,vertical=false)=>`<linearGradient id="${id}" x2="${vertical?0:1}" y2="${vertical?1:0}">${stops.map(([n,c])=>`<stop offset="${n}%" stop-color="${c}"/>`).join('')}</linearGradient>`;
const inks=['#87ffe5','#ffcd80','#eff9ff'];
function label(x,y,value,size=16,fill=inks[2],weight=600,anchor='middle') {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" text-anchor="${anchor}" fill="${fill}">${value}</text>`;
}
const pin=(x,y)=>`<g transform="translate(${x} ${y})"><circle r="8.5" fill="#182c35" stroke="#677e83" stroke-width="2"/><circle r="6" fill="#a8b6b5"/><path d="M-3 3L3 -3" stroke="#33454f" stroke-width="2.3"/></g>`;
const dialTicks=Array.from({length:41},(_,j)=>{
  const a=j*6-120,bold=j%10===0;
  return `<g transform="rotate(${a})"><path d="M0 -104V-${bold?87:j%5===0?90:96}" stroke="${bold?'#c1e6e5':'#61969e'}" stroke-width="${bold?3:1.7}"/>
    ${bold?`<g transform="translate(0 -72) rotate(${-a})">${label(0,6,j/20,17,'#e7f7f7')}</g>`:''}</g>`;
}).join('');

export function circuit(r,{power=true,phase=1,compact=false}={}) {
  const v=Number(r);
  if (!Number.isFinite(v) || v<3 || v>24) return '';
  const amps=currentAt(v);
  const pos=power?Math.min(1,Math.max(0,phase)):0;
  const angle=-120+amps*120*pos;
  const id=compact?'mini-':'bench-';
  const paint=k=>`url(#${id}${k})`;
  const wire='M105 122V86Q105 62 129 62H614Q638 62 638 86V110 M638 302V322Q638 341 618 341H126Q105 341 105 320V266';
  const flow=power?'#79ffe6':'#637f88';
  const readout=power?(amps*pos).toFixed(2):'— —';
  return `<svg class="ohm-circuit" viewBox="0 0 800 382" role="img" aria-label="6 伏理想电路，电阻 ${v} 欧姆，${power?'电流 '+amps+' 安培':'待验证'}" style="font-family:Segoe UI,Microsoft Yahei,sans-serif">
  <defs>
    ${gradient(id+'silver',[[0,'#384b53'],[15,'#c5d6d9'],[32,'#fdfdf3'],[61,'#91a5ae'],[88,'#26393e'],[100,'#95b2b4']])}
    ${gradient(id+'green',[[0,'#135255'],[12,'#257e7b'],[33,'#79d5ad'],[56,'#3bb295'],[79,'#007c72'],[94,'#074048'],[100,'#1a827a']])}
    ${gradient(id+'brass',[[0,'#a75c23'],[11,'#edaa54'],[32,'#fff1ab'],[56,'#d4873e'],[75,'#8c461b'],[94,'#f3b060'],[100,'#975426']],true)}
    ${gradient(id+'rim',[[0,'#c4d2d6'],[27,'#526b71'],[48,'#40525a'],[77,'#23353d'],[100,'#8ba7ad']],true)}
    <radialGradient id="${id}glass" cx=".46" cy=".35" r=".64"><stop stop-color="#213d4d"/><stop offset=".85" stop-color="#0d212f"/><stop offset="1" stop-color="#07161e"/></radialGradient>
    <filter id="${id}halo" x="-35%" y="-65%" width="170%" height="230%"><feGaussianBlur stdDeviation="5"/></filter>
    <pattern id="${id}grid" width="24" height="24" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="#82aeb9" opacity=".19"/></pattern>
    <style>.${id}pulse{animation:${id}run ${(.46/amps).toFixed(3)}s linear infinite} @keyframes ${id}run {to{stroke-dashoffset:-36}} @media(prefers-reduced-motion:reduce){.${id}pulse{animation:none}}</style>
  </defs>
  <rect width="800" height="382" fill="${paint('grid')}"/>
  <g fill="none" stroke-linecap="round">
    <path d="${wire}" stroke="#081725" stroke-width="14"/>
    <path d="${wire}" stroke="${flow}" opacity=".4" stroke-width="13" filter="${paint('halo')}"/>
    <path d="${wire}" stroke="${flow}" opacity=".75" stroke-width="5"/>
    ${power?`<path d="${wire}" stroke="#d9fff8" stroke-width="5" stroke-dasharray="4 32" stroke-dashoffset="${-phase*60*amps}" class="${id}pulse"/>`:''}
  </g>
  ${power?`<path d="M193 53L208 62L193 71M484 53L499 62L484 71M218 350L203 341L218 332M514 350L499 341L514 332" fill="none" stroke="#9cf8e8" stroke-width="4" stroke-linejoin="round"/>`:''}
  <g class="component source">
    <rect x="90" y="106" width="30" height="30" rx="6" fill="${paint('silver')}"/>
    <rect x="70" y="118" width="70" height="163" rx="14" fill="${paint('silver')}" stroke="#102833" stroke-width="2"/>
    <rect x="70" y="130" width="70" height="138" rx="5" fill="${paint('green')}"/>
    <rect x="70" y="184" width="70" height="66" fill="#0e3539" opacity=".86"/>
    <path d="M105 147v23m-11-12h22 M94 261h22" stroke="#e6ffde" stroke-width="4" stroke-linecap="round"/>
    ${label(105,223,'6 V',24,'#f6ffed',700)}
    ${label(121,305,'恒压电源',16,'#b7d3d9',600,'start')}
  </g>
  <g class="component resistor">
    <rect x="248" y="41" width="194" height="42" rx="10" fill="${paint('brass')}"/>
    ${Array.from({length:20},(_,j)=>`<rect x="${265+j*8}" y="40" width="6.8" height="44" rx="3" fill="${paint('brass')}" stroke="#8b4417" stroke-width=".9"/>`).join('')}
    <rect x="238" y="35" width="28" height="54" rx="6" fill="${paint('silver')}"/>
    <rect x="424" y="35" width="28" height="54" rx="6" fill="${paint('silver')}"/>
    <path d="M262 22H428" stroke="#739099" stroke-width="5" stroke-linecap="round"/>
    <g transform="translate(${267+(v-3)*156/21} 22)">
      <rect x="-12" y="-9" rx="4" width="24" height="18" fill="#ffd58a"/><path fill="#fede8b" d="M-6 9H6L0 17Z"/>
    </g>
    ${label(345,116,'R = '+v+' Ω',22,inks[1])}
  </g>
  <g class="component formula" transform="translate(342 212)">
    <rect x="-139" y="-58" width="278" height="116" rx="19" fill="#081e2a" stroke="#365664"/>
    ${label(-107,-26,'欧姆定律',15,'#9bbbbf',500,'start')}
    ${label(-107,24,'I',42,inks[0],600,'start')+label(-57,22,'=',34,'#8daab3')+label(0,22,'U',40,'#ebf6f7')+label(53,22,'/',34,'#8daab3')+label(99,22,'R',40,inks[1])}
  </g>
  <g transform="translate(638 202)" class="component meter">
    <circle cy="6" r="137" fill="#06111d" opacity=".7"/>
    <circle r="136" fill="${paint('rim')}" stroke="#101e27" stroke-width="3"/>
    <circle r="126" fill="#10212c" stroke="#253e48" stroke-width="5"/>
    <circle r="118" fill="${paint('glass')}" stroke="#78969a"/>
    <path d="M-94.4 54.5A109 109 0 1 1 94.4 54.5" stroke="#5fd5c2" stroke-width="2" fill="none" opacity=".55"/>
    ${dialTicks}
    <g class="needle" style="transform:rotate(${angle}deg)">
      <path d="M-4 18L-1 -101L2 -101L4 18Z" fill="#ffb968"/>
      <circle r="10" fill="#ffdf98" stroke="#a56734" stroke-width="3"/>
      ${compact?'<circle cy="-95" r="14" class="reading-spot" stroke="#ffe188" fill="none" stroke-dasharray="5 3"/>':''}
    </g>
    <rect x="-66" y="55" width="132" height="39" rx="8" fill="#061823" stroke="#3e5b65"/>
    ${label(0,84,readout+' A',28,inks[0],700)}
    ${pin(0,-127)+pin(0,127)+pin(-127,0)+pin(127,0)}
  </g>
  ${label(346,373,power?'常规电流方向　←':'选择阻值后验证',15,'#a0bfc7',500)}
  </svg>`;
}
