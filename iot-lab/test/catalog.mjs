// Full end-to-end run over the user's local generated builds. No answers go to the device.
import { localCourses } from '../start.mjs'
import { courses } from '../courses.mjs'
import { inquiry } from './inquiry-flow.mjs'
import assert from 'node:assert/strict'
export async function checkCatalog(page,select,pick,submit,manualCount=0) {
  const {groups,skipped}=await localCourses()
  const activities=groups.flatMap(g=>g.items)
  if (!activities.length) return console.log('No local lessons to check')
  await page.click('#local')
  const offset=courses.length+manualCount
  await page.waitForFunction(n=>document.querySelector('#course').length===n,activities.length+offset)
  const passed={}
  for (const [idx,a] of activities.entries()) {
    const {validator,params:p}=a.interaction
    const option=async i=>{
      const btn=page.locator('#choices button.pick').nth(i)
      const label=await btn.evaluate(el=>el.lastChild.textContent)
      await pick(label)
    }
    if(idx) await select(offset+idx)
    else await page.locator('#choices button:enabled').first().waitFor()
    if (p.exploration) await inquiry(page,a,pick)
    switch(validator) {
      case 'choice':
        await option(p.options.findIndex(x=>x.correct))
        break
      case 'field.rounds':
        for(const t of p.turns) await option(t.answer)
        break
      case 'sort':
        if(p.order) {
          for(const c of p.categories)await pick(p.cards.find(x=>p.answer[x.id]===c.id).label)
        } else {
          for(const c of p.cards)await pick(p.categories.find(x=>p.answer[c.id]===x.id).label)
        }
        break
      case 'experiment.comparison':
        await option(0)
        for(const _ of p.values)await option(0)
        await option(['ohm-current','sliding-friction','lever','sun-angle'].includes(p.model)?1:p.model==='rank'?3:0)
        break
      case 'experiment.pendulum': {
        await option(0)
        for(const _ of p.lengthsCm)await option(0)
        await option(0)
        const tenths=Math.round(10*Math.sqrt(Math.max(...p.lengthsCm)/Math.min(...p.lengthsCm)))
        for(let i=0;i<Math.floor(tenths/10);i++)await option(0)
        for(let i=0;i<tenths%10;i++)await option(1)
        break
      }
      case 'field.rhythm':
        await option(0)
        for(const [i,on] of p.beats.entries()) if(on)await option(i)
        break
      default:assert.fail(validator)
    }
    await submit()
    passed[validator]=(passed[validator]||0)+1
    if((idx+1)%10===0) console.log('Local lessons passed',idx+1)
  }
  console.log('PASS generated activities',passed,'skipped',skipped)
}
