import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import { courses } from '../courses.mjs'
import { normalize, importActivities } from '../public/import.mjs'
import { nextNight,accept,binding } from '../public/binding.mjs'
import { connectUSB } from '../public/serial.mjs'
import { serve } from '../start.mjs'

test('course normalization preserves checks, rejects incomplete activities',()=>{
  courses.forEach(c=>normalize(c))
  const a=structuredClone(courses[1])
  const b=structuredClone(courses[2])
  a.interaction.params.answer={}
  b.interaction.params.exploration={kind:'logic'}
  assert.throws(()=>normalize(a))
  assert.throws(()=>normalize(b))
  assert.equal(importActivities(courses[3]).result.length,1)
  const c=structuredClone(courses[0])
  c.interaction.params.turns[1].answer=4
  assert.throws(()=>normalize(c))
  const d=structuredClone(courses[5])
  d.interaction.params.subdivisions=2
  assert.throws(()=>normalize(d))
})
test('light hysteresis does not flicker in the middle',()=>{
  assert.deepEqual([29,30,48,55,56].map(x=>nextNight(false,x)),[true,false,false,false,false])
  assert.deepEqual([29,30,48,55,56].map(x=>nextNight(true,x)),[true,true,true,true,false])
})
test('stale or duplicate actions, invalid indices and sensors are rejected',()=>{
  const state={rev:5,seq:10,buttons:['a','b']}
  const packet={rev:5,seq:10,index:0,id:6}
  assert(accept(packet,'dial',state,5))
  assert(!accept(packet,'dial',state,6))
  for(const bad of [{rev:4},{seq:9},{index:-1},{index:2},{index:0.5},{id:NaN}]){
    assert(!accept({...packet,...bad},'dial',state,5))
  }
  assert(!accept({...packet,value:101},'light',state,5))
  assert(!accept({...packet,value:0},'other',state,5))
  assert(accept({...packet,value:0},'light',state,5))
})
test('real binary plan yields the displayed intervals without an answer field',()=>{
  for (const [n,mid] of [8,12,14,13].entries()){
    const wire=binding(courses[0],{payload:{choices:Array(n)},result:{},hour:9})
    assert.equal(wire.leds.indexOf('mid')+1,mid)
    assert.equal(wire.leds.filter(c=>c!=='off').length,2**(4-n)-1)
    assert(!JSON.stringify(wire).includes('answer'))
  }
})
test('same-origin local service and websocket guard',async t=>{
  const lab=await serve(0)
  t.after(lab.close)
  assert.equal((await fetch(lab.url+'/api/lab')).status,200)
  assert.equal((await fetch(lab.url+'/api/lab',{headers:{Origin:'https://example.org'}})).status,403)
  assert.equal((await fetch(lab.url+'/api/local-courses')).status,404)
  assert.equal((await fetch(lab.url+'/package.json')).status,404)
  assert.equal((await fetch(lab.url+'/api/saves/abc')).status,200)
  const ws=new WebSocket(lab.url.replace('http','ws')+'/mqtt',{origin:'https://example.org'})
  await once(ws,'error')
})
test('simulated Web Serial handles partial frames, knob, light, feedback, disconnect',async t=>{
  const events=[]
  const enc=new TextEncoder(),dec=new TextDecoder()
  let input
  const port={
    open:async opts=>assert.equal(opts.baudRate,115200),
    readable:new ReadableStream({start(controller){input=controller}}),
    writable:new WritableStream({write:chunk=>events.push(dec.decode(chunk).trim())}),
    close:async()=>events.push('closed')
  }
  Object.defineProperty(navigator,'serial',{configurable:true,value:{requestPort:async()=>port}})
  t.after(()=>delete navigator.serial)
  const promise=connectUSB({spin:d=>events.push(d),light:v=>events.push(v),press:()=>events.push('P'),closed:()=>{}})
  for(const s of ['boot\r\nHW1 RE','ADY\r\nR\nL\nP\nS ','33\nS 104\n'])input.enqueue(enc.encode(s))
  const link=await promise
  link.render({leds:Array(16).fill('lit')},1)
  await link.close()
  assert.deepEqual(events,[1,-1,'P',33,'D 1111111111111111 2','BYE','closed'])
})
