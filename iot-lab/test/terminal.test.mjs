import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,statSync,rmSync} from 'node:fs'
import {networkInterfaces,tmpdir} from 'node:os'
import {join} from 'node:path'
import {PassThrough} from 'node:stream'
import {EventEmitter,once} from 'node:events'
import {settings,browserPath} from '../device/terminal.mjs'
import {hostLink,sshArgs} from '../device/link.mjs'
import {gatewayModel,retrySeconds} from '../study-gateway.mjs'
import {serve} from '../start.mjs'
import {generateStudy} from '../study-generator.mjs'
import {studyPlan} from '../public/study-plan.mjs'
import {leverLesson,savedLessons,updateLessons} from '../public/terminal-library.mjs'
import {config} from '../../world-design-app/lib/config.js'

test('the terminal boots without a board and only explicit private hardware binds MQTT',t=>{
  assert.deepEqual(settings({}),{mode:'standalone',httpPort:18947,device:null})
  assert.equal(settings({CAMPUSMATE_IOT_MODE:'usb'}).device,null)
  assert.deepEqual(settings({CAMPUSMATE_IOT_MODE:'simulate'}).device,{host:'127.0.0.1',port:0,simulate:true})
  assert.throws(()=>settings({CAMPUSMATE_IOT_MODE:'unknown'}))
  for(const input of ['0','-7','65536','80abc','3.5','1e2',' 53'])
    assert.throws(()=>settings({CAMPUSMATE_IOT_PORT:input}))
  const env={CAMPUSMATE_IOT_MODE:'hardware'}
  for(const ip of [undefined,'127.0.0.1','0.0.0.0','::1','example.org','203.0.113.1'])
    assert.throws(()=>settings({...env,CAMPUSMATE_IOT_HOST_IP:ip}))
  const ip=Object.values(networkInterfaces()).flat().find(n=>n.family==='IPv4'&&/^10\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\./.test(n.address))
  if(!ip)return
  const dir=mkdtempSync(join(tmpdir(),'river-tests-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  env.CAMPUSMATE_IOT_HOST_IP=ip.address
  const key=settings(env,dir).device.key
  assert.match(key,/^[a-f0-9]{32}$/)
  assert.equal(settings(env,dir).device.key===key,true)
  if(process.platform!=='win32')assert.equal(statSync(join(dir,'pair.key')).mode&0o077,0)
})

test('a missing browser is reported instead of launching a shell command',()=>{
  assert.equal(browserPath({CHROMIUM_BIN:process.execPath}),process.execPath)
  assert.throws(()=>browserPath({CHROMIUM_BIN:'missing; exit',PATH:''}),/Chromium/)
})

test('all five shortcuts stay offline at every level and can round-trip through course import',async()=>{
  const noGateway=()=>assert.fail('offline shortcut used the gateway')
  for(const level of ['start','practice','challenge']) {
    for(const topic of ['二分查找','单摆周期','欧姆定律','滑动摩擦力','杠杆平衡']) {
      const plan=await generateStudy({topic,level,notes:''},noGateway,AbortSignal.timeout(1000),noGateway)
      assert.equal(plan.source,'local')
      assert.deepEqual(studyPlan({...plan,notes:'not exported'}),plan)
      const broken=structuredClone(plan)
      broken.activities[1].interaction.validator='script'
      assert.throws(()=>studyPlan(broken))
    }
  }
})

test('the offline library keeps only checked lessons and never evicts an old course silently',()=>{
  let stored=null
  const storage={getItem:()=>stored,setItem:(_,text)=>{stored=text}}
  const lesson=leverLesson()
  assert.equal(lesson.activities[1].interaction.params.model,'lever')
  assert.deepEqual([0,2].map(i=>lesson.activities[i].interaction.params.options.find(o=>o.correct).text),['三分之一倍','150 牛'])
  assert.deepEqual(savedLessons(storage),[])
  updateLessons(storage,{...lesson,notes:'sensitive',report:'sensitive'})
  assert(!stored.includes('sensitive'))
  updateLessons(storage,lesson)
  assert.deepEqual(savedLessons(storage),[lesson])
  for(let i=1;i<6;i++)updateLessons(storage,{...lesson,topic:'学习示例 '+i})
  assert.match(updateLessons(storage,{...lesson,topic:'下一堂课'}),/已满/)
  assert.equal(savedLessons(storage).length,6)
  updateLessons(storage,lesson,true)
  assert.equal(savedLessons(storage).length,5)
  stored='[{"format":"not-a-lesson"}]'
  assert.throws(()=>savedLessons(storage))
  assert.throws(()=>updateLessons(storage,lesson))
})

test('gateway honors retry time but never retries authorization failures',()=>{
  assert.equal(retrySeconds({upstreamStatus:403}),0)
  assert.equal(retrySeconds({upstreamStatus:429,retryAfter:'15'}),15)
  assert.equal(retrySeconds({upstreamStatus:429,details:'access_rejected'}),0)
  assert.equal(retrySeconds({upstreamStatus:429,retryAfter:'2',details:'{"error":{"retry_policy":{"retry":false}}}'}),0)
  const details=JSON.stringify({error:{message:JSON.stringify({retry_policy:{retry:true,retry_after:17}})}})
  assert.equal(retrySeconds({upstreamStatus:429,details}),17)
})

function fixture(t) {
  const before={...config}
  t.after(()=>Object.assign(config,before))
  Object.assign(config,{baseUrl:'http://127.0.0.1:3010/v1',model:'deepseek-v4.1-flash',apiKey:'unit-test-only'})
  return {system:'test',user:'测试课题',schema:{type:'object',properties:{issue:{type:'string'}}},signal:AbortSignal.timeout(1500)}
}

test('DeepSeek uses the world editor configuration, honors abort and never follows redirects',async t=>{
  const input=fixture(t)
  const fetch=t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,config.baseUrl+'/chat/completions')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer '+config.apiKey)
    const data=JSON.parse(options.body)
    assert.equal(data.model,config.model)
    assert.match(data.messages[1].content,/测试课题/)
    assert.equal(data.response_format.type,'json_object')
    return Response.json({choices:[{message:{content:'{"issue":""}'}}]})
  })
  const model=gatewayModel()
  assert.deepEqual(await model.complete(input),{issue:''})
  assert.equal(fetch.mock.callCount(),1)
  await assert.rejects(model.complete({...input,signal:AbortSignal.abort()}),{name:'AbortError'})
  config.baseUrl='http://example.org/v1'
  await assert.rejects(model.complete(input),/HTTPS/)
  config.apiKey=''
  await assert.rejects(model.complete(input),/尚未接入/)
  assert.equal(fetch.mock.callCount(),1)
})

test('responses from a refusing proxy never reach the device or trigger another provider',async t=>{
  const input=fixture(t)
  const fetch=t.mock.method(globalThis,'fetch',async()=>new Response('sensitive upstream data',{status:403}))
  await assert.rejects(gatewayModel().complete(input),error=>{
    assert.doesNotMatch(error.message,/sensitive|unit-test-only/i)
    assert.match(error.message,/网关拒绝/)
    return true
  })
  assert.equal(fetch.mock.callCount(),1)
})

test('canceling a slow request releases the terminal for another course and closes upstream',async t=>{
  fixture(t)
  const realFetch=globalThis.fetch
  const started=Promise.withResolvers(),stopped=Promise.withResolvers()
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,config.baseUrl+'/chat/completions')
    started.resolve()
    return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>{
      stopped.resolve()
      reject(options.signal.reason)
    },{once:true}))
  })
  const lab=await serve(0,null,{terminal:true,studyTimeout:4000})
  t.after(lab.close)
  const post=(topic,signal)=>realFetch(lab.url+'/api/study-plan',{
    method:'POST',headers:{'X-Lab-Action':'generate','Content-Type':'application/json'},
    body:JSON.stringify({topic,level:'practice'}),signal
  })
  const abort=new AbortController()
  const pending=post('食物链中的能量传递',abort.signal)
  await started.promise
  assert.equal((await post('杠杆平衡')).status,429)
  abort.abort()
  await assert.rejects(pending,{name:'AbortError'})
  await stopped.promise
  const response=await post('杠杆平衡')
  const data=await response.json()
  assert.equal(data.plan.source,'local')
  assert.equal(data.plan.activities[1].interaction.params.model,'lever')
})

test('SSH accepts an alias or user and host but never options or shell text',()=>{
  for(const target of ['','-V','-oProxyCommand=other','node@','a@a@b','ssh board','host\ncmd','node@host;id'])
    assert.throws(()=>sshArgs(target))
  for(const target of ['board','node@board-5b.local'])assert.equal(sshArgs(target).at(-1),target)
})

test('the SSH channel handles split messages, cancellation, stale replies and disconnection',async()=>{
  const remote=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),kill(){this.emit('exit',1)}})
  const signals=[]
  const first=Promise.withResolvers()
  const connected=Promise.withResolvers()
  const link=hostLink(remote,async(input,signal)=>{
    signals.push(signal)
    return input.topic==='A'?first.promise:{topic:'B'}
  },connected.resolve)
  remote.stdout.write('{"ready":true}\n{"id":1,')
  await connected.promise
  remote.stdout.write('"input":{"topic":"A"}}\n{"cancel":1}\n')
  assert(signals[0].aborted)
  const next=once(remote.stdin,'data')
  remote.stdout.write('{"id":2,"input":{"topic":"B"}}\n')
  first.resolve({topic:'A'})
  assert.deepEqual(JSON.parse(String((await next)[0])),{id:2,plan:{topic:'B'}})
  remote.emit('exit',0)
  await link
})
