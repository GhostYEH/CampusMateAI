import test from 'node:test'
import assert from 'node:assert/strict'
import {makeTimeLesson} from '../public/timing.mjs'
import {normalize} from '../public/import.mjs'
import {DeviceState} from '../public/radio.mjs'

test('5,832 timing sets include duplicate readings, both endpoints and all 6 hit counts',()=>{
  const domain=[80,449,450,500,550,551,5000,480,520]
  const counts=new Set()
  let cases=0
  for(const a of domain)for(const b of domain)for(const c of domain)for(const d of domain.slice(0,8)){
    const values=[a,b,c,d,d]
    const activity=makeTimeLesson(values,'firmware')
    const median=[...values].sort((x,y)=>x-y)[2]
    const hits=values.filter(v=>v>=450&&v<=550).length
    counts.add(hits)
    const result=[median,Math.max(...values)-Math.min(...values),hits]
    assert.deepEqual(activity.timing.valuesMs,values)
    for(const [i,t] of activity.interaction.params.turns.entries()){
      assert.equal(new Set(t.options).size,3)
      assert.equal(Number.parseInt(t.options[t.answer]),result[i])
    }
    cases++
  }
  assert.equal(cases,5832)
  assert.equal(counts.size,6)
})

test('timing source and values are checked, raw imported JSON cannot claim timed evidence',()=>{
  for(const v of [0,79,5001,99999,NaN,Infinity,undefined,'500',null,500.25]){
    assert.throws(()=>makeTimeLesson([500,500,500,500,v],'USB'))
  }
  const all=[500,500,500,500,500]
  assert.throws(()=>makeTimeLesson(all,'unknown'))
  assert.throws(()=>makeTimeLesson(all.slice(1),'virtual'))
  const a=makeTimeLesson(all,'USB')
  all[0]=1
  assert.equal(a.timing.valuesMs[0],500)
  assert.equal(normalize(a).timing,undefined)
})

test('late releases, repeated events and a stale measuring session cannot affect a new question',()=>{
  let now=0
  const results=[],frames=[]
  const dev=new DeviceState({status(){},press(){},spin(){},light(){},send:l=>frames.push(l),duration:v=>results.push(v),clock:()=>now})
  dev.render({stamp:1,leds:Array(16).fill('off')},0)
  dev.receive('H 0123abcd L T')
  const id=dev.ticket
  const msg='E 0123abcd '+id+' 1 T 413'
  assert(dev.receive(msg))
  assert(!dev.receive(msg))
  dev.render({stamp:2,leds:Array(16).fill('pass')},0)
  assert(!dev.receive('E 0123abcd '+id+' 2 T 491'))
  assert(dev.receive('E 0123abcd '+dev.ticket+' 3 T 250'))
  assert(!dev.receive('E 0123abcd '+dev.ticket+' 4 T -99'))
  now=8000
  dev.tick()
  assert(!dev.receive('E 0123abcd '+dev.ticket+' 5 T 331'))
  assert.deepEqual(results,[413,250])
})
