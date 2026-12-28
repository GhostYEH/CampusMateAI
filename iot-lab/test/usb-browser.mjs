import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {createInterface} from 'node:readline'
import {once} from 'node:events'
import assert from 'node:assert/strict'

// A unique child process runs main.py under CPython with fake peripherals.
// The browser still uses its real web streams and the production USB parser.
export async function attachBoard(page) {
  const proc=spawn(process.env.PYTHON_BIN||'python',['-B',fileURLToPath(new URL('../simulator/board.py',import.meta.url))],
    {windowsHide:true,stdio:['pipe','pipe','inherit']})
  const replies=createInterface({input:proc.stdout})
  const queue=[]
  const lines=[],frames=[]
  let ended
  proc.on('error',e=>{ended=e;while(queue.length)queue.shift().reject(e)})
  proc.on('exit',code=>{ended=Error('Firmware harness exited '+code);while(queue.length)queue.shift().reject(ended)})
  replies.on('line',row=>{
    const result=JSON.parse(row)
    lines.push(...result.lines)
    frames.push(...result.frames)
    queue.shift().resolve(result)
  })
  const exchange=cmd=>{
    if(ended)return Promise.reject(ended)
    const event=Promise.withResolvers()
    queue.push(event)
    proc.stdin.write(JSON.stringify(cmd)+'\n')
    return event.promise
  }
  await page.exposeFunction('boardExchange',exchange)
  await page.addInitScript(()=>{
    if(parent!==window)return
    const enc=new TextEncoder(),dec=new TextDecoder()
    let device
    const run=async request=>{
      const {lines}=await window.boardExchange(request)
      for(const str of lines) {
        device.enqueue(enc.encode(str.slice(0,2)))
        device.enqueue(enc.encode(str.slice(2)+'\r\n'))
      }
    }
    window.gpio=run
    window.unplug=()=>device.error(new Error('Test USB pull'))
    Object.defineProperty(navigator,'serial',{value:{requestPort:async()=>({
      open:async()=>{},close:async()=>{},
      readable:new ReadableStream({start(c){device=c}}),
      writable:new WritableStream({write:async chunk=>run({send:dec.decode(chunk)})})
    })}})
  })
  return {frames,lines,exchange,close:async()=>{
    if(!ended){const done=once(proc,'exit');proc.stdin.end();await done}
    replies.close()
  }}
}
export async function checkBoard(page,board) {
  const gpio=cmd=>page.evaluate(data=>window.gpio(data),cmd)
  const see=(id,str)=>page.locator(id).filter({hasText:str}).first().waitFor({timeout:13000})
  const lights=async pattern=>{
    for(let i=0;i<70&&board.frames.at(-1)!==pattern;i++)await page.waitForTimeout(40)
    assert.equal(board.frames.at(-1),pattern)
  }
  await page.click('#serial')
  await see('#deviceMode','USB')
  await lights('1111111211111110')
  assert(await page.isDisabled('#light'))
  await gpio({adc:60000,steps:[[405,{}]]})
  await see('#day','夜晚')
  assert.equal(await page.locator('#level').innerText(),'9%')
  const press=[[3,{6:0}],[3,{6:1}],[50,{6:0}],[5,{6:1}],[5,{6:0}],[45,{6:1}]]
  // CCW selects "keep right"; the deliberate button bounce must give only one P.
  await gpio({steps:[[8,{}],[8,{4:0,5:0}],[10,{4:1,5:1}],...press]})
  await see('#mid','12')
  assert.equal(board.lines.filter(x=>x==='P').length,1)
  await lights('0000000011121110')
  await gpio({steps:press})
  await see('#mid','14')
  // CW wraps the cursor from option 3 to option 1.
  await gpio({steps:[[8,{4:0,5:1}],[8,{4:1,5:1}],...press]})
  await see('#mid','13')
  await gpio({steps:[[8,{4:0,5:1}],[8,{4:1,5:1}],...press]})
  await see('#head','操作完成')
  await gpio({steps:press})
  await see('#head','活动完成')
  await lights('3'.repeat(16))
  await page.evaluate(()=>window.unplug())
  await see('#deviceMode','虚拟设备')
  await see('#notice','断开')
  assert(await page.isEnabled('#light'))
  assert(await page.isEnabled('#push'))
  await page.click('#serial')
  await see('#deviceMode','USB')
  await page.click('#serial')
  await see('#deviceMode','虚拟')
  await page.click('#bright')
  await see('#day','白天')
  await page.click('#reset')
  await see('#mid','8')
  console.log('PASS GPIO/ADC → main.py → Web Serial → MQTT → Godot → pixels, bounce, unplug, reattach')
}
