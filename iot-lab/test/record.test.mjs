import test from 'node:test'
import assert from 'node:assert/strict'
import {LessonRecord} from '../public/record.mjs'
import {courses} from '../courses.mjs'
test('only a final engine reply counts, repeated and busy frames are ignored',()=>{
  let now=10000
  const r=new LessonRecord(()=>now)
  r.reset(courses[3],12)
  const cmd={act:'pick',label:'实验值'}
  r.begin({mode:'实验',head:'问题'},cmd,true)
  const ack={rev:12,seq:77,detail:'0.6 → 0.77 m',progress:'已运行'}
  r.confirm({...ack,busy:true})
  r.confirm({...ack,rev:11})
  assert.equal(r.total,0)
  now+=1600
  r.confirm(ack)
  r.confirm(ack)
  assert.equal(r.total,1)
  assert.equal(r.usb,1)
  assert.equal(r.actions[0].responseMs,1600)
  assert.equal(r.actions[0].modelReadings,ack.detail)
  r.reset(courses[4],13)
  assert.equal(r.total,0)
  assert(!JSON.stringify(r.export()).includes('实验值'))
})
test('record storage bounded and contains neither course keys nor identity data',()=>{
  const r=new LessonRecord()
  r.reset(courses[0],1)
  for(let i=0;i<301;i++){
    r.begin({head:'本轮',mode:'探究'},{act:'pick',label:'选择'},false)
    r.confirm({rev:1,seq:i})
    r.observe({value:i%100,usb:true},false)
  }
  const result=r.export()
  assert.equal(result.summary.actions,301)
  assert.equal(result.summary.usbActions,0)
  assert.equal(result.actions.length,300)
  assert.equal(result.environment.length,200)
  assert(result.truncated)
  assert(!/["](answer|correct|why|choices|turns|username|email|clientId)["]:/.test(JSON.stringify(result)))
})
