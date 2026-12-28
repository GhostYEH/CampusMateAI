import {ledPattern} from './serial.mjs'

const up='hewan/hw/up', down='hewan/hw/down'
const token=()=>crypto.randomUUID().replaceAll('-','').slice(0,12)
const hello=/^H ([0-9a-f]{8}) ([LN])( T)?$/
const event=/^E ([0-9a-f]{8}) ([0-9a-f]{12}) ([1-9]\d{0,10}) (P|L|R|S (?:100|\d{1,2})|T \d{1,5})$/

// Every answer state has a fresh ticket. Turning the dial does not invalidate
// consecutive ticks. Acknowledging a press invalidates the previous ticket.
export class DeviceState {
  constructor({send,status,press,spin,light,duration,clock=Date.now}){
    Object.assign(this,{send,status,press,spin,light,duration,clock})
    this.boot=''
    this.ticket=''
    this.last=0
    this.lastHello=0
    this.view=null
    this.cursor=0
  }
  off(reason) {
    if(!this.boot)return
    this.boot=this.ticket=''
    this.status(false,false,reason)
  }
  tick(){
    if(this.boot&&this.clock()-this.lastHello>7300)this.off('无线节点心跳超时，已切回虚拟设备。')
  }
  render(view,cursor){
    const moved=this.cursor!==cursor
    const changed=view?.stamp!==this.view?.stamp
    const repaint=view?.leds!==this.view?.leds
    this.cursor=cursor
    this.view=view
    if(changed)this.ticket=token()
    if(changed||moved||repaint)this.respond()
  }
  respond(){
    if(this.view&&this.boot)this.send('D '+this.boot+' '+this.ticket+' '+ledPattern(this.view)+' '+(this.cursor+1))
  }
  receive(line) {
    if(typeof line!=='string'||line.length>90)return false
    let msg=hello.exec(line)
    if(msg){
      this.lastHello=this.clock()
      if(msg[1]!==this.boot){
        this.boot=msg[1]
        this.hasTiming=!!msg[3]
        this.ticket=token()
        this.last=0
        this.status(true,msg[2]==='L','')
      }
      this.respond()
      return true
    }
    msg=event.exec(line)
    if(!msg||msg[1]!==this.boot||msg[2]!==this.ticket||Number(msg[3])<=this.last||!this.view)return false
    this.last=Number(msg[3])
    const key=msg[4]
    if(key==='P')this.press()
    else if(key.startsWith('T ')){if(this.hasTiming)this.duration?.(Number(key.slice(2)))}
    else if(key==='L'||key==='R')this.spin(key==='L'?-1:1)
    else this.light(Number(key.slice(2)))
    return true
  }
}

export function connectWiFi(handlers) {
  const client=mqtt.connect('ws://'+location.host+'/device',{clientId:'hewan-host',
    clean:true,protocolVersion:4,reconnectPeriod:1500,connectTimeout:5000,
    queueQoSZero:false,resubscribe:false})
  let closed=false
  const send=line=>{
    if(client.connected&&!closed)client.publish(down,line,{qos:0,retain:false})
  }
  const state=new DeviceState({...handlers,send})
  const timer=setInterval(()=>state.tick(),800)
  function close(){
    if(closed)return
    if(state.boot)send('X '+state.boot+' '+state.ticket)
    closed=true
    clearInterval(timer)
    client.end()
  }
  function stop(reason){close();handlers.closed(reason)}
  client.on('error',err=>{
    if(!closed&&[4,5].includes(err.code))stop('另一个课堂正在使用无线交互台，请先在原页面断开。')
  })
  client.on('connect',()=>client.subscribe(up,{qos:1},(err,g)=>{
    if(!closed&&(err||g?.[0]?.qos!==1))stop('无线通道订阅失败，请重新连接。')
  }))
  client.on('close',()=>{if(!closed)state.off('无线通道断开，已切回虚拟设备，正在重连。')})
  client.on('message',(topic,payload)=>{if(!closed&&topic===up)state.receive(payload.toString())})
  return {close,render:(s,c)=>state.render(s,c),get connected(){return !!state.boot},
    get hasTiming(){return state.hasTiming},get ticket(){return state.ticket}}
}
