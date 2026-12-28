// Validate the four serialized representations emitted by compileExploration.
// Keep only the fields consumed by ExplorationBoard. Never run an imported rule.
function requireValid(ok) {
  if(!ok) throw Error('探究环节缺少完整的条件、选项或观察依据')
}
function label(value,max=200) {
  requireValid(typeof value==='string' && value.trim() && value.length<=max && !/[\u0000-\u001f]/.test(value))
  return value.trim()
}
function distinct(items) {
  requireValid(new Set(items).size===items.length)
  return items
}
function num(value) {
  requireValid(Number.isFinite(value)&&Math.abs(value)<=1e8)
  return value
}
const lengths={logic:[4,4],quantity:[3,5],network:[2,5],cases:[3,3]}
const names={logic:'逻辑探究',quantity:'数量探究',network:'关系图探究',cases:'情境探究'}
export function normalizeExploration(data){
  const {version,kind,states}=data
  requireValid(version===1 && typeof kind==='string' && Object.hasOwn(lengths,kind))
  const [min,max]=lengths[kind]
  requireValid(Array.isArray(states)&&states.length>=min&&states.length<=max)
  const model={version,kind,title:label(data.title,32),context:label(data.context)}
  if(kind==='network'){
    requireValid(Array.isArray(data.nodes)&&data.nodes.length>=3&&data.nodes.length<=5)
    model.nodes=distinct(data.nodes.map(n=>label(n,22)))
  }
  if(kind==='logic') Object.assign(model,{p:label(data.p,40),q:label(data.q,40),rule:label(data.rule)})
  if(kind==='quantity') Object.assign(model,{x:label(data.x,32),y:label(data.y,32),rule:label(data.rule,512)})
  model.states=states.map((s,i)=>{
    requireValid(Array.isArray(s.choices)&&s.choices.length>=2&&s.choices.length<=5)
    const choices=distinct(s.choices.map(c=>label(c,120)))
    const answer=s.answer
    requireValid(Number.isInteger(answer)&&answer>=0&&answer<choices.length)
    const decoded={label:label(s.label,60),condition:label(s.condition,260),why:label(s.why,600),choices,answer}
    if(kind==='logic'){
      requireValid(Array.isArray(s.bits)&&s.bits.length===2&&s.bits.every(v=>typeof v==='boolean'))
      requireValid(choices.length===2&&choices.includes('真')&&choices.includes('假'))
      decoded.bits=s.bits.slice()
    }else if(kind==='quantity'){
      decoded.input=num(s.input)
      decoded.result=num(s.result)
      requireValid(Number(choices[answer])===s.result)
      requireValid(!i||s.input>states[i-1].input)
    }else if(kind==='network'){
      for(const k of ['from','to']){
        requireValid(Number.isInteger(s[k])&&s[k]>=0&&s[k]<model.nodes.length)
        decoded[k]=s[k]
      }
      requireValid(s.from!==s.to&&model.nodes[s.to]===choices[answer])
    }else requireValid(choices.length===2)
    return decoded
  })
  distinct(model.states.map(s=>s.label))
  distinct(model.states.map(s=>s.condition))
  if(kind==='logic') distinct(model.states.map(s=>s.bits.join()))
  if(kind==='network') distinct(model.states.map(s=>[s.from,s.to].join()))
  return model
}

export function explorationBinding(model,s) {
  const {current,seen,done,feedback}=s.explore
  const active=model.states[current]
  const observed=seen.includes(current)
  const buttons=[]
  if(!observed) active.choices.forEach((label,i)=>buttons.push({label,act:'predict',card:current,i}))
  if(done)buttons.push({label:'进入现场任务',act:'enter'})
  for(const [i,entry] of model.states.entries()){
    if(i!==current&&!seen.includes(i)) buttons.push({label:'切换 · '+entry.label,act:'inspect',i})
  }
  for(const i of seen)if(i!==current)buttons.push({label:'回看 · '+model.states[i].label,act:'inspect',i})
  const required=['logic','network'].includes(model.kind)?model.states.length:2
  const leds=Array.from({length:16},(_,i)=>{
    const j=Math.floor(i*model.states.length/16)
    return j===current?'mid':seen.includes(j)?'lit':'off'
  })
  return {rev:s.rev,seq:s.seq,mode:names[model.kind],head:active.condition,buttons,leds,
    progress:'已观察 '+seen.length+' / '+model.states.length+' 组',busy:false,night:s.hour>=18,
    detail:model.context,stage:'explore',feedback:observed?feedback:'先做预测，至少观察 '+required+' 组不同条件才能进入现场任务。'}
}
