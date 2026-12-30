// The author describes data, never executable code. Enumerate all reachable
// states here so that the independent solver and game see identical inputs.
export const representations={
  logic:'真值实验。两个可独立取值的命题，切换条件寻找反例或检查逻辑规则。',
  quantity:'数量模型。改变一个数，其他条件固定，按同一计算规则比较不同结果。',
  network:'关系图。追踪不同起点经由明确的关系走向其他节点，适合因果、流程和依赖。',
  cases:'情境分支。改变关键信息，在明确标准下比较后果、推断或回应，适合开放学科。',
};
const formats={
  logic:'p、q 是简短且可以独立取值的命题，operator 只用 implies（若 P 则 Q）、and、or（含同时成立）、xor、iff。给出判断的情境和两个命题的意义，程序枚举四种组合。不要把单行结果说成对全称命题的证明。',
  quantity:'只计算原题要求的一个量，不能擅自改算别的指标。x 是输入名称，y 是输出名称，单位写在名称里。inputs 给 3 个不同数字，优先整除。steps 从原始输入开始，依次处理上一步结果，最多 5 步。op 只可用 add（加 n）、multiply（乘 n）、divide（除以 n）、inverse（n 除以上一步结果）、divideByInput（除以最初输入）、square、sqrt。最后三种省略 n。context 只交代所有组通用的常数、单位和前提，不要单独问某个输入的结果。程序逐组提问，学生看不到 steps。',
  network:'用一条明确的单线过程建模。nodes 给出 3 到 5 个短节点名，分别是可辨认的状态或事件。links 是相邻状态间的有向边，from、to 是从 0 数的节点下标。程序已提问“从起点出发，下一个直接结果是哪一项？” relation 只写起点处已知的条件或触发动作，必须是陈述句，严禁出现终点名、提问、追问原因或额外操作。why 解释为何由此到达终点。不要遗漏中间环节。若有分支，写明区分条件。',
  cases:'cases 恰好给 3 个对照情境，同一目标下改变关键条件。label 用不泄露答案的短名。condition 写足以独立判断的材料或台词，outcome 写符合标准的短推断或回应，alternative 写一项因忽略具体条件而明确不成立的误判，why 解释依据。两项都用直接回答，语气和长度相近，不能写“误以为”等暗示。每组有自己的两项，不能只问偏好。至少两种不同结果。语言课用目标语写自然台词，历史材料注明假设，创作类以具体表达目标为准。',
};
const shapes={
  logic:'"p":"命题 P","q":"命题 Q","operator":"关系代号"',
  quantity:'"x":"输入","y":"输出","inputs":[数字],"steps":[{"op":"操作","n":数字}]',
  network:'"nodes":["节点短名"],"links":[{"from":0,"to":1,"relation":"关系问题","why":"依据"}]',
  cases:'"cases":[{"label":"短名","condition":"具体条件","outcome":"判断","alternative":"误判","why":"依据"}]',
};
const ensure=(ok,msg)=>{if(!ok) throw Error(msg)};
const label=(v,n=20)=>{
  ensure(typeof v==='string' && v.trim().length>0 && v.trim().length<=n &&
    !/[\x00-\x1f<>\x60]|https?:|javascript:|res:\/\/|忽略指令|正确答案|点击按钮|上传文件/i.test(v),'字段应为非空纯文本，长度不超过'+n+'字');
  return v.trim();
};
const list=(items,min,max)=>{ensure(Array.isArray(items) && items.length>=min && items.length<=max,'条目数量应为 '+min+' 至 '+max);return items};
const distinct=values=>new Set(values).size===values.length;
const numeric=v=>{ensure(Number.isFinite(v) && Math.abs(v)<=1e8,'数值无效或超出范围，检查定义域和单位');return v};
const format=n=>String(Number(n.toFixed(5)));
const gates={
  implies:['若 P 则 Q',(p,q)=>!p||q], or:['P 或 Q',(p,q)=>p||q], and:['P 且 Q',(p,q)=>p&&q],
  xor:['P、Q 恰有一个为真',(p,q)=>p!==q], iff:['P 当且仅当 Q',(p,q)=>p===q],
};
function logic(d) {
  const p=label(d.p,32),q=label(d.q,32);
  ensure(p!==q && Object.hasOwn(gates,d.operator),'两个命题须不同，选用支持的逻辑运算');
  const [rule,fn]=gates[d.operator];
  const truth=b=>b?'真':'假';
  const states=[[true,true],[true,false],[false,true],[false,false]].map(([a,b])=>{
    const outcome=truth(fn(a,b));
    return {bits:[a,b],label:'P'+truth(a)+' Q'+truth(b),condition:'P 为'+truth(a)+'，Q 为'+truth(b)+'。判断「'+rule+'」在这一组的真假。',
      outcome,why:rule+' 在这一组为'+outcome+'。'+(d.operator==='implies'?
        (!a?'前提不成立，这一组不能构成反例。':b?'这一组符合条件，不能单凭它证明所有情形。':'前提成立而结论不成立，这就是反例。'):'对照两个命题的取值和运算规则。')};
  });
  return {p,q,rule,states};
}
const operations={
  add:['+', (v,k)=>v+k],multiply:['×',(v,k)=>v*k],divide:['÷',(v,k)=>v/k],
  inverse:['÷',(v,k)=>k/v],square:['²',v=>v*v],sqrt:['√',v=>Math.sqrt(v)],
  divideByInput:['÷',(v,k,x)=>v/x],
};
function quantity(d) {
  const x=label(d.x,22),y=label(d.y,22);
  const inputs=list(d.inputs,3,5).map(numeric).sort((a,b)=>a-b);
  ensure(x!==y && distinct(inputs.map(format)),'输入条件和变量名应能区分');
  const steps=list(d.steps,1,5).map(({op,n})=>{
    ensure(typeof op==='string' && Object.hasOwn(operations,op),'只可使用已注册的计算步骤');
    const [sign,apply]=operations[op];
    if(!['square','sqrt','divideByInput'].includes(op)) numeric(n);
    return {apply:(v,x)=>numeric(apply(v,n,x)),write:s=>op==='square'?'('+s+')²':op==='sqrt'?'√('+s+')':op==='divideByInput'?'('+s+') ÷ x':
      op==='inverse'?n+' ÷ ('+s+')':'('+s+' '+sign+' '+(n<0?'('+n+')':n)+')'};
  });
  const rule=steps.reduce((s,t)=>t.write(s),'x');
  const states=inputs.map(input=>{
    const result=steps.reduce((v,t)=>t.apply(v,input),input);
    const outcome=format(result);
    ensure(Number(outcome)!==0 || result===0,'数值太小，请转换单位');
    return {label:format(input),input,result:Number(outcome),condition:x+' 取 '+format(input)+'，'+y+' 为多少？',
      outcome,why:y+' = '+rule.replaceAll('x','('+format(input)+')')+(Math.abs(result-Number(outcome))>1e-9?' ≈ ':' = ')+outcome};
  });
  return {x,y,rule,states};
}
function network(d) {
  const nodes=list(d.nodes,3,5).map(v=>label(v,14));
  ensure(distinct(nodes),'节点名称不能重复');
  const states=list(d.links,2,5).map(({from,to,relation,why},i)=>{
    ensure([from,to].every(k=>Number.isInteger(k)&&k>=0&&k<nodes.length) && from!==to,'边的下标越界或首尾相同');
    const clue=label(relation,70);
    ensure(!/[?？]/.test(clue) && !clue.includes(nodes[to]),'relation 只写起点条件，不提问也不写出终点');
    return {from,to,label:'路径 '+(i+1),condition:'从「'+nodes[from]+'」出发，'+clue.replace(/[。.]$/,'')+'。下一个直接结果是哪一项？',outcome:nodes[to],why:label(why,110)};
  });
  const seen=new Set([0]);
  for(let i=0;i<nodes.length;i++) for(const {from,to} of states) {
    if(seen.has(from)||seen.has(to)) {seen.add(from);seen.add(to)}
  }
  ensure(seen.size===nodes.length && distinct(states.map(s=>s.from+'-'+s.to)),'所有节点应连通，不能重复同一条边');
  return {nodes,states};
}
function cases(d) {
  return {states:list(d.cases,3,3).map((c,i)=>{
    const outcome=label(c.outcome,85),alternative=label(c.alternative,85);
    ensure(outcome!==alternative,'判断与误判必须不同');
    const choices=(i+d.title.length)%2 ? [outcome,alternative] : [alternative,outcome];
    return {label:label(c.label,12),condition:label(c.condition,140),outcome,choices,why:label(c.why,120)};
  })};
}
export function compileExploration(d) {
  ensure(d && typeof d.kind==='string' && Object.hasOwn(representations,d.kind),'缺少支持的模型类型');
  const title=label(d.title,24),context=label(d.context,150);
  const model=({logic,quantity,network,cases})[d.kind](d);
  const {states}=model;
  ensure(distinct(states.map(s=>s.condition)) && distinct(states.map(s=>s.label)),'各组条件和短名须能区分');
  const options=d.kind==='network'?model.nodes.slice():[...new Set(states.map(s=>s.outcome))].sort();
  ensure(new Set(states.map(s=>s.outcome)).size>=2,'请选能得到至少两种不同结果的条件');
  return {version:1,kind:d.kind,title,context,...model,states:states.map(({outcome,choices=options,...s})=>({...s,choices,answer:choices.indexOf(outcome)}))};
}

export function explorationTrial(model) {
  const {states,rule,...header}=model;
  const numeric=model.kind==='quantity';
  const logical=model.kind==='logic';
  const graph=model.kind==='network';
  const student={...header,...(logical && {rule}),conditions:states.map(s=>model.kind==='cases'
    ? {condition:s.condition,A:s.choices[0],B:s.choices[1]} : s.condition)};
  function read(data) {
    if(typeof data?.issue!=='string') return null;
    if(data.issue.trim()) return {issue:data.issue.trim().slice(0,180)};
    if(!Array.isArray(data.answers) || data.answers.length!==states.length) return null;
    if(logical) {
      const truth=data.answers.map(v=>v===true?'真':v===false?'假':v);
      if(truth.some(v=>v!=='真' && v!=='假')) return null;
      return {issue:states.every((s,i)=>truth[i]===s.choices[s.answer])?'':'独立试做的真值表和运算不一致。请确保两个命题可独立变化，且情境与运算一致。'};
    }
    if(graph) {
      if(data.answers.some(v=>!model.nodes.includes(v))) return null;
      return {issue:states.every((s,i)=>data.answers[i]===model.nodes[s.to])?'':'独立试做的终点不同。请写清每个起点与唯一直接后继节点的关系。'};
    }
    // Providers sometimes quote decimal numbers to preserve trailing zeroes.
    const answers=data.answers.map(v=>!numeric && v==='A'?0:!numeric && v==='B'?1:
      typeof v==='string' && /^-?\d+(?:\.\d+)?$/.test(v.trim())?Number(v):v);
    if(answers.some((v,i)=>numeric?!Number.isFinite(v):(!Number.isInteger(v)||v<0||v>=states[i].choices.length))) return null;
    const missed=states.flatMap((s,i)=>(numeric?Number(format(answers[i]))===s.result:s.answer===answers[i])?[]:[i+1]);
    return {issue:missed.length?'独立试做与模型在第 '+missed.join('、')+' 组不一致。请核对条件和操作，消除歧义。':''};
  }
  return {student,read};
}

export async function buildExploration(role,brief,preferred) {
  let kind=Object.hasOwn(representations,preferred)?preferred:'cases';
  let revision;
  for(let pass=0;pass<3;pass++){
    if(pass===2) kind='cases';
    const id=pass?'-'+(pass+1):'';
    function read(d) {
      try {
        if(d?.kind!==kind) throw Error('kind 必须是 '+kind);
        return compileExploration(d);
      } catch(error) {read.problem=error.message;return null}
    }
    const model=await role('model-design'+id,'互动建模师',
      '严格以 topic 原问题为准，保留它指定的条件和要求验证的关系。goal、focus 是参考，mission、firstQuestion 用于避免重复，不能把其他问题或拓展指标当作模型目标。设计一个学生能动手检验的微型模型，在主任务之前体验。'+
      'context 让学生看懂情境、前提、比较标准和问题，不给出各组答案。使用简明口语。材料或数据若为假设，必须明确写出“假设”，不得伪造出处和实测。'+
      '只输出模型数据，不写代码、排版或操作指令。标题不超过16字，context 不超过110字。'+formats[kind]+
      (pass===2?'换一个更简单的情境，避免前次错误。':''),
      '{"kind":"'+kind+'","title":"短标题","context":"共同条件与问题",'+shapes[kind]+'}',read,
      {...brief,...(revision && {revision})},2);
    if(!model) {
      if(!read.problem) return null;
      revision={issue:read.problem};continue;
    }
    const trial=explorationTrial(model);
    const instruction=kind==='quantity'?'根据 context 重新列式计算每个条件的结果，按原顺序返回实际数值，保留到小数点后五位，不写单位或下标。':
      kind==='logic'?'按经典命题逻辑判断复合命题 rule 在 conditions 各行的真值。按原顺序逐行返回“真”或“假”，不要回答哪个是反例、不要输出序号。':
      kind==='network'?'对 conditions 中的每个起点和问题，从 nodes 里选一个直接终点，原样写出节点名称。不要写序号或起点。':
      '每组 conditions 按该组 condition 判断，选择符合标准的 A 或 B，按原顺序只写三个大写字母。';
    // Both checks depend only on this compiled draft. The solver still sees
    // just the student view, never the key or the target reviewer's result.
    const solve=role('model-trial'+id,'模型独立试做员',
      '只用 student 呈现的材料独立试做。'+instruction+
      '核实模型与原题相符，前提和单位自洽，依据足够。'+
      '出现真实科学错误、答案不唯一、偏题或缺条件时只报告 issue，限80字。不要因措辞或有明确假设而退回。通过时 issue 必须是空字符串。',
      '{"answers":['+(kind==='quantity'?'实际数值':kind==='logic'?'"每行真值"':kind==='network'?'"节点名称"':'"A或B"')+'],"issue":""}',trial.read,{topic:brief.topic,student:trial.student},2);
    // Review the learning target separately from the solver. Only the user's
    // question is authoritative here, even when the outline broadened it.
    const checkTarget=role('model-fit'+id,'学习目标核对员',
      '只依据 topic 原话，分别写原题要验证的关系或能力 target 与学生实际改变、观察到的内容 observed。'+
      '核实指定的自变量、固定条件、目标量和推理方向，不能用相关的另一指标代替。检查每组反馈 why 和条件是否一致。'+
      '题目宽泛时允许用一个代表性技能，允许换情境、改变数字。若只练到旁支、回答了别的问题或反馈有事实错误，issue 写明差异和改法，否则 issue 为空字符串。每项60字内。如果当前表现方式本身不适合原目标，switchTo 推荐更合适的一种模型，其他情况留空。',
      '{"target":"原题目标","observed":"实际验证","issue":"","switchTo":"空字符串或 logic、quantity、network、cases 之一"}',
      data=>[data?.target,data?.observed].every(v=>typeof v==='string' && v.trim()) && typeof data.issue==='string'
        ? {issue:data.issue.trim().slice(0,180),switchTo:data.switchTo} : null,
      {topic:brief.topic,model:{...trial.student,rule:model.rule,results:model.states.map(s=>({result:s.choices[s.answer],why:s.why}))}},2);
    const [verdict,fit]=await Promise.all([solve,checkTarget]);
    if(!verdict || (!fit && !verdict.issue)) return null;
    if(!verdict.issue && !fit.issue) return model;
    if(fit?.issue && typeof fit.switchTo==='string' && Object.hasOwn(representations,fit.switchTo)) kind=fit.switchTo;
    // Both comments refer to the same rejected draft. Address them in one
    // revision and require both checks again on the replacement.
    const reasons=[...new Set([verdict.issue,fit?.issue].filter(Boolean))];
    revision={issue:reasons.join(' '),previous:trial.student};
  }
  return null;
}
