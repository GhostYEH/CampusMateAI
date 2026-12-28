// Optional standalone MQTT transport. This broker never receives a course or a
// scoring key. Only the local HTTP server may admit a controller (WebSocket).
import {Aedes} from 'aedes'
import {createServer,isIPv4} from 'node:net'
import {networkInterfaces} from 'node:os'
import {randomBytes,timingSafeEqual} from 'node:crypto'
import {once} from 'node:events'

const up='hewan/hw/up', down='hewan/hw/down'
const isLocal=c=>c.req?.controller===true
export function privateInterface(host) {
  if(!isIPv4(host))return false
  if(host==='127.0.0.1')return true
  const [a,b]=host.split('.').map(Number)
  const privateIP=a===10||(a===192&&b===168)||(a===172&&b>=16&&b<=31)
  return privateIP && Object.values(networkInterfaces()).flat().some(n=>n.family==='IPv4'&&n.address===host)
}

// Use a separate, trusted, isolated hotspot. Raw MQTT here is not TLS.
export async function deviceBroker({host,port=18884,key=randomBytes(16).toString('hex')}) {
  if(!privateInterface(host))throw Error('设备服务只接受本机已配置的私有 IPv4 地址。')
  if(!Number.isInteger(port)||port<0||port>65535)throw Error('设备端口无效。')
  if(!/^[a-f0-9]{32}$/.test(key))throw Error('配对码应为 32 位小写十六进制字符。')
  const secret=Buffer.from(key)
  const clients=new Set()
  let controller=null
  const mqtt=new Aedes({
    maxSubscriptions:1,connectTimeout:4500,maximumPacketSize:512,maxTopicLevels:4,
    preConnect(c,p,done){
      const role=isLocal(c)?'hewan-host':'hewan-station'
      const valid=p.clientId===role&&p.protocolVersion===4&&p.clean===true&&!p.will
      done(null,valid)
    },
    authenticate(c,user,password,done) {
      if(isLocal(c)){
        if(controller&&!controller.closed&&controller!==c)return done(null,false)
        controller=c
        c.conn.once('close',()=>{if(c===controller)controller=null})
        return done(null,true)
      }
      const ok=user==='station'&&Buffer.isBuffer(password)&&password.length===secret.length&&
        timingSafeEqual(secret,password)
      done(null,!!ok)
    },
    authorizeSubscribe(c,sub,done) {
      done(null,sub.topic===(isLocal(c)?up:down)&&sub.qos<=1?sub:null)
    },
    authorizePublish(c,p,done) {
      const permitted=!p.retain&&p.qos<=1&&p.topic===(isLocal(c)?down:up)&&p.payload.length<=110
      done(permitted?null:Error('设备消息不符合主题或长度限制'))
    }
  })
  await mqtt.listen()
  const server=createServer(socket=>{
    clients.add(socket)
    socket.once('close',()=>clients.delete(socket))
    socket.setNoDelay(true)
    socket.setTimeout(25000,()=>socket.destroy())
    mqtt.handle(socket)
  })
  server.maxConnections=6
  server.listen(port,host)
  try{await once(server,'listening')}catch(err){mqtt.close();throw err}
  let closing
  const close=()=>closing??=(async()=>{
    const end=new Promise(resolve=>server.close(resolve))
    for(const socket of clients)socket.destroy()
    controller?.conn.destroy()
    await Promise.all([end,new Promise(resolve=>mqtt.close(resolve))])
  })()
  return {host,port:server.address().port,key,close,
    attach:stream=>mqtt.handle(stream,{controller:true})}
}
