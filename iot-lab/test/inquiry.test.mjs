import test from 'node:test'
import assert from 'node:assert/strict'
import {fieldInteraction} from '../../architecture/ai-learning-loop/course/field-plan.mjs'
import {searchSteps} from '../../world-design-app/public/classroom-models.js'
import {courses} from '../courses.mjs'
import {normalize,importActivities} from '../public/import.mjs'
import {binding} from '../public/binding.mjs'

test('all 15 targets restore the correct intervals on course import',()=>{
  for(let target=1;target<=15;target++){
    const interaction=fieldInteraction({mode:'binary'},{target,prompt:'跟随区间。'})
    const imported=normalize({title:'重新导入',interaction})
    const plan=searchSteps(target)
    assert.deepEqual(imported.hardware.intervals,plan.map(x=>[x.lo,x.hi,x.mid]))
    for(const [i,turn] of plan.entries()){
      const cfg=binding(imported,{payload:{choices:Array(i)},result:{},hour:9})
      assert.equal(cfg.leds.indexOf('mid')+1,turn.mid)
      assert.equal(cfg.leds.filter(x=>x!=='off').length,turn.hi-turn.lo+1)
      assert.equal(cfg.leds[15],'off')
    }
    interaction.params.turns[0].text='普通决策'
    assert(!normalize({interaction}).hardware)
  }
})
test('exploration data comes from the course compiler and gates the final task',()=>{
  for(const c of courses.filter(x=>x.interaction.params.exploration)){
    const a=normalize(JSON.parse(JSON.stringify(c)))
    const model=a.interaction.params.exploration
    const first=binding(a,{explore:{visible:true,current:0,seen:[],done:false},hour:9})
    assert(!first.buttons.some(x=>['enter','submit','pick'].includes(x.act)))
    assert.equal(first.buttons.filter(x=>x.act==='predict').length,model.states[0].choices.length)
    assert(!/["](answer|why|states|correct)["]:/.test(JSON.stringify(first)))
    const observed=binding(a,{explore:{visible:true,current:0,seen:[0,1],done:true},hour:9})
    assert(observed.buttons.some(x=>x.act==='enter'))
    assert(!observed.buttons.some(x=>x.act==='predict'))
  }
})
test('invalid or incomplete exploration models never silently become ordinary quizzes',()=>{
  for(const c of courses.filter(x=>x.interaction.params.exploration)){
    const a=structuredClone(c)
    const model=a.interaction.params.exploration
    if(model.kind==='logic')model.states[0].bits=[true]
    if(model.kind==='quantity')model.states[1].input=model.states[0].input
    if(model.kind==='network')model.states[0].to=99
    if(model.kind==='cases')model.states[0].answer=3
    assert.throws(()=>normalize(a))
  }
})
test('one malformed binding cannot mask later valid lessons or promote an unbound quiz',()=>{
  const activity={...courses[4],activityId:'a'}
  const row={stationBinding:{lessonActivityId:'a'},activities:[activity]}
  const lessons=[{activities:[activity]},{...row,activities:{}},{...row,activities:[activity,activity]},row]
  const {result,skipped}=importActivities({worldSpec:{extensions:{teaching:{lessons}}}})
  assert.equal(result.length,1)
  assert.equal(skipped,2)
})

