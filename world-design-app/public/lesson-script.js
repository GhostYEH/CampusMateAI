import { sentences } from './lesson-speech.js';
import { measurement, searchSteps } from './classroom-models.js';
import { activityFor } from './lesson-activities.js';

// The same script is used by old published courses, newly authored courses and
// offline lessons. A cue points to a named area on a page, never a model selector.
export function cues(text, target, focus = '') {
  return sentences(text).map(line=>({line,target,focus}));
}

export function lecturePages(s) {
  const pages = [{
    tag:'引入', title:'从一个问题开始', heading:s.hook, body:s.goal.replace(/^学生能/,'学完你就能'),
    cues: [...cues(s.hook,'hook'),...cues(s.goal.replace(/^学生能/,'学完这节课，你就能'),'goal')],
  }];
  const outcome=s.plan?.stages?.find(r=>r.tab==='work');
  if(outcome) {
    const key=s.facts.find(f=>f.id===s.plan.focusId)?.title;
    pages[0].roadmap=(key?'今天重点看「'+key+'」。':'')+'最后用'+outcome.minutes+'分钟完成一份'+outcome.title+'，再逐条自查。';
    pages[0].cues.push(...cues(pages[0].roadmap,'roadmap'));
  }
  const seen = new Set();
  for (const [i,f] of s.facts.entries()) {
    if (!f.detail || seen.has(f.detail)) continue;
    seen.add(f.detail);
    const spoken = s.narration?.[f.id];
    const key = spoken?.focus || (f.detail.includes(f.title) ? f.title : '');
    const detail = spoken?.speech || f.detail;
    pages.push({
      tag:'知识点 '+(i+1), pointId:f.id, title:f.title, heading:f.title, body:f.detail, key,
      cues: cues(detail, 'concept', key),
    });
  }
  if (!s.narration || Object.keys(s.narration).length === 0) {
    const explanation = s.explanation.filter(text=>!seen.has(text));
    if (explanation.length) pages.push({
      tag:'串联', title:'把原理连起来', heading:'把原理连起来', body:explanation.join('\n'),
      cues:explanation.flatMap((line,i)=>cues(line,'principle'+i)),
    });
  }
  if (s.example && !seen.has(s.example)) {
    const parts=sentences(s.example,74);
    for (let start=0; start<parts.length; start+=3) {
      const lines=parts.slice(start,start+3);
      const heading=start ? '继续推演' : '把原理用在一个例子里';
      pages.push({
        tag:'例题', title: start ? '例题 · '+(1+start/3) : '跟着老师推理', heading, body:lines.join('\n'),
        cues:lines.flatMap((line,i)=>cues((!start && !i ? '来看这个例子。' : '')+line,'example'+i)),
      });
    }
  }
  return pages;
}

export function demoCues(s,i) {
  const f=s.frames[i], lab=s.lab;
  if (lab?.kind==='simulation') {
    const x=f.value ?? lab.values[i%lab.values.length];
    if (lab.model==='binary') {
      const {lo,hi,mid,answer}=searchSteps(x)[f.step || 0];
      return [...cues(`目标是${x}。当前从${lo}到${hi}，正中间取${mid}。`,'figure'),
        ...cues([`${mid}太大，右边也都太大。右端点移到${mid-1}。`,'中点就是目标，查找结束。',
          `${mid}太小，左边也都太小。左端点移到${mid+1}。`][answer],'detail')];
    }
    const result=measurement(lab.model,x);
    const observation = `${lab.variable}取${x}${lab.inputUnit || ''}，${result.startsWith(lab.observable) ? '' : (lab.observable || '结果')+'是'}${result}。`;
    const previous = s.frames[i-1]?.value ?? lab.values[i-1];
    const guide = {
      'ohm-current':'看电流表。电压保持六伏，用六除以电阻，就能得到电流。',
      'pendulum-period':'看摆球从一侧出发，再回到同一位置。一次完整往返所用的时间，就是周期。',
      'sliding-friction':'看滑块停在刻度尺的哪里。每次释放时初速度相同，只改变摩擦系数。',
      slope:'看图像经过横坐标为二的点。斜率变化时，纵轴上的截距保持不变。',
      quadratic:'看开口的方向和宽窄。把横坐标二代入，纵坐标就是系数的四倍。',
      rank:'比较两个列向量。它们的第一个分量都是一，能否重合取决于第二个分量。',
      mean:'注意横线的位置。前四个数的和是十四，加上第五个数再除以五，得到平均数。',
    };
    const before= i===0 ? guide[lab.model] || lab.controls :
      `这次，${lab.variable}从${previous}变成${x}${lab.inputUnit || ''}。对照上一组的${measurement(lab.model,previous)}，看结果有什么变化。`;
    return [...cues(before,'figure'),...cues(observation,'detail',measurement(lab.model,x)),
      ...(i===s.frames.length-1 && lab.explanation ? cues(lab.explanation,'figure') : [])];
  }
  if (f.before && f.after) return [
    ...cues(f.before,'before'),...cues(f.change,'change'),...cues(f.after,'after'),...cues(f.detail,'detail'),
  ];
  return [...cues(f.label,'figure'),...cues(f.detail,'detail')];
}

// Local review uses only published material. Do not reveal choices or
// predictions to a learner still working on an interactive question.
export function reviewFor(s,{tab,question='',quizIndex,frame,trial,task,point}) {
  if (tab==='work') return s.plan.work.hint;
  if (task?.need && (tab==='quiz' || tab==='review')) return s.quizzes[quizIndex].hint;
  if (task?.need && tab==='game') return task.instruction;
  if (task?.need && tab==='lab') {
    if (s.lab.model==='binary') return task.instruction+'先比较大小，再排除不可能的那一边。';
    return [s.lab.controls,s.lab.prompt,task.instruction].filter(Boolean).join(' ');
  }
  if (tab==='demo' && s.frames[frame]) return demoCues(s,frame).map(c=>c.line).join(' ');
  if (tab==='lab' && trial?.revealed) return s.lab.explanation || s.lab.trials?.[trial.index]?.reason || s.remedy;
  const pairs=new Set([...question.toLowerCase().matchAll(/(?=([\p{L}\d]{2}))/gu)].map(m=>m[1]));
  let best=0, match;
  for (const f of s.facts) {
    const title=f.title.toLowerCase(),detail=f.detail.toLowerCase();
    let score=f.title===point ? 1 : 0;
    for (const pair of pairs) score+=title.includes(pair) ? 3 : detail.includes(pair) ? 1 : 0;
    if (score>best) { best=score; match=f; }
  }
  if (match) return s.narration?.[match.id]?.speech || match.detail;
  return s.remedy || s.example;
}

export function requiredTabs(lesson,tabs) {
  const optional=new Set(lesson.plan?.stages?.filter(s=>s.optional).map(s=>s.tab));
  return tabs.filter(t=>!optional.has(t));
}

// Every forward control, including the voice player, follows this same route.
export function taskFor(args) {
  const {lesson,state,tabs,tab}=args;
  const task=baseTask(args);
  if (!lesson.plan || tab==='recap' || ['trial','more'].includes(task.next)) return task;
  const pending=requiredTabs(lesson,tabs).filter(t=>t!==tab && t!=='recap' && !state.done.includes(t));
  const resume=state.practiceReturn?.via===tab && pending.includes(state.practiceReturn.to) && state.practiceReturn.to;
  task.next=resume || pending.find(t=>tabs.indexOf(t)>tabs.indexOf(tab)) || pending[0] || 'recap';
  if (tab==='quiz' && state.missed?.[0] && task.need) task.instruction=lesson.plan.rescue;
  if (tab==='lab' && !task.need) task.instruction='核对记录，试着说清各组结果为什么不同。';
  return task;
}

function baseTask({tab, lesson:s, state, tabs, index, frame, trial, game, quizIndex, selected, pages}) {
  const pending = requiredTabs(s,tabs).find(t=>!state.done.includes(t) && t!=='recap');
  const q=s.quizzes[quizIndex];
  const lab=s.lab;
  const groups=(lab?.values || lab?.trials || []).length;
  const runs=Object.keys(state.runs).length;
  const first=tabs.find(t=>t!==tab && t!=='intro' && !state.done.includes(t)) || 'recap';
  switch (tab) {
    case 'intro': return { title:pages[index].title, counter:`讲解 ${index+1} / ${pages.length}`, next:'demo',
      instruction:!index ? '先想一想开场问题，再跟着老师看原理和例题。' : pages[index].key ?
        `留意「${pages[index].key}」。听完后，试着用自己的话解释它。` :
        pages[index].tag==='例题' ? '跟着高光逐步推理。先猜下一步，再听老师的解释。' : '留意高光标出的条件和结论。没听懂时可重听，或向助教提问。' };
    case 'demo': return {title:s.frames[frame].label,counter:`演示 ${frame+1} / ${s.frames.length}`,
      instruction:lab?.kind==='simulation' ? '留意每次改变的条件和读数。接下来要由你预测。' : '比较变化前后的信息，想一想为什么。',next:tabs[tabs.indexOf('demo')+1]};
    case 'quiz':
    case 'review': {
      const passed=selected===q.answer;
      const more=tab==='review' && quizIndex<s.quizzes.length-1;
      return {title:passed ? '答对了，听听依据' : selected<0 ? '轮到你来判断' : '对照提示再试一次',
        counter:`第 ${quizIndex+1} / ${s.quizzes.length} 题`,need:!passed,
        instruction:passed ? '留意这一题的判断条件。' : '选择一个答案。回答正确后再继续，不会自动代答。',
        next:more?'more':tab==='quiz' && lab && !state.done.includes('lab')?'lab':first};
    }
    case 'lab': return { title:trial.revealed ? '对照预测和结果' : lab.model==='binary' ? '缩小查找范围' : lab.trials ? '选择符合材料的判断' : '先预测，再看读数',
      counter:`已记录 ${runs} / ${groups} 组`,need:!trial.revealed,
      instruction:trial.revealed ? (runs===groups ? (lab.trials?'各组已记录，接下来试试挑战。':'各组已记录，可展开自由实验或继续挑战。') : '对照这次的结果，再进行下一组。')
      : lab.model==='binary' ? `目标是 ${lab.values[trial.index]}。比较高亮的中点，再选择下一步。` :
        `第 ${trial.index+1} 组。${lab.trials?'阅读材料，根据证据选择理由。':'改变'+lab.variable+'，选择你预计的结果。'}`,
      next:runs<groups ? 'trial':(tabs.find(t=>['game','review'].includes(t) && !state.done.includes(t)) || 'recap') };
    case 'game': {
      const finished=game.at===game.sequence.length;
      if(game.mode==='subject') {
        const a=activityFor(s);
        return {title:finished?'挑战完成':a.title,counter:`已完成 ${game.at} / ${game.sequence.length} 轮`,
          instruction:finished?a.checkpoint:a.action,need:!finished,next:tabs.includes('review') && !state.done.includes('review')?'review':'recap'};
      }
      return {title:finished?'挑战完成':game.order?'还原演示顺序':'给案例分类',counter:`通过 ${game.at} / ${game.sequence.length} 张`,
        instruction:finished ? '回忆判断依据，把它用到新情境。' : game.order ? '按先后顺序选出对应的演示画面。' : '每张卡片选一个类别。答错后根据反馈重新判断。',
        need:!finished,next:tabs.includes('review') && !state.done.includes('review') ? 'review':'recap'};
    }
    case 'work': {
      const submitted=state.done.includes('work');
      return {title:submitted?'已保存本次作品':'该你独立试一试了',counter:submitted?'自查完成':'独立任务',
        instruction:submitted?'在课堂回顾中可以重看并修改作品。':'先写回答，再逐条自查。保存后才会继续播放。',need:!submitted,next:'recap'};
    }
    case 'recap': return {title:pending?'还有环节未完成':'带着结论去实践',counter:'课堂小结',next:pending || 'world',
      instruction:pending ? '回到尚未完成的环节，补上学习记录。' : s.itinerary?.length ? '进入 3D 世界，按 T 选主课，找到导师后按 E。' : s.route || '进入 3D 世界与导师对话。'};
  }
}

// Only the dialogue's own text is narrated. Map interactions and submissions
// are explicitly excluded from the list of pages that can advance by voice.
export function dialoguePage(teaching, live) {
  if (!live?.dialogueOpen || live.workspaceOpen) return null;
  const lesson=teaching.lessons.find(l=>l.lessonId===live.lessonId);
  const step=lesson?.steps[live.stepIndex];
  if (!step || step.kind!==live.stepKind) return null;
  const kind=step.kind;
  const page=live.pageIndex;
  const signature=[live.worldId,live.lessonId,live.stepIndex,page,live.checkPassed,live.checkAttempts,
    live.hintsUsed,live.applicationDone,live.lessonCompleted].join('|');
  let text=(step.pages || step.lines || step.paragraphs || step.points || [])[page];
  const allowed=['introduction','concept','worked_example'].includes(kind);
  const advance=Boolean(text && allowed && !live.lessonCompleted &&
    (page+1<live.pages || live.stepIndex+1<lesson.steps.length));
  if (kind==='knowledge_check') {
    const hint=step.hints?.[Math.min(live.hintsUsed,step.hints.length)-1];
    text=live.checkPassed ? '答对了。按回车键查看实践任务。' :
      hint ? '听听这个提示。'+hint : live.checkAttempts ? '再看一下题目中的条件。需要提示时按 H 键。' :
        step.prompt+'请先选择答案，再按回车键提交。';
  }
  if (kind==='application') text='按回车键离开对话。'+(step.guidance || '按照任务指引前往实践点。');
  if (kind==='summary') text=step.points?.join(' ') || text;
  const studio=teaching.studio;
  const fact=studio.facts?.find(f=>text?.includes(f.detail));
  const explanation=studio.narration?.[fact?.id]?.speech;
  const lines=step.stepId==='observation' && studio.frames?.[page] ?
    demoCues(studio,page).map(c=>c.line) : sentences(explanation || text || step.title);
  return {signature,lines,advance,title:step.title,teacher:step.speaker || lesson.title};
}

// The classroom reads map progress but never writes evidence or game saves.
export async function readMapSave(worldId) {
  const response=await fetch('/api/saves/save-'+worldId+'?worldId='+worldId,{cache:'no-store',signal:AbortSignal.timeout(5000)});
  if (response.status===404) return null;
  if (!response.ok) throw Error('存档暂时不可用');
  const {state}=await response.json();
  if (state?.worldId!==worldId) throw Error('存档与当前世界不符');
  return state;
}
export function mapProgress(studio,saved) {
  const entries=new Map(), completed=new Set();
  for (const {lessonId} of studio.itinerary || []) {
    const item=saved?.learning?.summary?.lessons?.[lessonId] || saved?.flags?.['teach.progress.'+lessonId];
    if (!item) continue;
    entries.set(lessonId,item);
    if (item.completed) completed.add(lessonId);
  }
  const id=saved?.flags?.['teach.active'];
  const pending=entries.has(id) && !completed.has(id) ? id : [...entries.keys()].find(k=>!completed.has(k));
  const active=entries.get(pending);
  const live=active ? {lessonId:pending,applicationDone:active.applicationDone,
    stationMode:active.stage==='application' ? 'ready' : undefined} : null;
  return {entries,completed,live};
}
export function missionHint(studio,live,completed = new Set()) {
  const stops=studio.itinerary || [];
  const active=stops.find(s=>s.lessonId===live?.lessonId);
  const stop=active && !live.lessonCompleted ? active : stops.find(s=>!completed.has(s.lessonId) && s.lessonId!==active?.lessonId);
  if (live?.dialogueOpen && live.stepKind==='summary') return {title:'回顾要点',body:live.lessonCompleted ? '回顾结束后按 Enter 关闭。' : '听完回顾后按 Enter 完成本节。'};
  if (!stop) return {title:'地图回顾',body:stops.length ? '地图课程已完成，可在课堂中回顾。' : studio.route || studio.goal};
  const title=stop===stops[0] ? '主课' : '支线';
  if (stop!==active) return {title:title+' · 找导师',body:`按 T 选「${stop.title}」前往${stop.teacher}身边，按 E 开课。`};
  if (live.workspaceOpen) return {title:'现场操作',body:'按面板要求操作，提交后查看反馈。'};
  if (live.applicationDone) return {title:'回到导师处',body:`按 T 返回${stop.teacher}身边，按 E 听总结。`};
  if (live.dialogueOpen && live.stepKind==='application') return {title:'实践已解锁',body:`按 Enter 离开对话，用 M 找「${stop.location}」。`};
  if (live.stationMode==='ready') return {title:'前往实践点',body:`按 M 找「${stop.location}」，到设施前按 E。`};
  if (!live.dialogueOpen) return {title:'继续上课',body:`按 T 前往${stop.teacher}身边，按 E 接着学。`};
  if (live.stepKind==='knowledge_check') return live.checkPassed ?
    {title:'检查通过',body:'按 Enter 查看实践任务。'} : {title:'等待作答',body:'用数字键选择答案，Enter 提交，H 查看提示。'};
  return {title:live.stepTitle || title,body:'聆听讲解，按 Enter 可前往下一页。'};
}
