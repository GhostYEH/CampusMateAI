// Run from the repository root: node iot-lab/test/focus-flow.mjs
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {build} from '../../webreact/node_modules/vite/dist/node/index.js'
import {classroomGeneration} from '../../webreact/scripts/classroom-generation.mjs'
import {browserTest} from './browser.mjs'

const origin = 'http://127.0.0.1:5174'
process.env.IOT_EMBED_ORIGIN = origin
const {serve} = await import('../start.mjs')
// Finish bundling before starting the firmware's real-time watchdog.
async function buildEntry() {
  const root = fileURLToPath(new URL('../../webreact/', import.meta.url))
  const {output} = await build({
    root, configFile: false, publicDir: false, envFile: false, logLevel: 'error',
    esbuild: {jsx: 'automatic'},
    // Exercise basic mode with a fake detector. The camera sampler, pose
    // classifier, policy, React lifecycle and device bridge use production code.
    plugins: [classroomGeneration(), {
      name: 'synthetic-face-landmarks', enforce: 'pre',
      resolveId(id) { if (id === '@mediapipe/tasks-vision') return '\0test-detector' },
      load(id) {
        if (id === '\0test-detector') return `
          export const FilesetResolver = {isSimdSupported: () => true}
          export const FaceDetector = {createFromOptions: () => ({
            detectForVideo: () => window.synthetic.detection(),
            close: () => { window.synthetic.closed = true }
          })}
        `
      }
    }],
    define: {'import.meta.env.VITE_HEWAN_CLASSROOM_URL': 'window.testLabUrl'},
    build: {write: false, rollupOptions: {input: root + 'inquiry.html'}}
  })
  return output
}

const output = await buildEntry()
const lab = await serve(0, {host: '127.0.0.1', port: 0, simulate: true})
let actions = 0
lab.broker.on('publish', (packet, client) => {
  if (client && packet.topic.endsWith('/event/dial')) actions++
})

// Serve the real React entry in memory on the bridge's trusted origin.
// Neither a running developer server nor its connected devices are used.
await browserTest(lab, async page => {
  await page.addInitScript(url => { window.testLabUrl = url }, lab.url)
  const mime = {html: 'text/html; charset=utf-8', js: 'text/javascript', css: 'text/css'}
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.origin === lab.url) return route.continue()
    if (url.origin !== origin) return route.abort()
    if (url.pathname === '/assets/favicon.png') return route.fulfill({status: 204})
    const item = output.find(asset => asset.fileName === url.pathname.slice(1))
    if (!item) return route.fulfill({status: 404})
    return route.fulfill({contentType: mime[item.fileName.split('.').pop()], body: item.code ?? item.source})
  })

  let requests = 0
  // Chromium assigns intercepted navigations a public address space. Restrict
  // this test context to local access, never granting camera or microphone.
  await page.context().grantPermissions(['local-network-access'], {origin})
  await page.exposeFunction('cameraRequested', () => requests++)
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {value: {
      async getUserMedia() {
        await window.cameraRequested()
        if (window.synthetic) return window.synthetic.stream
        throw new DOMException('Test denies camera access', 'NotAllowedError')
      }
    }})
  })
  const button = name => page.getByRole('button', {name, exact: true})
  const labFrame = page.frameLocator('iframe')
  const pixels = (pattern, timeout = 5000) =>
    labFrame.locator('#pixels[data-leds="' + pattern + '"]').waitFor({timeout})
  const initial = '1111111211111110'
  const alert = page.locator('.inquiry-cue')
  async function preview() {
    await button('专注提醒').click()
    await button('预演提醒').click()
    await alert.waitFor()
    assert.equal(await alert.locator('p').innerText(), await labFrame.locator('#head').innerText())
    await pixels('2'.repeat(16))
    assert.equal(await labFrame.locator('#circle i.mid').count(), 16)
  }

  await page.goto(origin + '/inquiry.html?mode=islands', {waitUntil: 'domcontentloaded'})
  await page.getByRole('heading', {name: '在线自学课堂'}).waitFor()
  await pixels(initial, 105000)
  await page.locator('.inquiry-title').filter({hasText: '固件仿真'}).waitFor()
  const guide = page.locator('#inquiry-guide')
  const step = page.locator('.inquiry-flow [aria-current="step"]')
  assert.match(await step.innerText(), /自主选课/)
  await button('自学提示').click()
  await guide.getByText(/黄灯标出这轮的中点/).waitFor()
  assert.equal(await guide.locator('.inquiry-info').innerText(), await labFrame.locator('#head').innerText())
  await page.keyboard.press('Escape')
  await guide.waitFor({state: 'hidden'})
  assert.equal(actions, 0)
  assert.equal(requests, 0)
  console.log('PASS independent start and hint without camera or answer')
  await preview()
  await labFrame.locator('#prev').click()
  await pixels(initial, 2000)
  await alert.waitFor({state: 'hidden', timeout: 2000})
  await labFrame.locator('#choices button.focus:nth-child(3)').waitFor()
  const started = Date.now()
  await preview()
  await pixels(initial)
  assert.ok(Date.now() - started >= 2300, 'the cue ended before its timer')
  await button('继续探究').click()
  assert.equal(requests, 0)
  assert.equal(actions, 0)
  console.log('PASS two previews, rotation and timed restore, zero camera requests or answers')

  await labFrame.locator('#push').click()
  await pixels('0000000011121110')
  await button('回看 · 1 步').click()
  await labFrame.locator('#review[open] .reviewMeta').filter({hasText: '1 次操作'}).waitFor()
  assert.equal(actions, 1)
  await labFrame.locator('#reviewClose').click()
  await button('专注提醒').click()
  await button('开启摄像头').click()
  await page.getByText(/摄像头权限未开启/).waitFor()
  assert.equal(requests, 1)
  await button('关闭设置').click()
  await labFrame.locator('#power').click()
  await page.locator('.hewan-classroom-status[data-state="offline"]').filter({hasText: '仍可点击网页选项练习'}).waitFor()
  await labFrame.locator('#power').click()
  await page.locator('.hewan-classroom-status[data-state="online"]').filter({hasText: '固件仿真'}).waitFor()
  await pixels('0000000011121110')
  assert.equal(actions, 1)
  console.log('PASS visible device status and original progress after reconnect')
  await labFrame.locator('#push').click()
  await button('回看 · 2 步').waitFor()
  assert.equal(await labFrame.locator('#mid').innerText(), '14')
  assert.equal(actions, 2)
  assert.match(await step.innerText(), /动手练习/)
  console.log('PASS original review, denied camera permission, continued firmware input')

  const before = '0000000000001210'
  await pixels(before)
  await page.evaluate(() => {
    // Only the parent sees accelerated time. Leave the board, MQTT and Godot
    // untouched. A moving grey canvas avoids the frozen-frame safeguard.
    Object.defineProperty(window, 'OffscreenCanvas', {value: undefined})
    const realNow = performance.now.bind(performance)
    const start = realNow()
    performance.now = () => start + 2 * (realNow() - start)
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')
    let shade = 60
    const draw = setInterval(() => {
      ctx.fillStyle = 'rgb(' + Array(3).fill(shade).join(',') + ')'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = '#141414'
      ctx.fillRect(0, 0, 60, 60)
      shade = shade >= 200 ? 60 : shade + 3
    }, 40)
    window.synthetic = {
      stream: canvas.captureStream(24),
      detection() {
        const now = performance.now()
        this.frontAt ??= now
        const side = now - this.frontAt >= 2600
        if (side) this.sideAt ??= now
        const xs = side ? [.4, .6, .58, .5, .2, .6] : [.4, .6, .5, .5, .3, .7]
        const keypoints = xs.map((x, i) => ({x, y: [.3, .3, .4, .5, .4, .4][i]}))
        return {detections: [{keypoints, categories: [{score: .99}], boundingBox: {width: 120}}]}
      },
      finish() { clearInterval(draw); delete performance.now }
    }
  })
  await button('专注提醒').click()
  await button('开启摄像头').click()
  await page.getByText('可以观察', {exact: true}).waitFor({timeout: 5000})
  await page.getByText('面部朝向偏侧', {exact: true}).waitFor({timeout: 4000})
  await alert.filter({hasText: '要不要回到当前任务'}).waitFor({timeout: 16000})
  assert.ok(await page.evaluate(() => performance.now() - window.synthetic.sideAt >= 20000))
  await pixels('2'.repeat(16))
  await button('记笔记 · 暂停 5 分钟').click()
  await pixels(before, 2000)
  await button('提醒已暂停').click()
  await page.getByText(/摄像头已关闭，5 分钟后自动恢复/).waitFor()
  assert.ok(await page.evaluate(() => {
    window.synthetic.finish()
    return window.synthetic.closed && !window.synthetic.stream.active
  }))
  assert.equal(requests, 2)
  assert.equal(actions, 2)
  console.log('PASS synthetic front and side sequence, automatic cue, notes pause and stream teardown')

  await button('结束提醒').click()
  await button('关闭设置').click()
  const pick = text => labFrame.locator('#choices button').filter({hasText: text}).click()
  await pick('只留左')
  await labFrame.locator('#mid').filter({hasText: '13'}).waitFor()
  await pick('找到目标')
  await pick('提交判定')
  await step.filter({hasText: '回看思路'}).waitFor()
  await button('自学提示').click()
  await guide.getByText(/练习已通过/).waitFor()
  await button('回看我的步骤').click()
  await labFrame.locator('#review[open] .reviewMeta').filter({hasText: '5 次操作'}).waitFor()
  assert.equal(actions, 5)
  assert.equal(requests, 2)
  console.log('PASS individual completion and voluntary review, exactly five answers')
}).finally(lab.close)
