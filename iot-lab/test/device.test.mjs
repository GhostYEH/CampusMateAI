import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import mqtt from 'mqtt'
import {serve} from '../start.mjs'
import {privateInterface} from '../device.mjs'

const opts={host:'127.0.0.1',port:0}
const event=(c,name)=>once(c,name,{signal:AbortSignal.timeout(4000)})

test('standalone hardware port stays off by default and requires a selected private interface',async t=>{
  const lab=await serve(0)
  t.after(lab.close)
  assert.equal(lab.device,null)
  assert.equal((await fetch(lab.url+'/api/lab').then(r=>r.json())).wireless,false)
  for(const host of ['0.0.0.0','::','127.0.0.2','localhost','example.com','198.51.100.88'])assert(!privateInterface(host))
  assert(privateInterface('127.0.0.1'))
})

test('standalone MQTT admits the paired board and one loopback classroom with distinct topics',async t=>{
  const lab=await serve(0,opts)
  const clients=[]
  t.after(async()=>{await Promise.allSettled(clients.map(c=>c.endAsync(true)));await lab.close()})
  const info=await fetch(lab.url+'/api/lab').then(r=>r.json())
  assert.equal(info.wireless,true)
  assert(!JSON.stringify(info).includes(lab.device.key))
  const station='mqtt://127.0.0.1:'+lab.device.port
  const controller=lab.url.replace('http:','ws:')+'/device'
  function client(url,options){
    const c=mqtt.connect(url,{protocolVersion:4,reconnectPeriod:0,connectTimeout:3000,...options})
    clients.push(c)
    return c
  }
  const boardOptions={clientId:'hewan-station',username:'station',password:lab.device.key}
  const hostOptions={clientId:'hewan-host',wsOptions:{origin:lab.url}}
  const unpaired=client(station,{...boardOptions,password:'unpaired'})
  await event(unpaired,'error')
  const board=client(station,boardOptions)
  await event(board,'connect')
  const host=client(controller,hostOptions)
  await event(host,'connect')
  const second=client(controller,hostOptions)
  await event(second,'error')
  assert(host.connected)
  for(const [from,to,topic,payload] of [[board,host,'hewan/hw/up','H 0123abcd L'],[host,board,'hewan/hw/down','D 0123abcd bb112233 1111111211111110 1']]){
    const [grant]=await to.subscribeAsync(topic,{qos:1})
    assert.equal(grant.qos,1)
    const reply=event(to,'message')
    await from.publishAsync(topic,payload,{qos:1})
    const [name,buf]=await reply
    assert.equal(name,topic)
    assert.equal(buf.toString(),payload)
  }
  assert.equal(lab.broker.connectedClients,0)
})
