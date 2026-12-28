// Simulated electrical input only. Real elapsed time defines the edges of a
// held key. The firmware still debounces the signal and measures the interval.
const turns={
  L:[[9,{}],[10,{4:0,5:0}],[18,{4:1,5:1}]],
  R:[[9,{}],[10,{4:0,5:1}],[18,{4:1,5:1}]],
  P:[[3,{6:0}],[3,{6:1}],[43,{6:0}],[3,{6:1}],[3,{6:0}],[42,{6:1}]]
}
export class PinTimeline {
  constructor(clock=()=>Math.round(performance.now())){
    this.clock=clock
    this.last=clock()
    this.clear()
  }
  clear(){
    this.queue=[]
    this.held=false
    this.press=''
    this.ticket=''
  }
  push(text) {
    const match=/^(L|R|P|down|up) ([a-f0-9]{12})$/.exec(text)
    if(!match)return
    const [,key,ticket]=match
    if(this.ticket!==ticket){
      this.clear()
      this.ticket=ticket
    }
    if(key==='P'&&this.press===ticket)return
    if(this.queue.length>=10){
      if(key==='up')this.clear()
      return
    }
    if(key==='P')this.press=ticket
    this.queue.push({key,at:this.clock()})
  }
  sample(currentTicket) {
    const now=this.clock()
    const from=Math.max(this.last,now-250)
    this.last=now
    const elapsed=Math.max(1,now-from)
    // Flush old commands on a course change. A newly rendered view can reach
    // the display a few milliseconds before its D packet reaches the board.
    if(!currentTicket){this.clear();return [[elapsed,{6:1}]]}
    if(this.ticket!==currentTicket){
      this.held=false
      if(this.queue.length&&now-this.queue[0].at>500)this.clear()
      return [[elapsed,{6:1}]]
    }
    if(!this.queue.length)return [[elapsed,{6:this.held?0:1}]]
    if(Object.hasOwn(turns,this.queue[0].key))return turns[this.queue.shift().key]
    const steps=[]
    let t=from
    while(this.queue.length&&!Object.hasOwn(turns,this.queue[0].key)){
      const {at,key}=this.queue.shift()
      const edge=Math.max(at,t)
      if(edge>t)steps.push([edge-t,{6:this.held?0:1}])
      t=edge
      this.held=key==='down'
    }
    if(t<now||!steps.length)steps.push([Math.max(1,now-t),{6:this.held?0:1}])
    return steps
  }
}
