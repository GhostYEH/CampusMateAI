// From the repository root: node iot-lab/test/live-flow.mjs [--study]
// Launch a fresh in-memory backend, the real Web entry and an isolated virtual lab.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {createServer as reservePort} from 'node:net'
import {createServer} from '../../webreact/node_modules/vite/dist/node/index.js'
import {browserTest} from './browser.mjs'
import {dialTo} from './rotary.mjs'
import {simulationStudy} from '../study-generator.mjs'
import {exampleLesson} from '../../webreact/src/features/classroom/examples.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const venv = join(root, 'backend/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const python = process.env.PYTHON || (existsSync(venv) ? venv : 'python')
const study = process.argv.includes('--study')
const api = spawn(python, ['-B', '-u', '-c', `
from app.core.config import get_settings
from app.services.container import reset_container_for_tests
from app.main import app
import uvicorn
app.state.container = reset_container_for_tests(get_settings())
config = uvicorn.Config(app, host="127.0.0.1", port=0, lifespan="off", log_level="error")
sock = config.bind_socket()
print("HEWAN_PORT", sock.getsockname()[1])
uvicorn.Server(config).run(sockets=[sock])
`], {
  cwd: join(root, 'backend'), windowsHide: true, stdio: ['ignore', 'pipe', 'inherit'],
  env: {...process.env, APP_ENV: 'test', JWT_SECRET: randomUUID(), LOG_REQUESTS: 'false',
    AUTO_SEED_DEMO_USERS: 'false', DATABASE_URL: 'sqlite:///:memory:', LLM_PROVIDER: 'none',
    AGENT_ALLOW_MOCK_PROVIDERS: 'true'}
})
let web, lab, portReservation
const click = (page, name) => page.getByRole('button', {name, exact: true}).click()
const see = (page, selector, text) => page.locator(selector).filter({hasText: text}).first().waitFor()
const apply = async (page, uid) => {
  await page.getByLabel('同学 UID', {exact: true}).fill(uid)
  await click(page, '申请加入')
}
const shoot = async (page, name) => {
  if (process.env.HEWAN_SCREEN_DIR) await page.screenshot({
    path: join(process.env.HEWAN_SCREEN_DIR, name + '.png'), fullPage: true
  })
}

try {
  let output = ''
  for await (const chunk of api.stdout) {
    output += chunk
    const port = /HEWAN_PORT (\d+)\r?\n/.exec(output)?.[1]
    if (port) {
      process.env.VITE_BACKEND_PORT = port
      break
    }
  }
  assert.match(output, /HEWAN_PORT \d+/, 'Test API failed to start')
  // Select a private test origin before the lab reads its parent allowlist.
  portReservation = reservePort().listen(0, '127.0.0.1')
  await once(portReservation, 'listening')
  const webPort = portReservation.address().port
  const origin = 'http://127.0.0.1:' + webPort
  process.env.IOT_EMBED_ORIGIN = origin
  const {serve} = await import('../start.mjs')
  lab = await serve(0, study ? {host: '127.0.0.1', port: 0, simulate: true} : null)
  process.env.VITE_HEWAN_CLASSROOM_URL = lab.url
  process.env.VITE_API_BASE_URL = '/api/v1'
  web = await createServer({root: join(root, 'webreact'), envFile: false, logLevel: 'error',
    server: {host: '127.0.0.1', port: webPort, strictPort: true, hmr: false}})
  await new Promise(resolve => portReservation.close(resolve))
  await web.listen()
  let liveSocket
  web.httpServer.on('upgrade', (request, socket) => {
    if (request.url === '/api/v1/hewan/live') liveSocket = socket
  })
  let dialInputs = 0
  lab.broker.on('publish', (packet, client) => {
    if (client && packet.topic.endsWith('/event/dial')) dialInputs++
  })
  await browserTest(lab, async (firstPage) => {
    const browser = firstPage.context().browser()
    const pages = [], errors = []
    async function student(name, route, {withoutLab = false} = {}) {
      const login = {username: 'hewan_' + name, password: randomUUID()}
      const post = (path, body) => fetch(origin + '/api/v1/auth/' + path, {
        method: 'POST', body: JSON.stringify(body), headers: {'Content-Type': 'application/json'}
      })
      assert.equal((await post('register', {...login, display_name: name})).status, 201)
      const context = await browser.newContext({
        viewport: {width: 1440, height: 900}, reducedMotion: 'reduce'
      })
      // Never overwrite the developer's system clipboard with test data.
      await context.addInitScript(() => {
        let clipboard = ''
        Object.defineProperty(navigator, 'clipboard', {value: {
          writeText: async value => { clipboard = value }, readText: async () => clipboard
        }})
      })
      const page = await context.newPage()
      if (withoutLab) await page.route(lab.url + '/**', route => route.abort('connectionrefused'))
      pages.push(page)
      page.setDefaultTimeout(90000)
      page.on('pageerror', error => errors.push(error.message))
      page.on('websocket', socket => {
        const url = new URL(socket.url())
        if (url.pathname === '/api/v1/hewan/live' && url.search) errors.push('Credentials in URL')
      })
      await page.goto(origin + route, {waitUntil: 'domcontentloaded'})
      await page.waitForURL(origin + '/login')
      await page.locator('input[autocomplete=username]').fill(login.username)
      await page.locator('input[autocomplete=current-password]').fill(login.password)
      const loginResponse = page.waitForResponse(origin + '/api/v1/auth/login')
      await click(page, '登录')
      const response = await loginResponse
      assert.equal(response.status(), 200)
      const {user} = await response.json()
      await page.waitForURL(origin + route)
      if (!route.endsWith('/live')) {
        await page.getByLabel('学习课题').waitFor()
        assert.equal(await page.locator('.hewan-classroom-frame').count(), 0)
        if (study) return {page, uid: user.uid}
        await page.getByRole('link', {name: '打开同步课堂', exact: true}).click()
        await page.waitForURL(origin + route + '/live')
      }
      if (withoutLab) await see(page, '.hewan-classroom-status', '本机实验台暂未连接')
      else await page.frameLocator('.hewan-classroom-frame').locator('#choices button:enabled').first().waitFor()
      await see(page, '.hw-status', '已连接')
      assert.equal(await page.locator('.hw-uid-row code').innerText(), user.uid)
      console.log('PASS sign in at', route, 'and enter', new URL(page.url()).pathname)
      return {page, uid: user.uid}
    }

    try {
      if (study) {
        const {page} = await student('Study', '/courses/1/classroom')
        await checkStudy(page)
        assert.deepEqual(errors, [])
        return
      }
      const {page: host, uid} = await student('Host', '/classroom')
      await click(host, '复制我的 UID')
      assert.equal(await host.evaluate(() => navigator.clipboard.readText()), uid)
      const frame = host.frameLocator('.hewan-classroom-frame')
      assert.equal(await host.locator('.inquiry-title .hewan-classroom-status').evaluate(
        item => getComputedStyle(item).position), 'static')
      await see(host, '.hw-peer', '请小跃回答')
      assert.equal(await host.getByRole('button', {name: '带到讨论区'}).count(), 0)
      await shoot(host, 'solo')
      await frame.locator('#openModel').click()
      await frame.locator('#modelCanvas canvas').waitFor()
      await shoot(host, 'classroom-model')
      await frame.locator('#modelFree').click()
      await frame.locator('#modelSlider').fill('5')
      await frame.locator('#modelActions button').filter({hasText:'下一步'}).click()
      await frame.locator('#modelFollow').click()
      assert.match(await frame.locator('#modelInput').innerText(),/13 号/)
      assert.equal(dialInputs,0)
      await frame.locator('#closeModel').click()
      await click(host, '请小跃回答')
      await see(host, '.hw-explain', '右半边')
      await host.getByRole('switch', {name: '小笺参与课堂'}).click()
      const noteCount = () => host.locator('.hw-tabs button').last().innerText()
      const paused = await noteCount()
      const {page: guest, uid: guestUid} = await student('Guest', '/courses/1/classroom/live')
      const guestSocket = liveSocket
      await apply(guest, 'absent_test_uid')
      await see(guest, '.hw-toast', '不在在线课堂')
      await apply(guest, uid)
      await see(host, '.hw-request', guestUid)
      assert.equal(await guest.locator('.hw-board').count(), 0)
      await click(guest, '撤回申请')
      await host.locator('.hw-request').waitFor({state: 'detached'})
      await click(guest, '申请加入')
      await click(host, '拒绝')
      await see(guest, '.hw-toast', '婉拒')
      await click(guest, '申请加入')
      await click(host, '同意')
      await see(guest, '.hw-task', '中点编号 8')
      await shoot(guest, 'guest')
      console.log('PASS login, copy UID, offline, withdraw, reject, approve and synchronize')

      const beforeVote = dialInputs
      await click(guest, '专注提醒')
      await see(guest, '.inquiry-settings', '预演仅测试屏幕提示')
      await click(guest, '预演提醒')
      await see(guest, '.inquiry-cue', '中点编号 8')
      assert.equal(await host.locator('.inquiry-cue').count(), 0)
      await guest.locator('.hw-vote').filter({hasText: '只留右'}).click()
      await guest.locator('.inquiry-cue').waitFor({state: 'detached'})
      console.log('PASS a guest can privately preview a reminder and dismiss it by voting')
      await see(host, '.hw-vote', '1 票')
      await click(guest, '撤票')
      await see(host, '.hw-votes small', '0 / 2')
      await guest.locator('.hw-vote').filter({hasText: '只留左'}).click()
      await click(guest, '举手')
      await see(host, '.hw-hands', 'Guest')
      const input = guest.getByLabel('课堂消息')
      await click(guest, '虚拟同学')
      await click(guest, '带到讨论区')
      assert.match(await input.inputValue(), /降序/)
      assert.equal(await host.locator('.hw-message').count(), 0)
      await input.fill('一起比较中点 <b>8</b>')
      await click(guest, '虚拟同学')
      await click(guest, '带到讨论区')
      assert.equal(await input.inputValue(), '一起比较中点 <b>8</b>')
      await click(guest, '发送消息')
      await see(host, '.hw-message', '<b>8</b>')
      assert.equal(dialInputs, beforeVote)
      await shoot(host, 'shared')
      await frame.locator('#choices button').filter({hasText: '只留右'}).click()
      await see(guest, '.hw-task', '中点编号 12')
      await see(guest, '.hw-votes small', '0 / 2')
      assert.equal(await noteCount(), paused)
      await click(host, '虚拟同学')
      await host.getByRole('switch', {name: '小笺参与课堂'}).click()
      await click(host, '查看笔记')
      await see(host, '.hw-book li', '中点编号 12')
      await click(host, '复制笔记')
      assert.match(await host.evaluate(() => navigator.clipboard.readText()), /中点编号 12/)
      const download = host.waitForEvent('download')
      await click(host, '导出笔记')
      assert.match(await readFile(await (await download).path(), 'utf8'), /中点编号 12/)
      await frame.locator('#course').selectOption('1')
      await see(guest, '.hw-paper h2', '展签')
      console.log('PASS voting, hands, chat, hardware isolation, progress, course switch and notes')

      await click(guest, '切到个人练习')
      await click(guest, '虚拟同学')
      assert.equal(await guest.getByRole('button', {name: '带到讨论区'}).count(), 0)
      await click(guest, '返回同步课堂')
      await click(guest, '讨论')
      // Abrupt transport loss must retain the seat and shared state without a reload.
      const reconnect = guest.waitForEvent('websocket', ws => new URL(ws.url()).pathname === '/api/v1/hewan/live')
      guestSocket.destroy()
      await reconnect
      await see(guest, '.hw-status', '已连接')
      await see(guest, '.hw-paper h2', '展签')
      await see(guest, '.hw-message', '<b>8</b>')
      console.log('PASS live socket reconnect restores the guest seat, current exercise and chat')
      await guest.reload({waitUntil: 'domcontentloaded'})
      await see(guest, '.hw-paper h2', '展签')
      await see(guest, '.hw-message', '<b>8</b>')
      const {page: third} = await student('Third', '/courses/1/classroom', {withoutLab: true})
      await apply(third, guestUid)
      await see(host, '.hw-request', 'Third')
      await click(host, '同意')
      await see(third, '.hw-paper h2', '展签')
      await click(third, '专注提醒')
      await see(third, '.inquiry-settings', '摄像头默认关闭')
      await click(third, '关闭设置')
      console.log('PASS guest without a running local lab can join, see the exercise and opt into local reminders')
      await see(guest, '.hw-roster', '3/8')
      await host.locator('.hw-roster summary').click()
      await click(host, '移出 Third')
      await see(third, '.hw-toast', '移出')
      await host.locator('.hw-roster summary').click()
      for (const page of [host, guest]) {
        await page.setViewportSize({width: 390, height: 844})
        await shoot(page, page === host ? 'mobile-host' : 'mobile-guest')
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
      }
      await input.fill('仅限这间课堂的草稿')
      await click(guest, '离开')
      await host.getByLabel('同学 UID', {exact: true}).waitFor()
      await apply(guest, uid)
      await click(host, '同意')
      await see(guest, '.hw-paper h2', '展签')
      assert.equal(await guest.locator('.hw-message').count(), 0)
      assert.equal(await input.inputValue(), '')
      await click(host, '结束联机')
      await see(guest, '.hw-toast', '已结束联机')
      assert.deepEqual(errors, [])
      console.log('PASS refresh, third member via guest UID, removal, mobile layout, leave, cleanup and end')
    } catch (error) {
      for (const [i, page] of pages.entries()) {
        console.log('Page', i, page.url(), (await page.locator('body').innerText()).slice(0, 640))
        await shoot(page, 'failed-' + i)
      }
      if (errors.length) console.error(errors)
      throw error
    }
  })
} finally {
  if (portReservation?.listening) portReservation.close()
  if (api.exitCode === null && api.signalCode === null) {
    const closed = once(api, 'exit')
    api.kill()
    await closed
  }
  await web?.close()
  await lab?.close()
}

async function checkStudy(page) {
  page.setDefaultTimeout(30000)
  const open = async topic => {
    await page.getByLabel('学习课题').fill(topic)
    await click(page, '开始生成')
    await page.locator('.online-option').first().click()
    for (const name of ['对照讲解', '看下一张', '进入动手验证']) await click(page, name)
  }
  const mobile = async name => {
    await page.setViewportSize({width: 390, height: 844})
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name)
    await shoot(page, name)
  }
  await page.locator('img[alt="河羽"]').evaluate(img => img.decode())
  await shoot(page, 'start-study')
  await mobile('mobile-study')
  await open('欧姆定律')
  await page.locator('.online-option').first().click()
  assert.equal(await page.locator('.read').count(), 3)
  for (const row of await page.locator('.read').all()) await row.click()
  await see(page, '.read', '0.5 A')
  await page.locator('.online-option').filter({hasText:'逐渐变小'}).click()
  await see(page, '.online-task', '动手任务已完成')
  assert.equal(await page.locator('.online-device iframe').count(), 0)
  console.log('PASS local lesson endpoint, prediction and three model observations without hardware')
  await click(page, '新课题')
  const plan = exampleLesson('机会成本')
  const turns = plan.activities[1].interaction.params.turns
  await open(plan.topic)
  await page.locator('.study-desk').waitFor()
  assert.equal(await page.locator('.online-device-toggle').count(), 0)
  for (const turn of turns) {
    await see(page, '.online-task h3', turn.text)
    await page.locator('.online-option').nth(turn.answer).click()
  }
  await click(page, '进入迁移题')
  await page.locator('.online-confidence button').first().click()
  const answer = plan.activities[2].interaction.params.options.findIndex(x => x.correct)
  await page.locator('.online-option').nth(1 - answer).click()
  assert.equal(await page.getByText('进入学习手账').count(), 0)
  await page.locator('.online-option').nth(answer).click()
  await click(page, '进入学习手账')
  await page.locator('.online-reflection textarea').fill('比较最佳的可行替代方案。')
  await click(page, '查看参考解释')
  await click(page, '完成这堂课')
  await see(page, '.online-task', '本课已完成')
  await mobile('mobile-finished')
  console.log('PASS three successive rounds, correction and reflection on a phone-sized screen')

  await page.setViewportSize({width:1440, height:900})
  await click(page, '新课题')
  // Only a lesson declaring an instrument can bind the full 3D verification station.
  const instrument = simulationStudy({topic:'二分查找',level:'start',notes:''})
  const rounds = instrument.activities[1].interaction.params.turns
  await open(instrument.topic)
  await page.locator('.study-desk').waitFor()
  await click(page, '打开物联网验证台（可选）')
  assert.equal(await page.locator('.study-desk').count(), 0)
  const frame = page.frameLocator('.online-device iframe')
  await frame.locator('#signal').filter({hasText:'已握手'}).waitFor({timeout:90000})
  await frame.locator('#head').filter({hasText:rounds[0].text.slice(0,6)}).waitFor()
  const selected = await frame.locator('#course').inputValue()
  const original = await page.locator('.online-device iframe').elementHandle()
  await click(page, '收起物联网验证台')
  await page.locator('.online-device iframe').waitFor({state:'hidden'})
  await click(page, '打开物联网验证台（可选）')
  assert(await original.evaluate(element => element.isConnected))
  assert.equal(await frame.locator('#course').inputValue(), selected)
  await frame.locator('#course').selectOption('0')
  await see(page, '.inquiry-title', '不会计入本课')
  for (const step of ['只留右','只留右','只留左','找到目标','提交判定']) {
    await frame.locator('#choices button:enabled').filter({hasText:step}).click()
  }
  await frame.locator('#head').filter({hasText:'活动完成'}).waitFor()
  assert.equal(await page.getByText('进入迁移题').count(), 0)
  await frame.locator('#course').selectOption(selected)
  await see(page, '.inquiry-title', instrument.topic)
  for (const label of [...rounds.map(turn => turn.options[turn.answer]), '提交判定']) {
    const choice = frame.locator('#choices button:enabled').filter({hasText:label})
    await choice.waitFor()
    await dialTo(frame, choice)
  }
  await see(page, '.online-task', '验证台已确认本课任务通过')
  const download = page.waitForEvent('download')
  await click(page, '导出学习报告')
  const record = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  assert.equal(record.island.title, instrument.activities[1].title)
  assert.equal(record.island.summary.firmwareActions, rounds.length + 1)
  assert.equal(record.island.summary.virtualActions, 0)
  await click(page, '进入迁移题')
  await page.locator('.online-device iframe').waitFor({state:'detached'})
  await page.locator('.study-desk').waitFor()
  console.log('PASS unrelated completion ignored, assigned task confirmed by firmware via MQTT and exported')

  const standalone = new URL('/inquiry.html', page.url())
  await page.goto(standalone.href + '?mode=web')
  await open(plan.topic)
  assert.equal(await page.locator('.online-device-toggle, iframe, .online-header a').count(), 0)
  await click(page, '自学提示')
  await see(page, '#inquiry-guide', '导出学习报告')
  await page.goto(standalone.href)
  const islands = page.getByRole('link', {name:'进入群岛实验室'})
  await islands.waitFor()
  assert.equal(await islands.getAttribute('href'), './inquiry.html?mode=islands')
  assert.equal(await page.getByRole('link', {name:'打开同步课堂'}).count(), 0)
  console.log('PASS independent launcher offers islands only when the lab is enabled')
}
