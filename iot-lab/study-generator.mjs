import {fieldInteraction,fieldLab,stationPlan} from '../architecture/ai-learning-loop/course/field-plan.mjs'
import {labFor,experimentFor} from '../architecture/ai-learning-loop/course/simulations.mjs'
import {selectApproach} from '../architecture/ai-learning-loop/course/lesson-planning.mjs'
import {modelFrames,modelQuiz,measurement} from '../world-design-app/public/classroom-models.js'
import {studyPlan} from './public/study-plan.mjs'
import {exampleLesson} from '../webreact/src/features/classroom/examples.mjs'
import {assembleLesson,checkDraft,lessonInput,questionActivity,spec,system} from '../webreact/src/features/classroom/design.mjs'
import {reviewQuestions,reviewTeaching} from '../webreact/src/features/classroom/review.mjs'
export {reviewQuestions}
export {requestFor} from '../webreact/src/features/classroom/design.mjs'

export function compileStudy(input,draft,source='model') {
  const checked=checkDraft(draft)
  const {game}=checked
  return studyPlan(assembleLesson(input,checked,fieldInteraction({mode:game.mode,count:3},game),source))
}

function modelTask(lab,variant) {
  const {prompt,options,answer,feedback}=modelQuiz(lab,variant)
  return questionActivity(prompt,options,answer,feedback[answer])
}

// Use the existing classroom model for every numeric result, including the
// warm-up and the transfer question. No generated formula runs on the device.
export function simulationStudy(input) {
  const {topic,level}=input
  const lab=labFor(topic,experimentFor(topic)) || fieldLab(topic)
  // A shared keyword is not enough to teach a comparison or a custom variant.
  if (!lab || input.notes || /区别|异同|对比|比较.*(?:与|和)|中位数|众数|加权|[0-9]\s*(?:V|伏|Ω|欧|厘米|cm|秒|m\b|度)|(?:一次函数|直线斜率).*(?:二次函数|抛物线)|(?:二次函数|抛物线).*(?:一次函数|直线斜率)/i.test(topic)) return null
  const binary=lab.model==='binary'
  // An instrument is only valid if it answers this question. Leave neighbouring
  // problems and explicit variants to the topic author.
  if (binary && /重复|边界|左侧第|右侧第|第一个|最后一个|复杂度|源码|代码|递归|降序|小数|插入|无序|旋转|lower.bound|upper.bound/i.test(topic)) return null
  if (lab.model==='pendulum-period' && /大摆角|阻尼|质量|振幅|能量|复摆|引力|加速度/.test(topic)) return null
  const chosen=selectApproach({courseName:topic,educationLevel:'middle'},lab.model)
  const plan=stationPlan(chosen,lab,'middle',20,topic)
  if (!binary && plan.mode!=='simulation') return null
  const challenge=level==='challenge', easy=level==='start'
  const target=easy?6:challenge?15:9
  const game=binary?fieldInteraction({mode:'binary'},{target,prompt:'每次比较中点，观察亮灯范围怎样缩小。'}):fieldInteraction(plan)
  const spec=binary?lab:{...lab,...plan.params}
  const frames=modelFrames(spec)
  if (!frames?.length) return null
  const {variable,observable,controls}=spec
  const [a,b,c]=frames
  const content=binary?{
    goal:'能在升序序列中比较中点和目标，每轮排除一段不可能的区间。',
    cards:[
      {title:'先确定搜索范围',body:'编号从小到大排列。保留可能包含目标的闭区间，把左右端点相加，除以二并向下取整。黄灯指向中点。',example:a.label+'，'+a.change+'。'+a.detail},
      {title:'下一轮不再比较旧中点',body:'目标较小时只保留中点左边，较大时只保留右边。每次排除的都包括已经比较过的中点，找到时就停止。',example:b.label+'，'+b.change+'。'+b.detail}
    ],pitfall:'直接把已经排除的中点当作新端点，可能让区间一直不变。更新时记得加一或减一。',
    recall:'把升序编号打乱后，为什么不能再根据一次比较直接丢掉半边？',
    reference:'二分查找利用了有序性。若中点左边也可能有比中点大的数，就不能只凭一次比较排除整段。',
    next:'二分查找如何处理重复元素'
  }:{
    goal:'用三组数据解释'+variable+'和'+observable+'的关系，并在新条件下推算结果。',
    cards:[
      {title:'先控制条件',body:'保持这些条件不变，才能单独比较'+variable+'的影响。'+controls+'。',example:a.label+'。'+a.detail},
      {title:'改变一项，比较结果',body:'把第二组和第三组放在一起，按同一规则求出'+observable+'。先看数值，再检查变化是否一直同向。',example:b.label+'。'+b.detail+' '+c.label+'。'+c.detail}
    ],pitfall:lab.boundary||'这个模型只改变'+variable+'。如果其他条件也变了，就不能把结果的变化只归因于这一项。',
    recall:'换一个新的例子，说明你怎样比较'+variable+'对'+observable+'的影响。',
    reference:'先固定条件（'+controls+'），再选择两组不同的'+variable+'。例如，'+a.detail+' 对照 '+c.detail,
    next:variable+'与'+observable+'的关系在什么条件下不再适用'
  }
  return studyPlan({format:'hewan-study/1',topic,level,source:'local',capabilities:['planner'],
    ...content,
    activities:[modelTask(spec,easy?0:1),{interaction:game},modelTask(spec,challenge?3:2)]})
}

export function classroomReadings(plan) {
  const {validator,params}=plan.activities[1].interaction
  if (validator!=='experiment.comparison')return null
  return params.values.map(value=>{
    const label=measurement(params.model,value)
    const result=Number(label.match(/-?\d+(?:\.\d+)?/)[0])
    return {value,result,label}
  })
}

export async function generateStudy(input,complete,signal,linkedStudy) {
  signal.throwIfAborted()
  const example=!input.notes && input.level==='start' && exampleLesson(input.topic)
  if (example) return example
  const fixed=simulationStudy(input)
  if (fixed) return fixed
  if(linkedStudy)return linkedStudy(input,signal)
  let correction=''
  for (let turn=0;turn<3;turn++) {
    signal.throwIfAborted()
    const draft=await complete({system,user:lessonInput(input,correction),schema:spec,signal})
    signal.throwIfAborted()
    let plan
    try {plan=compileStudy(input,draft)}
    catch {correction='\n上次结构检查未通过。重新出题。game 用 rounds，三个不同问题，每项都必须有内容不同的 right、wrong 和详细 why。不要带序号。';continue}
    const issue=await reviewQuestions(plan,input.notes,complete,signal) ||
      await reviewTeaching(checkDraft(draft),input,complete,signal)
    if (!issue) {
      // This curated prompt has a matching physical bench. Keep the reviewed
      // introduction and transfer question. Only the trusted solver defines
      // the controlled experiment, never a formula sent by the gateway.
      if(input.topic==='撬石块为什么能省力'&&!input.notes) {
        const bench=simulationStudy({topic:'杠杆平衡',level:input.level,notes:''})
        if(bench)plan=studyPlan({...plan,activities:[plan.activities[0],bench.activities[1],plan.activities[2]]})
      }
      return plan
    }
    correction='\n请改正上次课程中的问题。使用全新的具体情境，game 选择 rounds，逐项确保只有一个答案合理。复核反馈为 '+issue
  }
  throw Error('生成的题目没有通过完整性或答案复核。请补充课本中的关键条件再试。')
}
