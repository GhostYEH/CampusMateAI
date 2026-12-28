import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {serve} from '../start.mjs'
import {browserTest} from './browser.mjs'
import {attachBoard,checkBoard} from './usb-browser.mjs'
import {courses} from '../courses.mjs'
let lab=await serve(0)
const port=Number(new URL(lab.url).port)
const packets=[]
function observe(){
  const broker=lab.broker
  broker.on('publish',(p,c)=>{
    if(c)packets.push([p.topic.split('/').slice(-2).join('/'),JSON.parse(p.payload.toString())])
  })
}
function loseOne(suffix){
  const broker=lab.broker
  const original=broker.authorizePublish
  const {promise,resolve}=Promise.withResolvers()
  const limit=setTimeout(()=>{broker.authorizePublish=original;resolve(false)},15000)
  broker.authorizePublish=function(c,p,cb){
    if(p.topic.endsWith(suffix)){
      broker.authorizePublish=original
      // Discard just one publication in this test's private broker.
      p.topic='qa/discarded'
      clearTimeout(limit)
      resolve(true)
    }
    return original.call(this,c,p,cb)
  }
  return promise.then(dropped=>assert(dropped,'No publication on '+suffix))
}
async function restart(page) {
  await lab.close()
  await page.locator('#network:not(.up)').waitFor({timeout:6000})
  assert(await page.isDisabled('#push'))
  lab=await serve(port)
  observe()
  await page.locator('#network.up').waitFor({timeout:12000})
  await page.locator('#push:enabled').waitFor({timeout:12000})
  assert.equal(lab.broker.connectedClients,3)
}
async function test(page) {
  const board=await attachBoard(page)
  const see=(sel,t)=>page.locator(sel).filter({hasText:t}).first().waitFor({timeout:12000})
  const snap=name=>page.screenshot({path:path.join(os.tmpdir(),'hewan-lab-'+name+'.png'),fullPage:true})
  const button=t=>page.locator('#choices button').filter({hasText:t}).first()
  const pick=async t=>{
    const old=await page.locator('#last').innerText()
    await button(t).click({timeout:8000})
    await page.waitForFunction(prev=>{
      const line=document.querySelector('#last').textContent
      return line!==prev&&line.includes('binding/dial')&&!document.querySelector('#push').disabled
    },old,{timeout:10000})
  }
  const select=async n=>{
    await page.selectOption('#course',String(n))
    await page.locator('#choices button:enabled').first().waitFor({timeout:8000})
  }
  try{
    observe()
    await page.goto(lab.url)
    await page.locator('#push:enabled').waitFor({timeout:100000})
    await see('#mid','8')
    await checkBoard(page,board)
    const lost=loseOne('event/dial')
    await button('只留右').click()
    await lost
    await restart(page)
    await see('#mid','12')
    const lostReply=loseOne('binding/dial')
    await button('只留右').click()
    await lostReply
    await restart(page)
    await see('#mid','14')
    await see('#prog','2 / 4')
    // Lose only the return message and let the retry timer run without a socket close.
    const lostAck=loseOne('binding/dial')
    await button('只留左').click()
    await lostAck
    await see('#mid','13')
    await see('#prog','3 / 4')
    await pick('找到目标')
    await pick('提交判定')
    await see('#head','活动完成')
    await restart(page)
    await see('#head','活动完成')
    await see('#counter','5 次操作')
    assert.equal(packets.filter(([t,p])=>t==='binding/dial'&&p.ok===true).at(-1)[1].attempts,1)
    console.log('PASS 3 broker restarts, lost event, lost state and timer retry, single submission')
    await select(0)
    await page.evaluate(()=>{
      const button=document.querySelectorAll('#choices button')[2]
      for(let j=0;j<100;j++)button.click()
    })
    await see('#mid','12')
    await page.evaluate(()=>{
      const slider=document.querySelector('#light')
      const choose=document.querySelectorAll('#choices button')[2]
      for(let i=0;i<160;i++){
        slider.value=i%2?10:90
        slider.dispatchEvent(new Event('input'))
        if(i===80)choose.click()
      }
    })
    await see('#day','夜晚')
    await see('#mid','14')
    assert.equal(await page.locator('#level').innerText(),'10%')
    console.log('PASS 100-click burst and 160 light samples during a dial press')
    await page.evaluate(()=>{
      const select=document.querySelector('#course')
      for(let i=0;i<120;i++){
        select.value=String(i%10)
        select.dispatchEvent(new Event('change'))
      }
      select.value='0';select.dispatchEvent(new Event('change'))
    })
    await see('#mid','8')
    await see('#head','当前区间')
    await see('#day','夜晚')
    await select(3)
    await pick('变小')
    await button('0.15').click()
    await see('#head','正在运行')
    await select(5)
    await button('播放示范').click()
    await see('#head','正在播放')
    await select(1)
    await page.waitForTimeout(3200)
    await see('#mode','线索配对')
    console.log('PASS 121 rapid changes and cancellation of active experiment and rhythm')
    for(const n of [1,2,4]){
      await select(n)
      const p=courses[n].interaction.params
      const first=p.order?p.cards[0].label:p.categories[0].label
      const old=await page.locator('#head').innerText()
      await pick(first)
      await pick('撤回上一步')
      assert.equal(await page.locator('#head').innerText(),old)
      assert.equal(await page.locator('#choices .undo').count(),0)
    }
    await select(1)
    const p=courses[1].interaction.params
    const correct=p.cards.map(c=>p.categories.find(cat=>cat.id===p.answer[c.id]).label)
    for(const label of [correct[0],correct[2],correct[1]])await pick(label)
    await pick('提交判定')
    await see('#head','撤回')
    await pick('撤回上一步')
    await pick('撤回上一步')
    for(const label of correct.slice(1))await pick(label)
    await pick('提交判定')
    await see('#head','活动完成')
    assert.equal(packets.filter(([t,p])=>t==='binding/dial'&&p.ok===true).at(-1)[1].attempts,2)
    console.log('PASS undo on all 3 boards, wrong match → fix without resetting attempts')
    const before=await page.locator('#head').innerText()
    for (const raw of ['{','null',JSON.stringify({interaction:{validator:'sort',params:{}}})]){
      await page.setInputFiles('#file',{name:'bad.json',mimeType:'application/json',buffer:Buffer.from(raw)})
      await page.locator('#notice:visible').waitFor()
      assert.equal(await page.locator('#head').innerText(),before)
    }
    const sample={title:'扩展测试',interaction:{...courses[6].interaction}}
    const file=Buffer.from('\uFEFF'+JSON.stringify(sample))
    await page.setInputFiles('#file',{name:'good.json',mimeType:'application/json',buffer:file})
    await see('#mode','逻辑探究')
    assert(await page.isDisabled('#save'))
    assert.equal(await page.locator('#choices .enter').count(),0)
    assert.equal(await page.locator('#choices .submit').count(),0)
    console.log('PASS malformed JSON, missing fields, current lesson preservation, BOM import')
    for(const [width,height] of [[1366,768],[1024,768],[390,844],[360,780]]) {
      await page.setViewportSize({width,height})
      await page.waitForTimeout(240)
      await snap('width'+width)
      const extra=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
      assert(extra<=1,'Horizontal overflow at '+width+': '+extra)
      await page.click('#expand')
      assert.equal(await page.locator('#expand').getAttribute('aria-pressed'),'true')
      await page.keyboard.press('Escape')
      assert.equal(await page.locator('#expand').getAttribute('aria-pressed'),'false')
    }
    console.log('PASS layouts 1366,1024,390,360')
  }catch(e){
    console.log((await page.locator('body').innerText()).slice(0,650))
    console.log('Console frames',board.lines.slice(-12),board.frames.slice(-4))
    await snap('recovery-failure')
    throw e
  }finally{
    await board.close()
  }
}
await browserTest({close:()=>lab.close()},test)
