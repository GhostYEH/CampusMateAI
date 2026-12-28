import {liveView} from './live-view.mjs'

const hosts = new Set(['http://127.0.0.1:5174', 'http://localhost:5174'])
const amber = Array(16).fill('mid')
const brief = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)

// The parent may request a temporary display or open the existing review.
// It never supplies a frame, an input event, a ticket or an answer.
export function connectFocusCue(session, devices, win = window) {
  if (win === win.parent) return {sync() {}, input() {}, clear() {}}
  const el = id => win.document.getElementById(id)
  const occupied = () => el('diagnostic').open || el('measurement').open
  let origin, last, lessonLast, timeout, litFrame, activity = 0, liveRequested = false

  function state() {
    const {usb, radio, board} = devices()
    const offline = (board && !board.ready) || (radio && !radio.connected)
    const device = usb ? 'USB 交互台' : offline ? '节点离线' :
      board ? '固件仿真' : radio ? '无线交互台' : '虚拟设备'
    const passed = session.screen?.ok === true
    const modal = occupied() || el('review').open
    return {
      type: 'hewan:state', rev: session.rev,
      ready: !!session.canAct && !passed && !offline && !modal && el('fault').hidden,
      activity, title: brief(session.activity?.title), task: brief(session.screen?.head),
      device, actions: session.record.total, passed,
      reviewable: !modal && !el('showReview').disabled
    }
  }

  function paint(frame) {
    el('circle').querySelectorAll('i').forEach((pixel, i) => { pixel.className = frame.leds[i] })
    if (occupied()) return // Diagnostics and timing own their own display.
    const {usb, radio, cursor} = devices()
    usb?.render(frame, cursor)
    radio?.render(frame, cursor)
  }

  function clear() {
    if (!litFrame) return
    win.clearTimeout(timeout)
    litFrame = null
    if (session.screen) paint(session.screen)
  }

  function sync(force = false) {
    if (!origin) return
    const next = state()
    if (!next.ready || litFrame !== session.screen) clear()
    const key = JSON.stringify(next)
    if (force || key !== last) win.parent.postMessage(next, origin)
    last = key
    if (liveRequested) {
      const lesson = liveView(session)
      const lessonKey = JSON.stringify(lesson)
      if (force || lessonKey !== lessonLast) {
        win.parent.postMessage({ type: 'hewan:lesson', lesson: lesson ?? null }, origin)
        lessonLast = lessonKey
      }
    }
  }

  function receive({source, origin: from, data}) {
    if (source !== win.parent || !hosts.has(from) || !data) return
    if (data.type === 'hewan:connect') {
      // The reminder toolbar also sends a plain connect on load and recovery.
      if (origin !== from || typeof data.live === 'boolean') liveRequested = data.live === true
      if (!origin) win.setInterval(() => sync(true), 1000)
      origin = from
      sync(true)
      return
    }
    if (from !== origin || data.rev !== session.rev) return
    if (data.type === 'hewan:clear') clear()
    if (data.type === 'hewan:review' && state().reviewable) {
      clear()
      el('showReview').click()
    }
    if (data.type === 'hewan:cue' && data.activity === activity && !litFrame && state().ready) {
      litFrame = session.screen
      paint({...litFrame, leds: amber})
      timeout = win.setTimeout(clear, 2500)
    }
  }

  win.addEventListener('message', receive)
  win.addEventListener('pagehide', clear)
  const observer = new win.MutationObserver(() => sync())
  for (const id of ['diagnostic', 'measurement', 'review', 'fault']) {
    observer.observe(el(id), {attributeFilter: ['open', 'hidden']})
  }
  observer.observe(el('signal'), {childList: true})
  return {sync, clear, input() { activity++; clear(); sync() }}
}
