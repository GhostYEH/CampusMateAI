import assert from 'node:assert/strict'
import test from 'node:test'
import {generateStudy, requestFor} from '../study-generator.mjs'
import {StudyRun, advice} from '../public/study-plan.mjs'

test('study input rejects links and keeps the generation contract bounded', () => {
  assert.deepEqual(requestFor({topic:'机会成本',level:'start',notes:'课本摘记'}), {
    topic:'机会成本',level:'start',notes:'课本摘记'
  })
  assert.throws(() => requestFor({topic:'https://example.com',level:'start',notes:''}), /不含链接/)
  assert.throws(() => requestFor({topic:'课题',level:'unknown',notes:''}), /学习程度/)
})

test('registered model topics produce a complete device lesson without calling a model', async () => {
  const plan=await generateStudy({topic:'欧姆定律',level:'practice',notes:''},()=>{
    throw Error('registered topics should use the verified bench')
  },AbortSignal.timeout(1000))
  assert.equal(plan.format,'hewan-study/1')
  assert.deepEqual(plan.activities.map(x=>x.interaction.validator),['choice','experiment.comparison','choice'])
  assert.equal(plan.activities[1].interaction.params.model,'ohm-current')
  assert.equal(plan.cards.length,2)
})

test('study report keeps stages and distinguishes first-attempt outcomes', () => {
  const plan={format:'hewan-study/1',topic:'测试课题',level:'start',goal:'目标',cards:[],pitfall:'易错点',next:'下一课',activities:[
    {title:'a',interaction:{validator:'choice',params:{}}},
    {title:'b',interaction:{validator:'sort',params:{order:true}}},
    {title:'c',interaction:{validator:'choice',params:{}}},
  ]}
  const run=new StudyRun(plan)
  run.confidence={index:2}
  run.archive({version:1,total:1,export(){return {revision:1,summary:{actions:1,usbActions:0,wirelessActions:0,firmwareActions:0},actions:[{action:'submit',passed:false}]}}})
  const report=run.report()
  assert.equal(report.stages[0].first,false)
  assert.match(advice(2,false),/很有把握/)
})
