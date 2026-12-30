// Test the actual non-simulation bridge with a loopback MQTT station and a Web Serial double.
import assert from 'node:assert/strict'
import mqtt from 'mqtt'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {serve} from '../start.mjs'
import {browserTest} from './browser.mjs'

const lab = await serve(0, {host:'127.0.0.1', port:0})
const {host, port, key} = lab.device
const station = mqtt.connect('mqtt://' + host + ':' + port, {
  username:'station', password:key, clientId:'hewan-station', clean:true, protocolVersion:4, reconnectPeriod:0,
})
const down = 'hewan/hw/down'
const send = payload => station.publishAsync('hewan/hw/up', payload)
const frames = []
station.on('message', (_, data) => frames.push(data.toString()))
async function waitForFrame(prefix) {
  for (let attempt = 0; attempt < 120; attempt++) {
    const line = frames.find(item => item.startsWith(prefix))
    if (line) return line
    await delay(50)
  }
  throw Error('没有收到设备帧 ' + prefix)
}
try {
  await once(station, 'connect', {signal:AbortSignal.timeout(5500)})
  await station.subscribeAsync(down, {qos:1})
  await browserTest(lab, async page => {
    page.setDefaultTimeout(10000)
    await page.route(lab.url + '/host', route => route.fulfill({contentType:'text/html',
      body:'<!doctype html><title>HW1</title><iframe src="/desk.html" allow="serial"></iframe>'}))
    await page.addInitScript(() => {
      if (window === parent) {
        window.events = []
        addEventListener('message', ({data, source}) => {
          if (source === document.querySelector('iframe')?.contentWindow) window.events.push(data)
        })
        return
      }
      const port = {
        async open({baudRate}) { window.rate = baudRate },
        readable:new ReadableStream({start(c) {
          window.input = value => c.enqueue(new TextEncoder().encode(value))
        }}),
        writable:new WritableStream({write(data) {
          const line = new TextDecoder().decode(data).trim()
          window.lines.push(line)
          if (line === 'HW1?') window.input('HW1 READY L T\nS 76\n')
          if (line === 'PING') window.input('PONG\n')
        }}),
        async close() { window.released = true },
      }
      window.lines = []
      Object.defineProperty(navigator, 'serial', {value:{requestPort:async () => port}})
    })
    await page.goto(lab.url + '/host')
    const child = page.frames().find(frame => frame.url() === lab.url + '/desk.html')
    const state = {type:'hewan:desk-frame', id:crypto.randomUUID(), rev:1, enabled:true, cursor:1, leds:'1200000000000000'}
    const render = patch => page.evaluate(data =>
      document.querySelector('iframe').contentWindow.postMessage(data, location.origin), {...state, ...patch})
    const events = () => page.evaluate(() => window.events.filter(e=>e.key).map(e=>e.key))
    const count = n => page.waitForFunction(n => window.events.filter(e=>e.key).length === n, n)
    await render({leds:'invalid'})
    assert.ok(await child.locator('#physical').isHidden())
    await render()
    await child.locator('#serial').click()
    await child.waitForFunction(() => window.lines.some(line => line.startsWith('D ')))
    assert.equal(await child.evaluate(() => window.rate), 115200)
    assert.equal(await child.evaluate(() => window.lines.at(-1)), 'D ' + state.leds + ' 2')
    await page.waitForFunction(() => window.events.some(e=>e.device==='USB' && e.level===76 && !e.echo))
    await child.evaluate(() => window.input('L\nP\nP\n'))
    await count(2)
    await render({rev:2, enabled:false})
    await render({rev:1})
    await child.evaluate(() => window.input('R\nP\n'))
    await render({rev:3})
    await child.evaluate(() => window.input('R\n'))
    await count(3)
    assert.deepEqual(await events(), ['L','P','R'])
    await child.locator('#serial').click()
    await child.waitForFunction(() => window.released)
    assert.equal(await child.evaluate(() => window.lines.at(-1)), 'BYE')
    console.log('PASS mocked USB handshake, one press per menu, stale and disabled input rejection, release')
    await child.locator('#radio').click()
    const heartbeat = setInterval(() => void send('H 0123abcd L T'), 180)
    try {
      const initial = await waitForFrame('D 0123abcd ')
      const [, , ticket, pattern, cursor] = initial.split(' ')
      assert.equal(pattern, state.leds)
      assert.equal(cursor, '2')
      await render({rev:3})
      const payload = 'E 0123abcd ' + ticket
      await send(payload + ' 1 S 12')
      await send(payload + ' 2 R')
      await send(payload + ' 2 R')
      await send(payload + ' 3 P')
      await count(5)
      await page.waitForFunction(() => window.events.some(e=>e.device==='MQTT' && e.level===12 && !e.echo))
      await render({rev:4, leds:'3'.repeat(16)})
      await page.waitForFunction(() => window.events.some(e=>e.rev===4))
      await send(payload + ' 4 L')
      await delay(250)
      assert.deepEqual(await events(), ['L','P','R','R','P'])
      assert.ok(frames.some(line => line.endsWith(' ' + '3'.repeat(16) + ' 2')))
      await child.locator('#radio').click()
      await waitForFrame('X 0123abcd ')
      console.log('PASS non-simulated broker path with loopback station, display update and stale MQTT ticket rejected')
    } finally { clearInterval(heartbeat) }
  })
} finally {
  await station.endAsync(true)
  await lab.close()
}
