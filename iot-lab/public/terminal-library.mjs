import {levels,studyPlan} from './study-plan.mjs'

// Edited from a reviewed DeepSeek lesson. This copy is always available offline.
// Keep the same validated activities, units and solver as a live three-step course.
function question(prompt,answers,correct,success,failure) {
  const options=answers.map((text,index)=>({
    id:'pick-'+(index+1),text,correct:index===correct,
    diagnosis:index===correct?'核对两侧的力矩。':'先看哪一侧的力臂更长，检查是否把比值颠倒了。',
    remedy:index===correct?success:failure
  }))
  return {interaction:{validator:'choice',params:{prompt,options,success,failure}}}
}

export function leverLesson() {
  return studyPlan({
    format:'hewan-study/1',topic:'撬石块为什么能省力',level:'practice',source:'local',
    goal:'能判断撬棒何时省力，并根据两侧的力臂计算保持平衡所需的力。',
    cards:[
      {title:'先找支点，再量力臂',
        body:'撬棒绕支点转动。力臂是支点到力的作用线的垂直距离。这里假设轻杆水平，两侧的力都竖直向下，作用点到支点的距离就等于力臂。',
        example:'支点一侧，石块压在离支点 0.3 米处。另一侧，手按在离支点 0.9 米处。动力臂就是阻力臂的 3 倍。'},
      {title:'同一块石头，怎样更省力',
        body:'忽略杆重和摩擦，平衡时动力 × 动力臂 = 阻力 × 阻力臂。保持阻力和阻力臂不变，动力臂越长，所需的动力越小。',
        example:'石块向下压撬棒的力为 400 牛，阻力臂为 0.4 米。动力臂为 0.8 米时，按下撬棒需要 400 × 0.4 ÷ 0.8 = 200 牛。'}
    ],
    pitfall:'省力也要多移动一段距离。把石块抬高同样的高度时，手要走更长的路。理想杠杆能省力，但不能省功。',
    recall:'要把石块撬起，为什么把手移到离支点更远的位置通常更省力？什么情况下不能直接用杆长来算力臂？',
    reference:'在水平轻杆上竖直向下按，手离支点越远，动力臂越长。阻力矩不变时，平衡所需的动力就越小。斜着用力时，要量支点到力的作用线的垂直距离。',
    next:'手的位置不变，斜着按和垂直于杆按，哪一种更省力？',
    activities:[
      question('一根水平轻杆两侧竖直受力，忽略摩擦。阻力臂为 0.5 米，动力臂为 1.5 米。平衡时动力是阻力的几倍？',
        ['三分之一倍','三倍'],0,'动力臂是阻力臂的 3 倍。两侧力矩相等，动力只需阻力的三分之一。',
        '平衡时动力与阻力的比等于阻力臂与动力臂的比。0.5 ÷ 1.5 得三分之一。'),
      {interaction:{validator:'experiment.comparison',params:{
        prompt:'先预测，再改变右臂长度，比较平衡所需的右侧力。',
        model:'lever',values:[5,10,20],variable:'右臂长度',observable:'平衡所需的右侧力',
        controls:'水平轻杆，左侧 2 N 距支点 10 cm，两力均竖直向下',inputUnit:'cm',resultUnit:'N'
      }}},
      question('用水平轻撬棒托住石块，忽略摩擦。石块竖直向下压棒的力为 600 牛，阻力臂为 0.25 米。另一端竖直下按，动力臂为 1 米。平衡时要用多大的力？',
        ['2400 牛','150 牛'],1,'平衡时两侧的力矩相等。600 × 0.25 ÷ 1 = 150 牛。',
        '动力臂是阻力臂的 4 倍，所需的动力是阻力的四分之一。600 ÷ 4 = 150 牛。')
    ]
  })
}

const key='hewan.terminal.lessons.v1'
const limit=6
// Only an explicit save stores a sanitized course. Reading never requires a network.
export function savedLessons(storage) {
  const plans=JSON.parse(storage.getItem(key)??'[]')
  if(!Array.isArray(plans)||plans.length>limit)throw Error('invalid library')
  return plans.map(studyPlan)
}

export function updateLessons(storage,plan,remove=false) {
  const items=savedLessons(storage)
  const checked=studyPlan(plan)
  const index=items.findIndex(item=>JSON.stringify(item)===JSON.stringify(checked))
  if(remove) {
    if(index!==-1)items.splice(index,1)
  } else {
    if(index!==-1)return '这堂课已在离线课本中。'
    if(items.length>=limit)return '课本已满。请先导出并移除不再需要的课。'
    items.unshift(checked)
  }
  storage.setItem(key,JSON.stringify(items))
  return remove?'已从本机移除。':'已存到本机，可断网重学。'
}

export function openLibrary(current,open) {
  const dialog=document.getElementById('lessonLibrary')
  const list=document.getElementById('lessonList')
  const status=document.getElementById('libraryNotice')
  const save=document.getElementById('librarySave')
  const render=message=>{
    status.textContent=message
    list.replaceChildren()
    save.hidden=!current
    const add=(plan,demo=false)=>{
      const row=document.createElement('div')
      const label=document.createElement('strong')
      label.textContent=plan.topic
      const info=document.createElement('small')
      info.textContent=demo?'演示课 · 杠杆平衡':levels[plan.level]
      const start=document.createElement('button')
      start.textContent='开始学习'
      start.onclick=()=>{
        try {
          open(studyPlan(plan),demo?'离线演示课':'离线课本')
          dialog.close()
        } catch {status.textContent='无法打开课程。请先导出当前记录，刷新终端后重试。'}
      }
      row.append(info,label,start)
      if(!demo) {
        const drop=document.createElement('button')
        drop.textContent='移除'
        drop.onclick=()=>{
          drop.textContent='确认移除'
          drop.onclick=()=>change(plan,true)
        }
        row.append(drop)
      }
      list.append(row)
    }
    add(leverLesson(),true)
    try {for(const plan of savedLessons(localStorage))add(plan)}
    catch {status.textContent='无法读取已存课程。仍可使用演示课或导入课程包。';save.hidden=true}
  }
  const change=(plan,remove)=>{
    try {render(updateLessons(localStorage,plan,remove))}
    catch {status.textContent='未能更新本机课本。请检查存储权限或使用「导出课程包」。'}
  }
  save.onclick=()=>change(current,false)
  render('')
  dialog.showModal()
}
