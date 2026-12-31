// Real local Wasm models, synthetic camera. Optional BIWI root adds a complete
// calibrated turn -> cue -> notes replay. HEWAN_SIT_DIR enables a separate
// fixture using selected training stills, not natural video. Set HEWAN_SIT_CUE
// to phone (default), closed or missing. Each run starts without a cooldown.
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
const scenario = process.env.HEWAN_SIT_CUE || 'phone'
if (!['phone', 'closed', 'missing'].includes(scenario)) throw Error('Unknown SiTBehavior test cue')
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
    const captures = []
    const capture = window.createImageBitmap.bind(window)
    window.createImageBitmap = (source, ...args) => {
      if (source instanceof HTMLVideoElement && streams.includes(source.srcObject)) captures.push(performance.now())
      return capture(source, ...args)
    }
    let image, n = 0
    window.camera = {
      streams, captures,
      clear() { image = null },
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
  const cadence = async label => {
    const times = await page.evaluate(() => window.camera.captures.splice(0))
    if (times.length < 2) return
    const intervals = times.slice(1).map((end, i) => end - times[i]).sort((a, b) => a - b)
    const fps = (times.length - 1) * 1000 / (times.at(-1) - times[0])
    console.log(label, 'capture Hz', fps.toFixed(2), 'p50/p95 interval ms',
      ...[0.5, 0.95].map(q => intervals[Math.floor(q * intervals.length)].toFixed(0)))
  }
  const models = () => requests.filter(path => /\.(tflite|task|wasm)$/.test(path))
  const show = async name => {
    const jpeg = await readFile(join(biwi, '01', 'frame_' + name + '_rgb.jpg'))
    await page.evaluate(data => window.camera.show(data), jpeg.toString('base64'))
  }
  const home = async (number, prefix = '180jy') => {
    const jpeg = await readFile(join(sit, 'datasets', 'images', 'train', prefix + '_' + number + '.jpg'))
    await page.evaluate(data => window.camera.show(data), jpeg.toString('base64'))
  }
  const cue = page.getByRole('complementary', {name: '课堂提醒'})
  try {
    await page.goto(origin + '/inquiry.html?mode=web')
    await press('杠杆平衡')
    await press('专注提醒')
    await shot('focus-start')
    const phoneOption = panel.getByRole('checkbox', {name: '手机提醒'})
    assert.equal(await phoneOption.isChecked(), true)
    await phoneOption.uncheck()
    assert.equal(await panel.getByText('低头且手边有手机', {exact: true}).count(), 0)
    await phoneOption.check()
    assert.deepEqual(await frames(), [])
    assert.deepEqual(models(), [])
    await press('开启摄像头')
    await see('暂未看到人')
    await see('请坐到镜头前，让整张脸入镜')
    const preview = panel.getByLabel('本机镜像预览')
    const togglePreview = () => panel.getByText('本机取景预览', {exact: true}).click()
    assert.equal(await preview.count(), 0)
    await togglePreview()
    await page.waitForFunction(() => {
      const video = document.querySelector('.inquiry-viewfinder')
      return video?.readyState >= 2 && !video.paused
    }, null, {timeout: 5000})
    assert(await preview.evaluate(video => video.muted && video.disablePictureInPicture &&
      video.disableRemotePlayback && video.srcObject === window.camera.streams.at(-1)))
    const oldPreview = await preview.elementHandle()
    assert.deepEqual(await frames(), [true])
    await press('关闭设置')
    await page.waitForFunction(video => video.srcObject === null, oldPreview, {timeout: 5000})
    await oldPreview.dispose()
    await press('等待校准')
    await see('暂未看到人')
    assert.equal(await preview.count(), 0)
    for (const name of ['face_landmarker', 'pose_landmarker_lite', 'efficientdet_lite2_int8']) {
      assert(models().some(path => path.includes(name)), name + ' must run locally')
    }
    await togglePreview()
    await preview.waitFor()
    await panel.getByRole('combobox').selectOption('usb')
    await see('暂未看到人')
    assert.equal(await preview.count(), 0)
    assert.deepEqual(await frames(), [false, true])
    assert.equal(await panel.getByRole('combobox').inputValue(), 'usb')
    await shot('focus-empty')
    await page.setViewportSize({width: 375, height: 740})
    await shot('focus-mobile')
    await togglePreview()
    await preview.waitFor()
    await shot('focus-preview')
    await togglePreview()
    await preview.waitFor({state: 'detached'})
    assert.deepEqual(await frames(), [false, true])
    await page.setViewportSize({width: 1366, height: 830})
    await press('暂停')
    await press('恢复提醒')
    await see('暂未看到人')
    assert.deepEqual(await frames(), [false, false, true])
    console.log('PASS local models, empty view, camera switch, pause, resume and narrow screen')
    if (sit) {
      await home(1198)
      await see('已校准')
      await see('睁眼')
    }
    if (biwi) {
      await show('00003')
      await see('已校准')
      await see('睁眼')
      assert.equal(await page.getByRole('button', {name: '提醒已开启', exact: true}).count(), 1)
      await shot('focus-calibrated')
      await press('重新校准')
      assert.equal(await page.getByRole('button', {name: '等待校准', exact: true}).count(), 1)
      await see('正对镜头，睁眼保持 2 秒')
      await see('已校准')
      await panel.getByText('机位自检', {exact: true}).click()
      await press('侧脸')
      await see('机位自检中，暂不提醒')
      await panel.getByText(/未连续识别「侧脸」/).waitFor({timeout: 13000})
      await panel.getByText('机位自检', {exact: true}).click()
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
    } else if (sit && scenario === 'closed') {
      // The first image produces intermittent face detections after video
      // conversion. It must remain quiet even if the motion is unavailable.
      await home(1943, '233xy3')
      await page.waitForTimeout(2500)
      assert.equal(await cue.count(), 0)
      await home(190, 'zhaiyanjingbc')
      await see('张口')
      await home(756)
      await see('举手中，暂不提醒')
      await home(501, '180shuijiao')
      await see('双眼闭合')
      await home(1198)
      await see('睁眼')
      assert.equal(await cue.count(), 0, 'brief closure, raising a hand and jaw motion must not prompt')
      const at = Date.now()
      await home(501, '180shuijiao')
      await cue.getByText('眼睛闭了一会儿，需要休息一下吗？').waitFor({timeout: 12000})
      assert(Date.now() - at >= 5000, 'early eye closure reminder')
      await press('继续学习')
      await press('提醒已开启')
      await press('关闭摄像头')
      console.log('PASS motion display, hand raise, brief closure and sustained eye closure')
    } else if (sit && scenario === 'missing') {
      const at = Date.now()
      await page.evaluate(() => window.camera.clear())
      await see('暂未看到人')
      await cue.getByText('暂时没看到你，回来时从这里继续').waitFor({timeout: 27000})
      assert(Date.now() - at >= 20000, 'early absence reminder')
      await page.evaluate(() => window.dispatchEvent(new Event('pagehide')))
      await press('专注提醒')
      await see('页面已离开，摄像头已关闭。')
      console.log('PASS timed absence and release on page exit')
    } else if (sit) {
      await home(1379)
      await see('低头中，暂不提醒')
      await page.evaluate(() => { window.camera.captures.length = 0 })
      await page.waitForTimeout(13000)
      assert.equal(await cue.count(), 0, 'writing must not trigger a phone cue')
      await cadence('Writing')
      await phoneOption.uncheck()
      await home(2796)
      await see('低头中，暂不提醒')
      await page.waitForTimeout(13000)
      assert.equal(await cue.count(), 0, 'a disabled phone cue must stay silent')
      await see('已校准')
      assert.deepEqual(await frames(), [false, false, true])
      await cadence('Phone disabled')
      await phoneOption.check()
      await see('低头，手边疑似有手机')
      await panel.getByText('机位自检', {exact: true}).click()
      await press('看手机')
      const at = Date.now()
      await see('机位自检中，暂不提醒')
      await see('已连续识别「看手机」2 秒，自检结束。')
      await shot('focus-check')
      await cue.getByText('如果暂时用不到手机，先放下它继续学习吧。').waitFor({timeout: 22000})
      assert(Date.now() - at >= 13750, 'camera check must not prime a phone reminder')
      await cadence('Phone enabled')
      await press('误报 · 暂停 10 分钟')
      await press('提醒已暂停')
      await see('摄像头已关闭，10 分钟后自动恢复。')
      await press('结束提醒')
      console.log('PASS staged SiTBehavior stills: writing, phone opt-out, fresh timing and dismissal')
    } else await press('关闭摄像头')
    assert.deepEqual(await frames(), [false, false, false])
    assert.deepEqual(blocked, [])
    console.log('PASS all tracks released, zero external requests or writes')
  } catch (error) {
    console.log('Panel:', await panel.textContent({timeout: 1000}).catch(() => 'closed'))
    throw error
  }
})
