import {connectFocusCue} from './focus-cue.mjs'
import {diagnostics} from './diagnostics.mjs'
import { LabSession } from './session.mjs'
import { importActivities, normalize } from './import.mjs'
import { mountBoard } from './board.mjs'
import { connectWiFi } from './radio.mjs'
import { connectUSB, ledPattern } from './serial.mjs'
import { timingDialog } from './timing.mjs'
import { reviewLesson } from './review.mjs'
import { modelLab } from './model-lab.mjs'
import {instrumentKit} from './instruments.mjs'
import { StudyRun, studyPlan, steps as studySteps, advice as studyAdvice } from './study-plan.mjs'
import {studyJourney} from './journey.mjs'
const $=id=>document.getElementById(id)
const show=(id,value)=>$(id).textContent=value
const deviceMode=new URLSearchParams(location.search).get('terminal')
const terminal=document.body.classList.contains('terminal')
const touchOnly=deviceMode==='standalone'
let heyuTimer
function guideMessage(message,mood='idle'){
  const root=$('heyu')
  const bubble=$('heyuBubble')
  if(!root||!bubble)return
  bubble.textContent=message
  root.dataset.mood=mood
  clearTimeout(heyuTimer)
  if(mood!=='idle') heyuTimer=setTimeout(()=>{root.dataset.mood='idle'},4200)
}
function notice(msg='') {
  show('notice',msg)
  $('notice').hidden=!msg
  $('notice').classList.toggle('error',!!msg&&!/^(本地读取|已在本页导入|这堂课完成了|已生成)/.test(msg))
  if(msg)guideMessage(msg,/失败|错误|断开|未连接/.test(msg)?'alert':'info')
}
function fault(msg) {
  show('reason',msg)
  $('fault').hidden=!msg
}
$('reload').onclick=()=>location.reload()
function expand(on) {
  document.body.classList.toggle('expanded',on)
  const label=on?'返回交互台':'放大课堂'
  show('expand',label)
  $('expand').setAttribute('aria-label',label)
  $('expand').setAttribute('aria-pressed',String(on))
}
$('expand').onclick=()=>expand(!document.body.classList.contains('expanded'))
const models=modelLab({choose,guide:guideMessage,save:saveEvidence,create:addModelCourse,
  canAdvance:()=>studyRun?.index===1&&session.screen?.ok===true,
  advance:()=>$('studyNext').click(),onNote:syncExperiment})
$('heyuTrigger').onclick=()=>{
  const root=$('heyu')
  const open=root.dataset.open==='true'
  root.dataset.open=String(!open)
  $('heyuTrigger').setAttribute('aria-expanded',String(!open))
  if(!open)guideMessage(models.hint()||'我会陪你观察场景、灯环和设备回传。遇到问题就点我。','welcome')
}
function log(msg) {
  const li=document.createElement('li')
  li.textContent=new Date().toTimeString().slice(0,8)+'  '+msg
  $('log').prepend(li)
  if($('log').children.length>30) $('log').lastChild.remove()
  show('last',msg)
}
const courses=await fetch('/api/courses').then(r=>{
  if(!r.ok)throw Error('加载课程失败')
  return r.json()
}).catch(()=>{fault('课程加载失败，请确认本地服务正在运行。');return []})
if(!window.mqtt)fault('缺少通信组件。请重新启动实验室。')
const baseCount=courses.length
const manual=[]
function listCourses() {
  $('course').replaceChildren(...courses.map((c,i)=>new Option(c.title,i)))
}
listCourses()
let cursor=0,screen=null,usb=null,radio=null,board=null,hasSensor=false
const room='hewan/'+crypto.randomUUID()+'/'
const active=new Set()
function counts() {
  const r=session.record
  // Only samples acknowledged by Godot advance the light sensor experiment.
  let phase=0,source=''
  for(const {relativeLight:v,night,source:link} of r.environment) {
    if(link!==source){source=link;phase=0}
    if(phase===3)continue
    if(night&&v<30)phase=1
    else if(phase===1&&night&&v>=30&&v<=55)phase=2
    else if(!night&&v>55)phase=phase===2?3:0
  }
  show('beacon',['① 降至 30% 以下，观察航标','② 回到 30%–55%，观察灯是否保持亮起','③ 超过 55%，观察航标熄灭','✓ 完成光控实验 · 不同开关阈值能避免灯光频繁闪烁'][phase])
  show('counter','已确认 '+r.total+' 次操作'+(touchOnly?'':' · 串口 '+r.usb+' 次')+(r.firmware?' · 固件仿真 '+r.firmware+' 次':'')+(r.wireless?' · 独立节点 '+r.wireless+' 次':'')+' · 光照 '+r.samples+' 条')
  $('showReview').disabled=$('save').disabled=!(r.total||r.samples||r.timing)||session.waiting||!!session.frame?.busy
}
const session=new LabSession({send,display,sky:night=>{show('day',night?'夜晚':'白天');counts()},log,notice,change:enable})
let studyRun=null
let studyCourses=[]
let studyAbort=null
let shownCards=null
const studyDialog=$('studyCreate')
const studyForm=$('studyForm')
const studyGuide=$('studyGuide')
const journey=studyJourney($('studyJourney'),$('studyReceipt'))
let openAfterLoad=false
function addModelCourse(lesson) {
  let index=courses.findIndex(c=>c.title===lesson.title&&JSON.stringify(c.interaction)===JSON.stringify(lesson.interaction))
  if(index<0) {
    if(courses.length>=3000)return notice('本页活动过多，请先下载题目，刷新后再导入。')
    manual.push(lesson)
    index=courses.push(lesson)-1
    listCourses()
  }
  $('course').value=String(index)
  notice()
  loadCourse(true)
  return courses[index]
}
function activeDevice(){
    if(usb&&!usb.hasTiming||radio?.connected&&!radio.hasTiming){
      notice('设备未声明计时能力。请更新配套固件，或断开设备使用网页计时。')
      return null
    }
    if(board){
      if(!board.ready||!radio?.connected){notice('仿真板尚未接入，请等待握手完成。');return null}
      return {source:'firmware',send:key=>board.input(key),pixels:()=>board.pixels}
    }
    return {source:usb?'USB':radio?.connected?'MQTT':'virtual'}
}
function showOnBoard(view){
    if(usb)usb.render(view,0)
    if(radio?.connected)radio.render(view,0)
}
const labInfo=await fetch('/api/lab').then(r=>r.ok?r.json():null).catch(()=>null)
const focusCue=connectFocusCue(session,()=>({usb,radio,board,cursor}),window,labInfo?.parentOrigins,
  activity=>addModelCourse(normalize({title:activity.title,interaction:activity.interaction})))
const inspection=diagnostics({
  device:activeDevice,display:showOnBoard,restore:reflect,notify:notice,
  save:data=>saveEvidence(data,'河湾设备检查')
})
const clock=timingDialog({
  lesson:()=>session.activity.timing?.lesson||session.activity.title,
  device:activeDevice,display:showOnBoard,
  restore:reflect,
  create:lesson=>{
    const old=courses.findIndex(c=>c.timing&&c.timing.kind===lesson.timing.kind)
    if(old>=0){
      manual[manual.indexOf(courses[old])]=lesson
      courses[old]=lesson
    }else{
      manual.push(lesson)
      courses.push(lesson)
    }
    listCourses()
    $('course').value=String(courses.indexOf(lesson))
    notice()
    loadCourse()
  },
  notify:notice,log
})
function labRecord(){
  const record=session.record.export()
  if(models.book?.entry)record.experiment=models.book.export()
  return record
}
$('showReview').onclick=()=>{
  const log=models.book
  reviewLesson(labRecord(),saveEvidence,wrong=>models.revisit(log,wrong))
}
$('save').onclick=()=>saveEvidence(labRecord())
function saveEvidence(evidence,title='河湾课堂记录'){
  const file=new Blob([JSON.stringify(evidence,null,2)],{type:'application/json;charset=utf-8'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file)
  link.download=title+'-'+new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+(evidence.revision?'-'+evidence.revision:'')+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function client(name,topic) {
  const c=mqtt.connect('ws://'+location.host+'/mqtt',{clientId:name+crypto.randomUUID().slice(0,12),
    reconnectPeriod:1400,clean:true,queueQoSZero:false,resubscribe:false})
  c.on('connect',()=>c.subscribe(room+topic,{qos:1},(e,grants)=>{
    if(e||grants?.some(g=>g.qos>2)) return notice('订阅失败，请刷新重试。')
    active.add(name)
    updateNetwork()
  }))
  c.on('error',()=>log('连接中断 · '+name))
  c.on('close',()=>{active.delete(name);updateNetwork()})
  c.on('message',(t,b)=>{
    if(!t.startsWith(room))return
    let packet
    try {packet=JSON.parse(b.toString())}catch{return}
    session.receive(t.slice(room.length),packet)
  })
  return c
}
const game=client('game','event/+')
const dial=client('dial','binding/dial')
const light=client('light','binding/light')
function send(path,data) {
  const c=path==='event/dial'?dial:path==='event/light'?light:game
  if(c.connected) c.publish(room+path,JSON.stringify(data),{qos:1,retain:false})
}
function updateNetwork() {
  const online=active.size===3
  if(!online)inspection.abort()
  if(!online)clock.abort('课堂通信已断开。恢复后请重新采一组。')
  show('network',terminal?(online?'本机课堂已连接':'课堂重连中'):online?'MQTT 已连接':'MQTT '+active.size+'/3')
  $('network').classList.toggle('up',online)
  session.network(online)
  guideMessage(online?(touchOnly?'课堂准备好了。点选模型或下方答案就能开始。':'通信链路已接通。可以开始操作旋钮和灯环了。'):'我正在等课堂通信恢复，先别急着提交。',online?'ready':'alert')
}
function enable() {
  counts()
  focusCue.sync()
  const blocked=!session.canAct
  models.sync(!blocked)
  for(const btn of document.querySelectorAll('#choices button,#dial button')) btn.disabled=blocked
  $('diagnostics').hidden=!(usb||radio?.connected)
  $('diagnostics').disabled=blocked||$('local').disabled
  $('reset').disabled=!session.ready
  $('timing').disabled=blocked||$('local').disabled||$('serial').disabled&&!radio
  for(const el of [$('light'),$('dark'),$('bright')]) el.disabled=!session.online||!session.ready||hasSensor
  if(session.ready&&!session.screen){
    models.clear()
    if(screen){
      screen=null
      radio?.render(null,0)
      cursor=0
      $('choices').replaceChildren()
      show('head','正在切换课程…')
      show('feedback','等待游戏面板')
      show('detail','')
      $('prompt').hidden=true
      show('mode','等待下发')
      show('prog','正在切换')
      show('mid','···')
      $('circle').querySelectorAll('i').forEach(el=>el.remove())
    }
    show('engine','正在同步')
    $('engine').classList.remove('up')
  }
}
function loadCourse(openModel=false){
  focusCue.clear()
  openAfterLoad=openModel
  const course=courses[Number($('course').value)]
  if(studyRun && course!==studyCourses[studyRun.index]) { studyRun=null; studyCourses=[] }
  session.load(course)
  syncStudyGuide()
  if(course?.title)guideMessage('已切换到“'+course.title+'”。先读一遍任务，再让设备帮你验证。','info')
}
function studyCard(card, finished, showPicture) {
  const article=document.createElement('article'); article.className='study-card'
  const title=document.createElement('b'); title.textContent=card.title
  const body=document.createElement('p'); body.textContent=card.body
  const example=document.createElement('small'); example.textContent=(finished?'再想一步 · ':'例子 · ')+card.example
  article.append(title,body,example)
  if (card.visual && showPicture) {
    import('./course-picture.mjs').then(({coursePicture})=>{
      if (!article.isConnected) return
      const picture=coursePicture(card)
      if (picture) title.after(picture)
    }).catch(()=>{}) // The explanation works offline even without the renderer.
  }
  return article
}
function syncStudyGuide(){
  $('studyPack').hidden=!studyRun
  if(!studyRun){
    studyGuide.hidden=true
    if(shownCards) $('studyCards').replaceChildren()
    shownCards=null
    return
  }
  studyGuide.hidden=false
  const plan=studyRun.plan
  const index=studyRun.index
  const passed=session.screen?.ok===true && courses[Number($('course').value)]===studyCourses[index]
  const final=index===studyCourses.length-1
  const finished=final && passed && studyRun.completedRevision===session.record.version
  $('studyTitle').textContent=plan.topic
  $('studyStep').textContent=finished?'学习回顾':studySteps[index]
  $('studyKicker').textContent=plan.level==='start'?'独立自学 · 从例子开始':plan.level==='challenge'?'独立自学 · 挑战边界':'独立自学 · 巩固应用'
  $('studyGoal').textContent=finished?'三步已完成。'+plan.recall:index===0?'学习目标 · '+plan.goal:index===1?'动手任务 · '+plan.activities[1].interaction.params.prompt:'迁移任务 · 换一个情境检验是否真的理解。'
  $('studyExplanation').querySelector('summary').textContent=finished?'核对答案与延伸问题':'讲解与易错点'
  // Waiting for a reading or choosing an answer must not reset the active pin.
  if(shownCards?.plan!==plan || shownCards.index!==index || shownCards.finished!==finished) {
    shownCards={plan,index,finished}
    const cards=finished?[{title:'参考答案',body:plan.reference,example:plan.next}]:plan.cards
    $('studyCards').replaceChildren(...cards.map(card=>studyCard(card,finished,index!==2)))
    $('studyExplanation').scrollTop=0
  }
  $('studyPitfall').textContent='易错点 · '+plan.pitfall
  $('studyNext').disabled=!passed||finished
  $('studyNext').textContent=finished?'已完成学习':final?'完成学习':'完成本步，进入下一步'
  $('studySave').disabled=!studyRun.history.length&&!session.record.total
  syncExperiment()
}
function syncExperiment(){
  const active=studyRun?.index===1
  const log=active?models.book:studyRun?.experiment
  $('studyExperiment').hidden=!log||!active&&!log.entry
  if(!log)return
  $('studyCorrection').hidden=!log.missed
  show('studyBench',active?'操作模型':'回看实验')
  const result=log.currentChallenge
  const marker=result?.correct?' · 解释正确':result?.reached?' · 已达标':''
  show('studyReading',log.summary?log.summary+marker:log.spec.title+' · '+(log.prediction?'已预测「'+log.prediction+'」':'先观察，再试一试'))
  $('studyBench').onclick=()=>active?$('openModel').click():models.revisit(log)
  $('studyCorrection').onclick=()=>models.revisit(log,true)
}
function startGeneratedStudy(plan,origin=''){
  const match=courses.findIndex((item,i)=>item.title===plan.activities[0].title&&
    plan.activities.every((step,offset)=>JSON.stringify(step)===JSON.stringify(courses[i+offset])))
  if(match<0&&courses.length>2997)throw Error('本页活动过多，请刷新后再开课。')
  if(origin)cancelStudy()
  studyRun=new StudyRun(plan)
  studyRun.origin=origin
  const start=match<0?courses.length:match
  if(match<0){
    manual.push(...plan.activities)
    courses.push(...plan.activities)
    listCourses()
  }
  studyCourses=courses.slice(start,start+3)
  $('course').value=String(start)
  syncStudyGuide()
  loadCourse()
  if(origin)journey.offline(origin)
  notice((origin?'已在本页导入':'已生成')+'“'+plan.topic+'”。先看讲解，再完成第一步。')
  if(terminal) {
    notice()
    $('studyExplanation').open=true
    $('studyExplanation').scrollTop=0
    window.scrollTo(0,0)
  }
}
function downloadStudy(prefix,data){
  const file=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'})
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file)
  link.download=prefix+data.topic.replace(/[\\/:*?"<>|]/g,'_').slice(0,36)+'.json'
  link.click(); setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
function cancelStudy(){
  studyAbort?.abort()
  studyAbort=null
  $('studyGenerate').disabled=false
}
async function generateStudy(){
  if(studyAbort)return
  const topic=$('studyTopic').value.trim()
  const level=$('studyLevel').value
  const notes=$('studyNotes').value
  if(!topic){$('studyCreateStatus').textContent='请先输入想学习的课题。';$('studyTopic').focus();return}
  $('studyGenerate').disabled=true
  $('studyCreateStatus').textContent='正在准备这堂课，等待时可以取消。'
  const control=studyAbort=new AbortController()
  const trip=journey.start({hasNotes:!!notes.trim()})
  try {
    const response=await fetch('/api/study-plan',{method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'generate'},body:JSON.stringify({topic,level,notes}),signal:control.signal})
    control.signal.throwIfAborted()
    trip.response(response.status)
    const data=await response.json()
    control.signal.throwIfAborted()
    if(!response.ok)throw Error(data?.error||'生成失败，请稍后重试。')
    trip.check()
    const plan=studyPlan(data?.plan)
    trip.open(plan.source)
    startGeneratedStudy(plan)
    trip.done()
    studyDialog.close()
  } catch(err) {
    trip.fail(control.signal.aborted)
    if(studyAbort===control)show('studyCreateStatus',err instanceof SyntaxError?'课程响应不完整，请重试。':
      err instanceof TypeError?'无法读取课程，请检查连接后重试。':err.message)
  } finally {
    if(studyAbort===control){
      studyAbort=null
      $('studyGenerate').disabled=false
    }
  }
}
$('newStudy').onclick=()=>{journey.reset();studyDialog.showModal();$('studyCreateStatus').textContent='';if(!terminal)setTimeout(()=>$('studyTopic').focus(),0)}
studyDialog.oncancel=cancelStudy
studyForm.addEventListener('input',()=>{if(!studyAbort)journey.reset()})
studyForm.addEventListener('submit',event=>{event.preventDefault();generateStudy()})
$('studyCreateClose').onclick=$('studyCancel').onclick=()=>{cancelStudy();studyDialog.close()}
$('studySave').onclick=()=>{
  if(!studyRun)return
  const report=studyRun.report(session.record)
  const log=studyRun.experiment??models.book
  if(log?.entry)report.experiment=log.export()
  downloadStudy('河湾自学报告-',report)
}
$('studyPack').onclick=()=>{if(studyRun)downloadStudy('河湾课程包-',studyPlan(studyRun.plan))}
$('studyNext').onclick=()=>{
  if(!studyRun||$('studyNext').disabled)return
  studyRun.archive(session.record)
  if(studyRun.index===1)studyRun.experiment=models.book
  if(studyRun.index>=studyCourses.length-1){
    studyRun.completedRevision=session.record.version
    syncStudyGuide()
    $('studyExplanation').open=true
    $('studyExplanation').scrollTop=0
    if(!terminal)notice('这堂课完成了。可以导出学习报告，或在上方输入新的课题。')
    guideMessage(studyAdvice(studyRun.confidence?.index,session.record.outcome),'success')
    return
  }
  studyRun.index++
  if(terminal)window.scrollTo(0,0)
  $('course').value=String(courses.indexOf(studyCourses[studyRun.index]))
  loadCourse()
}
loadCourse()
let roaming=terminal,home=0,lastView=''
if(terminal) {
  show('roam','码头课堂')
  document.querySelector('.layout').append(studyGuide)
  show('brandSubtitle','学习终端')
  document.querySelector('.study-form-intro').textContent='内置实验可离线完成。其他课题和附加材料会发给 DeepSeek，请勿填写个人信息。'
  $('terminalCheck').hidden=false
  if(touchOnly) {
    document.querySelector('.model-author small').textContent='拖动滑块调整参数。自由探索不计分。'
    $('openLibrary').hidden=false
    if(new URLSearchParams(location.search).get('preview')==='1')
      show('libraryPrivacy','当前是电脑预览，保存的课只在本次预览中可用。请导出课程包留存。')
    $('libraryClose').onclick=()=>$('lessonLibrary').close()
    $('openLibrary').onclick=async()=>{
      try {
        const {openLibrary}=await import('./terminal-library.mjs')
        openLibrary(studyRun?.origin==='离线演示课'?null:studyRun?.plan,startGeneratedStudy)
      } catch {notice('课本加载失败。请检查终端安装包，或直接导入课程包。')}
    }
  }
  $('faultCheck').hidden=false
  $('faultCheck').onclick=()=>$('terminalCheck').click()
  $('studyShortcuts').hidden=false
  $('studyOnline').hidden=false
  const studyHint=()=>{
    const topic=$('studyTopic').value.trim()
    const offline=[...$('studyShortcuts').querySelectorAll('button')].some(b=>b.textContent===topic)
    if(!studyAbort)show('studyCreateStatus',$('studyNotes').value.trim()?'附加材料将交给 DeepSeek 处理。':
      offline?'可直接用内置模型生成。':topic?'系统将优先匹配内置实验，其余课题由 DeepSeek 生成。':'')
  }
  $('studyTopic').oninput=$('studyNotes').oninput=studyHint
  $('studyShortcuts').onclick=$('studyOnline').onclick=e=>{
    const button=e.target.closest('button')
    if(!button||studyAbort)return
    $('studyTopic').value=button.textContent
    journey.reset()
    studyHint()
  }
  $('terminalCheck').onclick=()=>{
    const canvas=$('game').contentDocument?.getElementById('canvas')
    const gl=canvas?.getContext('webgl2')
    const info=gl?.getExtension('WEBGL_debug_renderer_info')
    const renderer=info?gl.getParameter(info.UNMASKED_RENDERER_WEBGL):''
    show('terminalGraphics',!gl||gl.isContextLost()?'不可用':/swiftshader|llvmpipe|software/i.test(renderer)?
      '软件渲染，请检查显卡驱动':'WebGL 2 可用')
    show('terminalRenderer',renderer||'浏览器没有提供渲染器名称')
    show('terminalTouch',navigator.maxTouchPoints?('支持 '+navigator.maxTouchPoints+' 个触点'):'未检测到触摸屏')
    show('terminalSize',innerWidth+' × '+innerHeight)
    show('terminalSource',!studyRun?'独立活动':studyRun.origin||(studyRun.plan.source==='model'?'DeepSeek 生成':'内置实验'))
    $('terminalInfo').showModal()
  }
}
$('roam').onclick=()=>{
  roaming=!roaming
  if(roaming&&models.active)models.close(false)
  show('stationHint',terminal?'拖动环视 · 点选桌上模型，或在下方作答':roaming?'W A S D 移动 · 按 E 回到实验台':'拖动环视 · 滚轮缩放 · 点灯环两侧切换选项，按中间确认')
  show('roam',roaming?(terminal?'码头课堂':'回到实验台 · E'):'漫游群岛')
  if(terminal){expand(false);window.scrollTo(0,0)}
  document.body.classList.toggle('roaming',roaming)
  $('game').contentDocument?.getElementById('canvas')?.focus({preventScroll:true})
}
window.hewangLab=Object.assign(session.bridge,{
  terminal,touchOnly,
  instrumentKit:id=>JSON.stringify(instrumentKit(id)),
  instrumentTime:()=>models.elapsed,
  terminalStatus(fps,x,z,menu){
    this.terminalState={fps,x,z,menu}
    document.body.classList.toggle('world-overlay',menu)
    show('terminalFps',Math.round(fps)+' 帧/秒')
  },
  terminalDesk(study){
    if(roaming)$('roam').click()
    if(study)$('newStudy').click()
  },
  takeStation(){
    if(!screen)return ''
    const firmware=board?.ready&&radio?.connected
    const pixels=firmware?board.pixels:''
    const sample=session.record.environment.at(-1)
    const raw=JSON.stringify({
      stamp:screen.stamp,roam:roaming,home,press:session.presses,cursor,count:screen.buttons.length,
      pattern:/^[0-4]{16}$/.test(pixels)?pixels:ledPattern(screen),
      night:session.night,level:sample?sample.relativeLight+'%':'',
      source:firmware?'ESP32-S3  /  SIM':usb?'ESP32  /  USB':radio?.connected?'ESP32  /  MQTT':terminal?'HEWAN  /  TOUCH':'VIRTUAL',
      ...(models.view??{kind:'keys',run:0,playing:false})
    })
    if(raw===lastView)return ''
    return lastView=raw
  },
  stationPoints(raw){this.points=JSON.parse(raw)},
  stationEvent(action,stamp){
    if(document.querySelector('dialog[open]')||screen?.stamp!==stamp)return
    if(action==='back')return models.active?models.back():expand(false)
    if(action==='roam')return $('roam').click()
    if(roaming)return
    if(action.startsWith('instrument:')&&models.view&&!models.active){
      if(document.body.classList.contains('expanded'))expand(false)
      return $('openModel').click()
    }
    if(action==='board'||action==='light'){
      if(terminal&&action==='board'&&deviceMode==='standalone')return $('terminalCheck').click()
      if(document.body.classList.contains('expanded'))expand(false)
      const target=action==='board'?(board?'board':radio?'radio':'serial'):(board?.ready?'adc':hasSensor?'beacon':'light')
      $(target).scrollIntoView({block:'center'})
      $(target).focus({preventScroll:true})
      return
    }
    if(!session.canAct||models.replaying)return
    if(action.startsWith('robot:')&&models.view?.kind==='binary')models.chooseNumber(Number(action.slice(6)))
    else if(action.startsWith('key:'))choose(Number(action.slice(4)))
    else if(['left','right','press'].includes(action))dialInput({left:'L',right:'R',press:'P'}[action])
  }
})
$('modelHome').addEventListener('click',()=>home++)
window.hewangLab.failed=msg=>fault(String(msg||'三维课堂加载失败。'))
function startWorld(){
  if(terminal) {
    const gl=document.createElement('canvas').getContext('webgl2')
    if(!gl) {
      show('terminalBoot','此设备暂时无法显示三维群岛')
      fault('未检测到 WebGL 2。请检查系统图形驱动，在 Chromium 中开启硬件加速，重启浏览器后再试。')
      return
    }
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    $('game').addEventListener('load',()=>document.body.classList.remove('booting'),{once:true})
  }
  $('game').src='/play/index.html?world=world.shell.hewang'
}
startWorld()
setInterval(()=>session.tick(),650)
setTimeout(()=>{if(!session.ready)notice('场景加载时间较长。请确认浏览器已开启硬件加速，必要时刷新页面。')},60000)
function display(packet,observation) {
  fault('')
  if(/^(设备响应较慢|场景加载时间较长)/.test($('notice').textContent))notice()
  show('engine',terminal?'群岛已就绪':'Godot 已就绪')
  $('engine').classList.add('up')
  // The comparison board acknowledges a conclusion without echoing its index.
  // Highlight only a confirmed pick from this question, never a prediction.
  const last=session.record.actions.at(-1)
  if(session.activity.interaction.validator==='experiment.comparison' &&
    observation?.readings.every(Number.isFinite) && last?.action==='pick' &&
    last.question===packet.head && packet.buttons.some(b=>b.act==='submit')) {
    packet={...packet,buttons:packet.buttons.map(b=>({...b,on:b.act==='pick'&&b.label===last.label}))}
  }
  cursor=screen && JSON.stringify(screen.buttons)===JSON.stringify(packet.buttons)?cursor:0
  if(touchOnly&&packet.buttons.some(b=>b.on))cursor=packet.buttons.findIndex(b=>b.on)
  screen=packet
  $('choices').replaceChildren()
  for(const [i,opt] of screen.buttons.entries()){
    const btn=document.createElement('button')
    const tag=document.createElement('em')
    tag.textContent=opt.on?'✓':String(i+1).padStart(2,'0')
    btn.append(tag,document.createTextNode(opt.label))
    btn.className=(opt.on?'picked ':'')+opt.act
    btn.onclick=e=>{if(e.detail<2)choose(i)}
    $('choices').append(btn)
  }
  $('circle').querySelectorAll('i').forEach(el=>el.remove())
  screen.leds.forEach((color,i)=>{
    const el=document.createElement('i')
    el.className=color
    el.style.transform='translate(-50%,-50%) rotate('+i*22.5+'deg) translateY(-38px)'
    $('circle').append(el)
  })
  show('mid',screen.ok===true?'✓':screen.ok===false?'×':screen.span?.[2]??'·')
  show('mode',screen.mode)
  const params=session.activity.interaction.params
  const helper=screen.stage==='explore'?params.exploration.context:params.prompt
  const context=screen.stage==='explore'&&params.exploration.kind==='logic'?
    helper+'  P 表示'+params.exploration.p+'，Q 表示'+params.exploration.q+'。':helper
  show('prompt',context)
  $('prompt').hidden=packet.ok===true||!helper||screen.head===context
  show('head',screen.head)
  show('prog',screen.progress)
  show('range',screen.span?'区间 '+screen.span[0]+' – '+screen.span[1]+'  ·  黄灯为中点':screen.ok===true?'已通过':screen.ok===false?'需要调整':touchOnly?'轻触选项作答':'旋钮选择 · 按下确认')
  show('detail',screen.detail===helper?'':screen.detail)
  show('feedback',[screen.feedback,screen.score].filter(Boolean).join('\n')||(terminal?'轻触选项即可作答。':'点击选项，或用 ← → 选中后按回车。'))
  $('feedback').className=screen.ok===true?'good':screen.ok===false||screen.feedback.startsWith('再想')?'warn':''
  guideMessage(screen.ok===true?'完成得很好。把这次结果和灯环状态一起记下来吧。':screen.ok===false?'再观察一次题目条件，河羽陪你重新试。':touchOnly?'看看桌上的模型，轻触下方选项作答。':'先看灯环颜色，再用旋钮选中答案。',screen.ok===true?'success':screen.ok===false?'alert':'info')
  log('↓ binding/dial · v'+packet.rev+' #'+packet.seq+' · '+screen.mode+' · '+screen.progress+(screen.ok===true?' · 通过':''))
  models.show(packet,observation,session.activity,last)
  syncStudyGuide()
  if(openAfterLoad) {
    openAfterLoad=false
    if(!$('openModel').hidden)$('openModel').click()
  }
  reflect()
}
function reflect() {
  if(clock.active||inspection.active)return
  Array.from($('choices').children).forEach((btn,i)=>btn.classList.toggle('focus',i===cursor))
  if(usb && screen) usb.render(screen,cursor)
  if(radio && screen) radio.render(screen,cursor)
}
function spin(dir) {
  if(inspection.active||clock.active||$('review').open||$('push').disabled)return
  cursor=(cursor+dir+screen.buttons.length)%screen.buttons.length
  focusCue.input()
  reflect()
}
function choose(index,physical=false) {
  if(inspection.active||clock.active||$('review').open||models.replaying)return
  if(session.canAct)focusCue.input()
  session.choose(index,physical)
}
function pressOnDevice(source){
  if(inspection.active)return inspection.press()
  if(!clock.press()&&!models.dial('P'))choose(cursor,source)
}
function turnOnDevice(d){
  if(inspection.active)return inspection.spin(d)
  if(!clock.active&&!models.dial(d<0?'L':'R'))spin(d)
}
const durationOnDevice=ms=>inspection.active?inspection.duration(ms):clock.duration(ms)
function setLight(value,physical=false) {
  $('light').value=value
  show('level',value+'%')
  session.light(value,physical)
}
$('course').onchange=()=>{notice();loadCourse()}
$('reset').onclick=()=>{notice();loadCourse()}
function dialInput(key) {
  if(!session.canAct)return
  if(board?.input(key))return
  if(models.dial(key))return
  if(key==='P')choose(cursor)
  else spin(key==='L'?-1:1)
}
$('prev').onclick=()=>dialInput('L')
$('next').onclick=()=>dialInput('R')
$('push').onclick=e=>{if(e.detail<2)dialInput('P')}
$('light').oninput=e=>setLight(+e.target.value)
$('dark').onclick=()=>setLight(15)
$('bright').onclick=()=>setLight(80)
window.addEventListener('keydown',e=>{
  if(inspection.active||clock.active||document.querySelector('dialog[open]'))return
  if(models.active&&e.key==='Escape')return models.back()
  if(models.exploring&&!e.target.closest('#choices,#dial'))return
  if(e.key==='Escape')expand(false)
  if(document.body.classList.contains('expanded'))return
  if(e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,select,summary'))return
  if(['ArrowLeft','ArrowRight','Enter'].includes(e.key)) {
    if(e.key==='Enter'&&e.repeat){e.preventDefault();return}
    if(e.key==='Enter'&&e.target.closest('button'))return
    e.preventDefault()
    if(e.key==='Enter')dialInput('P')
    else {
      if(e.target.closest('button'))e.target.blur()
      dialInput(e.key==='ArrowLeft'?'L':'R')
    }
  }
})
$('local').onclick=async()=>{
  $('local').disabled=true
  enable()
  try {
    const {groups,skipped}=await fetch('/api/local-courses',{headers:{'X-Lab-Action':'read'}}).then(r=>r.json())
    if(!groups.length)return notice('本机暂时没有兼容的课程，可先试用示例或导入课程包。')
    const found=groups.flatMap((g,i)=>g.items.map(a=>({...a,title:'本机 '+(i+1)+' · '+a.title})))
    courses.splice(baseCount,Infinity,...manual,...found)
    listCourses()
    $('course').value=String(baseCount+manual.length)
    loadCourse()
    notice('本地读取 '+groups.length+' 个课程包，共 '+found.length+' 个活动。最新生成的排在前面。'+(skipped?'已跳过 '+skipped+' 个不兼容活动。':''))
  } catch {notice('本机课程读取失败，请重试。')}
  finally {$('local').disabled=false;enable()}
}
$('import').onclick=()=>$('file').click()
$('file').onchange=async e=>{
  const file=e.target.files[0]
  if(!file)return
  try {
    if(file.size>12e6)throw Error('请使用 12 MB 以内的 JSON 课程包。')
    const data=JSON.parse((await file.text()).replace(/^\uFEFF/,''))
    if(data?.format==='hewan-study/1') {
      return startGeneratedStudy(studyPlan(data),'已导入课程包')
    }
    const {result,skipped,reasons}=importActivities(data)
    if(!result.length)throw Error('未找到兼容的课堂活动。'+(Object.keys(reasons)[0]||'请检查课堂绑定')+'。当前题目保持不变。')
    if(courses.length+result.length>3000)throw Error('本页活动过多，请刷新后只导入需要的课包。')
    const start=courses.length
    manual.push(...result)
    courses.push(...result)
    listCourses()
    $('course').value=String(start)
    loadCourse()
    notice('已在本页导入 '+result.length+' 个活动，跳过 '+skipped+' 个不兼容活动。')
  } catch(err){notice(err instanceof SyntaxError?'文件不是有效的 JSON。':err.message)}
  finally {e.target.value=''}
}
function serialState(link) {
  inspection.abort()
  clock.abort('串口设备已变化。请重新采一组。')
  usb=link
  $('radio').disabled=!!link
  show('serial',usb?'断开 USB':'连接 USB 设备')
  show('deviceMode',usb?'USB 交互台':'虚拟设备')
  sensorState(!!link?.hasLight)
  reflect()
}
function sensorState(connected) {
  hasSensor=connected
  show('source',connected?(board?'固件仿真光敏':radio?'独立节点光敏':'USB 光敏')+' · 相对值':'模拟光照 · 相对值')
  enable()
}
$('serial').onclick=async()=>{
  if(!navigator.serial)return notice('当前浏览器不支持 Web Serial。请在电脑上用 Chrome 或 Edge 打开本页。')
  $('serial').disabled=true
  $('radio').disabled=true
  try{
    if(usb){await usb.close();return}
    const link=await connectUSB({
      spin:turnOnDevice,press:()=>pressOnDevice(true),duration:durationOnDevice,
      sensor:v=>{inspection.abort();clock.abort('开发板已重新启动。请重新采一组。');sensorState(v)},
      light:v=>{if(!hasSensor)sensorState(true);setLight(v,true)},
      closed:msg=>{serialState(null);notice(msg)}
    })
    serialState(link)
    notice()
  }catch(err){if(err.name!=='NotFoundError')notice('设备未连接。'+err.message)}
  finally{$('serial').disabled=false;$('radio').disabled=!!usb;enable()}
}
if(labInfo){
  $('radio').hidden=!labInfo.wireless
  if(labInfo.simulation)board=mountBoard({notice,attach:()=>$('radio').click(),detach:()=>closeRadio(),ticket:()=>radio?.ticket})
}else notice('设备模式读取失败。请确认本机服务正常后刷新。')
function closeRadio(message=''){
  inspection.abort()
  clock.abort('节点已断开。请重新采一组。')
  radio?.close()
  radio=null
  show('radio','连接无线台')
  $('serial').disabled=false
  show('deviceMode','虚拟设备')
  sensorState(false)
  notice(message)
}
$('radio').onclick=()=>{
  if(radio)return closeRadio()
  if(usb)return
  show('radio','断开无线台')
  $('serial').disabled=true
  show('deviceMode','等待节点 · 虚拟设备')
  notice()
  radio=connectWiFi({
    spin:turnOnDevice,press:()=>pressOnDevice(board?'firmware':'MQTT'),
    duration:durationOnDevice,light:v=>setLight(v,board?'firmware':'MQTT'),
    status:(linked,light,reason)=>{
      inspection.abort()
      clock.abort('节点连接状态变化。请重新采一组。')
      show('deviceMode',linked?(board?'固件仿真 · MQTT':'独立 MQTT 节点'):'等待节点 · 虚拟设备')
      log(linked?'独立 MQTT 节点已连接':'独立节点已断开')
      sensorState(linked&&light)
      notice(reason)
    },
    closed:closeRadio
  })
  reflect()
}
if(terminal) {
  if(deviceMode!=='usb')$('serial').hidden=true
  if(deviceMode==='hardware'&&labInfo?.wireless&&!labInfo.simulation)$('radio').click()
  if(touchOnly) {
    $('roam').title='在群岛与码头课堂之间切换'
    $('deviceLabel').textContent='河湾码头'
    show('deviceMode','本机触控')
    show('push','确认选择')
    $('local').hidden=true
    document.querySelector('.guide p').textContent='从上方选择课程。轻触模型或下方选项作答，然后选择「提交判定」。点桌上的书本可以查看终端运行状态。'
    document.querySelector('.guide p:last-child').textContent='选择「导入课程包」可以打开已有课程。切换课程会重置本题，实验读数由游戏内的模型计算。'
  }
}
enable()
