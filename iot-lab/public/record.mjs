// Held in memory for the current question only. Deliberately omit credentials,
// raw lesson JSON, future questions, device identifiers and solution fields.
export class LessonRecord {
  constructor(clock=Date.now) {
    this.clock=clock
    this.reset()
  }
  reset(activity,version=0) {
    this.title=activity?.title||''
    this.version=version
    this.type=activity?.interaction.validator||''
    this.timing=activity?.timing?structuredClone(activity.timing):null
    this.started=this.clock()
    this.actions=[]
    this.environment=[]
    this.pending=null
    this.total=0
    this.samples=0
    this.usb=0
    this.wireless=0
    this.firmware=0
    this.attempts=0
    this.outcome=null
    this.score=''
    this.flags={disconnects:0,retries:0}
  }
  begin(frame,cmd,usb,started=this.clock()) {
    this.pending={atMs:Math.max(0,started-this.started),source:usb==='firmware'?'firmware':usb==='MQTT'?'MQTT':usb?'USB':'virtual',mode:frame.mode,
      action:cmd.act,label:cmd.label,question:frame.head}
  }
  confirm(frame) {
    if(!this.pending||frame.busy||this.version!==frame.rev)return
    const row=this.pending
    this.pending=null
    row.responseMs=Math.max(0,this.clock()-this.started-row.atMs)
    row.sequence=frame.seq
    row.progress=frame.progress
    if(frame.feedback)row.feedback=frame.feedback
    if(row.action==='submit') {
      row.passed=frame.ok
      this.attempts++
      this.outcome=frame.ok
      this.score=frame.score||''
    }else if(row.action!=='review'&&row.action!=='enter'){
      this.outcome=null
      this.score=''
    }
    if(this.type.startsWith('experiment.') && frame.detail&&frame.stage!=='explore')row.modelReadings=frame.detail
    if(row.source==='USB')this.usb++
    if(row.source==='MQTT')this.wireless++
    if(row.source==='firmware')this.firmware++
    this.total++
    this.actions.push(row)
    if(this.actions.length>300)this.actions.shift()
  }
  observe(packet,night) {
    this.samples++
    this.environment.push({atMs:Math.max(0,this.clock()-this.started),source:packet.firmware?'firmware':packet.wireless?'MQTT':packet.usb?'USB':'virtual',relativeLight:packet.value,night})
    if(this.environment.length>200)this.environment.shift()
  }
  summary() {
    return {actions:this.total,usbActions:this.usb,wirelessActions:this.wireless,firmwareActions:this.firmware,confirmedSamples:this.samples,submissions:this.attempts,
      passed:this.outcome,score:this.score,...this.flags}
  }
  export() {
    return {format:'hewan-lab/1',title:this.title,exercise:this.type,revision:this.version,
      startedAt:new Date(this.started).toISOString(),durationMs:Math.max(0,this.clock()-this.started),
      note:'仅记录本题已确认的操作。USB 表示串口，MQTT 表示独立节点，firmware 表示固件仿真，virtual 表示网页输入。来源标明通信方式，不证明已使用实物。物理读数来自游戏模型，光照为相对值。响应时间包含课堂处理和动画。',
      ...(this.timing?{timing:this.timing}:{}),
      summary:this.summary(),truncated:this.total>this.actions.length||this.samples>this.environment.length,
      actions:this.actions.slice(),environment:this.environment.slice()}
  }
}
