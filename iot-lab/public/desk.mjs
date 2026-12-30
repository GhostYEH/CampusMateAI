// One HW1 endpoint at a time. The host owns all lesson, timer and account state.
// The console receives only a display frame and (in simulation) pin requests.
import {mountBoard} from './board.mjs'
import {connectWiFi} from './radio.mjs'
import {connectUSB} from './serial.mjs'

const el = id => document.getElementById(id)
const palette = ['off', 'lit', 'mid', 'pass', 'miss']
const notice = text => { el('notice').textContent = text || '' }
const info = await fetch('/api/lab').then(r => r.json())
const origins = new Set([location.origin, ...info.parentOrigins])
let host, view, board, radio, usb, level = null, hasLight = false
let lastPress, lastFrame = 0, sequence = 0, closing = false

function source() {
  if (usb) return 'USB'
  if (radio?.connected && (!board || board.ready)) return board ? 'firmware' : 'MQTT'
  return 'offline'
}

function publish(key) {
  if (!host || closing) return
  const device = source()
  const ready = device !== 'offline'
  const echo = device === 'firmware' ? board.pixels : ''
  parent.postMessage({
    type: 'hewan:desk-event', id: host.id, rev: view.stamp, seq: ++sequence, device, key,
    echo, level: ready && hasLight ? level : null, height: document.body.offsetHeight,
  }, host.origin)
}

function input(key) {
  if (!view?.enabled || document.hidden || performance.now() - lastFrame > 3500 ||
      lastPress === view.stamp || source() === 'offline') return
  // A press consumes the current menu. Only a fresh frame can arm the next one.
  if (key === 'P') lastPress = view.stamp
  publish(key)
}

const handlers = {
  spin: delta => input(delta > 0 ? 'R' : 'L'),
  press: () => input('P'),
  light: value => { level = value; publish() },
  sensor: available => { hasLight = available; level = null; publish() },
}

function paint() {
  if (view) (usb || radio)?.render(view, view.cursor)
}
function updateControls() {
  el('serial').disabled = !!radio || !navigator.serial
  el('radio').disabled = !!usb
  el('serial').textContent = usb ? '断开 USB' : '连接 USB'
  el('radio').textContent = radio ? '断开 Wi-Fi' : '连接 Wi-Fi'
  el('link').textContent = usb || radio?.connected ? (hasLight ? '已握手 · 带光感' : '已握手 · 无光感')
    : radio ? '等待无线节点' : !navigator.serial ? 'USB 请使用桌面版 Chrome 或 Edge' : '选择一个连接方式'
  publish()
}
function disconnect(message) {
  const link = usb || radio
  usb = radio = null
  hasLight = false
  level = null
  link?.close()
  notice(message)
  updateControls()
}
function wireless() {
  notice()
  radio = connectWiFi({
    ...handlers, closed: disconnect,
    status(linked, sensor, reason) {
      level = null
      hasLight = linked && sensor
      notice(linked ? '' : reason && '节点暂时离线，等待重连。')
      updateControls()
    },
  })
  paint()
  updateControls()
}
function mount() {
  notice()
  if (info.simulation) {
    board = mountBoard({notice, attach: wireless, detach: disconnect, ticket: () => radio?.ticket})
    new MutationObserver(() => publish()).observe(el('pixels'), {attributes: true, attributeFilter: ['data-leds']})
    return
  }
  el('physical').hidden = false
  el('radio').hidden = !info.wireless
  el('radio').onclick = () => radio ? disconnect() : wireless()
  el('serial').onclick = async () => {
    if (usb) return usb.close()
    el('radio').disabled = el('serial').disabled = true
    notice('等待 HW1 握手…')
    try {
      const link = await connectUSB({...handlers, closed: disconnect})
      if (closing) return link.close()
      usb = link
      hasLight = link.hasLight
      paint()
      notice()
    } catch (error) {
      notice(error.name === 'NotFoundError' ? '已取消连接。' : '串口连接失败，请检查权限、端口占用及板上固件。')
    }
    updateControls()
  }
  updateControls()
}

addEventListener('message', ({data, origin, source: sender}) => {
  if (closing || parent === window || sender !== parent || !origins.has(origin)) return
  if (host && (host.origin !== origin || host.id !== data?.id)) return
  if (data?.type === 'hewan:desk-pin') {
    if (host && view.enabled && data.rev === view.stamp && source() === 'firmware' &&
        ['L','R','P'].includes(data.key) && lastPress !== view.stamp) board.input(data.key)
    return
  }
  if (data?.type !== 'hewan:desk-frame' || typeof data.id !== 'string' || !/^[a-f0-9-]{36}$/.test(data.id) ||
      !Number.isSafeInteger(data.rev) || data.rev < (view?.stamp || 1) ||
      typeof data.leds !== 'string' || !/^[0-4]{16}$/.test(data.leds) ||
      !Number.isInteger(data.cursor) || data.cursor < 0 || data.cursor > 15 ||
      typeof data.enabled !== 'boolean') return
  lastFrame = performance.now()
  if (view?.stamp !== data.rev || view.pattern !== data.leds || view.cursor !== data.cursor || view.enabled !== data.enabled) {
    view = {stamp:data.rev, leds:Array.from(data.leds, n => palette[n]), pattern:data.leds, cursor:data.cursor, enabled:data.enabled}
    paint()
  }
  if (!host) {
    host = {origin, id: data.id}
    mount()
  }
  publish()
})
addEventListener('pagehide', () => { closing = true; disconnect() })
