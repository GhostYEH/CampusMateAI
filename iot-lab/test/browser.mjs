import { chromium } from '../../world-design-app/node_modules/playwright/index.mjs'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
export async function browserTest(lab,fn,options={}) {
  const chrome = process.env.CHROME_BIN || (process.platform==='win32'&&process.env.ProgramFiles
    ?join(process.env.ProgramFiles,'Google','Chrome','Application','chrome.exe'):'')
  const browser = await chromium.launch({
    executablePath: existsSync(chrome)?chrome:undefined, headless:true,
    args:['--enable-webgl','--enable-gpu',...(process.platform==='win32'?['--use-angle=d3d11']:[])]})
  const page = await browser.newPage({viewport:{width:1500,height:920},...options})
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('console',m=>{
    if (m.type()==='error'||/SCRIPT ERROR|ERROR:|outdoor ready/.test(m.text())) {
      console.log(m.text().slice(0,245))
      if (/SCRIPT ERROR|(?:^|\s)ERROR:/.test(m.text())) errors.push(m.text())
    }
  })
  page.on('response',r=>{if(r.status()>=400) {console.log(r.status(),r.url());errors.push('HTTP '+r.status()+' '+r.url())}})
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)})
  try {
    await fn(page)
    if (errors.length) throw new Error(errors[0])
  } finally {
    await browser.close()
    await lab.close()
  }
}

