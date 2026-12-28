import assert from 'node:assert/strict'
import {once} from 'node:events'
import mqtt from 'mqtt'
import {serve} from './start.mjs'
import {WebSocket} from 'ws'
import {setTimeout as delay} from 'node:timers/promises'
import {portable} from './paths.mjs'
import {DeviceState} from './public/radio.mjs'

const simulate=portable||process.argv.includes('--simulate')
const server=await serve(0,simulate?{host:'127.0.0.1',port:0,simulate:true}:null)
const {resources}=server
console.log('资源检查通过。内置活动 '+resources.examples+' 个，字体分片 '+resources.fontFiles+' 个。')
const clients=[]
async function firmwareCheck(){
  const wsUrl=server.url.replace('http:','ws:')
  const hw=mqtt.connect(wsUrl+'/device',{wsOptions:{origin:server.url},clientId:'hewan-host',
    reconnectPeriod:0,connectTimeout:4500,protocolVersion:4})
  clients.push(hw)
  await once(hw,'connect',{signal:AbortSignal.timeout(5200)})
  const events=[]
  const state=new DeviceState({
    send:line=>hw.publish('hewan/hw/down',line),
    status:()=>{},spin:direction=>events.push(direction),press:()=>events.push('P'),
    light:value=>events.push('S '+value)
  })
  const waitFor=async(test,description)=>{
    for(let i=0;i<100;i++){
      if(test())return
      await delay(60)
    }
    throw Error('固件仿真检查超时，请重试。'+description)
  }
  hw.on('message',(topic,payload)=>{if(topic==='hewan/hw/up')state.receive(payload.toString())})
  await hw.subscribeAsync('hewan/hw/up',{qos:1})
  const ws=new WebSocket(wsUrl+'/pins',{origin:server.url})
  try {
    await once(ws,'open',{signal:AbortSignal.timeout(4500)})
    state.render({stamp:1,leds:['mid',...Array(15).fill('lit')]},0)
    await waitFor(()=>server.simulator.state.linked&&server.simulator.state.leds==='2'+'1'.repeat(15),'未收到灯色。')
    for(const key of ['R','L','P'])ws.send(key+' '+state.ticket)
    ws.send('A 15')
    await waitFor(()=>events.includes('S 15')&&events.includes('P'),'未收到旋钮或光敏变化。')
    assert.deepEqual(events.filter(x=>!String(x).startsWith('S ')),[1,-1,'P'])
    console.log('固件仿真检查通过。已验证独立 MQTT、旋钮双向转动、按键去抖、光敏变化和 16 灯回传。')
  }finally{ws.terminate()}
}
const connect=async()=>{
  const client=mqtt.connect(server.url.replace('http:','ws:')+'/mqtt',{
    wsOptions:{origin:server.url},protocolVersion:4,reconnectPeriod:0,connectTimeout:5000
  })
  clients.push(client)
  await once(client,'connect',{signal:AbortSignal.timeout(6000)})
  return client
}
try{
  const world=await fetch(server.url+'/api/worlds/world.shell.hewang/bundle').then(r=>r.json())
  assert.equal(world.worldId,'world.shell.hewang')
  for(const target of ['/','/app.mjs','/mqtt.min.js','/play/index.html','/play/index.wasm','/play/index.pck']){
    const r=await fetch(server.url+target,{method:'HEAD'})
    assert.equal(r.status,200,target)
  }
  const game=await connect(),node=await connect()
  const topic='hewan/self-test/'
  await game.subscribeAsync(topic+'event/dial',{qos:1})
  await node.subscribeAsync(topic+'binding/dial',{qos:1})
  for (const [from,to,path,packet] of [
    [node,game,'event/dial',{rev:1,seq:1,index:2}],
    [game,node,'binding/dial',{rev:1,seq:2,interval:[9,15,12]}]
  ]) {
    const ack=once(to,'message',{signal:AbortSignal.timeout(5000)})
    await from.publishAsync(topic+path,JSON.stringify(packet),{qos:1})
    const [received,buffer]=await ack
    assert.equal(received,topic+path)
    assert.deepEqual(JSON.parse(buffer.toString()),packet)
  }
  console.log('网页资源和本机 MQTT 双向通信检查通过。检查使用独立临时端口，不会中断正在运行的课堂。')
  if(simulate)await firmwareCheck()
  console.log('请在浏览器中检查三维画面。实物接线和传感器需要另行验证。')
} finally {
  await Promise.allSettled(clients.map(c=>c.endAsync(true)))
  await server.close()
}
