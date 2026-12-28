import {spawn} from 'node:child_process'
import {createServer} from 'node:net'
import {existsSync} from 'node:fs'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as delay} from 'node:timers/promises'

const host='127.0.0.1'
const standard='http://'+host+':11434'
const unavailable='没有找到可用的本机模型。可先体验离线课，或启动带有本地模型的 Ollama 后重试。'
const usable=name=>/^[\w.-]+(?:\/[\w.-]+)?\:[\w.-]+$/.test(name)&&!/cloud/i.test(name)

async function freeAddress() {
  const server=createServer()
  await new Promise((resolve,reject)=>server.once('error',reject).listen(0,host,resolve))
  const {port}=server.address()
  await new Promise(resolve=>server.close(resolve))
  return 'http://'+host+':'+port
}

async function installed(url,model,signal) {
  const reply=await fetch(url+'/api/tags',{signal:AbortSignal.any([signal,AbortSignal.timeout(1300)]),redirect:'error'})
  if (!reply.ok) return false
  const {models}=await reply.json()
  return models?.some(item=>item.name===model && !item.remote_host && !item.remote_model && item.size>0)
}

// Only reached on an explicit local generation request. A private Ollama
// process uses an existing installation. Never pull weights or change config.
export function localModel() {
  const model=process.env.IOT_STUDY_MODEL||'qwen3.5:4b'
  let own, idle
  function close() {
    clearTimeout(idle)
    if (own) own.child.kill()
    own=null
  }
  async function resolve(signal) {
    if (!usable(model)) throw Error(unavailable)
    if (own && await installed(own.url,model,signal).catch(()=>false)) return own.url
    close()
    if (await installed(standard,model,signal).catch(()=>false)) return standard
    const parts=model.split(':')
    const name=parts[0].includes('/')?parts[0]:'library/'+parts[0]
    const root=[process.env.OLLAMA_MODELS,join(homedir(),'.ollama','models')].find(dir=>
      dir && existsSync(join(dir,'manifests','registry.ollama.ai',name,parts[1])))
    if (!root) throw Error(unavailable)
    const url=await freeAddress()
    signal.throwIfAborted()
    const child=spawn('ollama',['serve'],{stdio:'ignore',windowsHide:true,
      env:{...process.env,OLLAMA_HOST:url,OLLAMA_NO_CLOUD:'1',OLLAMA_MODELS:root}})
    own={child,url}
    const stopped=()=>{if (own?.child===child) own=null}
    child.on('error',stopped).once('exit',stopped)
    for(let i=0;i<45 && own?.child===child;i++) {
      if (await installed(url,model,signal).catch(()=>false)) return url
      await delay(200,undefined,{signal})
    }
    close()
    throw Error(unavailable)
  }
  async function complete({system,user,schema,signal}) {
    clearTimeout(idle)
    try {
      const url=await resolve(signal)
      const reply=await fetch(url+'/api/chat',{method:'POST',redirect:'error',signal,
        headers:{'Content-Type':'application/json'},
        body:JSON.stringify({model,stream:false,think:false,format:schema,
          options:{temperature:0.25,num_ctx:6144,num_predict:2400},
          messages:[{role:'system',content:system},{role:'user',content:user}]})})
      if (!reply.ok) throw Error(unavailable)
      const data=await reply.json()
      if (data.done_reason==='length'||!data.message?.content) throw Error('本机模型没有生成完整课程，请缩小课题范围。')
      try {return JSON.parse(data.message.content)}
      catch {throw Error('本机返回的课程格式不完整，请再试一次。')}
    } finally {
      if(own) idle=setTimeout(close,180000).unref()
    }
  }
  return {complete,close}
}
