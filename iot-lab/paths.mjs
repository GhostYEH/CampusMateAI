import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {existsSync} from 'node:fs'

export const root=fileURLToPath(new URL('.',import.meta.url))
export const game=path.resolve(root,'../godot-client')
export const build=path.join(game,'runtime','iot')
export const fonts=path.resolve(root,'../world-design-app/public/game/hewang-font')
export const portable=existsSync(path.join(root,'demo.json'))
