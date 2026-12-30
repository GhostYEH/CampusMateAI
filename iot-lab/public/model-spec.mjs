import {ranges, searchSteps, binaryInteraction} from '../../world-design-app/public/classroom-models.js'
import {normalize} from './import.mjs'
import {evaluateModelEquations} from './visualize/expr.mjs'

// Visualize's equation model is a local template, never an expression supplied by a course.
// The same state drives the animation, live meters and the pinned comparison.
const templates={
  lever: {
    title:'杠杆平衡',variable:'右臂长度',unit:'cm',observable:'平衡所需的力',resultUnit:'N',
    condition:'水平轻杆 · 左侧 2 N 距支点 10 cm · 两力竖直向下',formula:'F右 = 20 N·cm / L右',
    equations:[{id:'result',expr:'20 / x'}]
  },
  'sliding-friction': {
    title:'小车刹停距离', variable:'摩擦系数 μ', unit:'', observable:'停止距离', resultUnit:'m',
    condition:'水平轨道 · 锁轮滑行 · 初速 3 m/s', formula:'s = v₀² / (2μg)',
    equations:[
      {id:'braking',expr:'x * g'},
      {id:'duration',expr:'3 / braking'},
      {id:'result',expr:'9 / (2 * braking)'},
      {id:'t',expr:'min(time, duration)'},
      {id:'distance',expr:'3 * t - braking * t^2 / 2'},
      {id:'speed',expr:'max(0, 3 - braking * t)'}
    ]
  },
  'pendulum-period': {
    title:'单摆的周期', variable:'摆长 L', unit:'m', observable:'周期', resultUnit:'s',
    condition:'小角度摆动 · 忽略空气阻力', formula:'T ≈ 2π√(L/g)',
    equations:[
      {id:'result',expr:'2 * PI * sqrt(x / g)'},
      {id:'angle',expr:'amplitude * PI / 180 * cos(2 * PI * time / result)'}
    ]
  },
  'ohm-current': {
    title:'欧姆定律', variable:'电阻 R', unit:'Ω', observable:'电流', resultUnit:'A',
    condition:'恒压 6 V · 单个理想电阻', formula:'I = U / R',
    equations:[
      {id:'result',expr:'6 / x'},
      {id:'phase',expr:'time * result / 5'}
    ]
  }
}

export function modelFor(activity) {
  const {validator,params:p}=activity.interaction
  if(validator==='field.rounds'&&activity.hardware?.mode==='binary') {
    const target=Number(/^在升序编号 1 至 15 中找到 (\d{1,2}) 号机器人。/.exec(p.prompt)?.[1])
    if(!(target>=1&&target<=15))return null
    return {id:'binary',title:'二分查找',variable:'目标编号',unit:'号',range:ranges.binary,target,
      condition:'编号按升序排列 · 中点向下取整',formula:'中点 = ⌊(左端 + 右端) / 2⌋'}
  }
  const timed=validator==='experiment.pendulum'
  if(!timed&&validator!=='experiment.comparison')return null
  const id=timed?'pendulum-period':p.model
  if(!Object.hasOwn(templates,id))return null
  const {equations,...labels}=templates[id]
  const range=timed?[.25,1,.01]:[...ranges[id]]
  const values=timed?p.lengthsCm.map(cm=>cm/100):p.values
  // Keep out-of-scale lessons fully usable on the original Godot panel.
  if(!values.every(v=>Number.isFinite(v)&&v>=range[0]&&v<=range[1]))return null
  if(!timed&&(p.inputUnit!==labels.unit||p.resultUnit!==labels.resultUnit))return null
  // Imported groups can be between the default ticks, e.g. a 0.36 m pendulum.
  // Opening the slider must preserve the selected measurement.
  const aligned=step=>values.every(v=>Math.abs((v-range[0])/step-Math.round((v-range[0])/step))<1e-7)
  const step=[range[2],.1,.01,.001].find(n=>n<=range[2]&&aligned(n))
  if(!step)return null
  range[2]=step
  const g=timed?p.gravity:9.81
  const amplitude=timed?p.angleDegrees:8
  const model={equations,constants:[{id:'g',value:g},{id:'amplitude',value:amplitude}]}
  const condition=id==='pendulum-period'?'初始摆角 '+amplitude+'° · g = '+g+' m/s²':labels.condition
  const timing=timed?{gravity:g,angleDegrees:amplitude,oscillations:p.oscillations}:null
  return {...labels,id,condition,model,range,values,timing}
}

// Build-time catalogue for the original Godot lesson player. Only the fixed
// templates and instrument scales are eligible for a native exhibit.
export function comparisonProfiles() {
  return Object.entries(templates).map(([model,{unit,resultUnit}])=>modelFor({
    interaction:{validator:'experiment.comparison',params:{
      model,values:ranges[model].slice(0,2),inputUnit:unit,resultUnit
    }}
  }))
}

// A fresh, portable activity. No previous responses, imported prompts, code or device state.
export function makeExercise(spec,x,reference) {
  if(spec.id==='binary') {
    if(!Number.isInteger(x)||x<1||x>15)throw RangeError('目标编号应在 1 至 15 之间')
    return normalize({title:'自拟｜查找 '+x+' 号机器人',interaction:binaryInteraction(x,'按中点排除不可能的区间。')})
  }
  const values=[reference,x].sort((a,b)=>a-b)
  const outputs=values.map(v=>Number(simulate(spec,v).result.toFixed(3)).toFixed(2))
  if(outputs[0]===outputs[1])throw RangeError('两组的课堂读数太接近，请拉开参数间距。')
  const title='自拟｜'+spec.title+' · '+values.join(' / ')+' '+spec.unit
  const prompt='先预测，再测量两组'+spec.variable+'，对照读数判断'+spec.observable+'的变化。'
  const interaction=spec.timing?{validator:'experiment.pendulum',params:{
    ...spec.timing,prompt,lengthsCm:values.map(v=>Math.round(100*v))
  }}:{validator:'experiment.comparison',params:{
    prompt,model:spec.id,values,variable:spec.variable,observable:spec.observable,
    inputUnit:spec.unit,resultUnit:spec.resultUnit,controls:spec.condition
  }}
  return normalize({title,interaction})
}

export function simulate(spec,x,time=0) {
  const [min,max]=spec.range
  if(!Number.isFinite(x)||x<min||x>max||!Number.isFinite(time)||time<0)throw RangeError('模型参数超出范围')
  if(spec.id==='binary') {
    if(!Number.isInteger(x))throw RangeError('编号必须是整数')
    return searchSteps(x).map(({lo,hi,mid})=>[lo,hi,mid])
  }
  return evaluateModelEquations(spec.model.equations,{x,time},spec.model.constants)
}

// Only a still-unmeasured option on the *current* screen is a measurement command.
// A trend or ratio option can share its index, so also check the experiment phase.
export function sampleIndex(screen,observation,i) {
  if(!observation?.predicted||observation.readings[i]!==null||screen.busy||screen.ok===true||screen.stage==='explore')return -1
  return screen.buttons.findIndex(b=>b.act==='pick'&&b.i===i)
}
