// Route input exclusively to this temporary view. Never mark a simulated frame
// as an observation of a real LED, or infer direction from a bare connection.
const labels=['顺时针转一格','逆时针转一格','按住约半秒再松开','核对前八绿、后八黄','核对前八黄、后八绿']
const patterns=['3333333322222222','2222222233333333']
const sources={firmware:'固件仿真 · MQTT',USB:'USB 串口',MQTT:'独立 MQTT 节点'}
export function diagnostics({device,display,restore,save,notify}){
  const $=id=>document.getElementById(id)
  const dialog=$('diagnostic')
  let input,report,step,down=false,seq=0,timer,deadline,waiting=false
  const simulated=()=>input?.source==='firmware'
  const prompt=t=>{$('diagPrompt').textContent=t}
  function later(fn,ms){
    clearTimeout(timer)
    timer=setTimeout(()=>{if(dialog.open)fn()},ms)
  }
  function release(){
    clearTimeout(timer)
    clearTimeout(deadline)
    if(simulated())input.send('up')
    down=false
    waiting=false
  }
  function close(){
    if(!dialog.open)return
    release()
    input=null
    dialog.close()
    restore()
  }
  function abort(){
    if(!dialog.open)return
    close()
    notify('设备状态变化，已停止检查。请重新连接后再试。')
  }
  function fail(text){
    release()
    waiting=true
    $('diagConfirm').hidden=true
    $('diagPrompt').className='issue'
    prompt(text+' 请重新检查。')
  }
  function advance(event){
    clearTimeout(deadline)
    clearTimeout(timer)
    report.steps.push({step:labels[step],...event})
    step++
    present()
  }
  function simulate(){
    if(step<2){
      if(!input.send(step===0?'R':'L'))abort()
    }else if(step===2){
      if(!input.send('down'))return abort()
      later(()=>{if(!input.send('up'))abort()},500)
    }else if(input.pixels()===patterns[step-3]){
      advance({observedBy:'simulator',pattern:input.pixels()})
    }else later(simulate,75)
  }
  function present(){
    const done=step===labels.length
    const light=!done&&step>=3
    $('diagCount').textContent=step+' / '+labels.length
    $('diagList').replaceChildren(...labels.map((label,i)=>{
      const item=document.createElement('li')
      const time=report.steps[i]?.durationMs
      item.textContent=(step>i?'✓　':(i+1)+'　')+label+(time?'　'+time+' ms':'')
      item.className=i===step?'current':i<step?'checked':''
      return item
    }))
    $('diagExport').disabled=!done
    $('diagConfirm').hidden=!light||simulated()
    $('diagConfirm').disabled=true
    if(light&&!simulated())later(()=>{$('diagConfirm').disabled=false},750)
    const pattern=done?'3'.repeat(16):light?patterns[step-3]:'0'.repeat(16)
    $('diagPixels').hidden=!light
    $('diagPixels').replaceChildren(...Array.from(pattern,d=>{
      const led=document.createElement('i')
      led.className='p'+d
      return led
    }))
    display({stamp:'diagnostic-'+(++seq),leds:Array.from(pattern,d=>d==='3'?'pass':d==='2'?'mid':'off')})
    if(done){
      report.finishedAt=new Date().toISOString()
      prompt(simulated()?'仿真检查完成。已收到两幅模拟灯色回传，尚未验证实物。':'输入与人工核对已记录。可导出记录，再回到课堂。')
      return
    }
    prompt(simulated()?'正在自动检查 · '+labels[step]:light?'从灯环数据输入端的第一颗开始核对。若不一致，检查 DIN 方向、电平转换和供电。':'请在板上'+labels[step]+'。')
    if(simulated()){
      deadline=setTimeout(()=>fail('未在预期时间内收到仿真板反馈。'),5000)
      later(simulate,180)
    }
  }
  function reset(){
    release()
    step=0
    report={format:'hewan-device-check/1',source:input.source,startedAt:new Date().toISOString(),
      note:simulated()?'本机仿真自动测试，不是实物验收。':'来源表示通信通道，灯色由操作者人工核对。本记录不证明计时精度。',steps:[]}
    $('diagPrompt').className=''
    $('diagNote').textContent=report.note+' 检查不计入作答。'
    $('diagMode').textContent=sources[input.source]
    present()
  }
  $('diagnostics').onclick=()=>{
    if(dialog.open||$('diagnostics').disabled)return
    input=device()
    if(!input||!Object.hasOwn(sources,input.source))return
    dialog.showModal()
    reset()
  }
  $('diagConfirm').onclick=()=>{
    if(dialog.open&&!simulated()&&!waiting&&step>=3&&step<5)
      advance({observedBy:'operator',pattern:patterns[step-3]})
  }
  $('diagExport').onclick=()=>{if(dialog.open&&!waiting&&step===5)save(report)}
  $('diagRepeat').onclick=reset
  $('diagClose').onclick=close
  dialog.oncancel=e=>{e.preventDefault();close()}
  return {
    get active(){return dialog.open},
    abort,
    spin(direction){
      if(waiting||step>1)return
      if(direction!==(step===0?1:-1))return fail('方向与提示相反。若按提示转动仍然出错，请断电检查 CLK 和 DT。')
      advance({direction})
    },
    press(){
      if(waiting||step!==2||down)return
      down=true
      prompt('已收到按下信号，等候松开。')
    },
    duration(ms){
      if(waiting||step!==2||!down)return
      down=false
      if(ms<80||ms>5000)return fail('本次用时不在 80 至 5000 毫秒范围内。')
      advance({durationMs:ms})
    }
  }
}
