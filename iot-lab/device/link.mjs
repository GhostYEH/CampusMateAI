// The operator starts this on the Docker host. SSH starts the same file on
// the board, with stdin/stdout as the only transport between the machines.
// Only validated course requests cross the link, never proxy keys or URLs.
import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {once} from 'node:events'
import {createReadStream,mkdirSync,lstatSync,readFileSync,unlinkSync} from 'node:fs'
import {createConnection,createServer} from 'node:net'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {createInterface} from 'node:readline/promises'
import {pipeline} from 'node:stream/promises'
import {studyPlan} from '../public/study-plan.mjs'

const dir=join(homedir(),'.config','river-terminal')
const socketPath=join(dir,'study.sock')
const disconnected='DeepSeek 连接已断开。请在反代主机上重新连接终端，或先选用内置实验课。'
const send=(stream,message)=>stream.write(JSON.stringify(message)+'\n')

// Newline framed JSON, with a limit even when the sender omits the delimiter.
function readMessages(stream,receive,fail) {
  let pending=''
  stream.setEncoding('utf8')
  stream.on('data',chunk=>{
    pending+=chunk
    while(pending.includes('\n')) {
      const end=pending.indexOf('\n')
      if(end>65536)return fail()
      const line=pending.slice(0,end)
      pending=pending.slice(end+1)
      try {receive(JSON.parse(line))}
      catch {return fail()}
    }
    if(pending.length>65536)fail()
  })
}

// Called only for a custom topic on a board without its own gateway.
export function linkedStudy(input,signal) {
  signal.throwIfAborted()
  return new Promise((resolve,reject)=>{
    const socket=createConnection(socketPath)
    const fail=()=>{
      socket.destroy()
      reject(signal.aborted?signal.reason:Error(disconnected))
    }
    signal.addEventListener('abort',fail,{once:true})
    socket.once('connect',()=>send(socket,{input}))
    socket.once('error',fail)
    socket.once('close',()=>{
      signal.removeEventListener('abort',fail)
      fail()
    })
    readMessages(socket,message=>{
      if(message.error)reject(Error(String(message.error).slice(0,160)))
      else {
        const plan=studyPlan(message.plan)
        if(plan.topic!==input.topic||plan.level!==input.level||plan.source!=='model')return fail()
        resolve(plan)
      }
      socket.end()
    },fail)
  })
}

async function onDevice() {
  process.umask(0o077)
  mkdirSync(dir,{recursive:true,mode:0o700})
  const directory=lstatSync(dir)
  if(!directory.isDirectory()||directory.uid!==process.getuid()||(directory.mode&0o077))
    throw Error('请将当前用户的 ~/.config/river-terminal 权限设为 700。')
  let nextId=0,active=null
  const server=createServer(socket=>{
    socket.on('error',()=>socket.destroy())
    const id=++nextId
    let requested=false
    readMessages(socket,({input})=>{
      if(requested||active)return socket.destroy()
      requested=true
      active={id,socket}
      send(process.stdout,{id,input})
    },()=>socket.destroy())
    socket.once('close',()=>{
      if(active?.id===id) {
        active=null
        send(process.stdout,{cancel:id})
      }
    })
  })
  const listen=()=>once(server.listen(socketPath),'listening')
  try {await listen()}
  catch(error) {
    if(error.code!=='EADDRINUSE'||!lstatSync(socketPath).isSocket())throw error
    const probe=createConnection(socketPath)
    try {
      await once(probe,'connect')
      throw Error('这台学习终端已连接反代主机。')
    } catch(e) {
      if(e.code!=='ECONNREFUSED')throw e
      unlinkSync(socketPath)
    } finally {probe.destroy()}
    await listen()
  }
  const stop=()=>{
    const task=active
    active=null
    task?.socket.destroy()
    server.close()
    process.stdin.destroy()
  }
  process.stdin.once('end',stop)
  process.stdout.on('error',stop)
  readMessages(process.stdin,message=>{
    if(!active||message.id!==active.id)return
    const {socket}=active
    active=null
    send(socket,message)
    socket.end()
  },stop)
  send(process.stdout,{ready:true})
}

export async function hostLink(remote,generate,onReady) {
  let task=null
  const reset=()=>{task?.controller.abort();task=null}
  const stop=()=>{reset();remote.stdin.destroy();remote.kill()}
  remote.stdin.on('error',stop)
  remote.stdout.once('end',reset)
  readMessages(remote.stdout,packet=>{
    if(packet.ready)return onReady()
    if(packet.cancel) {
      if(task?.id===packet.cancel)reset()
      return
    }
    const {id,input}=packet
    if(!Number.isSafeInteger(id)||!input||task)return stop()
    const controller=new AbortController()
    task={id,controller}
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(240000)])
    const reply=body=>{
      if(task?.controller!==controller)return
      task=null
      send(remote.stdin,{id,...body})
    }
    generate(input,signal).then(plan=>reply({plan}),error=>reply({
      error:signal.aborted?'课程生成已超时。':error.displayMessage||
        '课程没有通过完整性或答案复核，请补充课题条件。'
    }))
  },stop)
  try {
    const [code]=await once(remote,'exit')
    if(code!==0)throw Error('SSH 连接中断，请检查终端地址、登录权限和安装路径。')
  } finally {reset()}
}

export function sshArgs(target,sshConfig=process.env.CAMPUSMATE_SSH_CONFIG) {
  if(!/^(?:[a-z0-9_][a-z0-9_.-]*@)?[a-z0-9_][a-z0-9_.-]*$/i.test(target||''))
    throw Error('请填写 SSH 用户名@终端主机名，或已配置的 SSH 别名。')
  return [...(sshConfig?['-F',sshConfig]:[]),'-T','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=3',target]
}

function ssh(target,command,output='pipe') {
  return spawn('ssh',[...sshArgs(target),command],
    {stdio:['pipe',output,'inherit'],env:{...process.env,LLM_API_KEY:undefined}})
}

// The board only receives the verified release archive on stdin. Use a fresh
// directory and keep existing installations and user files intact.
async function install(target) {
  const archive=new URL('../../integration/iot-release/hewan-terminal-linux-arm64.tar.gz',import.meta.url)
  const expected=readFileSync(new URL(archive.href+'.sha256'),'utf8').split(/\s+/)[0]
  const hash=createHash('sha256')
  for await(const chunk of createReadStream(archive))hash.update(chunk)
  const digest=hash.digest('hex')
  if(digest!==expected)throw Error('安装包校验失败，请重新打包。')
  console.log('安装包校验通过，正在发送到终端。')
  const remote=ssh(target,`set -eu
umask 077
cd "$HOME"
stage=$(mktemp -d "$HOME/.river-install.XXXXXXXX")
trap 'rm -f -- "$stage/app.tar.gz"; rmdir -- "$stage" 2>/dev/null || true' EXIT
cat > "$stage/app.tar.gz"
echo "${digest}  $stage/app.tar.gz" | sha256sum --check --strict --quiet
test "$(uname -m)" = aarch64 || { echo '需要 ARM64 Linux。' >&2; exit 1; }
if [ -e campusmate-device ] || [ -L campusmate-device ]; then
  test ! -L campusmate-device && test -f campusmate-device/.release && grep -Fxq '${digest}' campusmate-device/.release ||
    { echo '已有不同版本的 campusmate-device，未覆盖。请先保存现有安装目录。' >&2; exit 1; }
else
  tar -xzf "$stage/app.tar.gz" -C "$stage"
  (cd "$stage/campusmate-device" && sha256sum --check --strict --quiet SHA256SUMS)
  echo '${digest}' > "$stage/campusmate-device/.release"
  mv -Tn -- "$stage/campusmate-device" campusmate-device
  test ! -d "$stage/campusmate-device"
fi
execpath="$HOME/campusmate-device/iot-lab/device/install.sh"
"$execpath" --autostart`,'inherit')
  const [[code]]=await Promise.all([once(remote,'exit'),pipeline(createReadStream(archive),remote.stdin)])
  if(code!==0)throw Error('安装没有完成，请检查上方的终端提示。')
}

async function connect(target,deploy) {
  if(!target&&process.stdin.isTTY) {
    const prompt=createInterface({input:process.stdin,output:process.stdout})
    try {target=(await prompt.question('请输入 SSH 用户名@终端主机名或 SSH 别名  ')).trim()}
    finally {prompt.close()}
  }
  sshArgs(target)
  if(deploy)await install(target)
  const {gatewayModel}=await import('../study-gateway.mjs')
  const {generateStudy,requestFor}=await import('../study-generator.mjs')
  const model=gatewayModel()
  if(!model.configured)throw Error('请先在反代主机配置 world-design-app 的 DeepSeek 网关。')
  const remote=ssh(target,'exec "$HOME/campusmate-device/runtime/node" "$HOME/campusmate-device/iot-lab/device/link.mjs" --device')
  let stopping=false
  const stop=()=>{stopping=true;remote.stdin.end()}
  process.once('SIGINT',stop)
  process.once('SIGTERM',stop)
  const generate=async(input,signal)=>generateStudy(requestFor(input),model.complete,signal)
  try {await hostLink(remote,generate,()=>console.log('SSH 已连上学习终端。生成新课时将通过本机反代请求 DeepSeek。保持窗口打开，按 Ctrl+C 断开。'))}
  catch(error){if(!stopping)throw error}
  finally {
    process.off('SIGINT',stop)
    process.off('SIGTERM',stop)
  }
}

if(import.meta.main)(process.argv[2]==='--device'?onDevice():
  process.argv[2]==='--install'?connect(process.argv[3],true):connect(process.argv[2],false)).catch(error=>{
  console.error(error.message)
  process.exitCode=1
})
