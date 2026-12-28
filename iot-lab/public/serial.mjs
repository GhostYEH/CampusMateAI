// Web Serial bridge for the HW1 console. Only an explicit hardware selection opens a port.
// Firmware can advertise L (light sensor) or N (knob only). Legacy READY is also accepted.
const colors={off:'0',lit:'1',mid:'2',pass:'3',miss:'4'}
export const ledPattern=frame=>frame.leds.map(l=>colors[l]).join('')
const disconnected='USB 连接已断开，已切回虚拟交互台。'
export async function connectUSB(handlers,{serial=navigator.serial,helloMs=700,timeoutMs=6000,heartbeatMs=3000}={}) {
  const port=await serial.requestPort()
  await port.open({baudRate:115200})
  let reader,writer
  try {
    reader=port.readable.getReader()
    writer=port.writable.getWriter()
  }catch(error) {
    reader?.releaseLock()
    await port.close().catch(()=>{})
    throw error
  }
  const enc=new TextEncoder(),dec=new TextDecoder()
  let live=false,stopping=false,hasLight=false,hasTiming=false,buffer='',failure='',discard=false,heartbeat=false
  let confirm,rejectLink,hello,timeout,pulse,last='',lastSeen=Date.now()
  const connected=new Promise((yes,no)=>{confirm=yes; rejectLink=no})
  function stop(reason='') {
    if(stopping)return
    stopping=true
    failure=reason
    reader.cancel().catch(()=>{})
  }
  function write(line) {
    if(!stopping)writer.write(enc.encode(line+'\n')).catch(()=>stop('串口写入失败，已切回虚拟交互台。'))
  }
  function handle(line) {
    if(stopping)return
    if(/^HW1 READY( [LN]( T)?)?$/.test(line)) {
      heartbeat=line!=='HW1 READY'
      hasLight=line.includes(' L')
      hasTiming=line.endsWith(' T')
      lastSeen=Date.now()
      if(live) {
        // A board reset loses its pixels. Restore the latest acknowledged display.
        if(last)write(last)
        handlers.sensor?.(hasLight)
        return
      }
      live=true
      clearInterval(hello)
      clearTimeout(timeout)
      if(heartbeat) pulse=setInterval(()=>{
        if(Date.now()-lastSeen>heartbeatMs*3)return stop('设备心跳超时，已切回虚拟交互台。')
        write('PING')
      },heartbeatMs)
      confirm()
      return
    }
    if(!live)return
    if(line==='PONG'){lastSeen=Date.now(); return}
    if(line==='P')handlers.press()
    else if(hasTiming&&/^T \d{1,5}$/.test(line))handlers.duration?.(Number(line.slice(2)))
    else if(line==='R')handlers.spin(1)
    else if(line==='L')handlers.spin(-1)
    else if(/^S (\d{1,2}|100)$/.test(line)&&(!heartbeat||hasLight)) {
      hasLight=true
      handlers.light(Number(line.slice(2)))
    }
  }
  async function run() {
    try {
      while(!stopping){
        const {done,value}=await reader.read()
        if(done){if(!stopping)failure=disconnected; break}
        for (const ch of dec.decode(value,{stream:true})){
          if(ch==='\n'){
            if(!discard)handle(buffer.trim())
            buffer=''
            discard=false
          } else if(buffer.length>=120) discard=true
          else if(!discard)buffer+=ch
        }
      }
    } catch {failure=disconnected}
    finally {
      stopping=true
      clearInterval(hello)
      clearTimeout(timeout)
      clearInterval(pulse)
      if(live&&!failure) {
        let limit
        try{
          await Promise.race([
            writer.write(enc.encode('BYE\n')),
            new Promise((_,reject)=>{limit=setTimeout(()=>reject(Error('timeout')),700)})
          ])
        }catch{await writer.abort().catch(()=>{})}
        finally{clearTimeout(limit)}
      }
      reader.releaseLock()
      writer.releaseLock()
      await port.close().catch(()=>{})
      if(!live)rejectLink(Error(failure||'未识别交互台。'))
      else handlers.closed(failure)
    }
  }
  const helloLine=()=>write('HW1?')
  hello=setInterval(helloLine,helloMs)
  timeout=setTimeout(()=>stop('未收到设备应答，请确认板上运行的是配套 main.py。'),timeoutMs)
  const read=run()
  // Let a queued boot message drain before writing to the console.
  await connected
  if(stopping)throw Error(disconnected)
  return {
    get hasLight(){return hasLight},
    get hasTiming(){return hasTiming},
    close:()=>{stop();return read},
    render(s,cursor) {
      const line='D '+ledPattern(s)+' '+(cursor+1)
      if(line!==last){write(line);last=line}
    }
  }
}
