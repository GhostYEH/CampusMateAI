import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {createServer} from 'node:net'
import {fileURLToPath} from 'node:url'
import {setTimeout as sleep} from 'node:timers/promises'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import path from 'node:path'
const root=process.argv[2]?path.resolve(process.argv[2]):fileURLToPath(new URL('../../',import.meta.url))
const offline=existsSync(path.join(root,'iot-lab','demo.json'))
const socket=createServer()
socket.listen(0,'127.0.0.1')
await once(socket,'listening')
const port=socket.address().port
await new Promise(resolve=>socket.close(resolve))
const url='http://127.0.0.1:'+port
function run(name,...args){
  const p=spawn('cmd.exe',['/d','/c',name,...args],{cwd:offline?root:path.join(root,'iot-lab'),windowsHide:true,
    env:{...process.env,IOT_PORT:String(port)},stdio:['ignore','pipe','pipe']})
  let output=''
  for(const stream of [p.stdout,p.stderr])stream.on('data',b=>output+=b.toString())
  const done=once(p,'close')
  return {ended:async()=>{
    const [code]=await done
    assert.equal(code,0,output)
    return output
  },running:()=>p.exitCode===null,output:()=>output}
}
async function status(){
  return fetch(url+'/api/lab',{signal:AbortSignal.timeout(300)}).then(r=>r.json()).catch(()=>null)
}
function stop(){return run('停止河湾物联网.cmd').ended()}
async function cycle(duplicate,mode='regular'){
  const command=mode==='simulation'?'启动河湾固件仿真.cmd':'启动河湾物联网.cmd'
  const args=mode==='simulation-flag'?['--simulate','--no-open']:['--no-open']
  const service=run(command,...args)
  try{
    for(let i=0;i<200&&service.running()&&!await status();i++)await sleep(110)
    const health=await status()
    assert(health,service.output()||'server not responding')
    assert.equal(health.portable,offline)
    assert.equal(health.simulation,mode!=='regular')
    assert.equal(health.wireless,mode!=='regular')
    assert.equal(health.connected,0)
    const home=await (await fetch(url)).text()
    assert(home.includes('物联网实验室'))
    assert.equal(home.includes('id="local" hidden'),offline)
    assert.equal((await (await fetch(url+'/api/courses')).json()).length,10)
    if(duplicate) {
      const second=run(command,...args)
      for(let i=0;i<50&&second.running();i++)await sleep(110)
      assert(!second.running(),'Duplicate start did not return')
      await second.ended()
      assert(service.running())
      const healthCheck=run('自检河湾物联网.cmd','--no-pause')
      await healthCheck.ended()
      assert.equal((await status()).connected,0)
    }
  }finally{
    if((await status())?.portable===offline)await stop()
  }
  await service.ended()
  assert.equal(await status(),null)
}
await cycle(true)
await cycle(false)
await cycle(true,'simulation')
if(!offline)await cycle(false,'simulation-flag')
await stop()
console.log('PASS Windows regular and simulation launch, repeat, self-test, stop, relaunch and clean exit',offline?'offline':'project')
