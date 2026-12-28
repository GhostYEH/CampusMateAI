import {accept,binding,nextNight} from './binding.mjs'
import {LessonRecord} from './record.mjs'

const same=(a,b)=>a!=null&&b!=null&&JSON.stringify(a)===JSON.stringify(b)

// A tab owns one classroom, one dial and one environmental node. Each event
// stays in its original state until it is acknowledged, superseded or cancelled.
export class LabSession {
  constructor({send,display,sky,log,notice,change,clock=Date.now}) {
    Object.assign(this,{send,display,sky,log,notice,change,clock})
    this.online=false
    this.ready=false
    this.rev=this.seq=this.stamp=this.presses=this.readings=this.accepted=0
    this.night=false
    this.frame=this.screen=this.outgoing=this.event=this.request=null
    this.ambient=this.lightAck=this.lightCommand=null
    this.metrics={retries:0,ignored:0,completed:0}
    this.record=new LessonRecord(clock)
  }
  get canAct() {
    return this.online&&this.ready&&!this.event&&!this.request&&!!this.frame&&
      this.screen?.stamp===this.frame.stamp&&!this.frame.busy&&!!this.frame.buttons.length
  }
  get waiting(){
    return !!(this.event||this.request||this.frame?.stamp!==this.screen?.stamp)
  }
  get bridge(){
    return {take:()=>this.take(),report:raw=>this.report(JSON.parse(raw))}
  }
  take() {
    const next=this.outgoing||this.lightCommand
    if(!next)return ''
    if(this.outgoing)this.outgoing=null
    else this.lightCommand=null
    return JSON.stringify(next)
  }
  network(online) {
    const recovered=!this.online&&online
    if(this.online&&!online&&this.rev)this.record.flags.disconnects++
    this.online=online
    if(recovered) {
      this.sync()
      if(this.ambient)this.resendLight()
      else if(this.lightAck)this.send('binding/light',this.lightAck)
    }
    this.change()
  }
  load(activity) {
    this.activity=activity
    if(!this.ready)return
    this.rev++
    this.record.reset(activity,this.rev)
    this.frame=this.screen=this.event=this.lightCommand=this.lightAck=this.observation=null
    if(this.ambient) {
      this.ambient={...this.ambient,id:++this.readings,rev:this.rev}
    }
    this.log('加载第 '+this.rev+' 版课程 · '+activity.title)
    this.dispatch({act:'load',night:this.night,activity:{title:activity.title,interaction:activity.interaction}})
  }
  dispatch(command){
    this.request=this.outgoing={...command,rev:this.rev,seq:++this.seq}
    this.watch()
  }
  watch(){
    this.since=this.clock()
    this.retryAt=this.since+2400
    this.warned=false
    this.change()
  }
  choose(index,source=false) {
    if(!this.canAct||!Number.isInteger(index)||!this.frame.buttons[index])return false
    this.event={rev:this.rev,seq:this.seq,id:++this.presses,index,usb:source===true,wireless:source==='MQTT',firmware:source==='firmware'}
    this.startedPress=this.clock()
    this.watch()
    this.send('event/dial',this.event)
    return true
  }
  light(value,source=false) {
    if(!Number.isInteger(value)||value<0||value>100)return
    this.ambient={rev:this.rev,id:++this.readings,value,usb:source===true,wireless:source==='MQTT',firmware:source==='firmware'}
    this.lightCommand=this.lightAck=null
    this.resendLight()
  }
  resendLight() {
    if(!this.online||!this.frame||!this.ambient)return
    this.lightRetryAt=this.clock()+2400
    this.send('event/light',this.ambient)
  }
  ignore() {
    this.metrics.ignored++
    return false
  }
  receive(topic,msg) {
    if(!this.online||msg?.rev!==this.rev)return this.ignore()
    switch(topic) {
      case 'event/light':
        if(!same(msg,this.ambient)||!this.frame)return this.ignore()
        this.lightCommand={act:'sky',id:msg.id,rev:this.rev,night:nextNight(this.night,msg.value)}
        this.log('↑ event/light #'+msg.id+' · '+msg.value+'% · '+(msg.firmware?'固件仿真':msg.wireless?'独立节点':msg.usb?'USB':'模拟'))
        return true
      case 'binding/light':
        if(!same(msg,this.lightAck))return this.ignore()
        if(this.ambient?.id===msg.id) {
          this.record.observe(this.ambient,msg.night)
          this.ambient=null
        }
        this.sky(msg.night)
        return true
      case 'event/dial': {
        if(!same(msg,this.event)||!accept(msg,'dial',this.frame,this.accepted)||
            this.frame.seq!==this.seq||this.frame.busy)return this.ignore()
        this.accepted=msg.id
        this.event=null
        const command=this.frame.buttons[msg.index]
        this.log('↑ event/dial #'+msg.id+' · '+command.label+' · '+(msg.usb?'USB':'模拟'))
        if(command.act==='retry')this.load(this.activity)
        else {
          this.record.begin(this.frame,command,msg.firmware?'firmware':msg.wireless?'MQTT':msg.usb,this.startedPress)
          this.dispatch(command)
        }
        return true
      }
      case 'binding/dial': {
        if(!same(msg,this.frame)||msg.seq!==this.seq||this.event||this.request||msg.stamp===this.screen?.stamp)return this.ignore()
        const initial=!this.screen
        this.screen=msg
        this.record.confirm(msg)
        if(msg.ok===true)this.metrics.completed++
        this.display(msg,this.observation)
        if(initial&&this.ambient)this.resendLight()
        this.change()
        return true
      }
      default:return this.ignore()
    }
  }
  report(data) {
    if(data.error)return this.notice(data.error)
    if(data.ready){
      this.ready=true
      if(this.activity)this.load(this.activity)
      return
    }
    if(data.rev!==this.rev)return this.ignore()
    if(data.seq===undefined&&data.lightId!==undefined) {
      if(this.ambient?.id!==data.lightId)return this.ignore()
      this.night=data.hour>=18
      this.lightAck={rev:this.rev,id:data.lightId,night:this.night}
      if(this.online)this.send('binding/light',this.lightAck)
      return
    }
    if(data.seq!==this.seq||(!this.request&&(!this.frame?.busy||data.busy)))return this.ignore()
    this.request=this.outgoing=null
    this.frame={...binding(this.activity,data),stamp:++this.stamp}
    // Keep numeric readings alongside the accepted frame, off the device wire.
    // The lab sees them only after binding/dial acknowledges that exact frame.
    const payload=data.payload
    this.observation=Array.isArray(payload?.readings)&&!data.explore?.visible
      ? {predicted:!!payload.predicted,readings:payload.readings.slice()}
      : null
    if(!this.lightAck&&!this.ambient)this.lightAck={rev:this.rev,id:0,night:this.night}
    this.watch()
    if(this.online)this.sync()
  }
  sync() {
    if(this.event)this.send('event/dial',this.event)
    else if(this.request)this.outgoing=this.request
    else if(this.frame){
      this.send('binding/dial',this.frame)
      if(this.lightAck&&!this.ambient)this.send('binding/light',this.lightAck)
    }
  }
  tick() {
    if(!this.online||!this.ready)return
    const now=this.clock()
    if(this.ambient&&now>this.lightRetryAt)this.resendLight()
    if(!this.waiting)return
    if(now>this.retryAt) {
      // Retry the same event ID or command sequence, never a new action.
      this.retryAt=now+4000
      this.metrics.retries++
      this.record.flags.retries++
      this.sync()
    }
    if(!this.warned&&now-this.since>(this.seq===1?90000:15000)){
      this.warned=true
      this.notice('设备响应较慢，正在重新同步。长时间没有恢复时可点「重置本题」。')
    }
  }
}
