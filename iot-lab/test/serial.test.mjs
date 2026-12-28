import test from 'node:test'
import assert from 'node:assert/strict'
import {setTimeout as delay} from 'node:timers/promises'
import {connectUSB} from '../public/serial.mjs'

function fixture(replies={},options={}) {
  const outgoing=[],inputs=[],sensor=[],messages=[]
  const enc=new TextEncoder()
  let ctrl
  const input=s=>ctrl.enqueue(enc.encode(s))
  const port={
    open:async opts=>assert.equal(opts.baudRate,115200),
    readable:new ReadableStream({start(c){ctrl=c}}),
    writable:new WritableStream({write(chunk) {
      const frame=new TextDecoder().decode(chunk).trim()
      outgoing.push(frame)
      if(frame in replies)input(replies[frame])
    }}),
    close:async()=>{messages.push('released')}
  }
  const {promise:closed,resolve}=Promise.withResolvers()
  const start=()=>connectUSB({
    spin:d=>inputs.push(d),press:()=>inputs.push('press'),light:v=>sensor.push(v),
    closed:msg=>{messages.push(msg);resolve(msg)}
  },{serial:{requestPort:async()=>port},helloMs:12,timeoutMs:1000,heartbeatMs:30,...options})
  return {start,input,outgoing,inputs,sensor,closed,messages,port,
    unplug:()=>ctrl.error(new Error('USB removed')),end:()=>ctrl.close()}
}

test('reject a silent port and release both locks',async()=>{
  const f=fixture({},{timeoutMs:70})
  await assert.rejects(f.start(),/未收到设备应答/)
  assert.deepEqual(f.messages,['released'])
  assert(!f.port.writable.locked&&!f.port.readable.locked)
})
test('a dial-only board never disables the simulated environmental node',async()=>{
  const f=fixture({'HW1?':'HW1 READY N\nS 8\nR\nP\n','PING':'PONG\n'})
  const link=await f.start()
  assert.equal(link.hasLight,false)
  assert.deepEqual(f.sensor,[])
  assert.deepEqual(f.inputs,[1,'press'])
  await delay(80)
  assert(f.outgoing.includes('PING'))
  await link.close()
  assert.equal(f.outgoing.at(-1),'BYE')
  assert.deepEqual(f.messages,['released',''])
})
test('USB unplug during a complete connection returns control to the virtual dial',async()=>{
  const f=fixture({'HW1?':'HW1 READY L\nS 76\nL\n'})
  const link=await f.start()
  assert(link.hasLight)
  assert.deepEqual(f.sensor,[76])
  f.unplug()
  assert.match(await f.closed,/断开/)
  assert(!f.port.readable.locked)
  assert(!f.port.writable.locked)
  assert.equal(f.outgoing.includes('BYE'),false)
})
test('a closed serial stream is not confused with a user disconnect',async()=>{
  const f=fixture({'HW1?':'HW1 READY L\n'})
  await f.start()
  f.end()
  assert.match(await f.closed,/断开/)
})
test('board heartbeat expiry restores virtual mode even if the USB port stays open',async()=>{
  const f=fixture({'HW1?':'HW1 READY N\n'})
  await f.start()
  assert.match(await f.closed,/心跳/)
})
test('discard boot output, invalid frames, oversize lines and restore last pattern on MCU reset',async()=>{
  const f=fixture({'HW1?':'R\nP\nS 4\nHW1 READY L\n','PING':'PONG\n'})
  const link=await f.start()
  link.render({leds:Array(16).fill('mid')},0)
  f.input('x'.repeat(200)+'P\nS -2\nS 110\nP \nR\nS 1')
  f.input('2\nHW1 READY L\n')
  await delay(10)
  assert.deepEqual(f.inputs,['press',1])
  assert.deepEqual(f.sensor,[12])
  assert.equal(f.outgoing.filter(s=>s==='D '+'2'.repeat(16)+' 1').length,2)
  await link.close()
})
test('an unavailable output can be opened again after setup failed', async()=>{
  const f=fixture()
  f.port.writable=null
  await assert.rejects(f.start())
  assert(!f.port.readable.locked)
  assert.deepEqual(f.messages,['released'])
})
