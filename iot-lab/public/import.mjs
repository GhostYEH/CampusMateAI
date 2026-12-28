import {normalizeExploration} from './exploration.mjs'
// Accept data only. Keep the complete scoring requirements, or decline the activity.
function check(valid) { if (!valid) throw Error('活动参数不受支持或不完整') }
function text(value) {
  check(typeof value==='string' && value.trim() && value.length<=800 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value))
  return value.trim()
}
function items(a,min,max) {
  check(Array.isArray(a) && a.length>=min && a.length<=max)
  return a
}
function keyed(list,min,max,label) {
  const seen=new Set()
  return items(list,min,max).map(x=>{
    const id=text(x.id)
    check(/^[a-z0-9._-]{1,64}$/i.test(id) && !(id in Object.prototype) && !seen.has(id))
    seen.add(id)
    return {id,[label]:text(x[label])}
  })
}
const models=['sliding-friction','pendulum-period','ohm-current','lever','sun-angle','slope','quadratic','rank','mean','light-reflection','light-refraction']
// Recover only the exact binary plan produced by fieldInteraction(), even after a JSON round trip.
function binaryLights(p) {
  const target=Number(/^在升序编号 1 至 15 中找到 (\d{1,2}) 号机器人。/.exec(p.prompt)?.[1])
  if(!(target>=1 && target<=15))return
  const intervals=[]
  let lo=1,hi=15
  for(const turn of p.turns) {
    const mid=Math.floor((lo+hi)/2)
    if(turn.text!=='当前区间 ['+lo+', '+hi+']，中点编号 '+mid+'。下一步怎么走？' ||
       turn.options.join('|')!=='只留左半边|找到目标|只留右半边' ||
       turn.answer!==(target===mid?1:target<mid?0:2))return
    intervals.push([lo,hi,mid])
    if(mid===target)return intervals.length===p.turns.length?{mode:'binary',intervals}:undefined
    if(mid<target)lo=mid+1
    else hi=mid-1
  }
}
export function normalize(a) {
  const {validator,params:p}=a.interaction
  const params={prompt:text(p.prompt)}
  if(p.exploration!==undefined)params.exploration=normalizeExploration(p.exploration)
  switch(validator) {
    case 'field.rounds':
      params.turns=items(p.turns,1,24).map(t=>{
        const options=items(t.options,2,8).map(text)
        check(new Set(options).size===options.length)
        check(Number.isInteger(t.answer) && t.answer>=0 && t.answer<options.length)
        return {options,answer:t.answer,text:text(t.text),why:text(t.why)}
      })
      break
    case 'choice': {
      params.options=keyed(p.options,2,8,'text').map((o,i)=>{
        const x=p.options[i]
        check(typeof x.correct==='boolean')
        return {...o,correct:x.correct,diagnosis:text(x.diagnosis||'再看看题目中的条件。'),remedy:text(x.remedy||'逐项比较。')}
      })
      check(params.options.filter(x=>x.correct).length===1)
      check(new Set(params.options.map(x=>x.text)).size===params.options.length)
      params.success=text(p.success||'判断正确。')
      if(p.failure)params.failure=text(p.failure)
      break
    }
    case 'sort': {
      const cards=keyed(p.cards,2,12,'label')
      const categories=keyed(p.categories,2,12,'label')
      check(p.answer&&typeof p.answer==='object'&&!Array.isArray(p.answer))
      check(new Set(categories.map(c=>c.label)).size===categories.length)
      check([p.order,p.matching].every(v=>v===undefined||typeof v==='boolean'))
      const answer=Object.fromEntries(cards.map(c=>[c.id,text(p.answer[c.id])]))
      check(Object.values(answer).every(v=>categories.some(c=>c.id===v)))
      if (p.order||p.matching) check(cards.length===categories.length && new Set(Object.values(answer)).size===cards.length && !(p.order&&p.matching))
      if (p.order) {
        check(categories.every((c,i)=>c.id==='position-'+(i+1)))
        params.order=true
        params.reasons=items(p.reasons,cards.length,cards.length).map(text)
      } else if(p.matching) {
        params.matching=true
        params.clues=Object.fromEntries(cards.map(c=>[c.id,text(p.clues?.[c.id]||'核对对应关系。')]))
      }
      Object.assign(params,{cards,categories,answer,feedback:text(p.feedback||'请根据分类依据再试。')})
      break
    }
    case 'experiment.pendulum': {
      const lengths=items(p.lengthsCm,2,6)
      check(lengths.every(x=>Number.isInteger(x)&&x>=25&&x<=100) && new Set(lengths).size===lengths.length)
      check(Number.isInteger(p.oscillations)&&p.oscillations>=1&&p.oscillations<=20)
      check(Number.isFinite(p.gravity)&&p.gravity>=9&&p.gravity<=10 && Number.isFinite(p.angleDegrees)&&p.angleDegrees>0&&p.angleDegrees<=10)
      Object.assign(params,{lengthsCm:lengths,oscillations:p.oscillations,gravity:p.gravity,angleDegrees:p.angleDegrees})
      break
    }
    case 'experiment.comparison': {
      const values=items(p.values,2,8)
      check(models.includes(p.model) && values.every(v=>Number.isFinite(v) && Math.abs(v)<=1e6) && new Set(values).size===values.length)
      if(models.indexOf(p.model)<5) check(values.every(v=>v>=0.00001))
      if(p.model==='sun-angle' || p.model.startsWith('light-')) check(values.every(v=>v>=0 && v<90))
      Object.assign(params,{model:p.model,values,variable:text(p.variable),observable:text(p.observable),
        controls:text(p.controls),inputUnit:p.inputUnit?text(p.inputUnit):'',resultUnit:p.resultUnit?text(p.resultUnit):''})
      break
    }
    case 'field.rhythm':
      check(Array.isArray(p.beats) && p.beats.length===4*p.subdivisions && p.beats.includes(1) && p.beats.every(b=>b===0||b===1) && [1,2].includes(p.subdivisions))
      Object.assign(params,{beats:p.beats,subdivisions:p.subdivisions})
      break
    default: throw Error('活动类型尚未接入')
  }
  const activity={title:text(a.title||'课程活动').slice(0,60),interaction:{validator,params}}
  const hardware=validator==='field.rounds'&&binaryLights(params)
  if(hardware)activity.hardware=hardware
  return activity
}

export function importActivities(data) {
  // A manually selected world-spec.json has the same station bindings as a
  // packaged world. Only extract its normalized activities, never its map.
  const lessons=(data?.worldSpec??data)?.extensions?.teaching?.lessons
  const rows=Array.isArray(lessons)?lessons:[null]
  const result=[],reasons={}
  const skip=why=>{reasons[why]=(reasons[why]||0)+1}
  for(const row of rows) {
    try {
      let activity=data
      if(Array.isArray(lessons)){
        // Lecture and quiz-only lessons have no physical station by design.
        if(row && typeof row==='object' && row.stationBinding==null)continue
        const id=row?.stationBinding?.lessonActivityId
        if(typeof id!=='string'||!id.trim()||!Array.isArray(row?.activities)){skip('缺少课堂活动绑定');continue}
        const matches=row.activities.filter(a=>a?.activityId===id)
        if(matches.length!==1){skip('没有唯一匹配的课堂活动');continue}
        activity=matches[0]
      }
      result.push(normalize(activity))
    } catch(e) {skip(/^活动|^探究/.test(e.message)?e.message:'缺少必要字段')}
  }
  return {result,skipped:Object.values(reasons).reduce((sum,n)=>sum+n,0),reasons}
}
