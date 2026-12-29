import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {browserTest} from './browser.mjs'
import {fieldInteraction} from '../../architecture/ai-learning-loop/course/field-plan.mjs'

const portable=process.env.HEWAN_DEMO_ROOT
const source=portable?pathToFileURL(path.resolve(portable,'iot-lab')+path.sep):new URL('../',import.meta.url)
const {serve}=await import(new URL('start.mjs',source))
const lab=await serve(0)
const inputs=[]
lab.broker.on('publish',(packet,client)=>{
  if(client&&packet.topic.endsWith('/event/dial'))inputs.push(JSON.parse(packet.payload.toString()))
})

await browserTest(lab,async page=>{
  const dir=process.env.HEWAN_SCREEN_DIR
  const snap=async name=>{
    if(dir)await page.screenshot({path:path.join(dir,name+'.png'),fullPage:!await page.isVisible('#modelLab.enlarged')})
  }
  const element=selector=>page.locator(selector)
  const see=(sel,text)=>element(sel).filter({hasText:text}).first().waitFor()
  const press=(sel,text)=>element(sel).filter({hasText:text}).first().click()
  const ready=()=>element('#choices button:enabled').first().waitFor({timeout:90000})
  const count=()=>inputs.length
  const open=async()=>{
    await page.click('#openModel')
    await element('#modelCanvas canvas').waitFor()
    await page.waitForFunction(()=>document.querySelector('#modelLoading').hidden)
  }
  const select=async n=>{
    await page.selectOption('#course',String(n))
    await ready()
    assert(await page.isHidden('#modelLab'))
    assert.equal(await element('#modelCanvas canvas').count(),0)
  }
  const act=async click=>{
    const before=count()
    await click()
    await page.waitForFunction(n=>document.querySelectorAll('#log li').length>0&&
      document.querySelector('#counter').innerText.startsWith('已确认 '+n+' 次')&&
      !document.querySelector('#push').disabled,
      ++actions,{timeout:15000})
    assert.equal(count(),before+1)
  }
  const pick=text=>act(()=>press('#modelActions button',text))
  const sample=i=>act(()=>element('#modelSamples button').nth(i).click())
  const submit=async()=>{
    await pick('提交判定')
    await see('#head','活动完成')
    await see('#modelStatus','已通过')
  }
  const change=async n=>{await select(n);actions=0;await open()}
  const noOverflow=async()=>{
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
    assert(await element('#modelLab').evaluate(lab=>lab.scrollWidth<=lab.clientWidth))
  }
  const inspect=async (...names)=>{
    const before=count()
    await page.click('#modelEnlarge')
    assert.deepEqual(await element('#modelAngles button:visible').evaluateAll(els=>els.map(e=>e.dataset.angle)),names)
    for(const name of names){
      await page.click('[data-angle="'+name+'"]')
      assert.equal(await element('#modelAngles [aria-pressed=true]').getAttribute('data-angle'),name)
      await noOverflow()
      await snap('model-'+name)
    }
    await page.click('#modelEnlarge')
    assert.equal(await element('#modelCanvas canvas').count(),1)
    assert.equal(count(),before,'changing the viewpoint must not submit an answer')
  }
  const external=[]
  page.on('request',req=>{
    if(!req.url().startsWith(lab.url+'/')&&!/^(data|blob):/.test(req.url()))external.push(req.url())
  })
  let actions=0
  try {
    await page.goto(lab.url)
    await ready()
    const game=page.frames().find(f=>f.url().includes('/play/'))
    assert(game)
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').filter(r=>r.name.includes('/three/')).length),0)
    await snap('model-entry')
    // Race closing the workbench against a still-loading dynamic import.
    const pending=Promise.withResolvers()
    await page.route('**/model-scene.mjs',async route=>{await pending.promise;await route.continue()},{times:1})
    await page.click('#openModel')
    await page.click('#closeModel')
    pending.resolve()
    await open()
    assert.equal(await element('#modelCanvas canvas').count(),1)
    await page.click('#heyuTrigger')
    await see('#heyuBubble','比较目标编号')
    await page.click('#heyuTrigger')
    await snap('model-robots')
    await inspect('rack','middle')
    const canvas=element('#modelCanvas canvas')
    const rect=await canvas.boundingBox()
    const image=await canvas.screenshot()
    const x=rect.x+rect.width/2,y=rect.y+rect.height/2
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+82,y-19,{steps:6})
    await page.mouse.up()
    assert(!(await canvas.screenshot()).equals(image),'Orbit drag must change the rendering')
    assert.equal(count(),0,'dragging must not select a robot')
    await page.click('#modelHome')
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+50,y,{steps:3})
    await page.mouse.move(x,y,{steps:3})
    await page.mouse.up()
    await page.click('#modelHome')
    assert.equal(count(),0,'a drag that ends where it started must not select the midpoint')
    await act(()=>page.mouse.click(x,y-rect.height*.06))
    await see('#feedback','再想')
    await see('#modelOutput','中点 8')
    await act(()=>page.mouse.click(x-rect.height*.03,y+rect.height*.22))
    await see('#mid','12')
    assert.equal(await element('#modelStrip .excluded').count(),8)
    await page.click('#modelFree')
    await element('#modelSlider').fill('1')
    await press('#modelActions button','下一步')
    await see('#modelOutput','中点 4')
    await page.click('#modelGenerate')
    await see('#modelDraftName','1 号机器人')
    await element('#modelSlider').fill('9')
    assert(await page.isHidden('#modelDraft'),'edited values must invalidate the previous draft')
    await page.click('#modelFollow')
    await see('#modelOutput','中点 12')
    assert.equal(count(),2,'free steps must not publish events')
    await act(()=>element('#modelStrip button').nth(12).click())
    await see('#mid','14')
    await pick('只留左')
    await pick('找到目标')
    await submit()
    await page.keyboard.press('Escape')
    assert(await page.isHidden('#modelLab'))
    assert(!game.isDetached())
    await see('#feedback.good','')
    console.log('PASS real 3D picking, wrong turn, orbit, step replay, Godot grading and return')
    await select(1)
    assert(await page.isHidden('#openModel'))
    await page.click('#expand')
    await page.keyboard.press('Escape')
    assert.equal(await element('#expand').getAttribute('aria-pressed'),'false')

    await change(3)
    assert(await element('#modelFree').isDisabled())
    await pick('变大')
    await sample(1)
    await see('#modelOutput','1.53 m')
    await see('#modelPlay','重新播放')
    await page.click('#modelPlay')
    await see('#modelPlay','暂停')
    await page.click('#modelPlay')
    await see('#modelPlay','播放')
    const measured=count()
    await page.click('#modelFree')
    await page.click('#modelPin')
    await element('#modelSlider').fill('0.15')
    await see('#modelOutput','3.058 m')
    await see('#modelComparison','多 1.529 m')
    await see('#modelPlay','重新播放')
    await snap('model-braking')
    await inspect('road','cart')
    await page.click('#modelFollow')
    await see('#modelOutput','1.53 m')
    await element('#modelSamples button').nth(1).click()
    assert.equal(count(),measured)
    await sample(2)
    await sample(0)
    await see('#modelFormula','2μg')
    await pick('变小')
    await submit()
    await page.click('#showReview')
    assert.equal(await element('#reviewBody .steps li').count(),6)
    await see('#reviewBody','0.77')
    await page.click('#reviewClose')
    const download=page.waitForEvent('download')
    await page.click('#save')
    const record=JSON.parse(await readFile(await (await download).path(),'utf8'))
    assert.equal(record.summary.actions,6)
    assert.equal(record.summary.passed,true)
    assert.equal(record.summary.submissions,1)
    assert.equal(record.actions.filter(a=>a.label==='0.3 ').length,1)
    assert.doesNotMatch(JSON.stringify(record),/baseline|equations|modelSlider/)
    console.log('PASS measurements in arbitrary order, replay, A/B comparison, review and exported record')

    await change(10)
    await pick('变大')
    await sample(2)
    await see('#modelOutput','2.01 s')
    await page.click('#modelPlay')
    assert.equal(await element('#modelPlay').innerText(),'播放')
    await snap('model-pendulum')
    await inspect('ruler','arc')
    await page.click('#modelFree')
    await element('#modelSlider').fill('0.25')
    await page.click('#modelPin')
    await element('#modelSlider').fill('1')
    await see('#modelComparison','多 1.003 s')
    await page.click('#modelFollow')
    await sample(0)
    await sample(1)
    await pick('变大')
    await submit()
    console.log('PASS pendulum, paused animation, length comparison and conclusion')

    await change(11)
    await pick('不变')
    await sample(1)
    await see('#modelOutput','1.00 A')
    await snap('model-circuit')
    await inspect('leads','meter','load')
    for(const width of [1250,920,880,390,320]) {
      await page.setViewportSize({width,height:820})
      await element('#modelSamples').scrollIntoViewIfNeeded()
      await noOverflow()
      const last=element('#modelSamples button').last()
      assert(await last.evaluate(b=>{
        const r=b.getBoundingClientRect()
        return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))
      }),'sample button obstructed at '+width)
      if(width===390)await snap('model-mobile')
    }
    await sample(2)
    await sample(0)
    await pick('变小')
    await submit()
    await page.setViewportSize({width:1500,height:920})
    await page.click('#modelFree')
    assert(await element('#modelGenerate').isDisabled())
    await page.click('#modelPin')
    await element('#modelSlider').fill('8')
    await page.click('#modelGenerate')
    await see('#modelDraftName','3 / 8 Ω')
    await snap('model-author')
    const exported=page.waitForEvent('download')
    await page.click('#modelSave')
    const json=await readFile(await (await exported).path())
    const lesson=JSON.parse(json)
    assert.deepEqual(Object.keys(lesson),['title','interaction'])
    assert.deepEqual(lesson.interaction.params.values,[3,8])
    await see('#counter','已确认 6 次')
    await page.click('#modelStart')
    await ready()
    await element('#modelCanvas canvas').waitFor()
    actions=0
    await pick('变小')
    await sample(1)
    await see('#modelOutput','0.75 A')
    await sample(0)
    await pick('变小')
    await submit()
    await page.setInputFiles('#file',{name:'exercise.json',mimeType:'application/json',buffer:json})
    await see('#notice','已在本页导入')
    await ready()
    await see('#counter','已确认 0 次')
    await open()
    assert(await element('#modelFree').isDisabled())
    console.log('PASS generated activity download, independent grading and re-import')
    await page.click('#reset')
    await ready()
    assert(await page.isHidden('#modelLab'))
    await open()
    assert(await page.isHidden('#modelSamples'))
    assert(await element('#modelFree').isDisabled())
    console.log('PASS 6 V circuit, desktop and small-screen controls, reset')

    const load=async (activity,raw=false)=>{
      const row={activities:[{activityId:'experiment',...activity}],stationBinding:{lessonActivityId:'experiment'}}
      const worldSpec={extensions:{teaching:{lessons:[row]}}}
      const buffer=Buffer.from(JSON.stringify(raw?worldSpec:{worldSpec}))
      await page.setInputFiles('#file',{name:raw?'world-spec.json':'bundle.json',mimeType:'application/json',buffer})
      await see('#notice','已在本页导入')
      await ready()
      actions=0
    }
    await load({title:'本地生成的单摆',interaction:{validator:'experiment.pendulum',params:{
      prompt:'两组摆长',lengthsCm:[25,100],gravity:9.5,angleDegrees:6,oscillations:3
    }}})
    await open()
    await see('#modelCondition','9.5')
    await pick('变长')
    await sample(1)
    await see('#modelOutput','2.04 s')
    await sample(0)
    await pick('变长')
    await pick('加 1')
    await pick('加 1')
    await submit()
    await load({title:'课程包里的 5 号',interaction:fieldInteraction({mode:'binary'},{target:5,prompt:'找出目标。'})},true)
    await see('#head','中点编号')
    await open()
    await see('#modelInput','5 号')
    await pick('只留左')
    await see('#modelOutput','中点 4')
    await page.click('#closeModel')
    assert(!game.isDetached())
    console.log('PASS generated course bundle, timed pendulum with custom gravity and a different search target')

    // Leave the Godot iframe intact, deny only the extra WebGL context.
    await page.evaluate(()=>{
      const original=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(kind,...args) {
        return kind==='webgl2'?null:original.call(this,kind,...args)
      }
    })
    await page.click('#openModel')
    await see('#modelLoading','三维视图暂不可用')
    await pick('只留右')
    await see('#mid','6')
    await page.click('#closeModel')
    assert.deepEqual(external,[])
    console.log('PASS extra WebGL context unavailable, no external requests, classroom still usable')
  } catch(error) {
    console.log((await element('#modelLab').innerText()).slice(0,480))
    await snap('model-failed')
    throw error
  }
})
