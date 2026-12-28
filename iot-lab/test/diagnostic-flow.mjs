import {browserTest} from './browser.mjs'
import {attachBoard} from './usb-browser.mjs'
import {readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'

const portable=process.env.HEWAN_DEMO_ROOT
const {serve}=await import(portable?pathToFileURL(path.resolve(portable,'iot-lab/start.mjs')):new URL('../start.mjs',import.meta.url))
const save=name=>path.join(process.env.HEWAN_QA_DIR||os.tmpdir(),(portable?'hewan-offline-':'hewan-lab-')+name)

async function check(sim){
  const lab=await serve(0,sim?{host:'127.0.0.1',port:0,simulate:true}:null)
  const actions=[]
  lab.broker.on('publish',(p,c)=>{if(c&&p.topic.endsWith('event/dial'))actions.push(p.payload.toString())})
  await browserTest(lab,async page=>{
    const see=(id,t)=>page.locator(id).filter({hasText:t}).first().waitFor({timeout:12000})
    const board=sim?null:await attachBoard(page)
    const gpio=steps=>page.evaluate(d=>window.gpio({steps:d}),steps)
    const move=dir=>gpio([[12,{}],[10,{4:0,5:dir>0?1:0}],[15,{4:1,5:1}]])
    try{
      await page.goto(lab.url)
      await page.locator('#push:enabled').waitFor({timeout:105000})
      if(sim)await see('#signal','已握手')
      else{
        assert(await page.isHidden('#diagnostics'))
        await page.click('#serial')
        await see('#deviceMode','USB')
      }
      await page.click('#diagnostics')
      if(sim){
        await page.locator('#diagExport:enabled').waitFor({timeout:13000})
        await see('#diagPrompt','仿真检查完成')
        assert(await page.isHidden('#diagConfirm'))
        await page.locator('#diagnostic').screenshot({path:save('diagnostic.png')})
      }else{
        await move(-1)
        await see('#diagPrompt','方向与提示相反')
        assert(await page.isDisabled('#diagExport'))
        await page.click('#diagRepeat')
        await move(1)
        await see('#diagCount','1 / 5')
        await move(-1)
        await see('#diagCount','2 / 5')
        await gpio([[5,{6:1}],[523,{6:0}],[40,{6:1}]])
        await see('#diagCount','3 / 5')
        await page.locator('#diagConfirm:enabled').waitFor()
        assert.equal(board.frames.at(-1),'3333333322222222')
        await page.click('#diagConfirm')
        await see('#diagCount','4 / 5')
        await page.locator('#diagConfirm:enabled').waitFor()
        assert.equal(board.frames.at(-1),'2222222233333333')
        await page.click('#diagConfirm')
        await see('#diagCount','5 / 5')
      }
      const download=page.waitForEvent('download')
      await page.click('#diagExport')
      const raw=await readFile(await (await download).path(),'utf8')
      const report=JSON.parse(raw)
      if(sim&&process.env.HEWAN_QA_DIR)await writeFile(save('diagnostic.json'),raw)
      assert.equal(report.source,sim?'firmware':'USB')
      assert.equal(report.steps.length,5)
      assert.equal(report.steps[0].direction,1)
      assert.equal(report.steps[1].direction,-1)
      if(!sim)assert.equal(report.steps[2].durationMs,523)
      assert(report.steps[2].durationMs>=80)
      assert.deepEqual(report.steps.slice(-2).map(s=>s.pattern),['3333333322222222','2222222233333333'])
      assert(report.steps.slice(-2).every(s=>s.observedBy===(sim?'simulator':'operator')))
      await page.click('#diagClose')
      await see('#mid','8')
      await page.click('#diagnostics')
      if(sim){
        await page.keyboard.press('Escape')
        await page.locator('#pixels[data-leds="1111111211111110"]').waitFor({timeout:6000})
      }else{
        await page.evaluate(()=>window.unplug())
        await see('#deviceMode','虚拟设备')
        await page.locator('#diagnostic').waitFor({state:'hidden'})
      }
      assert.equal(actions.length,0)
      await see('#counter','已确认 0 次操作')
      console.log('PASS',report.source,'directions, press',report.steps[2].durationMs,'ms, two patterns, isolated report, no answers')
    }catch(e){
      console.log((await page.locator('body').innerText()).slice(-700),lab.simulator?.state,board?.lines.slice(-12))
      await page.screenshot({path:save('diagnostic-failure.png'),fullPage:true})
      throw e
    }finally{await board?.close()}
  })
}
await check(true)
if(!portable)await check(false)

