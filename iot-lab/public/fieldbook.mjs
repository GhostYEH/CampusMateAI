import {simulate} from './model-spec.mjs'
import {guideFor,summaryFor} from './investigation.mjs'

// Bookmarks are opt-in and contain only instrument coordinates. Recompute
// everything displayed, including target checks, from the current lesson.
function position(spec,{value,reference=null,step=0}={}) {
  const [min,max,tick]=spec.range
  const onGrid=x=>Number.isFinite(x)&&x>=min&&x<=max&&
    Math.abs((x-min)/tick-Math.round((x-min)/tick))<1e-7
  if(!onGrid(value)||reference!==null&&!onGrid(reference))return null
  if(!Number.isInteger(step)||step<0||step>=(spec.id==='binary'?simulate(spec,value).length:1))return null
  return {value,reference:spec.id==='binary'?null:reference,step}
}

export class Fieldbook {
  constructor(spec) {
    this.spec=spec
    this.readings=[]
    this.last=null
    this.trial=null
    this.challenge=null
    this.missed=null
    this.prediction=''
  }
  // Called only on acknowledged frames. A busy/timer update, stale message
  // or free trial can never manufacture another measurement or mistake.
  accept(before,screen,data,action,selected) {
    const {spec}=this
    if(screen.busy||action?.sequence!==screen.seq||action?.action!=='pick')return
    if(spec.id==='binary') {
      if(!before?.span)return
      const turns=simulate(spec,spec.target)
      const step=turns.findIndex(row=>row.every((v,i)=>v===before.span[i]))
      if(step<0)return
      const current={value:spec.target,reference:null,step}
      if(!this.missed&&screen.span?.every((v,i)=>v===before.span[i]))
        this.missed={...current,selected:action.label}
      this.last=current
      return
    }
    if(!data?.predicted)return
    if(!this.prediction)this.prediction=action.label
    if(!Number.isFinite(data.readings[selected]))return
    const x=spec.values[selected]
    if(this.readings.some(row=>row.input===x))return
    this.last={value:x,reference:this.readings[0]?.input??null,step:0}
    this.readings.push({input:x,result:data.readings[selected]})
  }
  check(state,answer=null) {
    const trial=position(this.spec,state)
    if(!trial)return null
    const {reached,explain,question,neighbor}=guideFor(this.spec,trial)
    if(reached&&neighbor!=null)trial.reference=neighbor
    const selected=reached&&Number.isInteger(answer)?explain.options[answer]:null
    this.challenge={...trial,question,reached,...(selected?{selected,correct:answer===explain.answer,why:explain.why}:{})}
    this.trial=trial
    return this.challenge
  }
  get entry(){return this.trial??this.last}
  get currentChallenge(){
    const {challenge,entry}=this
    return challenge&&entry&&['value','reference','step'].every(key=>challenge[key]===entry[key])?challenge:null
  }
  get summary(){return this.entry?summaryFor(this.spec,this.entry):''}
  get correction() {
    if(!this.missed)return ''
    const {value,step,selected}=this.missed
    const [lo,hi,mid]=simulate(this.spec,value)[step]
    return '第 '+(step+1)+' 轮区间 ['+lo+', '+hi+']，我选了「'+selected+'」。'+
      '目标 '+value+' 号'+(value===mid?'就是中点。':' 比中点 '+mid+' 号'+(value<mid?'小，检查左半边。':'大，检查右半边。'))
  }
  export(){
    const {spec,entry}=this
    return {
      model:spec.id,condition:spec.condition,inputUnit:spec.unit,
      ...(this.prediction?{prediction:this.prediction,readings:this.readings.slice(),resultUnit:spec.resultUnit}:{}),
      ...(this.missed?{firstCorrection:this.correction}:{}),
      ...(entry?{comparison:{...entry,summary:this.summary}}:{}),
      ...(this.challenge?{challenge:{...this.challenge,summary:summaryFor(spec,this.challenge)}}:{}),
      note:'课堂模型演示。导师追问和回放不计入提交次数。'
    }
  }
  get key(){return 'hewan.instrument.'+this.spec.id+'.v1'}
  get signature(){
    const {values,range,target,timing}=this.spec
    return JSON.stringify([values,range,target,timing])
  }
  save(storage,state) {
    const trial=position(this.spec,state)
    if(!trial)throw RangeError('请先调整实验参数。')
    storage.setItem(this.key,JSON.stringify({signature:this.signature,...trial}))
    this.trial=trial
  }
  read(storage) {
    const raw=storage.getItem(this.key)
    if(!raw||raw.length>1024)return null
    try {
      const data=JSON.parse(raw)
      return data?.signature===this.signature?position(this.spec,data):null
    } catch {return null}
  }
}
