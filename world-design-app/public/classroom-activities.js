import {colors, divisionChoices, excerpts, jobs} from './lesson-activities.js';

// Use the same escaping, controls and cue targets as the rest of the classroom.
export function activityBoard(s,g,{esc,btn}) {
  const step=g.sequence[g.at], order=g.choices;
  const button=(label,verb,i,active=false,disabled=false)=>btn(label,verb+':'+i,active?'current':'',disabled);
  const commit=label=>btn(label,'check','primary');
  const question=text=>`<h3 class="play-question">${esc(text)}</h3>`;
  const scenario=text=>`<div class="scenario">${esc(text)}</div>`;
  const choices=(options,ids=options.map((_,i)=>i))=>`<div class="options">${ids.map(i=>button(options[i],'choose',i)).join('')}</div>`;
  const board=html=>`<div class="board">${html}</div>`;
  const field=(name,label,rows=2)=>`<label class="play-field">${esc(label)}<textarea data-play="${name}" rows="${rows}" maxlength="${name==='headline'?42:300}">${esc(g[name])}</textarea></label>`;
  const task=()=>scenario(s.plan?.work?.prompt || s.goal);
  const reason=()=>field('why','为什么这样改？');
  const chat=(name,line,me=false)=>`<div class="bubble ${me?'mine':''}"><small>${esc(name)}</small>${esc(line)}</div>`;
  switch(g.type) {
    case 'control':
    case 'reading':
      return question(step.prompt)+choices(step.options);
    case 'decision':
      return question(step[0])+(g.at?scenario(g.records[0]):task())+
        field('text',step[1])+field('why',step[2])+commit(g.at?'保留两轮记录':'查看新条件');
    case 'tune': {
      const l=s.lab;
      return question('怎样调节'+l.variable+'，让读数达到 '+step+'？')+
        `<div class="visual"><small>固定条件　${esc(l.controls)}</small><div id="animation"></div></div>
        <div class="row"><b>${esc(l.variable)}　${esc(g.dials[g.dial])} ${esc(l.inputUnit)}</b><span>${g.reading?'实测 '+esc(g.reading):'目标　'+esc(step)}</span></div>`+
        board(g.dials.map((v,i)=>button(v+(l.inputUnit||''),'dial',i,g.dial===i)).join(''))+commit('试运行');
    }
    case 'fraction': {
      const [a,b]=step, n=g.grid;
      return question(`1/${a} + 1/${b}　把同样长的纸条各分成几格？`)+
        board(divisionChoices(a,b).map(v=>button(v+' 格','grid',v,n===v)).join(''))+
        (n?'<p>点下排的最后一格，让涂色段与上排等长。两条都完成后再合并。</p>':'')+
        [a,b].map((d,k)=>`<div class="strip"><div><b>1/${d}</b><span>${n?g.fill[k]+' / '+n:''}</span></div>
          <div class="cells">${Array.from({length:d},(_,j)=>`<i class="${!j?'ink':''}"></i>`).join('')}</div>
          ${n?`<div class="cells">${Array.from({length:n},(_,j)=>button(j+1,k?'fillB':'fillA',j+1,j<g.fill[k])).join('')}</div>`:''}</div>`).join('')+
        (n?commit('合并两段'):'');
    }
    case 'loop': {
      const list=g.items;
      return question(['逐轮检查，第一次访问不存在的元素是在哪一步？','修复循环，让每个元素恰好打印一次。','运行两个边界测试。哪一组是修正后的输出？'][g.at])+
        `<pre class="code-sample">b = [${list.join(', ')}]
for i in ${['range(len(b) + 1)','________','range(len(b))'][g.at]}:
    print(b[i])</pre>`+
        (g.at===0?board([...list,0].map((v,i)=>button('i = '+i,'choose',i)).join('')):g.at===1?
          choices(['range(len(b) - 1)','range(len(b))','range(len(b) + 1)']):
          choices(['[] → 越界　　[7] → 7、越界','[] → 无输出　　[7] → 7','[] → 无输出　　[7] → 无输出']));
    }
    case 'binary':
      return question(`在 ${step.lo} 到 ${step.hi} 之间寻找 ${g.target}。这一轮先比较哪个数？`)+
        board(Array.from({length:15},(_,j)=>button(j+1,'choose',j+1,false,j+1<step.lo || j+1>step.hi)).join(''));
    case 'repair':
      return !g.at?question('两个输出被调换了。从上往下，最早在哪一行出错？')+
        choices(g.rows.map((f,j)=>f.before+' → '+f.change+' → '+g.rows[g.order[j]].after)):
        question('断点处应该得到什么结果？')+scenario(g.rows[g.probe].before+' → '+g.rows[g.probe].change)+choices(g.rows.map(f=>f.after),order);
    case 'process':
      return !g.at?question('工序被调换了。逐步上移，恢复示范顺序。')+
        `<div class="options steps">${g.order.map((j,i)=>`<div><b>${i+1}</b><span>${esc(g.rows[j].label)}<small>${esc(g.rows[j].change)}</small></span>${button('↑ 上移','up',i,false,!i)}</div>`).join('')}</div>`+commit('试走完整流程'):
        question('刚完成「'+g.rows[g.probe].label+'」，应该观察到什么？')+
        choices(g.rows.map(f=>f.after || f.detail),order);
    case 'link': {
      const f=g.rows[step];
      return question('这里发生了什么变化？')+`<div class="change chain"><b>${esc(f.before)}</b><span>？</span><b>${g.revealed?esc(f.after):button('揭开结果','reveal',0)}</b></div>`+
        choices(g.rows.map(r=>r.change),order);
    }
    case 'pairs':
      return question(g.left<0?'先在左栏选一条依据。':'再从右栏找到对应结论。')+`<div class="pairing board">${[g.sequence,order].map((ids,col)=>
        `<div>${ids.map(i=>button((g.marked.includes(i)?'✓ ':'')+g.rows[i][col?'result':'value'],col?'choose':'left',i,!col && g.left===i,g.marked.includes(i) || (col && g.left<0))).join('')}</div>`).join('')}</div>`;
    case 'compare':
      return !g.at?question('选两组记录，找出可以对照的条件。')+
        `<div class="options">${g.rows.map((r,i)=>button(r.value,'mark',i,g.marked.includes(i))).join('')}</div>`+commit('查看两组结果'):
        question('哪些条件发生了变化？能否直接比较？')+g.compare.map(j=>scenario(g.rows[j].value+' → '+g.rows[j].result)).join('')+
        field('text','我的比较依据')+commit('记录比较');
    case 'evidence':
      return question('点选一处或多处原文作为依据，再选出匹配的判断。')+
        `<div class="source-text">${excerpts(g.rows[step].value).map((x,i)=>button(x,'mark',i,g.marked.includes(i))).join('')}</div>
        <small>已标出 ${g.marked.length} 处　·　再点一次取消</small>
        <div class="options">${order.map(i=>button(g.rows[i].result,'choose',i,false,!g.marked.length)).join('')}</div>`;
    case 'checklist':
    case 'testcase':
    case 'cite': {
      const [select,first,second]={
        checklist:['选出一处需要停下检查的操作。','怎样判断这一步做到了？','如果不符合要求，怎么调整？'],
        testcase:['点选一处容易出错的条件。','写出一个边界输入和预期结果。','用什么相邻输入复查？'],
        cite:['标出能支持判断的一处细节。','这条证据支持什么判断？','它还不能说明什么？'],
      }[g.type];
      return !g.at?question(select)+`<div class="source-text">${excerpts(g.source).map((x,i)=>button(x,'mark',i,g.marked.includes(i))).join('')}</div>`+commit('摘录这一处'):
        question(first)+scenario(g.records[0])+field('text',first)+field('why',second)+commit('保存记录');
    }
    case 'directions':
      return `<small>模拟对话　·　练习路线仅用于听说</small>`+
        (g.at?chat('我',g.records.at(-1),true):'')+
        `<div class="play-question">${chat(g.at?'路人':'任务',step.prompt)}</div>`+
        (g.reply?chat('刚才的回应',g.reply,true):'')+choices(step.options);
    case 'dialogue':
      return question(step)+task()+g.records.map((line,i)=>chat(i?'乙':'甲',line,!i)).join('')+field('text','我的台词')+commit('说完这一句');
    case 'poster': {
      const poster=(version,live)=>`<div class="sheet palette-${Number(version.palette)} ${version.emphasis?'focus-text':''}" ${live?'id="play-sheet"':''}>
        <small>${live?(g.at?'修改版':'实时预览'):'第一版'}</small>
        <strong>${esc(version.headline || '主标题')}</strong><span>${esc(version.text || '想让读者记住的信息')}</span></div>`;
      const reference=s.lab?.kind==='simulation'?`<small>可用的实验素材</small><p>${esc(s.frames[0].label)}　${esc(s.frames[0].detail)}</p>`:'';
      return question(g.at?'让读者更快看到重点，修改一处并说明理由。':'输入两条文案，选择配色和阅读顺序。')+task()+reference+
        `<div class="posters">${g.first?poster(g.first,false):''}${poster(g,true)}</div>
        <div class="editor">${field('headline','主标题',1)}${field('text','重点信息',1)}</div>`+
        board(colors.map((c,i)=>button(c,'palette',i,g.palette===i)).join(''))+
        board(['标题优先','重点信息优先'].map((c,i)=>button(c,'emphasis',i,g.emphasis===i)).join(''))+
        (g.at?reason():'')+commit(g.at?'保存两版':'保留初稿');
    }
    case 'revision':
      return question(g.at?(s.plan?.path?.check || '修改一处，对照两版写下理由。'):(s.plan?.path?.action || '先写一个片段，下一轮再改。'))+task()+
        (g.at?scenario('初稿　'+g.first.text):'')+field('text',g.at?'修改版':'我的初稿',3)+(g.at?reason():'')+commit(g.at?'保存两版':'保留初稿');
    case 'budget': {
      const left=(g.at?5:6)-g.units.reduce((x,y)=>x+y,0);
      return question(g.at?'计划有变！工时减至 5 小时，验证至少占 2 小时。':'为你的方案分配 6 小时，每项至少 1 小时。')+
        task()+(g.at?scenario('初版　'+g.records[0]):'')+field('text','准备试行的方案',1)+
        `<div class="row"><small>模拟工时　·　每项至少 1 小时</small><b>${left<0?'超出 '+(-left):'剩余 '+left} 小时</b></div>
        <div class="options steps">${jobs.map((name,i)=>`<div><span>${name}</span>${button('−','minus',i,false,g.units[i]===0)}<b>${g.units[i]} h</b>${button('＋','plus',i,false,left<=0)}</div>`).join('')}</div>`+
        (g.at?reason():'')+commit(g.at?'提交调整':'确定分工');
    }
    default: {
      const f=s.facts.find(r=>r.id===s.plan?.focusId) || s.facts[0];
      return question(step)+scenario(f?f.title+'　'+f.detail:s.goal)+(g.at?scenario(g.records[0]):'')+field('text','我的讲解')+commit('记下讲解');
    }
  }
}
