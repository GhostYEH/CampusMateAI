import {dialTo} from './rotary.mjs'
import {pathToFileURL} from 'node:url'
import {browserTest} from './browser.mjs'
import {checkCatalog} from './catalog.mjs'
import {checkInquiries} from './inquiry-flow.mjs'
import assert from 'node:assert/strict'
import path from 'node:path'
import os from 'node:os'
import {readFile,writeFile} from 'node:fs/promises'
const portable=process.env.HEWAN_DEMO_ROOT
const source=portable?pathToFileURL(path.resolve(portable,'iot-lab')+path.sep):new URL('../',import.meta.url)
const {serve}=await import(new URL('start.mjs',source))
const {courses}=await import(new URL('courses.mjs',source))
const firmware=process.argv.includes('--firmware')
const lab=await serve(0,firmware?{host:'127.0.0.1',port:0,simulate:true}:null)
const trace=[]
lab.broker.on('publish',(p,c)=>{
  if(c)trace.push([p.topic.split('/').slice(-2).join('/'),JSON.parse(p.payload.toString())])
})
await browserTest(lab,async page=>{
  const snap=name=>page.screenshot({path:path.join(os.tmpdir(),(portable?'hewan-offline-':'hewan-lab-')+(firmware?'rotary-':'')+name+'.png'),fullPage:true})
  const see=async (sel,t)=>page.locator(sel).filter({hasText:t}).first().waitFor({timeout:30000})
  const pick=async text=>{
    const before=await page.locator('#log li').filter({hasText:'binding/dial'}).first().textContent()
    const target=page.locator('#choices button').filter({hasText:text}).first()
    if(firmware)await dialTo(page,target)
    else await target.click({timeout:12000})
    await page.waitForFunction(prev=>{
      const line=Array.from(document.querySelectorAll('#log li')).find(x=>x.textContent.includes('binding/dial'))?.textContent
      return line&&line!==prev&&!document.querySelector('#push').disabled
    },before,{timeout:18000})
  }
  const submit=async()=>{await pick('提交判定');await see('#head','活动完成')}
  const select=async i=>{
    await page.selectOption('#course',String(i))
    await page.locator('#choices button:enabled').first().waitFor({timeout:13000})
  }
  try{
    await page.addInitScript(()=>{
      const Audio=window.AudioContext
      if(!Audio)return
      window.audioEngines=[]
      window.AudioContext=class extends Audio {
        constructor(...args){super(...args);window.audioEngines.push(this)}
      }
    })
    const foreign=[]
    if(portable) {
      await page.route('**/*',route=>{
        const url=new URL(route.request().url())
        if(url.origin===lab.url || ['data:','blob:'].includes(url.protocol))return route.continue()
        foreign.push(url.origin)
        return route.abort()
      })
      page.on('websocket',ws=>{
        if(new URL(ws.url()).origin!==lab.url.replace('http:','ws:'))foreign.push(new URL(ws.url()).origin)
      })
      const groups=await fetch(lab.url+'/api/local-courses',{headers:{'X-Lab-Action':'read'}}).then(r=>r.json())
      assert.deepEqual(groups,{groups:[],skipped:0})
    }
    await page.goto(lab.url)
    assert.equal(await page.isHidden('#local'),!!portable)
    await see('#network','已连接')
    await page.locator('#choices button:enabled').first().waitFor({timeout:90000})
    if(firmware)await see('#signal','已握手')
    await page.waitForTimeout(750)
    await snap('first')
    assert.equal(lab.broker.connectedClients,3)
    await pick('只留左')
    await see('#feedback','再想')
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('Enter')
    await see('#mid','12')
    if(firmware)await page.locator('#adc').evaluate(el=>{el.value=15;el.dispatchEvent(new Event('input'))})
    else await page.click('#dark')
    await see('#day','夜晚')
    await page.waitForTimeout(600)
    await snap('night')
    if(firmware)await page.locator('#adc').evaluate(el=>{el.value=80;el.dispatchEvent(new Event('input'))})
    else await page.click('#bright')
    await see('#day','白天')
    await pick('只留右')
    await pick('只留左')
    await pick('找到目标')
    await submit()
    console.log('PASS binary, retry, day/night')
    await select(1)
    const {cards,categories,answer}=courses[1].interaction.params
    for(const card of cards)await pick(categories.find(c=>c.id===answer[card.id]).label)
    await submit()
    console.log('PASS history')
    await select(2)
    for(const step of ['湿空气','气压','接近饱和','凝结核'])await pick(step)
    await submit()
    console.log('PASS geography')
    await select(3)
    if(firmware){
      await page.click('#openModel')
      await page.locator('#modelCanvas canvas').waitFor()
    }
    for(const step of ['变大','0.6','0.15','0.3','变小'])await pick(step)
    await submit()
    if(firmware){
      await see('#modelStatus','已通过')
      await see('#modelOutput','1.53 m')
      assert.equal(await page.locator('#modelSamples [aria-pressed]').count(),3)
      await page.click('#closeModel')
    }
    await snap('experiment')
    await page.click('#showReview')
    await see('#reviewBody .reviewData','0.77')
    assert.equal(await page.locator('#reviewBody .steps li').count(),6)
    await page.click('#reviewClose')
    const download=page.waitForEvent('download')
    await page.click('#save')
    const raw=await readFile(await (await download).path(),'utf8')
    const record=JSON.parse(raw)
    assert.equal(record.exercise,'experiment.comparison')
    assert.equal(record.summary.actions,6)
    assert.equal(record.summary.submissions,1)
    assert.equal(record.summary.passed,true)
    assert.equal(record.summary.usbActions,0)
    assert.equal(record.summary.firmwareActions,firmware?6:0)
    assert(record.actions.some(a=>a.modelReadings?.includes('0.77')))
    assert(!/"(answer|correct|turns|beats|password|token)"\s*:/.test(raw))
    if(process.env.HEWAN_QA_DIR)await writeFile(path.join(process.env.HEWAN_QA_DIR,(firmware?'rotary':'virtual')+'-friction.json'),raw)
    console.log('PASS recorded actions, model readings, JSON export')
    console.log('PASS physics')
    await select(4)
    for(const step of ['动景','静景','静景','动景'])await pick(step)
    await submit()
    console.log('PASS literature')
    await select(5)
    await pick('播放示范')
    const audio=await page.frames().find(f=>f.url().includes('/play/')).evaluate(()=>window.audioEngines.map(c=>c.state))
    console.log('Rhythm audio engines',audio)
    assert(audio.includes('running'),'No running Web Audio context after starting the rhythm')
    await pick('第 1 格')
    await pick('第 4 格')
    await submit()
    console.log('PASS rhythm')
    await checkInquiries(page,select,pick,submit,snap)
    const activity={title:'导入测试',interaction:{validator:'choice',params:{prompt:'选择质数。',
      options:[{id:'a',text:'合数 4',correct:false},{id:'b',text:'质数 5',correct:true}]}}}
    await page.setInputFiles('#file',{name:'lesson.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(activity))})
    await see('#head','选择质数')
    await pick('合数 4')
    await pick('提交判定')
    await see('#feedback.warn','这次不对')
    await pick('质数 5')
    await submit()
    console.log('PASS file import, failure and retry')
    if(process.argv.includes('--local')) await checkCatalog(page,select,pick,submit,1)
    assert(trace.some(([k])=>k==='event/dial'))
    assert(trace.some(([k])=>k==='event/light'))
    assert(trace.some(([k])=>k==='binding/dial'))
    assert(!trace.some(([,data])=>/"(answer|correct|turns|beats)"\s*:/.test(JSON.stringify(data))))
    if(firmware){
      const rows=trace.filter(([k])=>k==='event/dial')
      assert(rows.every(([,p])=>p.firmware===true&&!p.usb&&!p.wireless))
      const completed=trace.filter(([k,p])=>k==='binding/dial'&&p.ok===true)
      console.log('PASS all dial submissions via simulated GPIO and independent MQTT',rows.length,'actions,',completed.length,'completed')
    }
    console.log('PASS MQTT packets '+trace.length)
    if(portable){
      assert.deepEqual(foreign,[])
      console.log('PASS offline package, no local course history or external HTTP/WebSocket requests')
    }
  }catch(e){
    console.log((await page.locator('body').innerText()).slice(0,710))
    await snap('failed')
    throw e
  }
})
