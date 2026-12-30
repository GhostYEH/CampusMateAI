// Real local Wasm models, synthetic camera. Optional BIWI root adds a complete
// calibrated turn -> cue -> notes replay. HEWAN_SIT_DIR enables a separate
// phone vs. writing fixture using selected training stills, not natural video.
// Never opens a physical device.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer, preview} from '../../webreact/node_modules/vite/dist/node/index.js'
import {browserTest} from './browser.mjs'

const root = fileURLToPath(new URL('../../webreact', import.meta.url))
const dist = process.env.HEWAN_WEB_DIST
const biwi = process.argv[2]
const sit = process.env.HEWAN_SIT_DIR
if (sit && biwi) throw Error('Run each camera scenario separately so cooldown cannot mask the second cue')
const server = dist
  ? await preview({root, logLevel: 'error', envFile: false, build: {outDir: resolve(dist)}, preview: {port: 0, host: '127.0.0.1'}})
  : await createServer({root, logLevel: 'error', envFile: false, server: {port: 0, host: '127.0.0.1', hmr: false}})
if (!dist) await server.listen()
const origin = 'http://127.0.0.1:' + server.httpServer.address().port

await browserTest(server, async page => {
  const requests = [], blocked = []
  await page.context().route('**/*', route => {
    const req = route.request(), url = new URL(req.url())
    if (['data:', 'blob:'].includes(url.protocol)) return route.continue()
    if (url.origin !== origin || req.method() !== 'GET') {
      blocked.push(url.pathname)
      return route.abort()
    }
    requests.push(url.pathname)
    return route.continue()
  })
  await page.addInitScript(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 640
    canvas.height = 480
    const context = canvas.getContext('2d')
    const streams = []
    let image, n = 0
    window.camera = {
      streams,
      async show(data) {
        const frame = new Image()
        frame.src = 'data:image/jpeg;base64,' + data
        await frame.decode()
        image = frame
      },
    }
    const draw = () => {
      context.fillStyle = '#b2ac99'
      context.fillRect(0, 0, 640, 480)
      if (image) context.drawImage(image, 0, 0, 640, 480)
      context.fillStyle = 'rgb(' + (40 + n++ % 150) + ',30,50)'
      context.fillRect(0, 0, 50, 50)
    }
    Object.defineProperty(navigator, 'mediaDevices', {value: {
      async getUserMedia({audio, video}) {
        if (audio !== false) throw new Error('audio requested')
        draw()
        const stream = canvas.captureStream(15)
        const track = stream.getVideoTracks()[0]
        track.getSettings = () => ({deviceId: video.deviceId?.exact || 'webcam'})
        const timer = setInterval(draw, 60)
        const stop = track.stop.bind(track)
        track.stop = () => { clearInterval(timer); stop() }
        streams.push(stream)
        return stream
      },
      async enumerateDevices() {
        return ['webcam', 'usb'].map(deviceId => ({kind: 'videoinput', deviceId, label: deviceId}))
      },
    }})
  })
  const panel = page.getByRole('region', {name: '专注提醒设置'})
  const press = name => page.getByRole('button', {name, exact: true}).click({timeout: 10000})
  const see = text => panel.getByText(text, {exact: true}).waitFor({timeout: 16000})
  const shot = async name => {
    const rect = await panel.boundingBox()
    assert.ok(rect.x >= 0 && rect.x + rect.width <= page.viewportSize().width + 1, name + ' overflows')
    if (process.env.HEWAN_SCREEN_DIR) await page.screenshot({path: join(process.env.HEWAN_SCREEN_DIR, name + '.png')})
  }
  const frames = () => page.evaluate(() => window.camera.streams.map(stream => stream.active))
  const models = () => requests.filter(path => /\.(tflite|task|wasm)$/.test(path))
  const show = async name => {
    const jpeg = await readFile(join(biwi, '01', 'frame_' + name + '_rgb.jpg'))
    await page.evaluate(data => window.camera.show(data), jpeg.toString('base64'))
  }
  try {
    await page.goto(origin + '/inquiry.html?mode=web')
    await press('杠杆平衡')
    await press('专注提醒')
    await shot('focus-start')
    assert.deepEqual(await frames(), [])
    assert.deepEqual(models(), [])
    await press('开启摄像头')
    await see('暂未看到人')
    for (const name of ['face_landmarker', 'pose_landmarker_lite', 'efficientdet_lite2_int8']) {
      assert(models().some(path => path.includes(name)), name + ' must run locally')
    }
    await panel.getByRole('combobox').selectOption('usb')
    await see('暂未看到人')
    assert.deepEqual(await frames(), [false, true])
    assert.equal(await panel.getByRole('combobox').inputValue(), 'usb')
    await shot('focus-empty')
    await page.setViewportSize({width: 375, height: 740})
    await shot('focus-mobile')
    await page.setViewportSize({width: 1366, height: 830})
    await press('暂停')
    await press('恢复提醒')
    await see('暂未看到人')
    assert.deepEqual(await frames(), [false, false, true])
    console.log('PASS local models, empty view, camera switch, pause, resume and narrow screen')
    if (biwi) {
      await show('00003')
      await see('已校准')
      await see('睁眼')
      await shot('focus-calibrated')
      await press('重新校准')
      await see('正对镜头，睁眼保持 2 秒')
      await see('已校准')
      await show('00207')
      await see('面部朝向偏侧')
      const at = Date.now()
      await shot('focus-away')
      await page.getByText('要不要回到当前任务？').waitFor({timeout: 26000})
      assert(Date.now() - at >= 19000, 'early reminder')
      await press('记笔记 · 暂停 5 分钟')
      await press('提醒已暂停')
      await see('摄像头已关闭，5 分钟后自动恢复。')
      await press('结束提醒')
      console.log('PASS real face calibration, sustained turn, timed cue and notes on a reading task')
    } else if (sit) {
      const home = async number => {
        const jpeg = await readFile(join(sit, 'datasets', 'images', 'train', '180jy_' + number + '.jpg'))
        await page.evaluate(data => window.camera.show(data), jpeg.toString('base64'))
      }
      await home(1198)
      await see('已校准')
      await see('睁眼')
      await home(1379)
      await see('低头中，暂不提醒')
      const cue = page.getByRole('complementary', {name: '课堂提醒'})
      await page.waitForTimeout(13000)
      assert.equal(await cue.count(), 0, 'writing must not trigger a phone cue')
      const at = Date.now()
      await home(2796)
      await see('低头且手边有手机')
      await cue.getByText('手边有手机，要先放下它继续学习吗？').waitFor({timeout: 22000})
      assert(Date.now() - at >= 12000, 'early phone reminder')
      await press('误报 · 暂停 10 分钟')
      await press('提醒已暂停')
      await see('摄像头已关闭，10 分钟后自动恢复。')
      await press('结束提醒')
      console.log('PASS staged SiTBehavior stills: no writing cue, timed phone reminder and dismissal')
    } else await press('关闭摄像头')
    assert.deepEqual(await frames(), [false, false, false])
    assert.deepEqual(blocked, [])
    console.log('PASS all tracks released, zero external requests or writes')
  } catch (error) {
    console.log('Panel:', await panel.textContent({timeout: 1000}).catch(() => 'closed'))
    throw error
  }
})
