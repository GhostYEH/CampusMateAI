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
const dir=process.env.HEWAN_QA_DIR||os.tmpdir()
const saved=name=>path.join(dir,(portable?'hewan-offline-':'hewan-lab-')+name)
const scenario={
  firmware:{task:'reading',values:[1250,1410,1540,2020,1980,2170],choice:'A'},
  virtual:{task:'custom',values:[630,500,610,300,320,340],choice:'A'},
  USB:{task:'pendulum',values:[2070,2090,1930,2830,2760,2900],choice:'B'}
}

async function check(sim){
  const lab=await serve(0,sim?{host:'127.0.0.1',port:0,simulate:true}:null)
  let commands=0
  lab.broker.on('publish',(p,c)=>{if(c&&p.topic.endsWith('event/dial'))commands++})
  await browserTest(lab,async page=>{
    const see=(id,t)=>page.locator(id).filter({hasText:t}).first().waitFor({timeout:15000})
    const snap=(name,id)=>id?page.locator(id).screenshot({path:saved(name+'.png')}):page.screenshot({path:saved(name+'.png'),fullPage:true})
    const board=!sim&&!portable?await attachBoard(page):null
    const gpio=ms=>page.evaluate(d=>window.gpio({steps:[[20,{6:1}],[d,{6:0}],[80,{6:1}]]}),ms)
    async function press(ms){
      await page.locator('#hold').scrollIntoViewIfNeeded()
      const box=await page.locator('#hold').boundingBox()
      await page.mouse.move(box.x+box.width/2,box.y+box.height/2)
      await page.mouse.down()
      await page.waitForTimeout(ms)
      await page.mouse.up()
    }
    async function collect(source){
      const {task,values,choice}=scenario[source]
      const title=await page.locator('#course option:checked').textContent()
      await page.click('#timing')
      await page.selectOption('#sampleMode',task)
      await see('#linkTitle',title)
      assert(await page.isHidden('#hold'))
      await page.click('#beginPair')
      await see('#planError','预测')
      await page.selectOption('#hypothesis',choice)
      if(task==='custom'){
        await page.fill('#conditionA','顺序查找')
        await page.fill('#conditionB','顺序查找')
        await page.click('#beginPair')
        await see('#planError','不同')
        await page.fill('#conditionB','按分区查找')
        await snap('custom-mobile','#measurement')
        assert(await page.locator('#measurement').evaluate(d=>d.scrollWidth<=d.clientWidth+1))
      }else assert(await page.locator('#conditionA').evaluate(e=>e.readOnly))
      assert.equal(await page.locator('#planError').textContent(),'')
      if(sim)await snap('reading-plan','#measurement')
      const before=commands
      await page.click('#beginPair')
      await see('#timeTitle','甲组')
      assert(await page.isDisabled('#sampleMode'))
      if(task==='custom'){
        await press(300)
        await see('#sampleCount','1 / 6')
        await page.click('#repeatSample')
        assert.equal(await page.inputValue('#conditionB'),'按分区查找')
        await page.click('#beginPair')
        await see('#sampleCount','0 / 6')
      }
      for(const [i,v] of values.entries()){
        await see('#timeTitle',i<3?'甲组':'乙组')
        if(source==='USB')await gpio(v)
        else await press(v)
        await see('#sampleCount',(i+1)+' / 6')
        if(i===2&&sim)await page.locator('#pixels[data-leds="1111110020000000"]').waitFor({state:'attached',timeout:6000})
        if(i<5)assert(await page.isDisabled('#createMath'))
      }
      const actual=await page.locator('#bars li').evaluateAll(nodes=>nodes.map(n=>Number(n.dataset.value)))
      if(source==='USB')assert.deepEqual(actual,values)
      assert.equal(commands,before)
      await snap('comparison-'+source,'#measurement')
      await page.click('#createMath')
      await see('#head','甲组三次')
      const median=i=>actual.slice(i,i+3).sort((u,v)=>u-v)[1]
      const a=median(0),b=median(3)
      const outcome=a===b?'equal':a>b?'A':'B'
      await page.click('#showReview')
      await see('#reviewBody','采样前预测')
      assert(!(await page.locator('#reviewBody').innerText()).includes('甲组中位数'))
      await page.click('#reviewClose')
      if(source==='virtual')await page.setViewportSize({width:1366,height:768})
      const answers=[a+' 毫秒',({A:'甲组更长',B:'乙组更长',equal:'两组相等'})[outcome],Math.abs(a-b)+' 毫秒','能描述本次两组用时的差别','提交判定']
      for(const [j,label] of answers.entries()){
        const btns=page.locator('#choices button')
        const i=await btns.evaluateAll((nodes,t)=>nodes.findIndex(b=>b.lastChild.textContent===t),label)
        assert(i>=0,label)
        if(sim)await dialTo(page,btns.nth(i))
        else await btns.nth(i).click()
        await see('#head',['比较两组','中位数相差','单凭这六次','操作完成','活动完成'][j])
      }
      await page.click('#showReview')
      await see('#reviewBody','甲组中位数 '+a+' 毫秒，乙组 '+b+' 毫秒')
      await see('#reviewBody',choice===outcome?'观察与预测一致':'原预测需修正')
      if(sim)await snap('comparison-review','#review')
      const download=page.waitForEvent('download')
      await page.click('#reviewSave')
      const text=await readFile(await (await download).path(),'utf8')
      const result=JSON.parse(text)
      await page.click('#reviewClose')
      assert.equal(result.summary.passed,true)
      assert.equal(result.summary.actions,5)
      assert.equal(result.summary.submissions,1)
      assert.equal(result.timing.source,source)
      assert.equal(result.timing.prediction,choice)
      assert.equal(result.timing.lesson,title)
      assert.equal(result.timing.task,task)
      assert.deepEqual(result.timing.valuesMs,actual)
      if(sim)assert.equal(result.summary.firmwareActions,5)
      else assert(result.actions.every(r=>r.source==='virtual'))
      assert(!/"(answer|correct|turns|password|token)"\s*:/.test(text))
      if(process.env.HEWAN_QA_DIR)await writeFile(saved('comparison-'+source+'.json'),text)
      console.log('PASS',source,task,'prediction',choice,'observed',outcome,'evidence',actual,'5 actions')
    }
    try{
      await page.goto(lab.url)
      await page.locator('#push:enabled').waitFor({timeout:105000})
      if(sim){
        await see('#signal','已握手')
        await page.selectOption('#course','4')
        await see('#prompt','诗中描写')
        await collect('firmware')
      }else{
        const uploaded={title:'综合实践｜看地图找校门',interaction:{validator:'field.rounds',params:{
          prompt:'比较两种查找方法。',turns:[{text:'哪一项属于方位？',options:['北','春'],answer:0,why:'根据地图指示。'}]}}}
        await page.setInputFiles('#file',{name:'school.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(uploaded))})
        await see('#head','方位')
        await page.setViewportSize({width:360,height:760})
        await collect('virtual')
        if(board){
          await page.selectOption('#course','3')
          await see('#prompt','预测')
          await page.click('#serial')
          await see('#deviceMode','USB')
          await collect('USB')
          assert.equal(await page.locator('#course option').count(),lab.resources.examples+2,'one new lesson and one reusable comparison')
        }
      }
    }catch(err){
      console.log((await page.locator('body').innerText()).slice(-1050),lab.simulator?.state,board?.lines.slice(-10))
      await snap('compare-failure')
      throw err
    }finally{await board?.close()}
  })
}
await check(true)
await check(false)
