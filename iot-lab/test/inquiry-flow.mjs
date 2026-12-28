import assert from 'node:assert/strict'
import {courses} from '../courses.mjs'

export async function inquiry(page,a,pick,screenshot=async()=>{}) {
  const p=a.interaction.params
  const model=p.exploration
  const full=['logic','network'].includes(model.kind)
  const required=full?model.states.length:2
  const enter=page.locator('#choices button.enter')
  const submit=page.locator('#choices button.submit')
  const predict=page.locator('#choices button.predict')
  for(const [i,x] of model.states.entries()){
    if(i)await pick('切换 · '+x.label)
    assert.equal(await predict.count(),x.choices.length)
    assert.equal(await submit.count(),0)
    if(i<required)assert.equal(await enter.count(),0)
    // Predict the first state incorrectly on purpose. Observation is still valid.
    await pick(x.choices[i?x.answer:(x.answer+1)%x.choices.length])
    assert.equal(await predict.count(),0)
    assert.equal(await enter.count(),Number(i+1>=required))
    assert((await page.locator('#feedback').innerText()).includes(x.why))
    if(i===1)await screenshot(model.kind)
  }
  await pick('回看 · '+model.states[0].label)
  assert.equal(await predict.count(),0)
  await pick('进入现场任务')
  assert.equal(await enter.count(),0)
}
export async function checkInquiries(page,select,pick,submit,screenshot) {
  for(const [idx,a] of courses.entries()) {
    const p=a.interaction.params
    if(!p.exploration)continue
    await select(idx)
    await inquiry(page,a,pick,screenshot)
    await pick(p.options.find(o=>o.correct).text)
    await pick('回看探究记录')
    await pick('进入现场任务')
    assert.equal(await page.locator('#choices button.picked').count(),1)
    await submit()
    console.log('PASS explore, observe, review, resume and submit',p.exploration.kind)
  }
}
