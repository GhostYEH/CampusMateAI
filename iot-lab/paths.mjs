import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {existsSync} from 'node:fs'

export const root=fileURLToPath(new URL('.',import.meta.url))
export const game=path.resolve(root,'../godot-client')
export const build=path.join(game,'runtime','iot')
export const fonts=path.resolve(root,'../world-design-app/public/game/hewang-font')
export const portable=existsSync(path.join(root,'demo.json'))

export const stationFiles=[
  'scenes/HarborWorkshop.tscn',
  'scripts/teaching/HarborStation.gd',
  'scripts/teaching/StationModels.gd'
]

// Only these local source modules are needed by the on-demand 3D workbench.
export const modelAssets=new Map([
  ['/world-design-app/public/classroom-models.js','../world-design-app/public/classroom-models.js'],
  ['/world-design-app/public/course-visual.js','../world-design-app/public/course-visual.js'],
  ['/visualize/expr.mjs','public/visualize/expr.mjs'],
  ['/visualize/rail.mjs','public/visualize/rail.mjs'],
  ['/visualize/spatial.mjs','public/visualize/spatial.mjs'],
  ['/three/three.module.js','node_modules/three/build/three.module.js'],
  ['/three/three.core.js','node_modules/three/build/three.core.js'],
  ['/three/OrbitControls.js','node_modules/three/examples/jsm/controls/OrbitControls.js'],
  ['/three/RoundedBoxGeometry.js','node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.js'],
])
