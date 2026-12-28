import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import {WebSocket} from 'ws'
import {portable} from './paths.mjs'

import {PinTimeline} from './pins.mjs'
export async function startSimulator(device) {
  if(device.host!=='127.0.0.1')throw Error('固件仿真仅支持本机回环。')
  const script=fileURLToPath(new URL('./simulator/board.py',import.meta.url))
  // Only a numeric port and a temporary local pairing code are needed by the firmware.
  const env={HEWAN_SIM_PORT:String(device.port),HEWAN_SIM_CODE:device.key}
  for(const k of ['PATH','SystemRoot','TEMP','TMP','HOME','USERPROFILE','LOCALAPPDATA','APPDATA']){
    if(process.env[k])env[k]=process.env[k]
  }
  const python=portable?fileURLToPath(new URL('../runtime/python/python.exe',import.meta.url)):(process.env.PYTHON_BIN||'python')
  const proc=spawn(python,['-B','-E','-s',script,'--mqtt'],
    {env,stdio:['pipe','pipe','pipe'],windowsHide:true})
  const ready=Promise.withResolvers()
  let ended=false,closing=false,error='',timer,deadman,owner=null,pending=false
  let state={power:true,online:false,linked:false,leds:'0'.repeat(16),level:75,changed:0}
  let power=true,level=75,published='',sent=0
  let ticket=''
  const pins=new PinTimeline()
  const replies=createInterface({input:proc.stdout})
  const broadcast=()=>{
    const serial=JSON.stringify(state)
    if(owner?.readyState===WebSocket.OPEN&&(serial!==published||Date.now()-sent>1200)){
      owner.send(serial)
      published=serial
      sent=Date.now()
    }
  }
  const fail=err=>{
    if(ended)return
    ended=true
    clearInterval(timer)
    clearTimeout(deadman)
    if(!closing){
      const msg=portable?'固件仿真未启动或已退出。请重新完整解压离线包。':'固件仿真未启动或已退出。请使用 Python 3.10 以上版本。'
      ready.reject(Error(msg))
      console.warn(msg,err?.code||'',error.slice(-300))
      if(owner)owner.close(1011)
    }
    if(proc.exitCode==null&&!proc.killed)proc.kill()
  }
  proc.stderr.on('data',data=>{error=(error+data).slice(-500)})
  proc.on('error',fail)
  proc.on('exit',fail)
  proc.stdin.on('error',fail)
  replies.on('line',line=>{
    if(ended)return
    try{
      const r=JSON.parse(line)
      pending=false
      clearTimeout(deadman)
      if(r.frames.length){
        state.leds=r.frames.at(-1)
        state.changed++
      }
      ticket=r.ticket||''
      Object.assign(state,{power:r.power,online:r.online,linked:r.linked,level})
      if(r.online)ready.resolve()
      broadcast()
    }catch(err){fail(err)}
  })
  const step=()=>{
    if(pending||ended||closing)return
    pending=true
    const steps=pins.sample(state.linked&&power&&owner?ticket:'')
    const adc=Math.min(65535,Math.ceil((100-level)*65535/100))
    proc.stdin.write(JSON.stringify({steps,adc,power})+'\n')
    deadman=setTimeout(fail,5500)
  }
  timer=setInterval(step,40)
  step()
  const timeout=setTimeout(fail,13500)
  try{await ready.promise}finally{clearTimeout(timeout)}
  return {
    get state(){return {...state}},
    attach(ws){
      if(ended||owner?.readyState===WebSocket.OPEN)return ws.close(4009)
      owner=ws
      published=''
      broadcast()
      ws.on('message',(b,binary)=>{
        if(owner!==ws||binary||b.length>24)return
        const key=b.toString()
        if(key==='off'||key==='on'){
          power=key==='on'
          pins.clear()
        }else if(/^A (100|\d{1,2})$/.test(key))level=Number(key.slice(2))
        else if(power&&state.linked)pins.push(key)
      })
      ws.on('close',()=>{if(ws===owner){owner=null;pins.clear()}})
    },
    async close(){
      if(ended)return
      closing=true
      clearInterval(timer)
      clearTimeout(deadman)
      const closed=once(proc,'exit')
      proc.stdin.end()
      const kill=setTimeout(()=>proc.kill(),1800)
      try{await closed}finally{clearTimeout(kill);replies.close()}
    }
  }
}
