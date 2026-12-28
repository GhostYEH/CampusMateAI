// From the repository root: node iot-lab/test/live-flow.mjs
// Launch a fresh in-memory backend, the real Web entry and an isolated virtual lab.
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {once} from 'node:events'
import {createServer} from '../../webreact/node_modules/vite/dist/node/index.js'
import {browserTest} from './browser.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const origin = 'http://127.0.0.1:5174'
const venv = join(root, 'backend/.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python')
const python = process.env.PYTHON || (existsSync(venv) ? venv : 'python')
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
let web, lab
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
  process.env.IOT_EMBED_ORIGIN = origin
  const {serve} = await import('../start.mjs')
  lab = await serve(0)
  process.env.VITE_HEWAN_CLASSROOM_URL = lab.url
  process.env.VITE_API_BASE_URL = '/api/v1'
  web = await createServer({root: join(root, 'webreact'), envFile: false, logLevel: 'error',
    server: {host: '127.0.0.1', port: 5174, strictPort: true, hmr: false}})
  await web.listen()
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
      const response = await post('login', login)
      assert.equal(response.status, 200)
      const {user, access_token, refresh_token} = await response.json()
      const context = await browser.newContext({
        viewport: {width: 1440, height: 900}, reducedMotion: 'reduce',
        storageState: {cookies: [], origins: [{origin, localStorage: [
          {name: 'campus_session', value: JSON.stringify(user)},
          {name: 'campus_access_token', value: access_token},
          {name: 'campus_refresh_token', value: refresh_token}
        ]}]}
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
      if (withoutLab) await see(page, '.hewan-classroom-status', '本机实验台暂未连接')
      else await page.frameLocator('.hewan-classroom-frame').locator('#choices button:enabled').first().waitFor()
      await see(page, '.hw-status', '已连接')
      assert.equal(await page.locator('.hw-uid-row code').innerText(), user.uid)
      return {page, uid: user.uid}
    }

    try {
      const {page: host, uid} = await student('Host', '/classroom')
      await click(host, '复制我的 UID')
      assert.equal(await host.evaluate(() => navigator.clipboard.readText()), uid)
      const frame = host.frameLocator('.hewan-classroom-frame')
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
      const {page: guest, uid: guestUid} = await student('Guest', '/courses/1/classroom')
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
      await guest.locator('.hw-vote').filter({hasText: '只留右'}).click()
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
      await guest.reload({waitUntil: 'domcontentloaded'})
      await see(guest, '.hw-paper h2', '展签')
      await see(guest, '.hw-message', '<b>8</b>')
      const {page: third} = await student('Third', '/classroom', {withoutLab: true})
      await apply(third, guestUid)
      await see(host, '.hw-request', 'Third')
      await click(host, '同意')
      await see(third, '.hw-paper h2', '展签')
      console.log('PASS guest without a running local lab can join and see the shared exercise')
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
  if (api.exitCode === null && api.signalCode === null) {
    const closed = once(api, 'exit')
    api.kill()
    await closed
  }
  await web?.close()
  await lab?.close()
}
