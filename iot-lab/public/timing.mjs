import {timeSources,makeTimeLesson,comparisonTopics,comparisonPlan,makeComparison} from './samples.mjs'
export {timeSources,makeTimeLesson} from './samples.mjs'

export function timingDialog({device,display,restore,create,log,notify,lesson}){
  const $=id=>document.getElementById(id)
  const panel=$('measurement')
  let input=null,values=[],pressing=false,started=0,holdTimer,revision=0,pointer=null
  let issued=false,plan=null
  const total=()=>plan?6:5
  const pair=()=>$('sampleMode').value!=='half'
  const configuring=()=>pair()&&!plan
  const group=i=>i<3?'甲组':'乙组'
  function configure(reset=false){
    plan=null
    values=[]
    const task=$('sampleMode').value
    const compare=pair()
    $('sampleMode').disabled=false
    $('capture').hidden=compare
    $('pairPlan').hidden=!compare
    $('repeatSample').hidden=$('createMath').hidden=compare
    $('createMath').disabled=true
    $('bars').classList.toggle('paired',compare)
    $('sampleCount').textContent=compare?'每组 3 次':'0 / 5'
    $('timeTitle').textContent=compare?'哪一组用时的中位数更长？':'不用看表，你能按出半秒吗？'
    if(!compare){
      $('chartKey').textContent='目标线 500 毫秒 · 绿色表示相差不超过 50 毫秒'
      paint()
      return
    }
    $('linkTitle').textContent='关联课程 · '+lesson()
    const {labels,guide}=comparisonTopics[task]
    $('taskGuide').textContent=guide
    for(const [i,id] of ['conditionA','conditionB'].entries()){
      if(!reset)$(id).value=labels[i]
      $(id).readOnly=task!=='custom'
    }
    if(!reset)$('hypothesis').value=''
    $('planError').textContent=''
    display({stamp:'timing-'+(++revision),leds:Array(16).fill('off')})
  }
  $('sampleMode').onchange=()=>{if(input&&!pressing&&!values.length)configure()}
  $('pairPlan').oninput=()=>{$('planError').textContent=''}
  $('beginPair').onclick=()=>{
    if(!input||!configuring())return
    try{
      plan=comparisonPlan($('sampleMode').value,[$('conditionA').value,$('conditionB').value],$('hypothesis').value,lesson())
    }catch(err){$('planError').textContent=err.message;return}
    $('sampleMode').disabled=true
    $('pairPlan').hidden=true
    $('capture').hidden=$('repeatSample').hidden=$('createMath').hidden=false
    $('chartKey').textContent='甲组 · '+plan.labels[0]+'　　 乙组 · '+plan.labels[1]
    paint()
    if(!$('hold').hidden)$('hold').focus()
  }
  const set=text=>{$('sampleStatus').textContent=text}
  function clearHold(){
    clearTimeout(holdTimer)
    pressing=false
    started=0
    pointer=null
    $('sampleMode').disabled=!!plan||!!values.length
    $('hold').classList.remove('holding')
  }
  function paint(){
    const done=values.length===total()
    $('sampleCount').textContent=values.length+' / '+total()
    $('createMath').disabled=!done
    $('hold').disabled=done
    $('sampleMode').disabled=!!plan||!!values.length
    const max=Math.max(650,...values)
    $('bars').style.setProperty('--target',(500/max*100)+'%')
    $('bars').replaceChildren(...Array.from({length:total()},(_,i)=>{
      const v=values[i],item=document.createElement('li')
      const bar=document.createElement('span')
      const label=document.createElement('b')
      label.textContent=v===undefined?'—':v+(plan?'':' ms')
      item.dataset.value=v??''
      bar.style.height=(v===undefined?0:v/max*100)+'%'
      if(!plan&&Math.abs(v-500)<=50)bar.classList.add('hit')
      item.append(bar,label)
      return item
    }))
    const seen=values.length
    const leds=Array.from({length:16},(_,n)=>{
      if(done)return 'pass'
      if(plan&&n%8>=6)return 'off'
      const pos=plan&&n>=8?n-2:n
      const next=seen*(plan?2:3)
      return pos<next?'lit':pos===next?'mid':'off'
    })
    display({stamp:'timing-'+(++revision),leds})
    if(plan){
      $('timeTitle').textContent=done?'两组数据已采齐':group(seen)+' · '+plan.labels[seen<3?0:1]+' · 第 '+(seen%3+1)+' 次'
      set(done?'已记录六次用时，单位为毫秒。可根据本组数据生成四道题。':
        (seen?'上次 '+values.at(-1)+' 毫秒。':'')+comparisonTopics[plan.task].guide)
      return
    }
    set(done?'五次已采齐。可用这组数据生成三道统计题。':(seen?'已记录 '+values.at(-1)+' 毫秒。':'')+'试着按住半秒，再松开。')
  }
  function abort(message){
    if(!panel.open)return
    finish()
    notify(message)
  }
  function start(){
    if(!panel.open||configuring()||values.length===total()||pressing)return
    $('sampleMode').disabled=true
    pressing=true
    started=performance.now()
    $('hold').classList.add('holding')
    set('正在计时，松开后记录。')
    holdTimer=setTimeout(()=>{
      if(input?.source==='firmware')input.send('up')
      clearHold()
      set('没收到有效的松开信号。松开后再按一次。')
    },6500)
  }
  function record(v){
    if(!panel.open||!pressing||values.length===total())return
    clearHold()
    if(!Number.isInteger(v)||v<80||v>5000){set('时长超出 80 至 5000 毫秒，已忽略。请再试一次。');return}
    values.push(v)
    log(timeSources[input.source]+' · 第 '+values.length+' 次按压 '+v+' 毫秒')
    paint()
  }
  function release(){
    if(!input)return
    if(input.source==='firmware')input.send('up')
    else if(input.source==='virtual'&&pressing)record(Math.round(performance.now()-started))
    pointer=null
    if(!pressing&&!values.length&&!plan)$('sampleMode').disabled=false
  }
  function down(id){
    if(pointer!==null||pressing||!input||values.length===total())return
    $('sampleMode').disabled=true
    pointer=id
    if(input.source==='firmware'){
      if(!input.send('down'))return abort('仿真板已断开。重新连接后请重新采样。')
    }else if(input.source==='virtual')start()
  }
  function finish(){
    if(!input)return
    if(input.source==='firmware')input.send('up')
    clearHold()
    input=null
    panel.close()
    restore()
  }
  $('timing').onclick=()=>{
    if($('timing').disabled)return
    input=device()
    if(!input)return
    issued=false
    values=[]
    const hw=['USB','MQTT'].includes(input.source)
    $('hold').hidden=hw
    $('physical').hidden=!hw
    $('timeSource').textContent=timeSources[input.source]
    $('method').textContent=input.source==='firmware'?'仿真板根据模拟引脚的按下和松开时间计算。示数为模拟时钟值。':
      hw?'旋钮接点去抖后由开发板计时。记录精度受硬件和采样周期影响。':'使用本页的计时器，未接入开发板。'
    $('sampleMode').value='half'
    configure()
    panel.showModal()
    panel.scrollTop=0
    if(!hw)$('hold').focus()
  }
  $('hold').onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0||pointer!==null)return
    e.currentTarget.setPointerCapture(e.pointerId)
    down(e.pointerId)
  }
  $('hold').onpointerup=e=>{if(e.pointerId===pointer)release()}
  $('hold').onpointercancel=e=>{if(e.pointerId===pointer)abort('按压被取消。请重新采集。')}
  $('hold').onkeydown=e=>{
    if(![' ','Enter'].includes(e.key))return
    e.preventDefault()
    if(!e.repeat)down('keyboard')
  }
  $('hold').onkeyup=e=>{if([' ','Enter'].includes(e.key)&&pointer==='keyboard')release()}
  window.addEventListener('blur',()=>{if(panel.open&&(pressing||pointer!==null))abort('按压期间页面失焦。请重新采集。')})
  $('repeatSample').onclick=()=>{
    if(input?.source==='firmware')input.send('up')
    clearHold()
    configure(true)
  }
  $('cancelSample').onclick=finish
  panel.oncancel=e=>{e.preventDefault();finish()}
  $('createMath').onclick=()=>{
    if(issued||!input||configuring()||values.length!==total())return
    const activity=plan?makeComparison(values,input.source,plan):makeTimeLesson(values,input.source)
    issued=true
    finish()
    create(activity)
  }
  return {
    get active(){return panel.open},abort,
    press(){if(!panel.open)return false;if(input?.source!=='virtual')start();return true},
    duration(ms){if(input&&input.source!=='virtual')record(ms)}
  }
}
