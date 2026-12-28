import test from 'node:test'
import assert from 'node:assert/strict'
import {normalize} from '../public/import.mjs'
import {comparisonPlan,makeComparison,compareDurations} from '../public/samples.mjs'

const custom={task:'custom',prediction:'equal',labels:['无路标','有路标'],lesson:'地理｜两次寻路'}
const values=[111,222,333,888,999,1111]

test('comparisons evaluate recorded durations, including reversed and equal medians, independently of predictions',()=>{
  let cases=0
  for(const a of [80,500,5000])for(const b of [80,150,5000])for(const c of [80,200,5000])
  for(const d of [80,500,5000])for(const e of [80,150,5000])for(const f of [80,200,5000]){
    const v=[a,b,c,d,e,f]
    const x=a+b+c-Math.max(a,b,c)-Math.min(a,b,c)
    const y=d+e+f-Math.max(d,e,f)-Math.min(d,e,f)
    const result=compareDurations(v)
    assert.equal(result.a,x)
    assert.equal(result.b,y)
    const expected=[x+' 毫秒',x>y?'甲组更长':x<y?'乙组更长':'两组相等',Math.abs(x-y)+' 毫秒','能描述本次两组用时的差别']
    for(const prediction of ['A','B','equal']){
      const activity=makeComparison(v,'USB',{...custom,prediction})
      const turns=activity.interaction.params.turns
      for(const q of turns)assert.equal(new Set(q.options).size,3)
      assert.deepEqual(turns.map(q=>q.options[q.answer]),expected)
      assert.equal(activity.timing.prediction,prediction)
      cases++
    }
  }
  assert.equal(cases,2187)
})

test('plans enforce valid course, conditions and prediction and avoid false claims of device origin',()=>{
  const preset=comparisonPlan('pendulum',custom.labels,'A','物理')
  assert.deepEqual(preset.labels,['摆长 25 厘米','摆长 50 厘米'])
  const originals=[...values], config=structuredClone(custom)
  const lesson=makeComparison(originals,'firmware',config)
  originals[0]=1000
  config.labels[1]='changed'
  assert.deepEqual(lesson.timing.valuesMs,values)
  assert.deepEqual(lesson.timing.labels,custom.labels)
  assert.equal(normalize(lesson).timing,undefined)
  for(const fields of [{labels:['相同',' 相同 ']},{labels:['','短句']},{labels:['A','b'.repeat(17)]},
      {labels:['甲']},{task:'toString'},{prediction:'yes'},{lesson:''}]){
    assert.throws(()=>makeComparison(values,'USB',{...custom,...fields}))
  }
  assert.throws(()=>makeComparison(values,'debug',custom))
  for(const v of [[...values,90],values.slice(0,5),new Array(6),...[-1,79,5001,500.1,'89',NaN].map(x=>[x,...values.slice(1)])]){
    assert.throws(()=>makeComparison(v,'USB',custom))
  }
})

