import assert from 'node:assert/strict'

export async function dialTo(page,target){
  const [goal,start,n]=await target.evaluate(el=>{
    const menu=Array.from(el.parentNode.children)
    return [menu.indexOf(el),menu.findIndex(b=>b.classList.contains('focus')),menu.length]
  })
  assert(start>=0)
  let cur=start
  const delta=(goal-cur+n)%n<=n/2?1:-1
  while(cur!==goal){
    cur=(cur+delta+n)%n
    await page.locator(delta===1?'#next':'#prev').click()
    await page.locator('#choices button.focus:nth-child('+(cur+1)+')').waitFor({timeout:5000})
  }
  await page.locator('#push').click()
}

