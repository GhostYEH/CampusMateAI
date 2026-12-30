import {test} from 'node:test'
import assert from 'node:assert/strict'
import {studyJourney} from '../public/journey.mjs'

// Keep the unit suite independent of Chromium. Only the two disclosures and
// their text, children and visibility are needed to test browser callbacks.
function setup(t){
  t.mock.timers.enable({apis:['setInterval']})
  const doc={createElement:tag=>({
    tag,ownerDocument:doc,hidden:true,children:[],
    addEventListener(name,fn){this['on'+name]=fn},
    setAttribute(key,value){this[key]=value},
    append(...items){this.children.push(...items)},
    replaceChildren(...items){this.children=items},
    set textContent(value){this.children=value?[value]:[]},
    get textContent(){return this.children.map(item=>item.textContent??item).join(' ')}
  })}
  const form=doc.createElement('details')
  const receipt=doc.createElement('details')
  let time=0
  const advance=ms=>{time+=ms;t.mock.timers.tick(ms)}
  return {form,receipt,advance,journey:studyJourney(form,receipt,()=>time)}
}

test('only observed events advance the timeline, with separate measured durations',t=>{
  const {form,receipt,journey,advance}=setup(t)
  const run=journey.start({hasNotes:true,notes:'private-note',topic:'private-topic'})
  assert.equal(form.open,true)
  assert.equal(receipt.hidden,true)
  assert.match(form.textContent,/附有学习材料/)
  form.open=false
  advance(12300)
  assert.match(form.textContent,/等待课堂响应 12 秒/)
  assert.doesNotMatch(form.textContent,/校验|复核|private/)
  run.response(200)
  advance(18)
  run.check()
  advance(2)
  run.open('model')
  assert.equal(form.open,false,'keep the user’s choice while the request is active')
  advance(4)
  run.done()
  assert.equal(form.hidden,true)
  assert.equal(receipt.hidden,false)
  assert.equal(receipt.open,false)
  const [summary,,list]=receipt.children
  assert.match(summary.textContent,/本次出课 模型生成 12\.3 秒/)
  assert.deepEqual(list.children.map(row=>row.textContent),[
    '课堂响应 · HTTP 200 12.3 秒','已读取响应 18 毫秒','已校验 2 张讲解卡和 3 个活动 2 毫秒','已选中第一步 4 毫秒'
  ])
  const result=receipt.textContent
  assert.doesNotMatch(result,/private/)
  run.fail()
  advance(8000)
  assert.equal(receipt.textContent,result)
})

test('immediate cancellation and superseded callbacks leave the next request untouched',t=>{
  const {journey,form,receipt,advance}=setup(t)
  const cancelled=journey.start()
  cancelled.fail(true)
  assert.match(form.textContent,/已取消/)
  assert.doesNotMatch(form.textContent,/失败|校验/)
  const old=journey.start()
  old.response(200)
  const next=journey.start()
  advance(2400)
  cancelled.response(503)
  old.check()
  old.open('model')
  old.done()
  old.fail(true)
  assert.match(form.textContent,/等待课堂响应 2 秒/)
  assert.equal(receipt.hidden,true)
  next.response(200)
  next.check()
  next.open('local')
  next.done()
  assert.match(receipt.textContent,/内置课程/)
  assert.doesNotMatch(receipt.textContent,/模型生成|503|取消/)
})

test('request, HTTP, response reading, validation and lesson switch failures stay distinct',t=>{
  const {journey,form,receipt}=setup(t)
  journey.offline('离线演示课')
  const previous=receipt.textContent
  for(const [events,reason] of [
    [[],/未收到课堂响应/],
    [[503],/课堂请求失败 · HTTP 503/],
    [[200],/读取响应失败/],
    [[200,'check'],/本机校验失败/],
    [[200,'check','open'],/切换课程失败/]
  ]){
    const run=journey.start()
    for(const event of events)typeof event==='number'?run.response(event):run[event]('model')
    run.fail()
    assert.match(form.children[0].textContent,reason)
    assert.equal(form.children[2].children.at(-1).className,'failed')
    assert.equal(receipt.textContent,previous)
  }
})

test('offline sources replace any previous request record without inventing a duration',t=>{
  const {journey,form,receipt}=setup(t)
  for(const origin of ['离线演示课','离线课本','已导入课程包']){
    const pending=journey.start()
    pending.response(200)
    pending.check()
    pending.open('model')
    journey.offline(origin)
    pending.done()
    assert.equal(form.hidden,true)
    assert.ok(receipt.textContent.includes(origin))
    assert.match(receipt.textContent,/未发起出课请求/)
    assert.doesNotMatch(receipt.textContent,/HTTP|模型生成|秒/)
  }
  const stale=journey.start()
  journey.reset()
  stale.fail()
  assert.equal(form.hidden,true)
  assert.equal(form.textContent,'')
  assert.match(receipt.textContent,/已导入课程包/)
})
