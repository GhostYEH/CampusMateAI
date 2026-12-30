import {normalize} from './import.mjs'
import {readVisual} from '../../world-design-app/public/course-visual.js'
import {measurement} from '../../world-design-app/public/classroom-models.js'

export const levels = {start:'第一次学', practice:'巩固应用', challenge:'进阶挑战'}
export const steps = ['先猜一猜','动手验证','换个情境','学习回顾']
export const certainty = ['还在猜','有些把握','能讲清楚']

function check(ok) {
  if (!ok) throw Error('课程缺少完整的讲解、练习或复盘，请换个说法再试。')
}
export function line(raw, max=180, min=1) {
  check(typeof raw === 'string')
  const value = raw.trim().replace(/\s+/g,' ')
  check(value.length >= min && value.length <= max && !/[\u0000-\u001f\u007f]|<\/?[a-z!][^>]*>|https?:\/\/|\x60\x60\x60/i.test(value))
  return value
}

export function instrument(activity) {
  const {validator,params} = activity.interaction
  if (activity.hardware?.mode==='binary') return '区间查找'
  if (validator==='sort') return params.order?'步骤排序':params.matching?'线索配对':'分类判断'
  if (validator.startsWith('experiment.')) return '对照实验'
  return validator==='field.rounds'?'分轮决策':'单项判断'
}

// The planner, rather than the renderer, chooses optional classroom hardware.
// A normal subject keeps the original lesson path and never mounts an IoT
// frame or a three-dimensional instrument bundle.
export function capabilitiesFor(activity) {
  const {validator, params} = activity.interaction
  if (validator === 'experiment.comparison' && ['lever','sliding-friction','pendulum-period','ohm-current'].includes(params.model)) {
    return ['model-scene','iot-device']
  }
  if (validator === 'field.rounds' && activity.hardware?.mode === 'binary') return ['iot-device']
  return []
}

// Whitelist the same data on generation, import and playback. Never execute model
// output, accept device packets from a lesson or include the source notes.
export function studyPlan(raw) {
  check(raw?.format==='hewan-study/1' && Object.hasOwn(levels,raw.level))
  const topic = line(raw.topic,80)
  check(Array.isArray(raw.cards) && raw.cards.length===2)
  const cards = raw.cards.map(card=>{
    const visual=readVisual(card?.visual)
    return {title:line(card?.title,32),body:line(card?.body,230,8),example:line(card?.example,200,5),
      ...(visual && {visual})}
  })
  check(cards[0].title!==cards[1].title && cards[0].body!==cards[1].body && cards[0].example!==cards[1].example)
  check(Array.isArray(raw.activities) && raw.activities.length===3)
  const activities = raw.activities.map((activity,i)=>{
    const item=normalize({title:steps[i]+' · '+topic,interaction:activity?.interaction})
    const {validator,params} = item.interaction
    if (i!==1) check(validator==='choice')
    else check(['sort','field.rounds','experiment.comparison'].includes(validator))
    check(!params.exploration)
    return item
  })
  const prompts=activities.map(a=>a.interaction.params.prompt)
  check(new Set(prompts).size===3)
  const capabilities = activities.flatMap(capabilitiesFor)
  return {
    format:'hewan-study/1',topic,level:raw.level,
    source:raw.source==='model'?'model':'local',
    goal:line(raw.goal,140,5),cards,pitfall:line(raw.pitfall,200,5),
    recall:line(raw.recall,155,4),reference:line(raw.reference,260,6),next:line(raw.next,80),
    activities, capabilities:[...new Set(capabilities)]
  }
}

// Recompute readings from the registered model, never from a file's answers.
export function classroomReadings(plan) {
  const {validator,params}=plan.activities[1].interaction
  if (validator!=='experiment.comparison')return null
  return params.values.map(value=>{
    const label=measurement(params.model,value)
    const result=Number(label.match(/-?\d+(?:\.\d+)?/)[0])
    return {value,result,label}
  })
}

export function gaugeView(index) {
  const lit=[4,10,16][index]
  return {mode:'自评',head:certainty[index],buttons:certainty.map(label=>({label})),
    leds:Array.from({length:16},(_,i)=>i<lit?'lit':'off')}
}

export function advice(confidence,passed) {
  if (passed == null) return '先完成迁移题，再和自己的判断做个对照。'
  if (passed) return confidence===0?'第一次就答对了。试着说出排除另一个选项的理由，把直觉变成方法。':
    confidence===1?'第一次就答对了。遮住提示，用一个自己的例子再解释一次。':
      '把握和结果一致。给条件做一个小改动，试试结论什么时候会失效。'
  return confidence===2?'你原本很有把握，第一次却没答对。对照易错点，找出漏看的条件。':
    confidence===1?'回到刚才犹豫的地方，按例子里的步骤重新判断。':
      '第一次尝试还没掌握。先用讲解中的例子走一遍，再换一个相似情境练习。'
}

// Keep previous submissions across retries. The LabSession record is reset on
// every revision, so only completed revisions go in history.
export class StudyRun {
  constructor(plan) {
    this.plan=plan
    this.index=0
    this.history=[]
    this.confidence=null
    this.startedAt=new Date().toISOString()
  }
  get activity() { return this.plan.activities[this.index] }
  archive(record) {
    if (!record?.total || this.history.some(row=>row.record.revision===record.version)) return
    this.history.push({stage:this.index,record:record.export()})
  }
  report(current) {
    const attempts=this.history.slice()
    if (current?.total && !attempts.some(row=>row.record.revision===current.version)) {
      attempts.push({stage:this.index,record:current.export()})
    }
    const stages=this.plan.activities.map((activity,i)=>{
      const records=attempts.filter(row=>row.stage===i).map(row=>row.record)
      const submissions=records.flatMap(row=>row.actions.filter(a=>a.action==='submit'))
      return {
        name:steps[i],instrument:instrument(activity),
        first:submissions[0]?.passed??null,passed:submissions.some(a=>a.passed===true),
        attempts:submissions.length,records
      }
    })
    const actions={USB:0,MQTT:0,firmware:0,virtual:0}
    for (const {record:{summary:s}} of attempts) {
      actions.USB+=s.usbActions
      actions.MQTT+=s.wirelessActions
      actions.firmware+=s.firmwareActions
      actions.virtual+=s.actions-s.usbActions-s.wirelessActions-s.firmwareActions
    }
    return {
      format:'hewan-study-record/1',topic:this.plan.topic,level:this.plan.level,
      startedAt:this.startedAt,confidence:this.confidence,stages,actions,
      advice:advice(this.confidence?.index,stages[2].first),next:this.plan.next
    }
  }
}
