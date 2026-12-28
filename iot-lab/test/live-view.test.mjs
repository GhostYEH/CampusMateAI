import test from 'node:test'
import assert from 'node:assert/strict'
import {liveView} from '../public/live-view.mjs'
import {connectFocusCue} from '../public/focus-cue.mjs'

test('only the current public question leaves the host lab', () => {
  const activity = {title: '算法', interaction: {params: {prompt: '在升序列表上查找',
    answer: 1, turns: [{text: '中点编号 12'}]}}, hardware: {leds: [1, 2]}}
  const screen = {rev: 8, head: '中点编号 8', stamp: 3, detail: '在升序列表上查找',
    buttons: [{act: 'pick', label: '左半边', why: 'private'}, {act: 'pick', label: '右半边'}]}
  const session = {screen, activity, rev: 8, record: {total: 0, actions: ['private']}}
  const view = liveView(session)
  assert.equal(view.title, activity.title)
  assert.equal(view.task, screen.head)
  assert.equal(view.detail, '')
  assert.deepEqual(view.choices, screen.buttons.map(button => button.label))
  assert.doesNotMatch(JSON.stringify(view), /private|answer|why|turns|hardware|中点编号 12|leds|stamp/)
  assert.equal(liveView({...session, rev: 9}), null)
  assert.equal(liveView({...session, screen: null}), null)
})

test('discussion choices cannot operate the device, submit or reveal hidden alternatives', () => {
  const activity = {title: '逻辑', interaction: {params: {exploration: {context: '两个条件'}}}}
  const session = {activity, rev: 4, record: {total: 1},
    screen: {rev: 4, stage: 'explore', head: '判断', buttons: [
      {act: 'predict', label: '真'}, {act: 'predict', label: '假'},
      {act: 'inspect', label: '切换'}, {act: 'submit', label: '提交判定'},
      {act: 'retry', label: '重置本题'}
    ]}}
  assert.deepEqual(liveView(session).choices, ['真', '假'])
  assert.equal(liveView(session).context, session.activity.interaction.params.exploration.context)
  session.screen.busy = true
  assert.deepEqual(liveView(session).choices, [])
  session.screen.busy = false
  session.screen.ok = true
  assert.deepEqual(liveView(session).choices, [])
})

test('lesson sharing requires the trusted parent to opt in and survives ordinary toolbar reconnects', () => {
  const sent = []
  const origin = 'http://127.0.0.1:5174'
  const win = {
    parent: {postMessage(data, to) { sent.push({data, to}) }},
    document: {getElementById: () => ({hidden: true})},
    addEventListener(name, fn) { this[name] = fn },
    MutationObserver: class { observe() {} },
    setInterval() {}
  }
  const session = {
    rev: 3, record: {total: 0}, activity: {title: '练习', interaction: {params: {}}},
    screen: {rev: 3, head: '当前题目', buttons: []}
  }
  const cue = connectFocusCue(session, () => ({}), win, [origin])
  const connect = (live, from = origin, source = win.parent) => win.message({
    source, origin: from, data: {type: 'hewan:connect', live}
  })
  const lessons = () => sent.filter(({data}) => data.type === 'hewan:lesson')
  connect(true, origin, {})
  connect(true, 'https://untrusted.example')
  assert.equal(sent.length, 0)
  connect()
  assert.equal(lessons().length, 0)
  connect(true)
  connect()
  assert.equal(lessons().length, 2)
  session.screen.head = '下一步'
  cue.sync()
  cue.sync()
  assert.equal(lessons().length, 3)
  assert.equal(lessons().at(-1).data.lesson.task, '下一步')
  assert.ok(sent.every(item => item.to === origin))
  connect(false)
  cue.sync(true)
  assert.equal(lessons().length, 3)
})
