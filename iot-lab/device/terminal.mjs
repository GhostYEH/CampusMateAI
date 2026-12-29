import {spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {once} from 'node:events'
import {accessSync, constants, existsSync, mkdirSync, readFileSync, writeFileSync, lstatSync} from 'node:fs'
import {homedir} from 'node:os'
import {delimiter, isAbsolute, join} from 'node:path'
import {privateInterface} from '../device.mjs'

const configDir=join(process.env.XDG_CONFIG_HOME || join(homedir(),'.config'),'river-terminal')
const modeNames=['standalone','usb','simulate','hardware']
function port(value,fallback) {
  if(!value)return fallback
  if(!/^[1-9]\d{0,4}$/.test(value)||Number(value)>65535)throw Error('端口必须是 1 到 65535 之间的整数。')
  return Number(value)
}

// Stable across power cycles. Never pass this key to Chromium or write it to the journal.
function pairingKey(dir) {
  mkdirSync(dir,{recursive:true,mode:0o700})
  const file=join(dir,'pair.key')
  if(!existsSync(file))writeFileSync(file,randomBytes(16).toString('hex')+'\n',{mode:0o600,flag:'wx'})
  const stat=lstatSync(file)
  if(!stat.isFile()||(process.platform!=='win32' && (stat.mode&0o077)))
    throw Error('配对文件须为仅本人可读写的普通文件。')
  const key=readFileSync(file,'utf8').trim()
  if(!/^[a-f0-9]{32}$/.test(key))throw Error('配对文件格式错误。')
  return key
}

export function settings(env,dir=configDir) {
  const mode=env.CAMPUSMATE_IOT_MODE || 'standalone'
  if(!modeNames.includes(mode))throw Error('请选择运行模式 '+modeNames.join(' / '))
  const httpPort=port(env.CAMPUSMATE_IOT_PORT,18947)
  let device=null
  if(mode==='simulate')device={host:'127.0.0.1',port:0,simulate:true}
  if(mode==='hardware') {
    const host=env.CAMPUSMATE_IOT_HOST_IP
    if(!host||host==='127.0.0.1'||!privateInterface(host))
      throw Error('请设置本终端已连接隔离网络的私有 IPv4 地址 CAMPUSMATE_IOT_HOST_IP。')
    device={host,port:port(env.IOT_DEVICE_PORT,18884),key:pairingKey(dir)}
  }
  return {mode,httpPort,device}
}

export function browserPath(env) {
  const names=env.CHROMIUM_BIN?[env.CHROMIUM_BIN]:
    process.platform==='win32'?[env.ProgramFiles,env['ProgramFiles(x86)'],env.LOCALAPPDATA].filter(Boolean)
      .flatMap(dir=>[join(dir,'Google','Chrome','Application','chrome.exe'),join(dir,'Microsoft','Edge','Application','msedge.exe')]):
      ['chromium','chromium-browser','google-chrome']
  const dirs=(env.PATH||'').split(delimiter).filter(isAbsolute)
  for(const name of names) {
    for(const file of isAbsolute(name)?[name]:dirs.map(dir=>join(dir,name))) {
      try {
        accessSync(file,constants.X_OK)
        if(!lstatSync(file).isDirectory())return file
      } catch { /* Try the next executable on PATH. */ }
    }
  }
  throw Error('未找到 Chromium。请安装桌面浏览器或在 device.env 里设置 CHROMIUM_BIN。')
}

async function check(lab,model) {
  const response=await fetch(lab.url+'/api/study-plan',{
    method:'POST',headers:{'Content-Type':'application/json','X-Lab-Action':'generate'},
    body:JSON.stringify({topic:model?'杠杆的动力臂和阻力臂':'欧姆定律',level:'practice',notes:model?'用水平轻质杠杆和竖直力举例。保持平衡时，动力与动力臂的乘积等于阻力与阻力臂的乘积。':''})
  })
  const {plan,error}=await response.json()
  if(!response.ok || plan?.activities?.length!==3 ||
    (model?plan.source!=='model':plan.activities[1].interaction.params.model!=='ohm-current'))
    throw Error(error||'课程生成检查失败。')
  console.log('已生成三步课程「'+plan.topic+'」，使用'+(model?' DeepSeek 网关':'内置计算模型')+'。')
}

async function terminal() {
  const arg=process.argv[2]
  if(process.argv.length>3||arg && !['--check','--check-deepseek','--check-browser','--preview'].includes(arg))
    throw Error('用法为 launch-terminal.sh [--check | --check-deepseek | --check-browser | --preview]')
  const config=process.env.CAMPUSMATE_DEVICE_ENV||join(configDir,'device.env')
  if(process.env.CAMPUSMATE_DEVICE_ENV||existsSync(config))process.loadEnvFile(config)
  const {mode,httpPort,device}=settings(process.env)
  const checking=arg==='--check'||arg==='--check-deepseek'
  const bin=checking?null:browserPath(process.env)
  if(arg==='--check-browser')return console.log('已找到浏览器。请在桌面启动后检查 WebGL 2 和触摸输入。')
  if(mode==='simulate')process.env.PYTHON_BIN ||= 'python3'
  // This standalone origin never embeds a parent from the developer's environment.
  delete process.env.IOT_EMBED_ORIGIN
  const {serve}=await import('../start.mjs')
  // A service check may run while the kiosk already owns its normal port.
  const lab=await serve(checking||arg==='--preview'?0:httpPort,device,{terminal:true,studyTimeout:240000})
  let browser
  const stop=()=>{browser?.kill('SIGTERM')}
  try {
    console.log('河湾学习终端 '+mode+' · '+lab.url+' · '+process.arch+' · '+lab.resources.examples+' 个内置活动')
    if(checking)return await check(lab,arg==='--check-deepseek')
    const preview=arg==='--preview'
    const profile=join(process.env.XDG_DATA_HOME||join(homedir(),'.local','share'),'river-terminal',preview?'preview':'chromium')
    const url=lab.url+'/?terminal='+mode+(preview?'&preview=1':'')
    browser=spawn(bin,[preview?'--window-size=1280,800':'--kiosk','--app='+url,'--user-data-dir='+profile,
      '--no-first-run','--no-default-browser-check','--disable-session-crashed-bubble','--disable-background-networking',
      '--disable-pinch','--noerrdialogs'],{stdio:'inherit',env:{...process.env,LLM_API_KEY:undefined}})
    const exited=once(browser,'exit')
    process.once('SIGINT',stop)
    process.once('SIGTERM',stop)
    const [code,signal]=await exited
    if(code!==0 && signal!=='SIGTERM')throw Error('Chromium 提前退出，请检查桌面会话和 WebGL 2。')
  } finally {
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
    await lab.close()
  }
}

if(import.meta.main)terminal().catch(error=>{
  const check=process.argv[2]
  const message=check==='--check-deepseek'?'DeepSeek 自检未通过。':
    check==='--check'||check==='--check-browser'?'终端自检未通过。':'河湾学习终端启动失败。'
  console.error(message,error.code==='EADDRINUSE'?'服务端口已被占用，请检查设备配置。':error.message)
  process.exitCode=1
})
