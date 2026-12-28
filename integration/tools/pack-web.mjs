// Optional post-export step. Requests can always fall back to the original Godot files.
import { brotliCompress, constants } from 'node:zlib';
import { promisify } from 'node:util';
import { readFile, writeFile, stat, rename, unlink, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const compress = promisify(brotliCompress);
const root = fileURLToPath(new URL('../../godot-client/build/web/',import.meta.url));
const files = ['index.wasm','index.pck','index.js'];
let source = 0, transfer = 0;
for (const name of files) {
  const file = join(root,name);
  const info = await stat(file);
  const target = file+'.br';
  const temp = target+'.'+process.pid+'.tmp';
  const buffer = await readFile(file);
  const result = await compress(buffer,{params:{[constants.BROTLI_PARAM_QUALITY]:6}});
  await writeFile(temp,result,{flag:'wx'});
  const after = await stat(file);
  if (info.mtimeMs!==after.mtimeMs || info.size!==after.size) {
    await unlink(temp);
    throw Error('File changed during compression: '+name);
  }
  await rename(temp,target);
  source += buffer.length;
  transfer += result.length;
  console.log(name,buffer.length,'->',result.length);
}
// A direct Godot export also works by itself. Enable the service worker only
// after both compressed assets and the worker script are ready to serve.
await copyFile(join(root,'../../web-runtime-cache.js'),join(root,'web-runtime-cache.js'));
const htmlPath = join(root,'index.html');
const html = await readFile(htmlPath,'utf8');
const enabled = html.replace('data-runtime-cache="off"','data-runtime-cache="on"');
if (enabled!==html) await writeFile(htmlPath,enabled);
console.log('Web payload',source,'->',transfer,'bytes',Math.round(100*transfer/source)+'%');
