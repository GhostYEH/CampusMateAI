import {normalize} from './import.mjs'

export const timeSources={virtual:'浏览器计时',firmware:'固件仿真时钟',USB:'USB 板端计时',MQTT:'MQTT 板端计时'}

export function makeTimeLesson(values,source) {
  if(!Object.hasOwn(timeSources,source)||!Array.isArray(values)||values.length!==5||
      !Array.from(values).every(v=>Number.isInteger(v)&&v>=80&&v<=5000))throw Error('需要五次有效的同源按压记录。')
  const sorted=[...values].sort((a,b)=>a-b)
  const median=sorted[2]
  const range=sorted[4]-sorted[0]
  const near=values.filter(v=>Math.abs(v-500)<=50).length
  const mean=Math.round(values.reduce((x,y)=>x+y,0)/5)
  const round=(text,number,distractors,unit,why,i)=>{
    const others=[...new Set(distractors)].filter(v=>v!==number&&v>=0).slice(0,2)
    const answer=(values[0]+values[4]+i)%3
    others.splice(answer,0,number)
    return {text,options:others.map(v=>v+' '+unit),answer,why}
  }
  const turns=[
    round('五次按压时长的中位数是多少？',median,[mean,sorted[1],sorted[3],median-30,median+30],'毫秒',
      '把五个数从小到大排好，取第三个。重复的数也要保留。',0),
    round('最长一次和最短一次相差多少？',range,[sorted[4],sorted[0],range+40,range+80],'毫秒',
      '用最大值减去最小值，得到极差。',1),
    round('目标是半秒。允许相差 50 毫秒，包含边界，有几次达标？',near,[near-1,near+1,near-2,near+2].filter(v=>v<=5),'次',
      '半秒是 500 毫秒。逐个数出 450 至 550 毫秒之间的记录，两个端点都算。',2)
  ]
  const data=normalize({title:'数学｜我按出的半秒',interaction:{validator:'field.rounds',
    params:{prompt:timeSources[source]+' · 五次时长（毫秒）为 '+values.join('、')+'。',turns}}})
  // Only the collector may attach evidence. Imported lessons cannot assert a hardware origin.
  data.timing={source,clock:timeSources[source],valuesMs:[...values],targetMs:500,toleranceMs:50}
  return data
}

// The predictor is recorded before sampling. Never use it as the answer key.
export const comparisonTopics={
  pendulum:{title:'单摆两次往返',labels:['摆长 25 厘米','摆长 50 厘米'],
    guide:'用同一摆球，保持起始小角度一致。从一侧最高点开始，回到同侧两次后松开。每组计三次。'},
  reading:{title:'同一句话怎么读',labels:['自然朗读','加一次停顿'],
    guide:'同一个人读同一句短句，例如「春风又绿江南岸」。从开口按到读完，第二组在「又」后停一下。不录音。'},
  custom:{title:'自定义计时对照',labels:['',''],
    guide:'填写同一任务的两种条件。每次完成相同的动作，尽量只改一个条件，每组计三次。'}
}
export const predictions={A:'甲组更长',B:'乙组更长',equal:'两组相等'}

export function comparisonPlan(task,labels,prediction,lesson){
  if(!Object.hasOwn(comparisonTopics,task)||!Object.hasOwn(predictions,prediction))throw Error('请先选一个预测。')
  if(typeof lesson!=='string'||!lesson.trim()||lesson.length>60)throw Error('请从课堂进入实验。')
  if(task!=='custom')labels=comparisonTopics[task].labels
  if(!Array.isArray(labels)||labels.length!==2||
     !Array.from(labels).every(v=>typeof v==='string'&&v.trim()&&v.length<=16&&!/[\u0000-\u001f]/.test(v)))throw Error('请填写两个条件，每个不超过 16 个字。')
  const names=labels.map(v=>v.trim())
  if(names[0]===names[1])throw Error('甲、乙两组需要不同的条件。')
  return {task,lesson,labels:names,prediction}
}

export function compareDurations(values){
  if(!Array.isArray(values)||values.length!==6||!Array.from(values).every(v=>Number.isInteger(v)&&v>=80&&v<=5000)){
    throw Error('每个条件需要三次有效计时。')
  }
  const middle=from=>values.slice(from,from+3).sort((a,b)=>a-b)[1]
  const a=middle(0),b=middle(3)
  return {a,b,difference:Math.abs(a-b),outcome:a>b?'A':a<b?'B':'equal'}
}

export function makeComparison(values,source,config){
  if(!Object.hasOwn(timeSources,source))throw Error('计时来源无效。')
  const plan=comparisonPlan(config.task,config.labels,config.prediction,config.lesson)
  const {a,b,difference,outcome}=compareDurations(values)
  const compareKeys=Object.keys(predictions)
  const question=(text,candidates,unit,why,index)=>{
    const options=[...new Set(candidates)].slice(0,3).map(v=>v+unit)
    const answer=(values[index]+values[5-index]+index)%3
    options.splice(answer,0,options.shift())
    return {text,options,answer,why}
  }
  const turns=[
    question('甲组三次用时的中位数是多少？',[a,...values.slice(0,3),b,a-40,a+40],' 毫秒',
      '只看甲组，将三次用时从小到大排列，保留重复值，取中间的数。',0),
    {text:'比较两组的用时中位数，哪一组更长？',options:Object.values(predictions),answer:compareKeys.indexOf(outcome),
      why:'比较两组排在中间的数。预测可以和观察不同，按实际记录作答。'},
    question('两组用时中位数相差多少？',[difference,a,b,Math.max(...values)-Math.min(...values),difference+40,difference+80],' 毫秒',
      '用两个中位数中较大的减去较小的。若相等，差为零。',2),
    question('单凭这六次计时，能得出什么结论？',
      ['能描述本次两组用时的差别','可以保证每次重做结果相同','能排除按键反应时间的影响'],'',
      '重复次数有限，起止点由人判断。保留本次数据，再换顺序复测。',1)
  ]
  const prompt=['甲组（'+plan.labels[0]+'）'+values.slice(0,3).join('、'),
    '乙组（'+plan.labels[1]+'）'+values.slice(3).join('、')].join('。')
  const activity=normalize({title:'对照实验｜'+(plan.task==='custom'?plan.labels.join('与'):comparisonTopics[plan.task].title),
    interaction:{validator:'field.rounds',params:{prompt:timeSources[source]+' · 单位为毫秒。'+prompt+'。',turns}}})
  activity.timing={kind:'comparison',...plan,source,clock:timeSources[source],valuesMs:[...values]}
  return activity
}

