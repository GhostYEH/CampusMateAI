import http from 'node:http'
import path from 'node:path'
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import {readdir,readFile,lstat} from 'node:fs/promises'
import { WebSocketServer, createWebSocketStream } from 'ws'
import { Aedes } from 'aedes'
import { deviceBroker } from './device.mjs'
import { build, game, root, fonts, portable, modelAssets, stationFiles } from './paths.mjs'
import { courses } from './courses.mjs'
import { importActivities } from './public/import.mjs'
import { verifyAssets } from './preflight.mjs'

const mime = {'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript',
  '.css':'text/css','.ttf':'font/ttf','.json':'application/json','.png':'image/png','.svg':'image/svg+xml','.wasm':'application/wasm'}
const host = '127.0.0.1'
const name = portable?'hewang-iot-demo-v2':'hewang-iot-lab-v2'
const defaultPort = Number(process.env.IOT_PORT || (portable?18945:18947))
// The CampusMate integration runs this local classroom on a separate origin.
// The parent origin is opt-in and is only used to allow that iframe to render.
const parentOrigins = String(process.env.IOT_EMBED_ORIGIN || '').trim().split(/\s+/).filter(Boolean).map(value=>{
  const url = new URL(value)
  if (!['http:', 'https:'].includes(url.protocol) || url.origin !== value.replace(/\/$/, '')) {
    throw Error('IOT_EMBED_ORIGIN 只接受以空格分隔的完整主站来源。')
  }
  return url.origin
})
const embedOrigin = parentOrigins.join(' ')

// Only read the app's completed builds on explicit request. Never serve a path supplied by the browser.
export async function localCourses() {
  if(portable)return {groups:[],skipped:0}
  const dir=path.resolve(root,'../world-design-app/data/ai-course/builds')
  const groups=[]
  let skipped=0
  for (const entry of await readdir(dir,{withFileTypes:true}).catch(()=>[])) {
    if(!entry.isDirectory()||entry.isSymbolicLink()) continue
    const file=path.join(dir,entry.name,'bundle.json')
    try {
      const stat=await lstat(file)
      if (!stat.isFile() || stat.size>12e6) continue
      const data=JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,''))
      if(!Array.isArray(data?.worldSpec?.extensions?.teaching?.lessons)) continue
      const imported=importActivities(data)
      skipped+=imported.skipped
      if(imported.result.length)groups.push({time:stat.mtimeMs,items:imported.result})
    } catch { /* Builds can be in progress or have no bundle. */ }
  }
  return {groups:groups.sort((a,b)=>b.time-a.time),skipped}
}

export async function serve(port=defaultPort,deviceOptions=null,{studyTimeout=150000,terminal=false}={}) {
  if (!portable&&!['index.html','index.js','index.wasm','index.pck'].every(f=>existsSync(path.join(build,f)))) {
    const {exportGame}=await import('./build.mjs')
    exportGame()
  }
  const resources=verifyAssets()
  const stationLoader=`await Promise.all(${JSON.stringify(stationFiles)}.map(file=>engine.preloadFile('/play/'+file,'/'+file)));await engine.preloadFile(new TextEncoder().encode('[application]\\nrun/main_scene="res://scenes/HarborWorkshop.tscn"\\n'),'/override.cfg');await engine.startGame({`
  const shell = readFileSync(path.join(build,'index.html'),'utf8')
    .replace('startWorld().catch((error) => {','startWorld().catch((error) => { window.hewangLab?.failed(error.message);')
    // Imported courses are unknown at startup. Preload local fallback fonts for these too.
    .replace('if (match) {','if (match || window.hewangLab) {')
    .replace('<script src="index.js">','<script>window.hewangLab = window.parent.hewangLab</script><script src="index.js">')
    .replace('await engine.startGame({',stationLoader)
  if (!shell.includes(stationLoader)||!shell.includes('window.hewangLab =')||!shell.includes('window.hewangLab?.failed(')||!shell.includes('match || window.hewangLab')) throw Error('请检查 Web 导出模板的入口。')
  if(deviceOptions?.simulate&&deviceOptions.host!=='127.0.0.1')throw Error('仿真模式只允许本机地址。')
  let studyGenerator=null, studyModel=null, linkedStudy=null
  if (!portable) {
    studyGenerator=await import('./study-generator.mjs')
    // Only a source checkout can explicitly opt back into the old desktop provider.
    studyModel=!terminal && process.env.IOT_STUDY_PROVIDER==='ollama'
      ? (await import('./study-model.mjs')).localModel()
      : (await import('./study-gateway.mjs')).gatewayModel()
    if(terminal&&!studyModel.configured&&process.platform==='linux')
      linkedStudy=(await import('./device/link.mjs')).linkedStudy
  }
  const device=deviceOptions?await deviceBroker(deviceOptions):null
  let simulator=null
  if(deviceOptions?.simulate){
    try{simulator=await (await import('./simulator.mjs')).startSimulator(device)}
    catch(err){await device.close();throw err}
  }
  const broker = new Aedes()
  await broker.listen()
  let studyBusy = false
  const sockets = new WebSocketServer({noServer:true, maxPayload:65536,perMessageDeflate:false})
  let address
  const server = http.createServer(async (req,res)=>{
    const respond = (code,data='',type='text/plain; charset=utf-8')=>{
      res.writeHead(code,{'Content-Type':type})
      res.end(data)
    }
    const json = o=>respond(200,JSON.stringify(o),'application/json')
    const jsonError = (code,message)=>respond(code,JSON.stringify({error:message}),'application/json')
    const readJson = async limit => {
      let size=0
      const chunks=[]
      for await (const chunk of req) {
        size+=chunk.length
        if(size>limit) throw Object.assign(Error('请求内容过大。'),{statusCode:413})
        chunks.push(chunk)
      }
      try { return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/,'')) }
      catch { throw Object.assign(Error('请求不是有效的 JSON。'),{statusCode:400}) }
    }
    const file = (dir,f)=>{
      const source = path.join(dir,f)
      if(!existsSync(source)) return respond(404,'file unavailable')
      res.writeHead(200,{'Content-Type':mime[path.extname(f)] || 'application/octet-stream',
        'Content-Length':statSync(source).size})
      createReadStream(source).on('error',()=>res.destroy()).pipe(res)
    }
    if(embedOrigin) res.setHeader('Content-Security-Policy',"frame-ancestors 'self' "+embedOrigin)
    else res.setHeader('X-Frame-Options','SAMEORIGIN')
    res.setHeader('Cross-Origin-Resource-Policy','same-origin')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Cache-Control','no-store')
    if (req.headers.host !== address || (req.headers.origin && req.headers.origin !== 'http://'+address)) return respond(403)
    const p = req.url.split('?')[0]
    if (p === '/api/lab/stop' && req.method==='POST' && req.headers['x-lab-action']==='stop' && !req.headers.origin) {
      res.once('finish',()=>setImmediate(close))
      return json({ok:true})
    }
    if (p === '/api/study-plan' && req.method==='POST' && req.headers['x-lab-action']==='generate') {
      if (portable) return jsonError(503,'演示包只包含离线示例，不能在包内启动模型。')
      if (req.headers['content-type']?.split(';')[0].trim()!=='application/json') return jsonError(415,'请使用 application/json。')
      if (studyBusy) return jsonError(429,'已有一堂课正在生成，请稍候。')
      studyBusy=true
      const controller=new AbortController()
      const cancel=()=>controller.abort()
      req.once('aborted',cancel)
      res.once('close',cancel)
      try {
        let input
        try { input=studyGenerator.requestFor(await readJson(24*1024)) }
        catch (err) { if (!err.statusCode) err.statusCode=400; throw err }
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(studyTimeout)])
        const plan=await studyGenerator.generateStudy(input,studyModel.complete,signal,linkedStudy)
        return json({plan})
      } catch (err) {
        const message=err?.name==='TimeoutError'?'课程生成超时，请换一个更具体的课题。':
          err?.name==='AbortError'?'生成已取消。':String(err?.message||'课程服务暂时不可用。').slice(0,180)
        return jsonError(err?.statusCode||503,message)
      } finally {
        req.removeListener('aborted',cancel)
        res.removeListener('close',cancel)
        studyBusy=false
      }
    }
    // Lab sessions do not read or update the main application's saves.
    if (p.startsWith('/api/saves/')) return json({ok:true,state:null})
    if (req.method !== 'GET' && req.method !== 'HEAD') return respond(405)
    if (p === '/api/lab') return json({name,connected:broker.connectedClients,portable,wireless:!!device,simulation:!!simulator,parentOrigins})
    if (p === '/api/courses') return json(courses)
    if (p === '/api/local-courses' && req.headers['x-lab-action']==='read') {
      localCourses().then(json).catch(()=>respond(500))
      return
    }
    if (p === '/api/worlds/world.shell.hewang/bundle') return file(game,'data/bundle.world.shell.hewang.json')
    if (p === '/api/ai-course/invitations') return json({invitations:[]})
    if (p === '/play/index.html') return respond(200,shell,mime['.html'])
    if (p.startsWith('/play/')&&stationFiles.includes(p.slice(6))) return file(game,p.slice(6))
    if (/^\/play\/index(?:\.[a-z-]+)*\.(?:js|png|pck|wasm)$/.test(p)) return file(build,path.basename(p))
    if (/^\/game\/hewang-font\/(?:coverage\.json|HeWangExt\d+\.ttf)$/.test(p)) return file(fonts,path.basename(p))
    if (p === '/mqtt.min.js') return file(root,'node_modules/mqtt/dist/mqtt.min.js')
    if (modelAssets.has(p)) return file(root,modelAssets.get(p))
    if (p === '/assets/campus/heyu/Heyu.svg') return file(root,'public/assets/campus/heyu/Heyu.svg')
    if (p === '/godot-client/assets/river-etching.svg') return file(game,'assets/river-etching.svg')
    if (p === '/'&&portable)return respond(200,readFileSync(path.join(root,'public/index.html'),'utf8')
      .replace('id="local"','id="local" hidden').replace('在河湾学苑生成课程后，用「读取本机课程」刷新列表，或用','此演示包仅含示例。用'),mime['.html'])
    if (p === '/') return file(root,'public/index.html')
    if (p === '/desk.html') return file(root,'public/desk.html')
    if (/^\/[a-z-]+\.(?:css|js|mjs)$/.test(p)) return file(path.join(root,'public'),p.slice(1))
    respond(404)
  })
  server.on('upgrade',(req,socket,head)=>{
    const hardware=device&&req.url==='/device'
    const pins=simulator&&req.url==='/pins'
    if ((!hardware&&!pins&&req.url!=='/mqtt') || req.headers.host!==address || req.headers.origin!=='http://'+address) return socket.destroy()
    sockets.handleUpgrade(req,socket,head,ws=>{
      ws.on('error',()=>ws.terminate())
      if(pins)return simulator.attach(ws)
      const stream = createWebSocketStream(ws)
      stream.on('error',()=>ws.terminate())
      if(hardware)device.attach(stream)
      else broker.handle(stream)
    })
  })
  server.listen(port,host)
  try {await once(server,'listening')} catch(e) { broker.close(); sockets.close(); await simulator?.close(); await device?.close(); throw e }
  address = host + ':' + server.address().port
  let closing
  const close = ()=>closing??=(async()=>{
    const closed=new Promise(resolve=>server.close(resolve))
    for(const c of sockets.clients)c.terminate()
    sockets.close()
    server.closeAllConnections()
    await simulator?.close()
    studyModel?.close()
    await Promise.all([closed,device?.close(),new Promise(resolve=>broker.close(resolve))])
  })()
  return {url:'http://'+address,close,broker,resources,device,simulator}
}

if (import.meta.main) {
  if(!Number.isInteger(defaultPort)||defaultPort<1||defaultPort>65535)throw Error('IOT_PORT 应为 1 到 65535 之间的整数。')
  const url='http://'+host+':'+defaultPort
  const existing=await fetch(url+'/api/lab',{redirect:'error',signal:AbortSignal.timeout(1500)}).then(r=>r.json()).catch(()=>null)
  if (process.argv.includes('--stop')) {
    if(existing?.name===name) {
      const stopped=await fetch(url+'/api/lab/stop',{method:'POST',headers:{'X-Lab-Action':'stop'},redirect:'error',signal:AbortSignal.timeout(4000)})
      if(!stopped.ok)throw Error('服务未停止。')
      console.log('已停止物联网实验室。')
    } else console.log('物联网实验室没有运行。')
    process.exit(0)
  }
  if (existing?.name!==name) {
    const index=process.argv.indexOf('--device')
    const simulate=process.argv.includes('--simulate')
    if(index>=0&&simulate)throw Error('请单独选择固件仿真或局域网设备。')
    const deviceOptions=simulate?{host:'127.0.0.1',port:0,simulate:true}:index<0?null:{host:process.argv[index+1],port:Number(process.env.IOT_DEVICE_PORT||18884),
      key:process.env.HEWAN_DEVICE_KEY||undefined}
    if(deviceOptions&&!deviceOptions.host)throw Error('请在 --device 后填写本机的专用网络 IPv4 地址。')
    const lab=await serve(defaultPort,deviceOptions).catch(err=>{
      if(err.code==='EADDRINUSE')throw Error('端口 '+(err.port||defaultPort)+' 已被其他服务占用。请设置 IOT_PORT 后重试。')
      throw err
    })
    console.log('河湾学苑物联网实验室  ' + lab.url + '   在此窗口按 Ctrl+C 退出')
    if(simulate)console.log('已启动独立固件仿真。模拟电路通过本机 TCP 连接 MQTT。')
    else if(lab.device){
      console.log('独立设备 MQTT 地址 '+lab.device.host+'，端口 '+lab.device.port+'。仅限可信隔离热点，链路未加密。')
      if(!deviceOptions.key)console.log('本次设备配对码 '+lab.device.key+'。请只在开发板上配置，不要公开。')
    }
    process.once('SIGINT',()=>lab.close())
  } else if(process.argv.includes('--simulate')&&!existing.simulation) {
    throw Error('已有其他模式的课堂在运行。请在结束课堂后双击停止脚本，然后重新启动固件仿真。')
  } else if(process.argv.includes('--device')&&(!existing.wireless||existing.simulation)) {
    throw Error('已在运行普通模式。若要连接 Wi-Fi 交互台，请结束本次课堂后停止服务，再启动无线模式。')
  } else console.log('实验室已在运行。')
  if(process.argv.includes('--open') && !process.argv.includes('--no-open')) {
    const cmd = process.platform==='win32'?'explorer.exe':process.platform==='darwin'?'open':'xdg-open'
    const tab=spawn(cmd,[url],{detached:true,windowsHide:true,stdio:'ignore'})
    tab.once('error',()=>console.log('请在浏览器手动打开 '+url))
    tab.unref()
  }
}
