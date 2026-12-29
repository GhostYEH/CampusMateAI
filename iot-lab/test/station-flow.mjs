import assert from 'node:assert/strict'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {browserTest} from './browser.mjs'

const portable=process.env.HEWAN_DEMO_ROOT
const source=portable?pathToFileURL(path.resolve(portable,'iot-lab/start.mjs')):new URL('../start.mjs',import.meta.url)
const {serve}=await import(source)
const lab=await serve(0,{host:'127.0.0.1',port:0,simulate:true})
const answers=[]
lab.broker.on('publish',(p,c)=>{
  if(c&&p.topic.endsWith('/event/dial'))answers.push(JSON.parse(p.payload.toString()))
})
await browserTest(lab,async page=>{
  const snap=async name=>{
    if(!process.env.HEWAN_SCREEN_DIR)return
    await page.waitForTimeout(600)
    await page.screenshot({path:path.join(process.env.HEWAN_SCREEN_DIR,name+'.png')})
  }
  const see=(selector,text)=>page.locator(selector).filter({hasText:text}).first().waitFor({timeout:15000})
  const hit=async action=>{
    const game=page.locator('#game')
    await game.scrollIntoViewIfNeeded()
    const b=await game.boundingBox()
    const [x,y]=await page.evaluate(a=>window.hewangLab.points[a],action)
    assert(x>0&&x<1&&y>0&&y<1)
    // Use a real pointer ray, never invoke the station bridge as an input.
    await page.mouse.click(b.x+x*b.width,b.y+y*b.height)
  }
  const ready=()=>page.locator('#choices button:enabled').first().waitFor({timeout:90000})
  await page.goto(lab.url)
  await ready()
  await see('#signal','已握手')
  await page.waitForFunction(()=>window.hewangLab.points?.['robot:13'])
  await snap('desk')
  await hit('right')
  await see('#choices .focus','找到目标')
  await hit('left')
  await see('#choices .focus','只留左')
  assert.equal(answers.length,0)
  await hit('robot:13')
  await see('#mid','12')
  await hit('left')
  await see('#choices .focus','只留右')
  await hit('press')
  await see('#mid','14')
  await page.waitForFunction(()=>document.querySelector('#pixels').dataset.leds==='0000000000001210')
  assert.deepEqual(answers.map(a=>a.firmware),[false,true])
  console.log('PASS world-space picking and GPIO turn/press, single submissions, firmware LED return')
  for(const [v,notice] of [[16,'②'],[42,'③'],[80,'完成光控实验']]){
    await page.locator('#adc').fill(String(v))
    await see('#beacon',notice)
    await see('#day',v===80?'白天':'夜晚')
    if(v===42){
      await snap('beacon')
      await page.click('#roam')
      await see('#roam','回到实验台')
      await page.waitForTimeout(400)
      await snap('island')
      await page.keyboard.down('s')
      await page.waitForTimeout(850)
      await page.keyboard.up('s')
      await snap('walk-away')
      await page.keyboard.press('e')
      await see('#roam','漫游群岛')
    }
  }
  assert.equal(answers.length,2)
  console.log('PASS ambient ADC hysteresis and return from island')
  await page.click('#openModel')
  await page.click('#modelFree')
  await page.click('#prev')
  await see('#modelInput','12 号')
  await page.click('#push')
  await see('#modelStatus','第 2 轮')
  await page.click('#closeModel')
  assert.equal(answers.length,2)
  console.log('PASS simulated encoder explores without submitting')
  for(const [course,name,part] of [[10,'pendulum','rail'],[3,'car','car'],[11,'circuit','ammeter'],[1,'keys']]){
    await page.selectOption('#course',String(course))
    await ready()
    await page.waitForFunction(()=>!window.hewangLab.points?.['robot:13'])
    await snap(name)
    if(!part)continue
    const key='instrument:'+part
    await page.waitForFunction(k=>!!window.hewangLab.points?.[k],key)
    await hit(key)
    await page.locator('#modelCanvas canvas').waitFor({timeout:15000})
    await page.click('#closeModel')
    assert.equal(answers.length,2,'inspection must not choose a prediction')
  }
  await page.waitForFunction(()=>window.hewangLab.points?.['key:0'])
  assert(await page.evaluate(()=>Object.keys(window.hewangLab.points).every(k=>!k.startsWith('instrument:'))))
  await page.selectOption('#course','0')
  await ready()
  await page.waitForFunction(()=>window.hewangLab.points?.['robot:1'])
  await page.setViewportSize({width:390,height:844})
  await snap('desk-mobile')
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  console.log('PASS rig switching and mobile layout')
})
