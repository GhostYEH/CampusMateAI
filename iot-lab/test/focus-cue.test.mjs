import test from 'node:test'
import assert from 'node:assert/strict'
import {existsSync} from 'node:fs'
import {connectFocusCue} from '../public/focus-cue.mjs'

const origin = 'http://127.0.0.1:5174'
const yellow = 'mid'.repeat(16)

function setup(origins = [origin, 'http://localhost:5174'], load) {
  const screen = {head: '选择中点', stamp: 7, leds: Array(16).fill('lit')}
  const session = {rev: 3, canAct: true, activity: {title: '二分查找'}, screen,
    record: {total: 2, actions: ['private']}}
  const messages = [], renders = [], intervals = [], pixels = screen.leds.map(className => ({className}))
  const devices = {cursor: 2, usb: {render: (view, cursor) => renders.push([view, cursor])}}
  const elements = {
    diagnostic: {}, measurement: {}, review: {}, fault: {hidden: true}, signal: {},
    circle: {querySelectorAll: () => pixels},
    showReview: {click() { elements.review.open = true }}
  }
  const win = {
    parent: {postMessage(data, target) { messages.push({data, target}) }},
    document: {getElementById: id => elements[id]},
    addEventListener(key, callback) { this[key] = callback },
    MutationObserver: class {
      constructor(callback) { win.change = callback }
      observe() {}
    },
    setInterval(callback, ms) { assert.equal(ms, 1000); intervals.push(callback) },
    setTimeout(callback, ms) { assert.equal(ms, 2500); this.expire = callback; return 1 },
    clearTimeout() { this.expire = null }
  }
  const cue = connectFocusCue(session, () => devices, win, origins, load && (value => load(session, value)))
  const send = (type, rev = session.rev, from = origin, source = win.parent, activity = 0) =>
    win.message({data: {type: 'hewan:' + type, rev, activity}, origin: from, source})
  return {cue, send, win, session, devices, elements, intervals, messages, renders,
    last: () => messages.at(-1).data, ring: () => pixels.map(p => p.className).join('')}
}

test('custom web port replaces the default trust list and an empty list disables the bridge', () => {
  const custom = 'http://127.0.0.1:53174'
  const f = setup([custom])
  f.send('connect')
  f.send('connect', 3, custom, {})
  assert.equal(f.messages.length, 0)
  f.send('connect', 3, custom)
  assert.equal(f.messages[0].target, custom)
  const blocked = setup([])
  blocked.send('connect')
  assert.equal(blocked.messages.length, 0)
})

test('only the embedded classroom accepts a handshake from its own allowed parent', () => {
  const standalone = {}
  standalone.parent = standalone
  connectFocusCue(null, null, standalone).input()
  const f = setup()
  f.send('connect', 3, 'http://127.0.0.1:5175')
  f.send('connect', 3, origin, {})
  f.send('cue')
  assert.equal(f.messages.length + f.renders.length + f.intervals.length, 0)
  f.send('connect')
  f.send('connect')
  assert.equal(f.intervals.length, 1)
  assert.equal(f.messages[0].target, origin)
  assert.deepEqual(f.last(), {type: 'hewan:state', rev: 3, activity: 0, actions: 2,
    title: '二分查找', task: '选择中点', ready: true, device: 'USB 交互台',
    passed: false, reviewable: true})
  f.cue.sync()
  assert.equal(f.messages.length, 2)
  f.intervals[0]()
  assert.equal(f.messages.length, 3)
  f.send('cue', 2)
  f.send('cue', 3, origin, {})
  f.send('cue', 3, 'http://localhost:5174')
  assert.equal(f.renders.length, 0)
})

test('only the assigned activity carries its confirmed result, including after a retry', () => {
  let loads = 0
  const f = setup([origin], (session, value) => {
    loads++
    if (!value) throw Error('unsupported')
    session.activity = {title:value.title}
    return session.activity
  })
  const request = {type:'hewan:load-activity', bindingId:'request-1', activity:{title:'动手验证'}}
  const send = (data, source=f.win.parent, from=origin) => f.win.message({data,source,origin:from})
  send(request)
  f.send('connect')
  send(request, {})
  send(request, f.win.parent, 'https://other.example')
  assert.equal(loads, 0)
  send(request)
  send(request)
  assert.equal(loads, 1)
  assert.equal(f.last().bindingId, 'request-1')
  const assigned = f.session.activity
  f.session.screen.ok = true
  Object.assign(f.session.record, {outcome:true, version:2, summary:()=>({passed:true, actions:2})})
  f.cue.sync()
  assert.equal(f.last().summary, undefined)
  f.session.record.version = 3
  f.cue.sync()
  assert.deepEqual(f.last().summary, {passed:true, actions:2})
  f.session.activity = {...assigned}
  f.cue.sync()
  assert.equal(f.last().bindingId, undefined)
  assert.equal(f.last().summary, undefined)
  f.session.activity = assigned
  send({...request, bindingId:'request-2', activity:null})
  assert.equal(f.messages.at(-2).data.type, 'hewan:activity-error')
  assert.equal(f.last().bindingId, undefined)
})

test('a timed cue preserves the answer state and restores the latest display and cursor', () => {
  const f = setup()
  f.send('connect')
  const original = structuredClone(f.session)
  f.send('cue')
  f.send('cue')
  assert.equal(f.ring(), yellow)
  assert.equal(f.renders.length, 1)
  assert.equal(f.renders[0][0].stamp, 7)
  assert.deepEqual(f.session, original)
  f.intervals[0]()
  f.send('clear', 2)
  assert.equal(f.ring(), yellow)
  f.session.screen = {stamp: 8, leds: Array(16).fill('off')}
  f.devices.cursor = 1
  f.win.expire()
  assert.deepEqual(f.renders.at(-1), [f.session.screen, 1])
  assert.equal(f.ring(), 'off'.repeat(16))
  f.send('cue')
  f.send('clear')
  assert.equal(f.win.expire, null)
  f.send('cue')
  f.cue.input()
  f.cue.input()
  assert.equal(f.ring(), 'off'.repeat(16))
  assert.equal(f.last().activity, 2)
  assert.equal(f.last().actions, 2)
  f.send('cue') // An old request arriving after a turn must not cover the current LEDs.
  assert.notEqual(f.ring(), yellow)
  f.send('cue', 3, origin, f.win.parent, 2)
  assert.equal(f.ring(), yellow)
})

test('offline, busy, complete and modal states suppress cues, review uses the original button', () => {
  const f = setup()
  f.send('connect')
  f.session.canAct = false
  f.cue.sync()
  f.send('cue')
  assert.equal(f.last().ready, false)
  f.session.canAct = true
  f.session.screen.ok = true
  f.cue.sync()
  f.send('cue')
  assert.equal(f.last().passed, true)
  assert.equal(f.last().ready, false)
  f.session.screen.ok = false
  f.devices.usb = null
  f.devices.board = {ready: false}
  f.cue.sync()
  f.send('cue')
  assert.equal(f.last().ready, false)
  f.devices.board.ready = true
  for (const name of ['diagnostic', 'measurement', 'review']) {
    f.elements[name].open = true
    f.win.change()
    f.send('cue')
    assert.equal(f.last().ready || f.last().reviewable, false)
    f.elements[name].open = false
  }
  assert.notEqual(f.ring(), yellow)
  f.elements.showReview.disabled = true
  f.send('review')
  f.elements.showReview.disabled = false
  f.send('review', 1)
  assert.equal(f.elements.review.open, false)
  f.send('cue')
  f.send('review')
  assert.equal(f.elements.review.open, true)
  assert.notEqual(f.ring(), yellow)
})

test('measurement or diagnostics reclaim the ring without an overdue restore', () => {
  const f = setup()
  f.send('connect')
  f.send('cue')
  f.elements.measurement.open = true
  f.win.change()
  assert.equal(f.win.expire, null)
  assert.equal(f.renders.length, 1)
  assert.equal(f.last().ready, false)
})

test('the optional wireless bridge changes only the lights and accepts an in-flight press',
  {skip: !existsSync(new URL('../public/radio.mjs', import.meta.url))}, async () => {
    const {DeviceState} = await import('../public/radio.mjs')
    const f = setup(), lines = []
    const radio = new DeviceState({send: line => lines.push(line), status() {}, press: f.cue.input})
    f.devices.usb = null
    f.devices.radio = {connected: true, render: (view, cursor) => radio.render(view, cursor)}
    radio.receive('H 1234abcd N T')
    radio.render(f.session.screen, 2)
    const ticket = radio.ticket
    f.send('connect', 3, 'http://localhost:5174')
    f.send('cue', 3, 'http://localhost:5174')
    assert.equal(lines.at(-1), 'D 1234abcd ' + ticket + ' ' + '2'.repeat(16) + ' 3')
    assert.ok(radio.receive('E 1234abcd ' + ticket + ' 1 P'))
    assert.equal(lines.at(-1), lines[0])
    assert.equal(radio.ticket, ticket)
    assert.equal(f.last().activity, 1)
  })
