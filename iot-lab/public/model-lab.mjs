import {makeExercise,modelFor,simulate,sampleIndex} from './model-spec.mjs'
import {guideFor,readingFor,summaryFor,formatResult} from './investigation.mjs'
import {Fieldbook} from './fieldbook.mjs'
import {scaleTicks} from './measure-scale.mjs'
import {railAssembly} from './visualize/rail.mjs'

const rail=railAssembly({slots:5})
const slots=Array.from({length:5},(_,i)=>(rail.slot(i)[0]-rail.slot(2)[0])/70)
const el=id=>document.getElementById(id)
const text=(id,value)=>{el(id).textContent=value}
const number=(value,unit)=>value+(unit?' '+unit:'')
const format=n=>Number(n.toFixed(3))
function button(label,action,repeat=false) {
  const b=document.createElement('button')
  b.type='button'
  b.textContent=label
  b.onclick=e=>{if(repeat||e.detail<2)action()}
  return b
}

// The tool drawings carry no independent text. The original button names
// remain available to touch users, screen readers and the keyboard shortcuts.
const icons={
  modelHome:'M3 10a9 9 0 1 1 2 8M3 4v6h6M12 8v8M8 12h8',
  enlarge:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',
  shrink:'M10 4v6H4m10-6v6h6m-6 10v-6h6M4 14h6v6',
  play:'M6 4l13 8-13 8Z', pause:'M8 5v14m8-14v14',
  replay:'M4 10a8 8 0 1 1 1 7M4 4v6h6M11 9l5 3-5 3Z',
  modelPin:'M14 3l7 7m-6-6L9 9l-4 1 9 9 1-4 5-6M9 15l-6 6',
  modelGenerate:'M4 15L16 3l5 5L9 20l-6 1ZM13 6l5 5M13 21h8',
  modelTry:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M8 14h8',
  modelRemember:'M6 4q0-1 1-1h10q1 0 1 1v17l-6-5-6 5Z',
  modelRecall:'M4 10a8 8 0 1 1 1 7M4 4v6h6m2-3v6l3 2',
  modelUndo:'M9 5l-6 6 6 6M3 11h10q8 0 8 8',
  goalHint:'M9 17c0-3-4-4-4-8a7 7 0 0 1 14 0c0 4-4 5-4 8Zm1 4h4',
  goalFocus:'M16 10a6 6 0 1 1-12 0 6 6 0 0 1 12 0Zm-2 4 7 7M7 10h6m-3-3v6',
  goalSubmit:'M4 12l5 5L20 6',
  minus:'M5 12h14',plus:'M5 12h14M12 5v14',arrow:'M3 12h18m-6-6 6 6-6 6'
}
function icon(name) {
  const ns='http://www.w3.org/2000/svg'
  const svg=document.createElementNS(ns,'svg')
  const path=document.createElementNS(ns,'path')
  svg.setAttribute('viewBox','0 0 24 24')
  svg.setAttribute('aria-hidden','true')
  svg.setAttribute('class','instrument-icon')
  path.setAttribute('d',icons[name])
  svg.append(path)
  return svg
}
function tool(id,label,name=id) {
  const control=el(id)
  control.replaceChildren(icon(name),label)
}
function meter(id,label,reading) {
  const value=document.createElement('em')
  value.textContent=reading
  el(id).replaceChildren(label+' ',value)
}

// Keep one native input for the thumb, keyboard, touch, dial and 3D drag.
// Tick density affects the engraving only, never the selected increment.
function instrumentScale(slider) {
  const ruler=document.createElement('div')
  const ticks=document.createElement('div')
  const reference=document.createElement('span')
  ruler.className='instrument-ruler'
  ticks.className='ruler-marks'
  ticks.setAttribute('aria-hidden','true')
  reference.className='ruler-reference'
  reference.setAttribute('aria-hidden','true')
  const adjust=dir=>{
    const b=button('',()=>{
      if(dir===1)slider.stepUp()
      else slider.stepDown()
      slider.dispatchEvent(new Event('input',{bubbles:true}))
    },true)
    b.append(icon(dir===1?'plus':'minus'))
    b.setAttribute('aria-controls',slider.id)
    return b
  }
  const less=adjust(-1),more=adjust(1)
  const range=slider.parentElement
  const edges=[el('modelMin'),el('modelMax')]
  const entry=document.createElement('div')
  entry.className='model-pair'
  range.after(entry)
  entry.append(el('modelComparison'),el('modelPin'))
  range.replaceChildren(less,ruler,more)
  ruler.append(ticks,slider)
  function configure(spec) {
    const [min,max,step]=spec.range
    Object.assign(slider,{min,max,step})
    slider.setAttribute('aria-label',spec.variable)
    for(const [b,verb] of [[less,'减小'],[more,'增大']]){
      b.title=verb+spec.variable+' '+number(step,spec.unit)
      b.setAttribute('aria-label',b.title)
    }
    const marks=scaleTicks(spec.range)
    const major=marks.filter(t=>t.major)
    const center=major[Math.floor(major.length/2)]
    ticks.replaceChildren(...marks.map(t=>{
      const mark=t.position===0?edges[0]:t.position===100?edges[1]:document.createElement('span')
      mark.style.left=t.position+'%'
      mark.className=t.major?'major':t.medium?'medium':''
      if(t.major){
        mark.textContent=t.value
        if(t===center)mark.classList.add('center')
        if(major.indexOf(t)%2===0&&t.position<=80)mark.classList.add('alternate')
      }
      return mark
    }),reference)
  }
  function update(spec,pinned) {
    const [min,max]=spec.range
    const value=slider.valueAsNumber
    less.disabled=value<=min
    more.disabled=value>=max
    slider.setAttribute('aria-valuetext',number(value,spec.unit))
    reference.hidden=!pinned
    if(pinned)reference.style.left=100*(pinned.x-min)/(max-min)+'%'
  }
  return {configure,update}
}

export function modelLab({choose,guide,create,save,canAdvance,advance,onNote}) {
  const lab=el('modelLab'),open=el('openModel'),stage=el('modelCanvas'),slider=el('modelSlider')
  const scale=instrumentScale(slider)
  el('modelInput').after(icon('arrow'))
  for(const id of ['modelHome','modelRemember','modelRecall','modelUndo','goalHint'])tool(id,el(id).textContent)
  let spec,screen,observation,scene,draft,selected=0,epoch=0,canAct=false
  let view=null,run=0,free=false,playing=false,ended=false,step=0,baseline=null
  let book,bookmark,previous,checked,returnTo,angle
  let coaching=false,replaying=false
  const binary=()=>spec.id==='binary'
  const hasResult=()=>free||Number.isFinite(observation?.readings[selected])
  const measuring=()=>observation?.predicted&&observation.readings.includes(null)
  const value=()=>free?slider.valueAsNumber:binary()?spec.target:spec.values[selected]
  const spans=()=>simulate(spec,value())
  const span=()=>free?spans()[step]:screen.span||[spec.target,spec.target,spec.target]
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const position=()=>({value:value(),reference:free?baseline?.x??null:null,step:free?step:0})
  const currentGuide=()=>guideFor(spec,position())
  const message=line=>text('modelMessage',line)
  const measured=()=>binary()||observation?.readings.some(Number.isFinite)

  function remember() {
    try {
      book.save(localStorage,position())
      bookmark=book.read(localStorage)
      refreshLinks()
      message('已在此浏览器记住参数。下次打开相同实验可恢复。')
    } catch {
      message('本机未能保存书签。这堂课的记录仍可导出。')
    }
    onNote()
  }

  function refreshLinks() {
    const allowed=!replaying&&!screen.busy&&measured()
    el('modelRemember').hidden=!(free&&!replaying)
    el('modelRecall').hidden=el('modelForget').hidden=!allowed||!bookmark
    const onMistake=book.missed&&screen.span?.[2]===spans()[book.missed.step]?.[2]
    el('modelWrong').hidden=!allowed||!book.missed||free||onMistake
    el('modelContinue').hidden=free||!canAdvance()
    el('modelTry').hidden=!allowed||coaching||binary()&&!free&&!screen.ok
    tool('modelTry',currentGuide().tryLabel)
    el('modelUndo').hidden=!previous||!free
  }

  function resetCheck() {
    checked=null
    lab.classList.remove('show-proof')
    el('goalExplain').hidden=true
    text('goalResult','')
    text('goalReason','')
    el('goalSubmit').disabled=false
  }
  function explain(answer=null) {
    const task=currentGuide()
    checked=book.check(position(),answer)
    if(!checked)return
    if(checked.reached&&!binary()){
      baseline=simulate(spec,checked.reference)
      el('modelComparison').hidden=false
      renderComparison()
      if(answer===null)draw(true)
    }
    text('goalResult',(checked.reached?'条件达成 · ':'')+task.feedback)
    el('goalResult').classList.toggle('met',checked.reached)
    el('goalExplain').hidden=!checked.reached
    if(checked.reached){
      lab.classList.add('show-proof')
      el('goalSubmit').disabled=true
      text('goalWhy',task.explain.prompt)
      if(answer===null)el('goalAnswers').replaceChildren(...task.explain.options.map((label,i)=>button(label,()=>explain(i))))
      Array.from(el('goalAnswers').children,(b,i)=>b.setAttribute('aria-pressed',String(i===answer)))
      text('goalReason',answer===null?'':checked.correct?'解释正确 · '+checked.why:'再想想 · '+task.hint)
      el('goalReason').classList.toggle('met',!!checked.correct)
      if(checked.correct)guide('你已经用实验解释了边界。回到「课堂同步」继续本课吧。','success')
    }
    onNote()
    el('goalCheck').scrollIntoView({block:'nearest'})
  }
  function showClue(type) {
    const task=currentGuide()
    const toggle=el(type).getAttribute('aria-expanded')!=='true'
    for(const id of ['goalHint','goalFocus'])el(id).setAttribute('aria-expanded',String(toggle&&id===type))
    el('goalClue').hidden=!toggle
    text('goalClue',type==='goalHint'?task.hint:task.detail)
    if(type==='goalFocus'||angle===task.angle)viewpoint(toggle&&type==='goalFocus'?task.angle:undefined)
  }
  function resetClue(){
    el('goalClue').hidden=true
    for(const id of ['goalHint','goalFocus'])el(id).setAttribute('aria-expanded','false')
    if(angle!==undefined)viewpoint()
  }
  function restore(trial,notice='',mode='free') {
    if(!trial)return
    resetClue()
    resetCheck()
    free=mode!=='follow'
    coaching=mode==='coach'
    slider.valueAsNumber=trial.value
    step=trial.step
    baseline=trial.reference==null||binary()?null:simulate(spec,trial.reference)
    render(true)
    if(notice)message(notice)
  }
  function attempt(trial,notice) {
    previous={at:position(),mode:coaching?'coach':free?'free':'follow',trial:book.trial}
    restore(trial,notice)
  }
  function checkMode() {
    if(coaching||!measured()||screen.busy||replaying)return
    previous=null
    restore({...position(),reference:null},'','coach')
    guide(currentGuide().hint,'info')
    lab.querySelector('.model-body').scrollTop=0
  }

  function hint() {
    if(lab.hidden||!spec)return ''
    if(replaying)return book.correction||'回看当时的实验条件。回放不会改变这堂课的成绩。'
    if(coaching)return checked?.correct?'试着用自己的话说说两次读数的差别。':currentGuide().hint
    if(binary())return free?'试试查找 8 号和 1 号。为什么有的编号一次就能找到？':
      '黄色标出中点。比较目标编号和中点，想想哪些机器人可以一起排除。'
    if(!observation.predicted)return '先猜一个趋势。测完后可以用读数修正预测。'
    if(spec.id==='pendulum-period')return '摆球回到出发点才算一次往返。试试把摆长从 0.25 米调到 1 米，周期会变成几倍？'
    if(spec.id==='ohm-current')return '电压一直是 6 V。把电阻加倍，比较电流表的两次读数。'
    if(spec.id==='lever')return '左侧的力和力臂保持不变。把右臂加长一倍，平衡所需的力会怎么变？'
    return '锁住车轮，保持初速不变。摩擦系数加倍后，小车会停在原来距离的什么位置？'
  }
  function sync(enabled) {
    canAct=enabled
    el('modelStart').disabled=!enabled
    for(const b of lab.querySelectorAll('[data-command]'))b.disabled=!enabled
    if(!lab.hidden&&!free&&measuring()) {
      el('modelSamples').setAttribute('aria-busy',String(!enabled))
      if(!screen.busy)text('modelStatus',enabled?'选一组测量，点已有读数可回放。':'正在等待课堂确认，请稍候再测下一组。')
    }
  }
  function send(index,stamp) {
    if(canAct&&!free&&stamp===screen.stamp&&index>=0)choose(index)
  }
  function command(label,index) {
    const stamp=screen.stamp
    const b=button(label,()=>send(index,stamp))
    b.dataset.command=String(index)
    b.disabled=!canAct
    return b
  }
  function chooseNumber(n) {
    if(free) {
      slider.value=String(n)
      explore()
      return
    }
    if(!screen.span)return
    const [lo,hi,mid]=screen.span
    if(n<lo||n>hi)return
    const side=n===mid?1:n<mid?0:2
    send(screen.buttons.findIndex(b=>b.act==='pick'&&b.i===side),screen.stamp)
  }

  function draw(restart=false,play=false) {
    const move=!binary()&&hasResult()
    if(!move){
      playing=ended=false
    } else if(play) {
      playing=!playing
      ended=false
    } else if(restart) {
      playing=spec.id!=='lever'&&!reduced.matches
      ended=!playing&&spec.id==='sliding-friction'
    }
    if(!move)text('modelHint',matchMedia('(pointer: coarse)').matches?'单指旋转 · 双指缩放':'拖动旋转 · 滚轮缩放')
    el('modelPlay').hidden=!move||!scene||spec.id==='lever'
    tool('modelPlay',playing?'暂停':ended?'重新播放':'播放',playing?'pause':ended?'replay':'play')
    if(restart)run++
    view={kind:spec.id,run,playing,ended,showResult:move,baseline:free?baseline:null,
      ...(binary()?{slots,span:span()}:{...simulate(spec,value()),x:value()})}
    if(!scene)return
    scene.set({value:value(),showResult:move,playing,ended,baseline:free?baseline:null,
      adjustLength:free&&spec.id==='lever'?adjustLength:null,
      span:binary()?span():null,complete:free?binary()&&span()[2]===value():!screen.span},restart)
  }
  function telemetry(state,pinned) {
    let hint='金色光点示意电流方向'
    if(spec.id==='lever'){
      const force=format(state.result)
      const equal=Math.abs(force*state.x-20)<1e-8?'=':'≈'
      hint=lab.classList.contains('enlarged')
        ? '力矩  2 N × 10 cm = 20 N·cm '+equal+' '+force+' N × '+state.x+' cm'
        : '左右力矩均为 20 N·cm'
    }
    if(spec.id==='sliding-friction')hint=(pinned?'B · ':'')+state.t.toFixed(2)+' s · 速度 '+state.speed.toFixed(2)+' m/s'
    if(spec.id==='pendulum-period')hint='摆角 '+(state.angle*180/Math.PI).toFixed(1)+'° · '+Math.floor(state.time/state.result)+' 次往返'
    if(el('modelHint').textContent!==hint)text('modelHint',hint)
  }
  function failure() {
    scene?.dispose()
    scene=null
    enlarge(false)
    stage.parentElement.classList.add('no-model')
    el('modelLoading').hidden=false
    text('modelLoading','三维视图暂不可用。仍可使用下方控件，或收起后重试。')
    el('modelHome').disabled=true
    el('modelEnlarge').disabled=true
    el('modelPlay').hidden=true
  }
  async function mount() {
    const ticket=++epoch
    stage.parentElement.classList.remove('no-model')
    el('modelLoading').hidden=false
    text('modelLoading','正在生成三维模型…')
    el('modelHome').disabled=true
    try {
      const {mountScene}=await import('./model-scene.mjs')
      if(ticket!==epoch)return
      scene=mountScene(stage,spec,{
        selectNumber:chooseNumber,telemetry,
        finished:()=>{ended=true;playing=false;draw()},
        failed:failure
      })
      el('modelAngles').replaceChildren(...Object.entries(scene.angles??{}).map(([id,{title}])=>{
        const b=button(title,()=>viewpoint(id))
        b.dataset.angle=id
        return b
      }))
      el('modelLoading').hidden=true
      el('modelHome').disabled=false
      el('modelEnlarge').disabled=false
      draw()
      if(angle)viewpoint(angle)
    } catch {
      if(ticket===epoch)failure()
    }
  }
  function viewpoint(next) {
    angle=next
    if(coaching&&el('goalFocus').getAttribute('aria-expanded')==='true'&&next!==currentGuide().angle){
      el('goalFocus').setAttribute('aria-expanded','false')
      el('goalClue').hidden=true
    }
    for(const b of el('modelAngles').children)b.setAttribute('aria-pressed',String(b.dataset.angle===angle))
    scene?.home(angle)
  }
  function enlarge(on) {
    if(lab.classList.contains('enlarged')===on)return
    lab.classList.toggle('enlarged',on)
    lab.scrollTop=0
    el('modelEnlarge').setAttribute('aria-pressed',String(on))
    tool('modelEnlarge',on?'返回双视图':'放大模型',on?'shrink':'enlarge')
    el('modelAngles').hidden=!on||!scene?.angles
    viewpoint(angle)
  }
  function back() {
    if(!lab.classList.contains('enlarged'))return close()
    enlarge(false)
    el('modelEnlarge').focus({preventScroll:true})
  }
  function close(restoreFocus=true) {
    ++epoch
    scene?.dispose()
    scene=null
    enlarge(false)
    lab.hidden=true
    el('modelEnlarge').disabled=true
    open.setAttribute('aria-expanded','false')
    previous=checked=null
    angle=undefined
    free=coaching=false
    if(replaying){
      replaying=false
      lab.removeAttribute('data-replay')
      spec=screen=observation=book=view=baseline=null
      if(restoreFocus)returnTo?.focus({preventScroll:true})
      returnTo=null
      return
    }
    if(spec&&screen)draw(true)
    if(restoreFocus)open.focus({preventScroll:true})
  }
  function clear() {
    if(!lab.hidden)close(false)
    view=null
    open.hidden=true
    spec=screen=observation=baseline=draft=bookmark=book=previous=checked=null
    selected=step=0
    el('modelStrip').replaceChildren()
    el('modelActions').replaceChildren()
    el('modelSamples').replaceChildren()
  }

  function renderStrip() {
    const [lo,hi,mid]=span()
    el('modelStrip').replaceChildren(...Array.from({length:15},(_,i)=>{
      const n=i+1
      const b=button(n,()=>chooseNumber(n))
      const excluded=n<lo||n>hi
      b.className=excluded?'excluded':n===mid?'middle':''
      b.setAttribute('aria-label',n+' 号'+(n===mid?'，中点':excluded?'，已排除':''))
      if(!free){
        b.disabled=excluded||!screen.span||!canAct
        if(!excluded&&screen.span)b.dataset.command='number'
      }
      return b
    }))
    meter('modelInput','目标',value()+' 号')
    meter('modelOutput','区间 ['+lo+', '+hi+']','中点 '+mid)
  }
  function renderSamples() {
    const readings=observation.readings
    el('modelSamples').setAttribute('aria-busy',String(!canAct&&measuring()))
    el('modelSamples').replaceChildren(...spec.values.map((x,i)=>{
      const result=readings[i]
      const label=number(x,spec.unit)
      const index=sampleIndex(screen,observation,i)
      const recorded=Number.isFinite(result)
      const b=recorded?button(label,()=>{selected=i;render(true)}):command(label,index)
      if(!recorded&&index<0) {
        delete b.dataset.command
        b.disabled=true
      }
      const output=document.createElement('b')
      output.textContent=recorded?number(result.toFixed(2),spec.resultUnit):'测量'
      b.append(output)
      if(recorded) {
        b.setAttribute('aria-pressed',String(i===selected))
        b.title='回放这组测量'
        b.setAttribute('aria-label','回放 '+label+'，'+output.textContent)
      }
      return b
    }))
  }
  function renderComparison() {
    const read=simulate(spec,value()).result
    const unit=spec.resultUnit
    const box=el('modelComparison')
    scale.update(spec,baseline)
    tool('modelPin',baseline?'更新 A 组':'固定为 A 组')
    if(!baseline) {
      box.textContent='固定当前读数，再拖动标尺作对照。'
      return
    }
    const round=n=>formatResult(spec,n)
    const delta=round(round(read)-round(baseline.result))
    const line=(label,x,result)=>{
      const row=document.createElement('div')
      const group=document.createElement('span')
      group.textContent=label
      const reading=document.createElement('em')
      reading.textContent=number(round(result),unit)
      row.append(group,number(x,spec.unit),icon('arrow'),reading)
      return row
    }
    box.replaceChildren(line('A',baseline.x,baseline.result),line('B',value(),read))
    const note=document.createElement('b')
    note.textContent=delta===0?'两组读数相同':'B 组比 A 组'+(delta>0?'多 ':'少 ')+number(Math.abs(delta),unit)
    box.append(note)
  }
  function renderFree() {
    const actions=el('modelActions')
    el('modelGenerate').disabled=!binary()&&(!baseline||baseline.x===value())
    tool('modelGenerate',binary()?'用 '+value()+' 号出题':'用两组出题')
    el('modelPin').hidden=binary()||coaching||replaying
    el('modelComparison').hidden=binary()||(coaching||replaying)&&!baseline
    el('modelExplore').querySelector('.model-author').hidden=coaching||replaying
    if(binary()) {
      scale.update(spec,null)
      const steps=spans()
      const prev=button('上一步',()=>{step--;resetCheck();render()},true)
      const next=button('下一步',()=>{step++;resetCheck();render()},true)
      prev.disabled=step===0
      next.disabled=step===steps.length-1
      actions.append(prev,next)
      text('modelStatus','第 '+(step+1)+' 轮 · '+(next.disabled?'中点就是目标。':value()<span()[2]?'目标更小，下一轮只留左半边。':'目标更大，下一轮只留右半边。'))
    } else {
      renderComparison()
      text('modelStatus','')
    }
  }
  function renderClass() {
    const samples=!binary()&&observation?.predicted
    if(samples)renderSamples()
    let status=screen.head
    if(screen.ok===true)status='课堂已通过，可以回放或自由探索。'
    else if(screen.feedback?.startsWith('再想')||screen.ok===false)status=screen.feedback
    else if(binary()&&screen.span)status='点击机器人选择它所在的半区，或点击黄色中点确认命中。'
    else if(measuring()&&!screen.busy)status='选一组测量，点已有读数可回放。'
    else if(!binary()&&!observation?.predicted)status+='  预测后可自由探索。'
    text('modelStatus',status)
    for(const [i,b] of screen.buttons.entries()) {
      if(measuring()&&b.act==='pick'||b.act==='review')continue
      const item=command(b.label,i)
      item.className=b.act
      if(b.on)item.setAttribute('aria-pressed','true')
      el('modelActions').append(item)
    }
  }
  function render(restart=false) {
    draft=null
    message('')
    el('modelDraft').hidden=true
    stage.parentElement.classList.toggle('measuring',screen.busy&&!free)
    text('modelTitle',(replaying?'回看 · ':'')+spec.title)
    text('modelFollow',replaying?'返回本课':'课堂同步')
    el('modelCoach').hidden=el('modelFree').hidden=replaying
    el('modelFollow').setAttribute('aria-pressed',String(!free))
    el('modelFree').setAttribute('aria-pressed',String(free&&!coaching))
    el('modelFree').disabled=screen.busy||!binary()&&!observation?.predicted
    el('modelCoach').setAttribute('aria-pressed',String(coaching))
    el('modelCoach').disabled=screen.busy||!measured()
    el('modelQuestion').hidden=el('goalCheck').hidden=!coaching
    lab.classList.toggle('show-proof',coaching&&!!checked?.reached)
    if(coaching){
      const task=currentGuide()
      text('goalWho','河羽追问 · 选做')
      text('goalText',task.question)
      tool('goalFocus',task.focus)
      tool('goalSubmit',binary()?'验证这一轮':'验证这一格')
    }
    el('modelExplore').hidden=!free
    el('modelStrip').hidden=!binary()
    el('modelSamples').hidden=free||binary()||!observation?.predicted
    text('modelCondition',spec.condition)
    text('modelFormula',free||binary()||observation?.predicted&&!measuring()?spec.formula:'')
    if(binary())renderStrip()
    else {
      meter('modelInput',spec.variable,number(value(),spec.unit))
      const output=free?readingFor(spec,value()):number(observation.readings[selected]?.toFixed(2),spec.resultUnit)
      meter('modelOutput',spec.observable,hasResult()?output:'待测量')
    }
    el('modelActions').replaceChildren()
    if(free)renderFree()
    else renderClass()
    refreshLinks()
    if(el('heyu').dataset.open==='true'&&el('heyuBubble').textContent!==hint())guide(hint(),'info')
    draw(restart)
  }
  function explore() {
    step=0
    resetCheck()
    if(coaching)baseline=null
    render(true)
  }
  function adjustLength(length) {
    if(!free||spec.id!=='lever')return
    // Let the same range control snap to the lesson's bounds and step.
    const old=slider.value
    slider.valueAsNumber=length
    if(slider.value!==old)explore()
  }
  function show(packet,data,activity,action) {
    if(packet.stage==='explore')return clear()
    if(!spec||screen?.rev!==packet.rev) {
      clear()
      spec=modelFor(activity)
      if(spec){
        book=new Fieldbook(spec)
        try {bookmark=book.read(localStorage)} catch {bookmark=null}
      }
    }
    if(!spec||!binary()&&!data)return clear()
    open.hidden=false
    let restart=free||!screen
    if(data) {
      const latest=data.readings.findIndex((v,i)=>Number.isFinite(v)&&!Number.isFinite(observation?.readings[i]))
      if(latest!==-1) {
        selected=latest
        restart=true
      }
    }
    book.accept(screen,packet,data,action,selected)
    screen=packet
    observation=data
    if(lab.hidden)return draw(restart)
    // A real device action, even during free exploration, always regains the view.
    if(coaching)resetClue()
    previous=null
    free=coaching=false
    render(restart)
  }
  function display(trial,notice) {
    if(!spec||!screen)return
    const mounting=lab.hidden
    lab.hidden=false
    if(!replaying)open.setAttribute('aria-expanded','true')
    scale.configure(spec)
    if(trial)restore(trial,notice)
    else render(true)
    if(mounting)mount()
    lab.querySelector('.model-body').scrollTop=0
    el('closeModel').focus({preventScroll:true})
    if(innerWidth<=880||lab.getBoundingClientRect().top<0)lab.scrollIntoView({block:'start'})
    guide(hint(),'info')
  }
  function revisit(log,wrong=false) {
    const trial=wrong?log?.missed:log?.entry
    if(!trial||spec&&log!==book)return
    if(!spec){
      replaying=true
      returnTo=document.activeElement
      lab.dataset.replay='true'
      book=log
      spec=book.spec
      screen={buttons:[],busy:false}
    }
    previous=null
    const note=wrong?log.correction:(log.prediction?'当时预测「'+log.prediction+'」。':'')+summaryFor(spec,trial)
    display(trial,note+'　回放不计分。')
  }
  open.onclick=()=>display()
  el('closeModel').onclick=()=>close()
  el('modelFree').onclick=()=>{
    if(free&&!coaching)return
    if(coaching)resetClue()
    coaching=false
    slider.value=value()
    free=true
    explore()
  }
  el('modelFollow').onclick=()=>{
    if(replaying)return close()
    if(!free)return
    if(coaching)resetClue()
    previous=null
    free=coaching=false
    lab.querySelector('.model-body').scrollTop=0
    render(true)
  }
  el('modelCoach').onclick=checkMode
  el('goalSubmit').onclick=()=>explain()
  el('goalHint').onclick=()=>showClue('goalHint')
  el('goalFocus').onclick=()=>showClue('goalFocus')
  el('modelTry').onclick=()=>{
    const task=currentGuide()
    const trial={value:task.tryValue,reference:binary()?null:value(),step:0}
    attempt(trial,spec.id==='ohm-current'?'观察两只电流表的指针。':task.detail)
    book.trial=trial
    if(spec.id==='ohm-current')viewpoint('meter')
    onNote()
  }
  el('modelUndo').onclick=()=>{
    const undo=previous
    if(!undo)return
    previous=null
    book.trial=undo.trial
    restore(undo.at,'已恢复上一次的条件。',undo.mode)
    onNote()
  }
  el('modelWrong').onclick=()=>revisit(book,true)
  el('modelRemember').onclick=remember
  el('modelRecall').onclick=()=>attempt(bookmark,'已恢复本机参数。课堂进度保持不变。')
  el('modelForget').onclick=()=>{
    try {
      localStorage.removeItem(book.key)
      bookmark=null
      refreshLinks()
      message('已清除这台器材保存在本机的参数。')
    } catch {message('清除失败，请检查浏览器存储权限。')}
  }
  el('modelContinue').onclick=()=>{if(canAdvance()){close(false);advance()}}
  slider.oninput=explore
  el('modelPin').onclick=()=>{
    baseline=simulate(spec,value())
    render()
  }
  el('modelGenerate').onclick=()=>{
    try {
      draft=makeExercise(spec,value(),baseline?.x)
      text('modelDraftName',draft.title)
      el('modelDraft').hidden=false
      el('modelDraft').scrollIntoView({block:'nearest'})
    } catch(error) {
      text('modelStatus',error.message)
    }
  }
  el('modelSave').onclick=()=>{
    if(!free||!draft)return
    const {title,interaction}=draft
    save({title,interaction},'河湾实验题')
  }
  el('modelStart').onclick=()=>{if(free&&draft&&canAct)create(draft)}
  el('modelHome').onclick=()=>viewpoint()
  el('modelEnlarge').onclick=()=>enlarge(!lab.classList.contains('enlarged'))
  el('modelPlay').onclick=()=>{if(scene)draw(ended,true)}
  function dial(key) {
    if(!free)return false
    if(replaying)return true
    if(key==='P'){
      if(binary())el('modelActions').lastElementChild?.click()
      else if(coaching)el('goalSubmit').click()
      else el('modelPin').click()
    } else {
      if(key==='L')slider.stepDown()
      else slider.stepUp()
      explore()
    }
    return true
  }
  return {show,sync,clear,close,back,hint,dial,chooseNumber,revisit,
    get book(){return replaying?null:book},get replaying(){return replaying},
    get view(){return view},get active(){return !lab.hidden},get exploring(){return free},get elapsed(){return scene?.time??-1}}
}
