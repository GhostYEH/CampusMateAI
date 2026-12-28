// Shared by the course planner and the classroom. Generated texts supply content,
// never executable rules. Old lesson bundles are adapted at read time.
import { measurement, ranges, searchSteps, targetResistance } from './classroom-models.js';
import { pathById } from './lesson-paths.js';
import { instrumentRounds, decisionRounds } from './lesson-missions.js';

const activities = {
  control:['对照组筛选','给出一组基准读数和三条备选记录。','先选出只改变一个量的记录，再根据它判断变化方向。','选择可比较的条件，用电压和电阻的比值核验结果。'],
  reading:['仪表校对','展示理想读数和模拟抄表记录。','先检查单位和数量级，再计算绝对误差。','区分理想值和带有误差的记录，注明单位。'],
  decision:['方案答辩','比较两种安排，在第二轮更新条件。','写下备选做法，根据新条件解释你的决定。','前后两轮都有可复查的依据和取舍。'],
  tune:['逆向实验','给出目标读数和固定条件。','调整一个参数，试运行并命中两组不同的读数。','能根据实测结果反推参数。'],
  compare:['对照实验','给出两次观察，提醒关注条件差别。','从材料中选出两组观察，记录改变的条件与结果。','能说明这两组能否直接比较。'],
  fraction:['拼出同一单位','展示两段不同等分的长度。','选共同的等分数，涂出两段等值的长度再相加。','两段长度保持不变，能用相同的单位求和。'],
  pairs:['推理连线','打乱推理依据和对应结论。','从左右两栏各选一项，把依据和对应结论连起来。','能根据材料找回每一步的依据。'],
  loop:['循环排错台','用列表模拟循环访问，保留第一次偏差。','找到出错的下标，修改循环边界，再用短列表复查。','修复通过原输入、单元素和空列表测试。'],
  binary:['折半搜寻','标出每轮仍然可能的区间。','点击当前区间向下取整的中点，逐步缩小查找范围。','每轮排除无效区间，直到命中目标。'],
  repair:['追踪断点','打乱演示中的两个输出。','沿执行过程找出第一个错位的结果，并恢复正确输出。','能定位偏差并复查完整记录。'],
  evidence:['证据标注室','展示材料及候选判断。','标出原文依据，再选出与本组材料相符的判断。','留下引文和有依据的判断。'],
  directions:['问路接力','扮演路人，听取提问并给出路线。','礼貌开口，复述听到的方向，有疑问就澄清。','能听出转弯方向和地点，核实后再道谢。'],
  dialogue:['双人对话','逐轮展示角色和表达要求。','轮流扮演双方，完成开场、回应和确认。','三句对话前后对应，并核对新信息。'],
  poster:['海报工作台','给出受众和信息要求，展示前后两版。','排一版海报，调整文字或视觉层级，再写下取舍。','保存初稿和改稿，解释对读者的影响。'],
  revision:['改稿工作台','给出创作情境，保留初稿供对照。','写一个片段，改一处并说明这样改的原因。','能对照两版指出修改的作用。'],
  budget:['项目调度室','给定项目工时，首轮后改变限制。','确定一个方案，分配工时，条件变化后重新安排。','在新限制下保留验证环节，解释取舍。'],
  process:['工序检修','调换两道工序，展示每步的操作和结果。','移动错位步骤，试运行后检查最早的偏差。','恢复示范流程，并找回关键检查点。'],
  link:['补上关键一步','隐去推演中间的一步，按需揭示结果。','从起始条件推测接下来的变化。需要时揭开结果再推理。','能用条件、变化、结果讲清过程。'],
  checklist:['操作检查单','从现有材料中选出需要检查的操作。','选出一处操作，为它补上检查标准和出错时的调整办法。','检查标准可观察，调整办法与偏差对应。'],
  testcase:['边界测试单','提供本课的输入或规则，保留测试预期。','为一个容易出错的条件设计测试，写出预期和复查方法。','测试有明确输入、预期和对照。'],
  cite:['原文批注','提供一段原文供摘录。','点选原文，再写出它支持的判断和判断的局限。','结论能回到原文核对。'],
  hypothesis:['预测记录','给出材料，提醒区分预期和实测。','明确一个变量，写出预测和验证办法。','区分预期与实测，指出固定条件。'],
  justify:['推理接龙','给出本课的条件。','写出一个推断，再用反例或验算复查。','保留推理和复查过程。'],
  explain:['一分钟讲解','以本课材料作为讲解对象。','用自己的话讲解一个要点，再给出例子或边界情况。','留下可以对照原文自查的解释。'],
};

const usable = v => typeof v==='string' && v.trim();
const unique = (rows,keys) => {
  const seen=keys.map(()=>new Set());
  return rows.filter(r=>{
    if(!keys.every((k,i)=>usable(r?.[k]) && !seen[i].has(r[k].trim()))) return false;
    keys.forEach((k,i)=>seen[i].add(r[k].trim()));
    return true;
  });
};
function materials(s) {
  const rows=unique(s.lab?.trials || [],['value','result']);
  if(rows.length>=2) return rows.slice(0,4);
  return unique((s.facts || []).map(f=>({value:f.detail,result:f.title,reason:f.detail})),['value','result']).slice(0,4);
}
function transitions(s) {
  return unique(s.frames || [],['before','change','after']);
}
function select(s,kind,work) {
  const subject=[s.plan?.topic,s.title,s.goal,work?.prompt].join(' ');
  const frames=unique(s.frames || [],['label','detail']);
  const paired=materials(s).length>=2;
  const path=pathById(s.plan?.path?.id);
  if(path && path.kind===kind) {
    if(s.lab?.model==='ohm-current' && path.id==='experiment-conditions') return 'control';
    if(s.lab?.model==='ohm-current' && path.id==='experiment-measurement') return 'reading';
    if(path.id==='project-pilot' || path.id==='project-tradeoff') return 'decision';
    if(path.id==='creation-poster') return 'poster';
    if(kind==='creation') return 'revision';
    if(path.id==='debugging-testing') return 'testcase';
    if(path.id==='reasoning-proof' && /反例|证明|反证/.test(subject)) return 'justify';
    if(path.id==='procedure-repair') return 'checklist';
    if(path.id==='explanation-contrast' && paired) return 'pairs';
    if(path.id==='evidence-critique') return 'cite';
    if(kind==='conversation' && path.id!=='conversation-directions') return 'dialogue';
  }
  switch(kind) {
    case 'experiment':
      if(s.lab?.kind==='simulation' && s.lab.model!=='binary' && Object.hasOwn(ranges,s.lab.model)) return 'tune';
      if(paired) return 'compare';
      return 'hypothesis';
    case 'reasoning':
      if(/通分|异分母|分数(?:的)?加法/.test(subject) && /相加|加法|求和|加起来|\+|加上/.test(subject)) return 'fraction';
      if(paired) return 'pairs';
      return 'justify';
    case 'debugging':
      if(s.lab?.model==='binary') return 'binary';
      if(/range\s*\(/i.test(subject+' '+s.example) && /循环|下标|越界|列表/.test(subject)) return 'loop';
      if(transitions(s).length>=2) return 'repair';
      return 'testcase';
    case 'evidence': return paired?'evidence':'cite';
    case 'conversation': return /问路|指路|方向确认/.test(subject) && /英语|英文|excuse me|go straight|turn (left|right)/i.test([subject,s.example,...(s.facts || []).map(f=>f.detail)].join(' ')) ? 'directions':'dialogue';
    case 'creation': return /海报|宣传画|招贴|poster\b/i.test(subject)?'poster':'revision';
    case 'project': return 'budget';
    case 'procedure':
      if(frames.length>=2 && frames.every(f=>usable(f.after)) && new Set(frames.map(f=>f.after)).size===frames.length) return 'process';
      return 'checklist';
    case 'explanation':
      if(transitions(s).length>=2) return 'link';
      break;
  }
  return 'explain';
}
// Legacy studios do not have a plan. Offer a practice mode without changing
// which steps an existing class or map requires for completion.
export function activityKind(s) {
  if(s.plan?.kind) return s.plan.kind;
  const goal=[s.title,s.goal].join(' ');
  if(s.lab?.model==='binary') return 'debugging';
  if(s.lab?.kind==='simulation') return 'experiment';
  if(/推断|史料|阅读|细节|论据|证据|赏析/.test(goal)) return 'evidence';
  if(/问路|对话|口语|点餐/.test(goal)) return 'conversation';
  if(/循环|调试|排错/.test(goal)) return 'debugging';
  if(/改稿|改写|海报|写作/.test(goal)) return 'creation';
  if(/工序|操作步骤|折纸/.test(goal)) return 'procedure';
  if(/方案|项目/.test(goal)) return 'project';
  if(/推导|分数|证明|验算|解法|辨析|区分/.test(goal)) return 'reasoning';
  return 'explanation';
}
export function activityFor(s, kind=activityKind(s), work=s.plan?.work) {
  const type=select(s,kind,work);
  const [title,teacher,action,checkpoint]=activities[type];
  if(type==='decision') {
    const path=pathById(s.plan.path.id);
    return {type,title:path.name,teacher:'给出初始任务和第二轮的新条件。',action:path.action,checkpoint:path.check};
  }
  return {type,title,teacher,action,checkpoint};
}

const indexes=n=>Array.from({length:n},(_,i)=>i);
function shuffle(items) {
  const a=[...items];
  for(let i=a.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [a[i],a[j]]=[a[j],a[i]];
  }
  return a;
}
function swapTwo(items) {
  const a=shuffle(indexes(items.length)).slice(0,2);
  const copy=[...items];
  [copy[a[0]],copy[a[1]]]=[copy[a[1]],copy[a[0]]];
  return copy;
}

function tuneValues(lab) {
  const [lo,hi,step]=ranges[lab.model];
  const mid=Number((lo+Math.round((hi-lo)/step/2)*step).toFixed(3));
  return [...new Set([...(lab.values || []),lo,mid,hi,...(lab.model==='rank'?[2]:[])])]
    .filter(n=>Number.isFinite(n) && n>=lo && n<=hi).sort((a,b)=>a-b);
}
export function divisionChoices(a,b) {
  let n=a;
  while(n%b) n+=a;
  return [...new Set([a,b,a+b,n,Math.max(n-1,2)])].sort((x,y)=>x-y);
}

function directions() {
  const [corner,other]=shuffle(['bank','library','park']);
  const [turn,opposite]=shuffle(['left','right']);
  return [
    {prompt:'你要去车站。路人正要离开，先向对方求助。',answer:'Excuse me, could you tell me the way to the station?',
      wrong:['Tell me the way. Now.','I know the way, thanks.'],hint:'先引起注意，再使用礼貌的请求句。'},
    {prompt:`Go straight and turn ${turn} at the ${corner}.`,answer:`So I go straight and turn ${turn} at the ${corner}, right?`,
      wrong:[`So I turn ${opposite} at the ${corner}, right?`,`I turn ${turn} at the ${other}, right?`],hint:'再听一遍。核对直走、转向和地标，三处都要一致。'},
    {prompt:'Yes. The station is next to the … [后半句没听清]',answer:'Sorry, could you say that again?',
      wrong:['Great, I know exactly where it is.','You are welcome.'],hint:'没听清地标时，先请求对方重复。'},
    {prompt:`It’s next to the ${other}.`,answer:`Next to the ${other}. Got it. Thank you!`,
      wrong:[`Inside the ${other}, right? Thanks.`,`Next to the ${corner}. Thank you!`],hint:'next to 指在旁边，留意对方最后提到的地点。'},
  ].map(t=>({...t,options:shuffle([t.answer,...t.wrong])}));
}

// Only the local round is mutable. Persist it across reloads, independently of
// the story progress, authored studio, and the student's final submission.
export function startActivity(s) {
  const {type}=activityFor(s);
  const path=pathById(s.plan?.path?.id);
  const g={mode:'subject',type,at:0,misses:0,records:[],text:'',why:'',marked:[],left:-1};
  let sequence;
  switch(type) {
    case 'control':
    case 'reading': sequence=instrumentRounds(type,shuffle); break;
    case 'decision': sequence=decisionRounds(path.id); break;
    case 'tune': {
      g.dials=tuneValues(s.lab);
      const values=shuffle([...new Set(g.dials.map(v=>measurement(s.lab.model,v)))]);
      sequence=values.slice(0,2);
      if(path?.id==='experiment-calibrate' && s.lab.model==='ohm-current') {
        const target=targetResistance(s.plan.topic);
        g.dials=[...new Set([3,4,6,8,10,12,16,24,target])].sort((a,b)=>a-b);
        sequence=[target,target===10?8:10].map(v=>measurement(s.lab.model,v));
      }
      g.dial=g.dials.findIndex(v=>measurement(s.lab.model,v)!==sequence[0]);
      break;
    }
    case 'fraction': sequence=shuffle([[2,3],[2,4],[3,4],[3,6]]).slice(0,2); g.fill=[0,0]; break;
    case 'loop': g.items=shuffle([3,5,7,8,9]).slice(0,2+Math.floor(Math.random()*2)); sequence=['locate','patch','test']; break;
    case 'binary': g.target=shuffle([3,5,6,9,10,13,15])[0]; sequence=searchSteps(g.target); break;
    case 'directions': sequence=directions(); break;
    case 'process':
    case 'repair':
      g.rows=type==='process' ? unique(s.frames || [],['label','detail']) : transitions(s);
      g.order=swapTwo(indexes(g.rows.length));
      sequence=type==='process'?['arrange','check']:['find','fix'];
      g.probe=shuffle(indexes(g.rows.length).filter(i=>g.rows[i].after))[0];
      g.choices=shuffle(indexes(g.rows.length));
      break;
    case 'link':
      g.rows=transitions(s);
      sequence=shuffle(indexes(g.rows.length)).slice(0,3);
      g.choices=shuffle(indexes(g.rows.length));
      break;
    case 'pairs':
    case 'compare':
    case 'evidence':
      g.rows=materials(s);
      g.choices=shuffle(indexes(g.rows.length));
      sequence=type==='compare'?['observe','report']:shuffle(indexes(g.rows.length)).slice(0,type==='pairs'?4:2);
      break;
    case 'budget': g.units=[0,0,0]; sequence=['plan','change']; break;
    case 'checklist':
    case 'testcase':
    case 'cite': {
      const facts=s.facts || [];
      g.source=(facts.find(f=>f.id===s.plan?.focusId) || facts[0])?.detail || s.example || s.goal;
      sequence=['mark','explain'];
      break;
    }
    case 'hypothesis': sequence=['只改变哪一个条件？其余条件如何固定？','写出你的预测，以及怎样验证这条预测。']; break;
    case 'justify': sequence=path?.id==='reasoning-proof'?['列出前提，给出一个有依据的推理步骤。','去掉一个前提，写出反例或解释推理为何仍成立。']:['根据材料，可以推断出什么？写下依据。','用反例或另一种方法复查刚才的推断。']; break;
    case 'poster': g.palette=0; g.emphasis=0; g.headline=''; sequence=['draft','revise']; break;
    case 'revision': sequence=['draft','revise']; break;
    case 'dialogue': sequence=({
      'conversation-interview':['采访者 · 提出一个开放问题。','受访者 · 讲出一次具体经历。','采访者 · 引用对方的一处细节，继续追问。'],
      'conversation-negotiate':['甲 · 说明需求和限制。','乙 · 提出另一种需求，说明顾虑。','甲 · 复述对方的顾虑，再提出折中方案。'],
    })[path?.id] || ['甲 · 结合任务开口，说明来意。','乙 · 针对上一句，给出具体的新信息。','甲 · 复述对方的要点，再确认一次。']; break;
    default: sequence=['用一句自己的话，解释这个知识点。','举一个具体例子，说明这条解释适用的条件。'];
  }
  return {...g,sequence};
}

export const excerpts=text=>text.match(/[^。！？；，,]+[。！？；，,]?/gu) || [text];
export const colors=['松绿与暖黄','群青与珊瑚','墨黑与米白'];
export const jobs=['调查','试行','验证'];
const copy=v=>String(v || '').trim();
const present=v=>copy(v).replace(/\s/g,'').length>=2;
const toggle=(a,i)=>a.includes(i)?a.filter(n=>n!==i):[...a,i];

export function playMove(s,g,verb,i) {
  if(!g || g.at>=g.sequence.length) return;
  const current=g.sequence[g.at];
  const pass=(msg,record)=>{
    if(record) g.records.push(record);
    g.at++;
    g.marked=[]; g.left=-1; g.revealed=false;
    return {msg,done:g.at===g.sequence.length};
  };
  const retry=(msg,wrong=true)=>{
    if(wrong) g.misses++;
    return {msg,wrong,done:false};
  };
  const edit=()=>({editing:true});
  const input=copy(g.text),why=copy(g.why);
  const check=verb==='check', choose=verb==='choose';
  if(!check && !Number.isInteger(i)) return;
  switch(g.type) {
    case 'control':
    case 'reading':
      if(!choose || current.options[i]==null) return;
      if(current.options[i]!==current.answer) return retry(current.hint);
      return pass(current.why,current.prompt+'　'+current.answer);
    case 'decision': {
      if(!check) return;
      if(!present(input) || !present(why) || input===why) return retry('两项应分别填写，写出具体区别。',false);
      const note=current[1]+'　'+input+'。'+current[2]+'　'+why;
      if(g.at && input===g.initial.text && why===g.initial.why) return retry('条件改变了，请说明你的判断。',false);
      if(!g.at) g.initial={text:input,why};
      g.text=g.why='';
      return pass(g.at?'两轮已保存，请按自查要求检查理由。':'第一轮已保留，看看新条件。',note);
    }
    case 'tune': {
      if(verb==='dial' && g.dials[i]!=null) { g.dial=i; g.reading=null; return edit(); }
      if(!check) return;
      const lab=s.lab, v=g.dials[g.dial], actual=measurement(lab.model,v);
      const line=lab.variable+' = '+v+(lab.inputUnit||'')+' → '+actual;
      if(actual!==current) {
        g.reading=actual;
        return retry(line+'。还没有达到目标。'+(lab.explanation || ({
          slope:'把 x = 2 代入，从目标值中减去截距 1，再除以 2。',
          quadratic:'x = 2 时，函数值是系数的四倍。',
          mean:'把目标平均数乘以 5，减去前四项的和 14。',
          rank:'第一列为 (1, 2)，比较两列什么时候重合。',
        })[lab.model] || '固定其他条件，换一个参数再试。'));
      }
      g.reading=null;
      return pass('命中目标。'+line,line);
    }
    case 'fraction': {
      const [a,b]=current, n=g.grid;
      if(verb==='grid' && divisionChoices(a,b).includes(i)) {
        if(i%a || i%b) return retry('一份必须刚好占整数格。试试能同时被 '+a+' 和 '+b+' 整除的等分数。');
        g.grid=i; g.fill=[0,0]; return edit();
      }
      if(['fillA','fillB'].includes(verb) && i>=1 && i<=n) { g.fill[verb==='fillA'?0:1]=i; return edit(); }
      if(!check || !n) return;
      const [x,y]=g.fill;
      if(x*a!==n || y*b!==n) {
        const d=x*a!==n ? a:b;
        return retry('对照 1/'+d+' 的长度。把涂出的那段重复 '+d+' 次，应该刚好铺满 '+n+' 格。');
      }
      const sum=`1/${a} + 1/${b} = ${x}/${n} + ${y}/${n} = ${x+y}/${n}`;
      g.fill=[0,0]; g.grid=0;
      return pass('两段使用了相同的单位。'+sum,sum);
    }
    case 'loop': {
      const n=g.items.length;
      if(!choose) return;
      if(!g.at) return i===n?pass('第一次越界在 i = '+n+'。','长度 '+n+'，首次越界 i = '+n):
        retry('i = '+i+' 时可以读出 '+g.items[i]+'。再看看下一个下标。');
      if(g.at===1) {
        const run=Array.from({length:n+i-1},(_,j)=>g.items[j] ?? '越界');
        if(i!==1) return retry('模拟输出 '+run.join('、')+(i===0?'。最后一项丢了。':'。仍会访问不存在的元素。'));
        return pass('输出 '+run.join('、')+'，原输入通过。','改为 range(len(b))');
      }
      return i===1?pass('空列表不进入循环，单元素列表只访问下标 0。','复查 [] 无输出，[7] 输出 7。'):
        retry('range 的停止值不包含在内。先列出 range(0) 与 range(1) 中的下标。');
    }
    case 'binary': {
      if(!choose) return;
      const {lo,hi,mid,answer}=current;
      if(i!==mid) return retry(`先求 (${lo} + ${hi}) ÷ 2，遇到小数向下取整。`);
      const verdict=['太大，保留左边。','命中目标！','太小，保留右边。'][answer];
      return pass(mid+verdict,`[${lo}, ${hi}] → ${mid}`);
    }
    case 'process':
    case 'repair': {
      const first=g.order.findIndex((v,j)=>j!==v);
      if(g.type==='repair') {
        if(!choose) return;
        if(!g.at) {
          if(i!==first) return retry(i<first?'这里的结果和原演示一致。':'再往前看，还有更早的偏差。');
          g.probe=first;
          return pass('找到第一个断点。对照这个输入，修复交换的两项。');
        }
        if(i!==g.probe) return retry('对照发生的变化。'+g.rows[g.probe].detail);
        g.order=indexes(g.rows.length);
        return pass('两个输出已归位。'+g.rows[i].detail,g.rows[i].change+' → '+g.rows[i].after);
      }
      if(!g.at) {
        if(verb==='up' && i>0 && i<g.order.length) {
          [g.order[i-1],g.order[i]]=[g.order[i],g.order[i-1]];
          return edit();
        }
        if(!check) return;
        if(first>=0) return retry('第 '+(first+1)+' 步需要复查。'+(g.rows[first].before || g.rows[first].detail));
        return pass('工序已经接通。再检查一个中间结果。',g.rows.map(f=>f.label).join(' → '));
      }
      if(!choose) return;
      const f=g.rows[g.probe];
      return i===g.probe ? pass(f.detail,f.label+' → '+f.after) : retry('这一步的操作是「'+f.change+'」。观察它直接造成的变化。');
    }
    case 'link': {
      if(verb==='reveal') { g.revealed=true; return edit(); }
      if(!choose) return;
      const f=g.rows[current];
      if(i!==current) { g.revealed=true; return retry('已揭开这一步的结果。看看哪个变化能把两端连接起来。'); }
      return pass(f.detail,f.before+' → '+f.change+' → '+f.after);
    }
    case 'pairs': {
      if(verb==='left' && g.rows[i] && !g.marked.includes(i)) {g.left=i; return edit();}
      if(!choose || g.left<0 || g.marked.includes(i)) return;
      if(i!==g.left) return retry('两端不匹配。'+(g.rows[g.left].reason || '检查依据中的关键条件。'));
      const marked=[...g.marked,i],r=g.rows[i];
      const result=pass(r.reason || '连线成功。',r.result);
      g.marked=marked;
      return result;
    }
    case 'checklist':
    case 'testcase':
    case 'cite': {
      const pieces=excerpts(g.source);
      if(!g.at && verb==='mark' && pieces[i]) {g.marked=toggle(g.marked,i);return edit();}
      if(!check) return;
      if(!g.at) {
        if(!g.marked.length) return retry('先点选要核对的内容。',false);
        return pass('摘录已记下。',pieces.filter((_,j)=>g.marked.includes(j)).join('…'));
      }
      if(!present(input) || !present(why)) return retry('两项都写好再保存。',false);
      return pass('记录已保存，请结合原文自查。',input+'　'+why);
    }
    case 'compare':
    case 'evidence': {
      if(verb==='mark') {
        const max=g.type==='compare'?g.rows.length:excerpts(g.rows[current].value).length;
        if(i<0 || i>=max) return;
        if(g.type==='compare' && g.marked.length===2 && !g.marked.includes(i)) return retry('已选两组。要替换，先点一个已选项。',false);
        g.marked=toggle(g.marked,i);
        return edit();
      }
      if(g.type==='compare') {
        if(!check) return;
        if(!g.at) {
          if(g.marked.length!==2) return retry('先选两组条件不同的记录。',false);
          g.compare=[...g.marked];
          return pass('揭开两组结果。检查除了目标变量，还有哪些条件发生变化。');
        }
        if(!present(input)) return retry('先说明条件差别和结果是否可比。',false);
        return pass('对照记录已保存。请根据本课条件自行核对。',g.compare.map(j=>g.rows[j].result).join(' / ')+'。'+input);
      }
      if(!choose) return;
      if(!g.marked.length) return retry('先点选一处原文依据。',false);
      const row=g.rows[current];
      if(i!==current) return retry('这条判断对应另一组材料。'+(row.reason || '留意材料中的限定条件。'));
      const quotes=excerpts(row.value).filter((_,j)=>g.marked.includes(j));
      return pass('判断与材料匹配。自行核对所选引文能否支持它。'+(row.reason===row.value?'':row.reason || ''),'「'+quotes.join('…')+'」 → '+row.result);
    }
    case 'directions':
      if(!choose) return;
      if(current.options[i]!==current.answer) { g.reply=current.options[i]; return retry(current.hint); }
      g.reply='';
      return pass('回应合适。',current.answer);
    case 'poster':
    case 'revision': {
      const poster=g.type==='poster';
      if(poster && verb==='palette' && colors[i]) { g.palette=i; return edit(); }
      if(poster && verb==='emphasis' && (i===0 || i===1)) { g.emphasis=i; return edit(); }
      if(!check) return;
      if(!present(input) || (poster && !present(g.headline))) return retry('先写好初稿内容。',false);
      const version=poster?[copy(g.headline),input,colors[g.palette],g.emphasis?'重点信息优先':'标题优先'].join(' · '):input;
      if(!g.at) {
        g.first={text:input,headline:g.headline,palette:g.palette,emphasis:g.emphasis};
        return pass('初稿已保留。现在改动一处，对照两版说明效果。',version);
      }
      if(version===g.records[0] || !present(why)) return retry('请实际修改一处，并说明对读者的影响。',false);
      return pass('两版已保存。请按受众和目标自行评估改动。',version+'。改动理由：'+why);
    }
    case 'budget': {
      const total=g.units.reduce((a,b)=>a+b,0),limit=g.at?5:6;
      if((verb==='plus' || verb==='minus') && jobs[i]) {
        if(verb==='plus' && total>=limit) return retry('工时已用完，先从其他环节调出时间。',false);
        g.units[i]=Math.max(0,g.units[i]+(verb==='plus'?1:-1));
        return edit();
      }
      if(!check) return;
      if(!present(input) || (g.at && !present(why))) return retry('写出方案'+(g.at?'和本次调整的取舍。':'。'),false);
      if(total!==limit || g.units.some(n=>!n) || (g.at && g.units[2]<2)) return retry('本轮共分配 '+limit+' 小时，每项至少 1 小时。'+(g.at?'验证至少 2 小时。':''));
      const note=input+'。'+jobs.map((job,j)=>job+g.units[j]+'h').join('、');
      return pass(g.at?'满足新工时限制。再对照原任务自查方案。':'情况变化，试点时间少了 1 小时。',note+(g.at?'。取舍：'+why:''));
    }
    default:
      if(!check) return;
      if(!present(input) || g.records.includes(input)) return retry('请写下这一轮的新内容。',false);
      g.text='';
      return pass(g.at+1===g.sequence.length?'已记录。请对照要求自查内容。':'已记下这一句。',input);
  }
}
