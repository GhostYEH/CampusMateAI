import {readFileSync,statSync,readSync,openSync,closeSync} from 'node:fs'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {build,game,root,fonts,portable,modelAssets,stationFiles} from './paths.mjs'
import {normalize} from './public/import.mjs'
import {courses} from './courses.mjs'

const decoder=new TextDecoder()
function signature(file,expected) {
  const fd=openSync(file,'r')
  const bytes=Buffer.alloc(4)
  try{readSync(fd,bytes,0,4,0)}finally{closeSync(fd)}
  if(decoder.decode(bytes)!==expected)throw Error('资源格式不正确，请重新导出或解压。文件 '+file)
}
function asset(file,minSize=1) {
  const stat=statSync(file,{throwIfNoEntry:false})
  if(!stat?.isFile()||stat.size<minSize)throw Error('缺少完整的运行文件 '+file)
  return file
}
export function verifyAssets() {
  for(const f of ['index.html','app.mjs','binding.mjs','exploration.mjs','record.mjs','session.mjs','import.mjs','serial.mjs','radio.mjs','board.mjs', 'diagnostics.mjs','timing.mjs','samples.mjs','review.mjs','lab.css',
    'focus-cue.mjs','live-view.mjs','assets/campus/heyu/Heyu.svg',
    'scene-tags.css','investigation.mjs','fieldbook.mjs','journey.mjs','journey.css','study-plan.mjs','terminal-library.mjs',
    'course-picture.mjs','course-picture.css','measure-scale.mjs','measure-scale.css',
    'model-lab.mjs','model-spec.mjs','model-scene.mjs','instruments.mjs','model-lab.css','visualize/LICENSE']){
    asset(path.join(root,'public',f))
  }
  for(const source of modelAssets.values())asset(path.join(root,source))
  for(const source of stationFiles)asset(path.join(game,source))
  asset(path.join(game,'assets/river-etching.svg'))
  asset(path.join(root,'node_modules/mqtt/dist/mqtt.min.js'),10000)
  asset(path.join(build,'index.html'))
  asset(path.join(build,'index.js'),10000)
  for(const f of ['index.audio.position.worklet.js','index.audio.worklet.js']) asset(path.join(build,f))
  signature(asset(path.join(build,'index.pck'),1000000),'GDPC')
  signature(asset(path.join(build,'index.wasm'),1000000),'\0asm')
  const world=JSON.parse(readFileSync(asset(path.join(game,'data/bundle.world.shell.hewang.json')),'utf8'))
  if(world.worldId!=='world.shell.hewang'||world.worldSpec?.worldId!==world.worldId)throw Error('群岛课程底图与场景不一致。')
  const parts=JSON.parse(readFileSync(asset(path.join(fonts,'coverage.json')),'utf8'))
  if(!Array.isArray(parts)||!parts.length)throw Error('找不到中文字库索引。')
  parts.forEach((_,i)=>asset(path.join(fonts,'HeWangExt'+String(i).padStart(2,'0')+'.ttf'),1024))
  if(!courses.length)throw Error('找不到内置课程。')
  courses.forEach(c=>normalize(c))
  if(portable){
    asset(path.resolve(root,'../runtime/python/python.exe'),10000)
    for(const name of ['simulator.mjs','simulator/board.py','simulator/compat.py','firmware/main.py',
        'firmware/radio.py','firmware/umqtt/simple.py'])asset(path.join(root,name))
    const manifest=JSON.parse(readFileSync(path.join(root,'demo.json'),'utf8'))
    for(const [name,info] of Object.entries(manifest.files)){
      const file=path.resolve(root,'..',name)
      if(!file.startsWith(path.resolve(root,'..')+path.sep))throw Error('演示包文件清单无效。')
      const sha=createHash('sha256').update(readFileSync(asset(file,info.size))).digest('hex')
      if(sha!==info.sha256)throw Error('演示文件校验失败，请重新解压。文件 '+name)
    }
  }
  return {examples:courses.length,fontFiles:parts.length,portable}
}
