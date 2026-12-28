import {pathToFileURL} from 'node:url'
import {browserTest} from './browser.mjs'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import assert from 'node:assert/strict'

const portable=process.env.HEWAN_DEMO_ROOT
const {serve}=await import(portable?pathToFileURL(path.resolve(portable,'iot-lab/start.mjs')):new URL('../start.mjs',import.meta.url))
const lab=await serve(0,{host:'127.0.0.1',port:0,simulate:true})
const events=[]
lab.broker.on('publish',(p,c)=>{
  if(c&&p.topic.includes('/event/'))events.push(JSON.parse(p.payload.toString()))
})
await browserTest(lab,async page=>{
  const see=(selector,text)=>page.locator(selector).filter({hasText:text}).first().waitFor({timeout:12000})
  const pixels=state=>page.locator('#pixels[data-leds="'+state+'"]').waitFor({timeout:8000})
  const snapshot=name=>page.screenshot({path:path.join(os.tmpdir(),(portable?'hewan-offline-':'hewan-lab-')+name+'.png'),fullPage:true})
  const spin=async(dir,n)=>{
    await page.click(dir<0?'#prev':'#next')
    await page.locator('#choices button.focus:nth-child('+n+')').waitFor({timeout:6000})
  }
  const step=async n=>{
    await page.click('#push')
    await see('#mid',n)
  }
  try{
    const outside=[]
    if(portable) {
      await page.route('**/*',route=>{
        const url=new URL(route.request().url())
        if(url.origin===lab.url||['data:','blob:'].includes(url.protocol))return route.continue()
        outside.push(url.origin)
        return route.abort()
      })
      page.on('websocket',ws=>{
        if(new URL(ws.url()).origin!==lab.url.replace('http:','ws:'))outside.push(new URL(ws.url()).origin)
      })
    }
    await page.goto(lab.url)
    await page.locator('#push:enabled').waitFor({timeout:100000})
    await see('#deviceMode','固件仿真')
    await see('#signal','已握手')
    await pixels('1111111211111110')
    await snapshot('firmware')
    assert(await page.isDisabled('#light'))
    await page.locator('#adc').evaluate(el=>{el.value=15;el.dispatchEvent(new Event('input'))})
    await see('#day','夜晚')
    await see('#level','15%')
    await spin(-1,3)
    await step('12')
    await pixels('0000000011121110')
    await see('#counter','固件仿真 1 次')
    console.log('PASS firmware heartbeat, ADC, GPIO, MQTT, classroom feedback, first returned pixel frame')
    await page.click('#power')
    await see('#signal','已模拟掉线')
    await see('#deviceMode','虚拟设备')
    assert(await page.isEnabled('#light'))
    await page.click('#bright')
    await see('#day','白天')
    await page.click('#power')
    await see('#signal','已握手')
    await pixels('0000000011121110')
    await see('#day','夜晚')
    await step('14')
    await spin(1,1)
    await step('13')
    await spin(1,2)
    await page.click('#push')
    await see('#head','操作完成')
    await page.click('#push')
    await see('#head','活动完成')
    await pixels('3'.repeat(16))
    await see('#counter','固件仿真 5 次')
    const download=page.waitForEvent('download')
    await page.click('#save')
    const record=JSON.parse(await readFile(await (await download).path(),'utf8'))
    assert.equal(record.summary.firmwareActions,5)
    assert.equal(record.summary.usbActions,0)
    assert.equal(record.summary.wirelessActions,0)
    assert.equal(record.summary.passed,true)
    assert.equal(record.summary.submissions,1)
    assert(record.actions.every(x=>x.source==='firmware'))
    assert(record.environment.some(x=>x.source==='firmware'&&x.relativeLight===15))
    assert.equal(events.filter(x=>x.index!==undefined).length,5)
    console.log('PASS interruption, virtual fallback, board reconnection, same exercise, 5 firmware actions, 1 submission')
    await page.selectOption('#course','1')
    await see('#mode','线索配对')
    await pixels('0'.repeat(16))
    await page.click('#push')
    await see('#counter','固件仿真 1 次')
    await pixels('1111100000000000')
    await page.selectOption('#course','3')
    await see('#mode','模型实验')
    await pixels('0'.repeat(16))
    await page.click('#push')
    await see('#head','选择下一组')
    await page.click('#push')
    await see('#prog','1/3')
    await pixels('1111100000000000')
    await snapshot('firmware-experiment')
    assert.deepEqual(outside,[])
    console.log('PASS same independent device on history and physical simulation, no firmware reload')
  }catch(e){
    console.log('device',lab.simulator.state,events.slice(-3))
    console.log((await page.locator('body').innerText()).slice(0,900))
    await snapshot('firmware-failure')
    throw e
  }
})
