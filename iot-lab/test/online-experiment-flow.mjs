import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
import {createServer,preview} from '../../webreact/node_modules/vite/dist/node/index.js'
import {exampleLesson} from '../../webreact/src/features/classroom/examples.mjs'
import {browserTest} from './browser.mjs'

const root=fileURLToPath(new URL('../../webreact',import.meta.url))
const dist=process.env.HEWAN_WEB_DIST
const server=dist?await preview({root,logLevel:'error',envFile:false,build:{outDir:resolve(dist)},preview:{port:0,host:'127.0.0.1'}}):
  await createServer({root,logLevel:'error',envFile:false,server:{port:0,host:'127.0.0.1',hmr:false}})
if(!dist)await server.listen()
const origin='http://127.0.0.1:'+server.httpServer.address().port
const url=origin+'/inquiry.html?mode=web'
await browserTest(server,async page=>{
  const outside=[]
  await page.route('**/*',route=>{
    const u=new URL(route.request().url())
    if(['data:','blob:'].includes(u.protocol)||u.origin===origin&&route.request().method()==='GET')return route.continue()
    outside.push(u.pathname)
    return route.abort()
  })
  const at=selector=>page.locator(selector)
  const see=(selector,text)=>at(selector).filter({hasText:text}).first().waitFor({timeout:12000})
  const press=name=>page.getByRole('button',{name,exact:true}).click({timeout:10000})
  const option=i=>at('.online-option').nth(i).click()
  const begin=async title=>{
    await press(title)
    await at('.experiment-canvas canvas').waitFor({timeout:20000})
    assert.equal(await at('.experiment-canvas canvas').count(),1)
    assert.equal(await at('iframe').count(),0)
    assert.equal(await at('#experiment-input,.experiment-guide').count(),0)
    await option(0)
    await press('对照讲解')
    await press('看下一张')
    await press('进入动手验证')
  }
  const shot=async name=>{
    await page.waitForTimeout(290)
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflows the page')
    if(process.env.HEWAN_SCREEN_DIR)await page.screenshot({path:join(process.env.HEWAN_SCREEN_DIR,name+'.png'),fullPage:true})
  }
  try {
    await page.goto(url)
    await at('.online-experiments').waitFor()
    await shot('menu')
    await begin('杠杆平衡')
    await shot('predict')
    await option(0)
    await at('.read').nth(1).click()
    await press('验证这一格')
    await at('.experiment-guide [role=status]').waitFor()
    await at('#experiment-input').fill('25')
    await press('与小一格的读数对照')
    await see('.experiment-comparison','0.833 N')
    await press('沿刻度看力臂')
    await press('右力臂缩短，要增大力才能平衡')
    await see('.experiment-guide','判断成立')
    const answer=at('.experiment-explain button[aria-pressed=true]')
    await answer.hover()
    assert.equal(await answer.getAttribute('aria-pressed'),'true')
    assert(await answer.evaluate(el=>getComputedStyle(el).backgroundImage.includes('gradient') &&
      getComputedStyle(el).backgroundImage!==getComputedStyle(el.parentNode.querySelector('[aria-pressed=false]')).backgroundImage))
    await shot('lever')
    for(const w of [1024,768,390,320]){
      await page.setViewportSize({width:w,height:800})
      assert(await at('.online-stepper').evaluate(el=>el.scrollWidth<=el.clientWidth))
      await shot('lever-'+w)
    }
    for(const i of [0,2])await at('.read').nth(i).click()
    assert(await at('.online-task').evaluate(el=>el.getBoundingClientRect().top>=0&&el.getBoundingClientRect().top<innerHeight/2))
    await option(1)
    await press('进入迁移题')
    assert.equal(await at('.experiment-canvas').count(),0)
    await at('.online-evidence summary').click()
    await see('.online-evidence','24 cm')
    await at('.online-confidence button').nth(1).click()
    await option(1)
    await press('进入学习手账')
    await see('.experiment-summary','24 cm')
    await press('回看河羽追问')
    await see('.experiment-summary','24 cm')
    await press('将这组证据写入手账')
    await press('查看参考解释')
    await press('完成这堂课')
    await page.setViewportSize({width:1366,height:830})
    await shot('journal')
    const save=page.waitForEvent('download')
    await press('导出学习报告')
    const report=JSON.parse(await readFile(await (await save).path(),'utf8'))
    assert.equal(report.modelReadings.length,3)
    assert.equal(report.practice.length,1)
    assert(report.explanation.correct&&report.finished)
    assert.match(report.reflection,/24 cm/)
    console.log('PASS five-stage lever lesson, parameter change, replay, dimensions, graded export and narrow phones')
    await press('新课题')
    await begin('二分查找')
    await option(1)
    await option(0)
    await option(2)
    await option(1)
    await press('进入迁移题')
    await at('.online-confidence button').first().click()
    for(let i=0;i<3&&!await page.getByText('进入学习手账').count();i++)await option(i)
    await press('进入学习手账')
    await press('回到第一次错选')
    await see('.experiment-summary','中点 8')
    await shot('binary')
    for(const topic of ['滑动摩擦力','单摆周期','欧姆定律']){
      await press('新课题')
      await begin(topic)
      await option(0)
      await at('.read').nth(1).click()
      await at('.experiment-buttons button').nth(2).click()
      await at('.scene-badge.current').waitFor({timeout:10000})
      if(topic==='欧姆定律'){
        await see('.experiment-comparison','0.5 A')
        await press('看电阻剖面')
      }
      await shot(topic)
      await press('撤销试调')
      await at('.scene-badge.current').waitFor({state:'hidden'})
      assert.equal(await at('.experiment-samples .active').count(),1)
    }
    console.log('PASS all five built-in 3D lessons, no additional page, server generation or model request')
    await press('新课题')
    const book=exampleLesson('为什么看见云却没有下雨')
    book.cards[0].visual={
      title:'水滴的大小',
      paths:[{fill:'sky',d:'M 0 0 L 320 0 L 320 180 L 0 180 Z'},
        {fill:'blue',d:'M 80 89 Q 55 120 80 124 Q 105 120 80 89 Z'},
        {fill:'teal',d:'M 238 67 Q 178 134 238 148 Q 298 134 238 67 Z'}],
      points:[{x:80,y:108,label:'云滴',note:'微小的云滴下落得慢。'},
        {x:238,y:116,label:'水滴',note:'合并的水滴下落得快。'}],
    }
    await at('input[type=file]').setInputFiles({name:'lesson.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(book))})
    await option(0)
    await press('对照讲解')
    await at('.hewan-spot').last().click()
    await see('.online-notes mark','水滴')
    assert.equal(await at('.experiment-canvas').count(),0)
    for(const width of [1280,800,390,320]) {
      await page.setViewportSize({width,height:width===800?480:800})
      await at('.hewan-zoom').click()
      await see('.hewan-spread[open] .hewan-plate-note','下落得快')
      assert(await at('.hewan-spread').evaluate(el=>{
        const content=el.querySelector('.hewan-closeup')
        const css=getComputedStyle(el)
        return el.scrollWidth<=el.clientWidth && content.scrollWidth<=content.clientWidth &&
          css.backgroundColor==='rgba(0, 0, 0, 0)' && css.boxShadow==='none' && css.borderWidth==='0px' &&
          getComputedStyle(el,'::backdrop').backdropFilter.includes('blur(') &&
          getComputedStyle(el.querySelector('.hewan-wash')).display==='none' &&
          getComputedStyle(el.querySelector('.hewan-plate'),'::after').display==='none'
      }))
      await at('.hewan-pigment').click()
      assert(await at('.hewan-spread .hewan-wash').isVisible())
      await at('.hewan-pigment').click()
      await page.keyboard.press('ArrowLeft')
      await see('.hewan-plate-note','下落得慢')
      await page.keyboard.press('2')
      await see('.hewan-plate-note','下落得快')
      await at('.hewan-key').first().click()
      await see('.hewan-passage mark','云滴')
      await page.keyboard.press('Escape')
      await at('.hewan-spread').waitFor({state:'detached'})
      assert(await at('.hewan-zoom').evaluate(el=>document.activeElement===el))
      await at('.hewan-spot').last().click()
    }
    await at('.online-asides summary').first().click()
    await see('.online-asides p',book.goal)
    await at('.desk-toggle').click()
    await press('按下旋钮')
    await see('.online-notes h3',book.cards[1].title)
    assert.equal(await at('.hewan-picture').count(),0)
    await press('回看上一页')
    await at('.hewan-plate').waitFor()
    assert.deepEqual(outside,[])
    console.log('PASS reading, touch widths, synchronized annotations, focus, desk paging and text-only fallback')
  }catch(error){
    console.log((await at('body').innerText()).slice(-680))
    await shot('failure').catch(()=>{})
    throw error
  }
},{viewport:{width:1366,height:830}})
