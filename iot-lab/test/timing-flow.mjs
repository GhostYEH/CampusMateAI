import {browserTest} from './browser.mjs'
import {attachBoard} from './usb-browser.mjs'
import {dialTo} from './rotary.mjs'
import {readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'

const portable=process.env.HEWAN_DEMO_ROOT
const {serve}=await import(portable?pathToFileURL(path.resolve(portable,'iot-lab/start.mjs')):new URL('../start.mjs',import.meta.url))

async function check(sim){
  const lab=await serve(0,sim?{host:'127.0.0.1',port:0,simulate:true}:null)
  const sent=[]
  lab.broker.on('publish',(p,c)=>{if(c&&p.topic.endsWith('event/dial'))sent.push(p.payload.toString())})
  await browserTest(lab,async page=>{
    const see=(sel,t)=>page.locator(sel).filter({hasText:t}).first().waitFor({timeout:15000})
    const snap=name=>page.screenshot({path:path.join(os.tmpdir(),(portable?'hewan-offline-':'hewan-lab-')+name+'.png'),fullPage:true})
    const board=!sim&&!portable?await attachBoard(page):null
    const gpio=async ms=>page.evaluate(d=>window.gpio({steps:[[10,{6:1}],[d,{6:0}],[55,{6:1}]]}),ms)
    const expected=[450,321,700,550,486]
    async function press(ms) {
      const box=await page.locator('#hold').boundingBox()
      await page.mouse.move(box.x+5,box.y+5)
      await page.mouse.down()
      await page.waitForTimeout(ms)
      await page.mouse.up()
    }
    async function collect(source) {
      await page.click('#timing')
      await see('#sampleCount','0 / 5')
      const before=sent.length
      assert(await page.isDisabled('#createMath'))
      if(source==='USB'){
        await gpio(62)
        await see('#sampleStatus','忽略')
        await see('#sampleCount','0 / 5')
      }
      if(source==='firmware')await page.locator('#pixels[data-leds="2000000000000000"]').waitFor({state:'attached',timeout:6000})
      for(const [i,ms] of expected.entries()){
        if(source==='USB')await gpio(ms)
        else await press(ms)
        await see('#sampleCount',(i+1)+' / 5')
      }
      const values=await page.locator('#bars li').evaluateAll(els=>els.map(e=>Number(e.dataset.value)))
      if(source==='USB')assert.deepEqual(values,expected)
      if(source==='firmware')await page.locator('#pixels[data-leds="3333333333333333"]').waitFor({state:'attached',timeout:6000})
      assert.equal(sent.length,before,'Sampling must not submit the open lesson')
      assert(values.length===5&&values.every(v=>Number.isInteger(v)&&v>=80&&v<=5000))
      await snap('timing-'+source)
      await page.click('#createMath')
      await see('#head','中位数')
      await page.click('#showReview')
      assert(!(await page.locator('#reviewBody').innerText()).includes('极差'))
      await page.keyboard.press('Escape')
      const sorted=[...values].sort((a,b)=>a-b)
      const answers=[sorted[2]+' 毫秒',(sorted[4]-sorted[0])+' 毫秒',values.filter(x=>x>=450&&x<=550).length+' 次','提交判定']
      const heads=['最长一次','目标是半秒','操作完成','活动完成']
      for(const [j,label] of answers.entries()){
        const btns=page.locator('#choices button')
        const i=await btns.evaluateAll((nodes,t)=>nodes.findIndex(b=>b.lastChild.textContent===t),label)
        assert(i>=0,label)
        if(source==='firmware')await dialTo(page,btns.nth(i))
        else await btns.nth(i).click()
        await see('#head',heads[j])
      }
      await page.click('#showReview')
      await see('#reviewBody','中位数 '+sorted[2]+' 毫秒')
      await see('#reviewBody','极差 '+(sorted[4]-sorted[0])+' 毫秒')
      assert.equal(await page.locator('#reviewBody .steps li').count(),4)
      await snap('review-'+source)
      const download=page.waitForEvent('download')
      await page.click('#reviewSave')
      const text=await readFile(await (await download).path(),'utf8')
      await page.click('#reviewClose')
      const record=JSON.parse(text)
      assert.deepEqual(record.timing.valuesMs,values)
      assert.equal(record.timing.source,source)
      assert.equal(record.summary.passed,true)
      assert.equal(record.summary.actions,4)
      if(source==='firmware')assert.equal(record.summary.firmwareActions,4)
      assert.equal(record.summary.submissions,1)
      assert(!/"(answer|correct|turns|beats|password|token)"\s*:/.test(text))
      if(source==='firmware'&&process.env.HEWAN_QA_DIR)await writeFile(path.join(process.env.HEWAN_QA_DIR,'sample-timing.json'),text)
      console.log('PASS',source,'five timed presses, median, range, tolerance and JSON',values)
    }
    try{
      await page.goto(lab.url)
      await page.locator('#push:enabled').waitFor({timeout:100000})
      if(sim){
        await see('#signal','已握手')
        await collect('firmware')
        await page.click('#timing')
        await press(300)
        await see('#sampleCount','1 / 5')
        await page.keyboard.press('Escape')
        await see('#head','活动完成')
        await page.locator('#pixels[data-leds="3333333333333333"]').waitFor({timeout:7000})
        console.log('PASS cancelled acquisition restored LED feedback and preserved exercise')
      }else{
        await collect('virtual')
        if(board){
          await page.click('#serial')
          await see('#deviceMode','USB')
          await collect('USB')
          await page.click('#timing')
          await gpio(550)
          await see('#sampleCount','1 / 5')
          await page.evaluate(()=>window.unplug())
          await page.locator('#measurement').waitFor({state:'hidden',timeout:6000})
          await see('#deviceMode','虚拟设备')
          await see('#head','活动完成')
          assert.equal(await page.locator('#course option').count(),lab.resources.examples+1,'one reusable timing lesson')
          await page.setViewportSize({width:360,height:760})
          await page.click('#timing')
          await see('#sampleCount','0 / 5')
          await snap('timing-mobile')
          assert(await page.locator('#measurement').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
          await page.click('#cancelSample')
          console.log('PASS invalid press, device removal, no mixed sources or duplicate courses, 360px modal')
        }
      }
    }catch(e){
      console.log((await page.locator('body').innerText()).slice(-1050),lab.simulator?.state,board?.lines.slice(-15))
      await snap('timing-failure')
      throw e
    }finally{await board?.close()}
  })
}
await check(true)
await check(false)
