import { build } from './paths.mjs'
import { cpSync,existsSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,rmSync,writeFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { tmpdir } from 'node:os'
import { instrumentKit } from './public/instruments.mjs'
import { comparisonProfiles } from './public/model-spec.mjs'
import { guideFor } from './public/investigation.mjs'

export const bin=process.env.GODOT_BIN || 'godot'

// The player has no access to the student's browser or Node at runtime.
// Bundle only authored geometry and prompts, never a generated lesson or code.
export function courseInstruments() {
  return Object.fromEntries(comparisonProfiles().map(spec=>{
    const {id,unit,resultUnit,range}=spec
    const {question,hint,limit,rising=false,explain}=guideFor(spec,{value:range[0]})
    return [id,{unit,resultUnit,range,question,hint,limit,rising,explain,kit:instrumentKit(id)}]
  }))
}

function run(dir,args) {
  const r=spawnSync(bin,['--headless','--path',dir,...args],{
    windowsHide:true,encoding:'utf8',maxBuffer:32e6,timeout:600000
  })
  if (r.error || r.status!==0 || /SCRIPT ERROR:|^ERROR:/m.test(r.stderr)) {
    throw Error('请确认 GODOT_BIN 指向 Godot 4.7.2 且已安装 Web 导出模板。\n'+
      [r.error,r.stderr?.slice(0,3100),r.stdout?.slice(-450)].join('\n'))
  }
  if(r.stderr.trim())console.log(r.stderr.slice(0,450))
}

// Make a fresh, isolated export. The regular Godot preset, Main scene, caches,
// generated lesson bundles, and formal web build are never changed or copied wholesale.
export function exportGame({ player = false, destination } = {}) {
  const game = path.resolve(process.env.HEWAN_GODOT_SOURCE || path.join(build, '../..'))
  if (!existsSync(path.join(game, 'project.godot'))) {
    throw Error('缺少课堂运行资源。请恢复 godot-client/runtime/iot，或设置 HEWAN_GODOT_SOURCE 指向完整的 Godot 工程后重新导出。')
  }
  const target = destination || (player ? path.resolve(build, '../../build/web') : build)
  const parent=realpathSync(tmpdir())
  const work=mkdtempSync(path.join(parent,'hewan-iot-export-'))
  try { buildStage(work, game, target, player) } finally {
    const resolved=realpathSync(work)
    if(path.dirname(resolved)===parent&&/^hewan-iot-export-[a-z0-9]{6}$/i.test(path.basename(resolved)))
      rmSync(resolved,{recursive:true,force:true,maxRetries:3})
  }
}
function buildStage(work, game, target, player) {
  const output=path.join(work,'build','iot')
  mkdirSync(output,{recursive:true})
  mkdirSync(path.join(work,'data'))
  const playerFiles = player ? ['data/bundle.json', 'data/lessons', 'data/templates'] : []
  for(const f of [...playerFiles, 'assets','scripts','shaders','scenes','icon.svg','icon.svg.import',
    'export_presets.cfg','web-shell.html','data/asset-manifest.json','data/bundle.world.shell.hewang.json']) {
    cpSync(path.join(game,f),path.join(work,f),{
      recursive:true,filter:src=>!['.godot','tests','.git','screenshots'].includes(path.basename(src))
    })
  }
  if (player) {
    writeFileSync(path.join(work,'assets/garden/course-instruments.json'),JSON.stringify(courseInstruments()))
    cpSync(new URL('./public/assets/campus/heyu/Heyu.svg',import.meta.url),path.join(work,'assets/garden/Heyu.svg'))
  }
  const settings=readFileSync(path.join(game,'project.godot'),'utf8')
  const main='run/main_scene="res://scenes/Main.tscn"'
  if(!settings.includes(main))throw Error('正式场景入口已更改，需核对后再导出。')
  writeFileSync(path.join(work,'project.godot'),player ? settings : settings.replace(main,'run/main_scene="res://scenes/IotLab.tscn"'))
  // The IoT build serves lessons via HTTP, without the optional lessons directory.
  const library=path.join(work,'scripts/teaching/LessonLibrary.gd')
  const source=readFileSync(library,'utf8')
  const scan='    var dir_path := TeachingContract.LESSON_DIR'
  if(!source.includes(scan))throw Error('课程包发现逻辑已更改，需核对后再导出。')
  writeFileSync(library,source.replace(scan,scan+'\n    if not DirAccess.dir_exists_absolute(dir_path):\n        return'))
  console.log('正在导入独立项目 '+work)
  run(work,['--import'])
  run(work,['--export-release','Web',path.join(output,'index.html')])
  const pack=readFileSync(path.join(output,'index.pck'))
  for(const marker of ['world-design-app/data/ai-course/builds/','bundle.world.topic-',game.replaceAll('\\','/'),game,'data/worlds.json']){
    if(pack.includes(marker))throw Error('导出中发现不需要的本机数据，已保留原构建。')
  }
  if(!pack.includes('scenes/IotLab.tscn')||!pack.includes('scripts/teaching/IotLab.gd'))throw Error('导出文件缺少物联网入口。')
  if(player && !pack.includes('scenes/Main.tscn'))throw Error('导出文件缺少课程入口。')
  if(player && !pack.includes('assets/garden/course-instruments.json'))throw Error('课程器材未打包，请检查导出预设。')
  mkdirSync(target,{recursive:true})
  for(const entry of readdirSync(output,{withFileTypes:true})){
    if(entry.isFile()&&entry.name.startsWith('index.'))cpSync(path.join(output,entry.name),path.join(target,entry.name))
  }
  if (player) cpSync(path.join(game, 'web-runtime-cache.js'), path.join(target, 'web-runtime-cache.js'))
  console.log('河湾课堂已导出到 '+target+'，资源包 '+(pack.length/1e6).toFixed(2)+' MB。')
}
if(import.meta.main)exportGame({ player: process.argv.includes('--player') })
