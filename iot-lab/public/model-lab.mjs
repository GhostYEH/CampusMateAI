import {makeExercise,modelFor,simulate,sampleIndex} from './model-spec.mjs'

import {railAssembly} from './visualize/rail.mjs'

const rail=railAssembly({slots:5})
const slots=Array.from({length:5},(_,i)=>(rail.slot(i)[0]-rail.slot(2)[0])/70)
const el=id=>document.getElementById(id)
const text=(id,value)=>{el(id).textContent=value}
const number=(value,unit)=>value+(unit?' '+unit:'')
const format=n=>Number(n.toFixed(3))
function button(label,action) {
  const b=document.createElement('button')
  b.textContent=label
  b.onclick=e=>{if(e.detail<2)action()}
  return b
}

export function modelLab({choose,guide,create,save}) {
  const lab=el('modelLab'),open=el('openModel'),stage=el('modelCanvas'),slider=el('modelSlider')
  let spec,screen,observation,scene,draft,selected=0,epoch=0,canAct=false
  let view=null,run=0,free=false,playing=false,ended=false,step=0,baseline=null
  const binary=()=>spec.id==='binary'
  const hasResult=()=>free||Number.isFinite(observation?.readings[selected])
  const measuring=()=>observation?.predicted&&observation.readings.includes(null)
  const value=()=>free?slider.valueAsNumber:binary()?spec.target:spec.values[selected]
  const spans=()=>simulate(spec,value())
  const span=()=>free?spans()[step]:screen.span||[spec.target,spec.target,spec.target]
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')

  function hint() {
    if(lab.hidden||!spec)return ''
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
    text('modelPlay',playing?'暂停':ended?'重新播放':'播放')
    if(restart)run++
    view={kind:spec.id,run,playing,ended,showResult:move,baseline:free?baseline:null,
      ...(binary()?{slots,span:span()}:{...simulate(spec,value()),x:value()})}
    if(!scene)return
    scene.set({value:value(),showResult:move,playing,ended,baseline:free?baseline:null,
      adjustLength:free&&spec.id==='lever'?adjustLength:null,
      span:binary()?span():null,complete:free?binary()&&span()[2]===value():!screen.span},restart)
  }
  function telemetry(state) {
    let hint='金色光点示意电流方向'
    if(spec.id==='lever'){
      const force=format(state.result)
      const equal=Math.abs(force*state.x-20)<1e-8?'=':'≈'
      hint=lab.classList.contains('enlarged')
        ? '力矩  2 N × 10 cm = 20 N·cm '+equal+' '+force+' N × '+state.x+' cm'
        : '左右力矩均为 20 N·cm'
    }
    if(spec.id==='sliding-friction')hint=state.t.toFixed(2)+' s · 速度 '+state.speed.toFixed(2)+' m/s'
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
    } catch {
      if(ticket===epoch)failure()
    }
  }
  function viewpoint(angle) {
    for(const b of el('modelAngles').children)b.setAttribute('aria-pressed',String(b.dataset.angle===angle))
    scene?.home(angle)
  }
  function enlarge(on) {
    if(lab.classList.contains('enlarged')===on)return
    lab.classList.toggle('enlarged',on)
    lab.scrollTop=0
    el('modelEnlarge').setAttribute('aria-pressed',String(on))
    text('modelEnlarge',on?'返回双视图':'放大模型')
    el('modelAngles').hidden=!on||!scene?.angles
    viewpoint()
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
    free=false
    if(spec&&screen)draw(true)
    if(restoreFocus)open.focus({preventScroll:true})
  }
  function clear() {
    if(!lab.hidden)close(false)
    view=null
    open.hidden=true
    spec=screen=observation=baseline=draft=null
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
    text('modelInput','目标 '+value()+' 号')
    text('modelOutput','区间 ['+lo+', '+hi+']  ·  中点 '+mid)
  }
  function renderSamples() {
    const readings=observation.readings
    el('modelSamples').setAttribute('aria-busy',String(!canAct&&measuring()))
    const max=Math.max(...readings.filter(Number.isFinite),.001)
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
      output.textContent=recorded?number(result.toFixed(2),spec.resultUnit):'点击测量'
      b.append(output)
      if(recorded) {
        b.style.setProperty('--value',100*result/max+'%')
        b.setAttribute('aria-pressed',String(i===selected))
        b.title='回放这组测量'
      }
      return b
    }))
  }
  function renderComparison() {
    const read=simulate(spec,value()).result
    const unit=spec.resultUnit
    const box=el('modelComparison')
    text('modelPin',baseline?'更新 A 组':'固定为 A 组')
    if(!baseline) {
      box.textContent='固定一组读数，再拖动滑块比较变化并出题。'
      return
    }
    const delta=format(format(read)-format(baseline.result))
    const scale=Math.max(baseline.result,read)
    const line=(label,x,result)=>{
      const row=document.createElement('div')
      const bar=document.createElement('i')
      bar.style.setProperty('--value',100*result/scale+'%')
      row.append(label+'  '+number(x,spec.unit),bar,number(format(result),unit))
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
    text('modelGenerate',binary()?'用 '+value()+' 号出题':'用两组出题')
    el('modelPin').hidden=binary()
    el('modelComparison').hidden=binary()
    if(binary()) {
      const steps=spans()
      const prev=button('上一步',()=>{step--;render()})
      const next=button('下一步',()=>{step++;render()})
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
    el('modelDraft').hidden=true
    stage.parentElement.classList.toggle('measuring',screen.busy&&!free)
    text('modelTitle',spec.title)
    el('modelFollow').setAttribute('aria-pressed',String(!free))
    el('modelFree').setAttribute('aria-pressed',String(free))
    el('modelFree').disabled=screen.busy||!binary()&&!observation?.predicted
    el('modelExplore').hidden=!free
    el('modelStrip').hidden=!binary()
    el('modelSamples').hidden=free||binary()||!observation?.predicted
    text('modelCondition',spec.condition)
    text('modelFormula',free||binary()||observation?.predicted&&!measuring()?spec.formula:'')
    if(binary())renderStrip()
    else {
      text('modelInput',spec.variable+'  '+number(value(),spec.unit))
      const output=free?format(simulate(spec,value()).result):observation.readings[selected]?.toFixed(2)
      text('modelOutput',spec.observable+'  '+(hasResult()?number(output,spec.resultUnit):'待测量'))
    }
    el('modelActions').replaceChildren()
    if(free)renderFree()
    else renderClass()
    if(el('heyu').dataset.open==='true'&&el('heyuBubble').textContent!==hint())guide(hint(),'info')
    draw(restart)
  }
  function explore() {
    step=0
    render(true)
  }
  function adjustLength(length) {
    if(!free||spec.id!=='lever')return
    // Let the same range control snap to the lesson's bounds and step.
    const old=slider.value
    slider.valueAsNumber=length
    if(slider.value!==old)explore()
  }
  function show(packet,data,activity) {
    if(packet.stage==='explore')return clear()
    if(!spec||screen?.rev!==packet.rev) {
      clear()
      spec=modelFor(activity)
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
    screen=packet
    observation=data
    if(lab.hidden)return draw(restart)
    // A real device action, even during free exploration, always regains the view.
    free=false
    render(restart)
  }
  open.onclick=()=>{
    if(!spec||!screen)return
    lab.hidden=false
    open.setAttribute('aria-expanded','true')
    const [min,max,increment]=spec.range
    Object.assign(slider,{min,max,step:increment})
    slider.setAttribute('aria-label',spec.variable)
    text('modelMin',min)
    text('modelMax',max)
    render(true)
    mount()
    el('closeModel').focus({preventScroll:true})
    if(innerWidth<=880)lab.scrollIntoView({block:'nearest'})
    guide(hint(),'info')
  }
  el('closeModel').onclick=()=>close()
  el('modelFree').onclick=()=>{
    if(free)return
    slider.value=value()
    free=true
    explore()
  }
  el('modelFollow').onclick=()=>{
    if(!free)return
    free=false
    render(true)
  }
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
    if(key==='P'){
      if(binary())el('modelActions').lastElementChild?.click()
      else el('modelPin').click()
    } else {
      if(key==='L')slider.stepDown()
      else slider.stepUp()
      explore()
    }
    return true
  }
  return {show,sync,clear,close,back,hint,dial,chooseNumber,
    get view(){return view},get active(){return !lab.hidden},get exploring(){return free},get elapsed(){return scene?.time??-1}}
}
