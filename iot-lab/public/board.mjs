// The simulator supplies voltages and reads back pixels, never lesson actions.
export function mountBoard({notice,attach,detach,ticket}){
  const el=id=>document.getElementById(id)
  let state=null
  const ws=new WebSocket('ws://'+location.host+'/pins')
  el('board').hidden=false
  el('serial').hidden=true
  el('radio').hidden=true
  function send(key) {
    if(ws.readyState!==WebSocket.OPEN)return false
    ws.send(key)
    return true
  }
  function render(){
    const connected=state?.linked&&state.online&&state.power
    el('power').disabled=!state
    el('adc').disabled=!state?.power
    el('signal').textContent=!state?'未连接':!state.power?'已模拟掉线':connected?'MQTT 已握手':state.online?'等待课堂':'节点重连中'
    el('signal').classList.toggle('up',!!connected)
    el('power').textContent=state&&!state.power?'恢复节点连接':'模拟掉线'
    el('path').textContent=connected?'上方旋钮经 GPIO 4 / 5 / 6 输入。灯色由仿真板回传。':'固件未接管旋钮。仍可点击上方选项直接操作课堂。'
    el('pixels').replaceChildren(...Array.from(state?.leds||'0'.repeat(16),n=>{
      const i=document.createElement('i')
      i.className='p'+n
      return i
    }))
    el('pixels').setAttribute('data-leds',state?.leds||'')
  }
  ws.onmessage=e=>{
    const data=JSON.parse(e.data)
    if(!state){
      attach()
      el('adc').value=data.level
      el('adcValue').textContent=data.level+'%'
    }
    state=data
    render()
  }
  ws.onclose=e=>{
    const wasActive=!!state
    state=null
    render()
    if(wasActive)detach()
    notice(e.code===4009?'另一个页面已在使用仿真板，本页可使用虚拟设备。':'仿真板已断开。请确认服务正常后刷新页面。')
  }
  el('power').onclick=()=>{
    if(state&&send(state.power?'off':'on'))el('power').disabled=true
  }
  el('adc').oninput=e=>{
    el('adcValue').textContent=e.target.value+'%'
    send('A '+e.target.value)
  }
  render()
  return {
    get pixels(){return state?.leds||''},
    get ready(){return !!(state?.power&&state.linked&&state.online)},
    input(key){return (key==='up'||this.ready)&&!!ticket()&&send(key+' '+ticket())}
  }
}
