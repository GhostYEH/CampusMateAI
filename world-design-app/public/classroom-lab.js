// Standalone model previews for generated material. No player, progress or UI state.
import { measurement, ranges, searchSteps } from './classroom-models.js';
import { circuit } from './ohm-circuit.js';

const canvas = (body, label='') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300" role="img">
<g stroke="#247563" stroke-width="3" fill="#e3ad54" stroke-linecap="round">${body}</g>
<text x="320" y="283" fill="#245352" font-size="21" text-anchor="middle" class="reading-spot">${label}</text></svg>`;
const dot = (x,y,r=9) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const line = (x,y,X,Y) => `<path d="M${x} ${y}L${X} ${Y}"/>`;

export function drawLab(model,value,time=0,step=0) {
  const [min,max] = ranges[model];
  const v = Math.min(max,Math.max(min,Number(value)));
  const label = measurement(model,v);
  if (model==='ohm-current') return circuit(v,{compact:true,phase:Math.min(time,1)});
  if (model==='binary') {
    const turns=searchSteps(v);
    const {lo,hi,mid}=turns[step] || turns.at(-1);
    return canvas(Array.from({length:15},(_,i)=>{
      const n=i+1;
      return `<g transform="translate(${40+n*35} 143)" opacity="${n<lo || n>hi ? 0.28 : 1}">${dot(0,0,n===mid?16:9)}<text stroke="none" fill="#254955" y="44" text-anchor="middle">${n}</text></g>`;
    }).join(''),`mid = ${mid} · ${label}`);
  }
  if (model==='pendulum-period') {
    const angle=.14*Math.cos(time*Math.sqrt(9.81/v)), length=196*v;
    const x=320+length*Math.sin(angle), y=26+length*Math.cos(angle);
    return canvas(line(244,26,396,26)+line(320,26,x,y)+dot(x,y,13),label);
  }
  if (model==='sliding-friction') {
    const decel=9.81*v, t=Math.min(time,3/decel);
    const x=58+155*(3*t-decel*t*t/2);
    return canvas(line(22,201,618,201)+`<rect x="${x-23}" y="155" width="46" height="46" rx="4"/>`,label);
  }
  if (model==='mean') return canvas([2,3,4,5,v].map((n,i)=>
    `<rect x="${84+99*i}" y="${239-n*13}" width="61" height="${n*13}"/>`).join('')+
    line(34,239-13*(14+v)/5,606,239-13*(14+v)/5),label);
  if (model==='rank') return canvas(line(155,226,265,106)+line(155,226,265,226-60*v)+
    `<path d="M155 226l110 -120l110 ${-60*v}l-110 120Z" fill-opacity=".25"/>`,label);
  const y=x=>146-14*(model==='slope'?v*x+1:v*x*x);
  const points=Array.from({length:81},(_,i)=>[120+i*5,y(i/20-2)]);
  return canvas(line(65,146,575,146)+line(320,18,320,231)+
    `<polyline points="${points.join(' ')}" fill="none"/>`+dot(520,y(2)),label);
}
