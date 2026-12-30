import {compareDurations,predictions} from './samples.mjs'
// Build the review from the same record exported as JSON. Course strings
// are plain text, never HTML. The open review is a snapshot of one question.
const names={USB:'USB 串口',MQTT:'独立 MQTT',virtual:'网页输入',firmware:'固件仿真'}
function node(tag,text,css=''){
  const el=document.createElement(tag)
  if(css)el.className=css
  if(text!==undefined)el.textContent=text
  return el
}
export function reviewLesson(record,save,replay){
  const panel=document.getElementById('review')
  const box=document.getElementById('reviewBody')
  const s=record.summary
  const status=s.passed===true?'已通过':s.passed===false?'需订正':'未完成'
  document.getElementById('reviewTitle').textContent=record.title
  document.getElementById('reviewSave').onclick=()=>save(record)
  document.getElementById('reviewClose').onclick=()=>panel.close()
  box.replaceChildren()
  const meta=node('div',undefined,'reviewMeta')
  meta.append(node('b',status),node('span',s.actions+' 次操作'),node('span',s.submissions+' 次提交'))
  if(s.score)meta.append(node('span',s.score))
  box.append(meta)
  if(record.experiment?.comparison) {
    const {prediction,comparison,firstCorrection,challenge}=record.experiment
    const group=node('section',undefined,'reviewData')
    group.append(node('h3','实验手账'))
    if(prediction)group.append(node('p','最初预测 · '+prediction))
    group.append(node('p',comparison.summary,'readings'))
    if(firstCorrection)group.append(node('p',firstCorrection))
    if(challenge){
      group.append(node('p','导师追问 · '+challenge.question))
      group.append(node('p',challenge.summary+'　'+(challenge.reached?'条件达成':'还需调整')))
      if(challenge.selected)group.append(node('p','我选了「'+challenge.selected+'」'+(challenge.correct?'，解释正确。':'，再想想。')+challenge.why))
    }
    group.append(node('small',record.experiment.note))
    if(replay){
      const open=node('button',firstCorrection?'回到首次错选':'回看这组参数')
      open.onclick=()=>{panel.close();replay(!!firstCorrection)}
      group.append(open)
    }
    box.append(group)
  }
  if(record.timing?.kind==='comparison'){
    const {clock,valuesMs,labels,lesson,prediction}=record.timing
    const group=node('section',undefined,'reviewData')
    group.append(node('h3','两组对照 · '+clock),node('small','关联课程 · '+lesson))
    group.append(node('p','采样前预测为「'+predictions[prediction]+'」。以下用时单位为毫秒。'))
    for(const [i,name] of labels.entries()){
      group.append(node('p',(i===0?'甲':'乙')+'组（'+name+'） '+valuesMs.slice(3*i,3*i+3).join('、'),'readings'))
    }
    if(s.passed===true){
      const {a,b,difference,outcome}=compareDurations(valuesMs)
      group.append(node('p','甲组中位数 '+a+' 毫秒，乙组 '+b+' 毫秒。'+predictions[outcome]+'，相差 '+difference+
        ' 毫秒。'+(outcome===prediction?'观察与预测一致。':'原预测需修正。')))
    }
    group.append(node('small','起止时刻由操作者按键标记。每组只计三次，可交换顺序复测。'))
    box.append(group)
  }else if(record.timing){
    const {clock,valuesMs,targetMs,toleranceMs}=record.timing
    const group=node('section',undefined,'reviewData')
    group.append(node('h3','按键时长 · '+clock),node('p',valuesMs.map(v=>v+' ms').join('　'),'readings'))
    group.append(node('small','目标 '+targetMs+' 毫秒，允许相差 '+toleranceMs+' 毫秒。按原始采集顺序显示。'))
    if(s.passed===true){
      const sorted=valuesMs.toSorted((a,b)=>a-b)
      const hits=valuesMs.filter(v=>Math.abs(v-targetMs)<=toleranceMs).length
      group.append(node('p','从小到大为 '+sorted.join('、')+' 毫秒。中位数 '+sorted[2]+' 毫秒，极差 '+
        (sorted[4]-sorted[0])+' 毫秒，达标 '+hits+' 次。'))
    }
    box.append(group)
  }
  const model=record.actions.findLast(row=>row.modelReadings)
  if(model){
    const group=node('section',undefined,'reviewData')
    group.append(node('h3','模型读数'),node('p',model.modelReadings,'readings'),node('small','由 Godot 课堂模型计算，未接入物理量测量仪器。'))
    box.append(group)
  }
  if(record.actions.length){
    const list=node('ol',undefined,'steps')
    list.start=s.actions-record.actions.length+1
    for(const row of record.actions){
      const li=node('li')
      li.append(node('span',names[row.source]+' · '+(row.atMs/1000).toFixed(1)+' 秒','tag'))
      li.append(node('b',row.label.trim()))
      if(row.action!=='submit')li.append(node('p',row.question))
      if(row.feedback)li.append(node('small',row.feedback))
      list.append(li)
    }
    box.append(node('h3','已确认的课堂操作'),list)
  }
  if(record.environment.length){
    const last=record.environment.at(-1)
    box.append(node('p','光照共确认 '+s.confirmedSamples+' 条。末次为 '+last.relativeLight+'%（'+names[last.source]+'，相对值）。'))
  }
  if(s.disconnects||s.retries)box.append(node('small','课堂 MQTT 断开 '+s.disconnects+' 次，操作重试 '+s.retries+' 次。'))
  if(record.truncated)box.append(node('small','超过存储上限，仅保留末尾 300 次操作和 200 条光照记录。'))
  box.append(node('small','来源标记表示输入通道。固件仿真使用模拟电路。时刻从本题载入开始计算。','reviewNote'))
  panel.showModal()
  panel.scrollTop=0
}
