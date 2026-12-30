import assert from "node:assert/strict";
import { test } from "node:test";
import { generateLesson, lessonBook, openLessonBook, progress, quiz, startLeverExample, startSession } from "../src/features/classroom/session.mjs";
import { exampleLesson, examples } from "../src/features/classroom/examples.mjs";
import { compileStudy, generateStudy } from "../../iot-lab/study-generator.mjs";
import { studyPlan } from "../../iot-lab/public/study-plan.mjs";
import { scaleTicks } from "../../iot-lab/public/measure-scale.mjs";
import { ranges } from "../../world-design-app/public/classroom-models.js";
import { markerPositions, readVisual } from "../../world-design-app/public/course-visual.js";
import { illustrateLesson, picturedPages } from "../../architecture/ai-learning-loop/course/lesson-illustration.mjs";

const cards = [
  { title:"两条边", body:"等腰三角形有两条等长的腰。", example:"两条腰都是五厘米。", drawing:"画两条腰等长的三角形。" },
  { title:"两个角", body:"两条腰对应的底角相等。", example:"顶角为直角时，两底角均为四十五度。", drawing:"" },
];
const question = (question,right,wrong) => ({ question, right, wrong, why:"根据两条腰的长度判断。" });
const draft = {
  cards, goal:"比较三角形的边长", pitfall:"只看方向容易误判。",
  warm:question("边长五、五、六，哪两条相等？","两条五","五和六"),
  game:{mode:"rounds",prompt:"根据三个边长，判断有没有两条边相等。",steps:[
    {text:"三、三、四",right:"有",wrong:"没有",why:"两条边长为三。"},
    {text:"六、八、十",right:"没有",wrong:"有",why:"三个长度都不同。"},
    {text:"五、五、八",right:"有",wrong:"没有",why:"两条边长为五。"},
  ]},
  transfer:question("边长四、五、六，是否有等长边？","没有","有"),
  recall:"怎么辨认等腰三角形？",reference:"找出两条长度相等的边。",next:"三角形的内角和",
};
const input = {topic:"怎样认出等腰三角形",level:"practice",notes:"私有笔记标记"};
const paths = [
  {fill:"sand",d:"M 20 160 L 160 20 300 160 Z"},
  {fill:"none",d:"M 81 88 L 96 103 M 225 102 L 240 87"},
];
const picture = {page:1,title:"两条等长的腰", paths,
  points:[{x:90,y:90,label:"等长",note:"图中相同记号表示长度相等。"}]};
const signal = new AbortController().signal;

test("an unfamiliar lesson uses its own brief after the blind review, and survives export and re-import", async () => {
  const plan = compileStudy(input,draft);
  const answers = plan.activities.flatMap(a => a.interaction.params.turns?.map(t => t.answer)
    ?? [a.interaction.params.options.findIndex(o => o.correct)]).map(i => "AB"[i]);
  const steps = [];
  const result = await generateStudy(input, async ({schema, user}) => {
    const keys = schema.properties;
    if (keys.cards) { steps.push("lesson"); return draft; }
    if (keys.answers) { steps.push("blind"); return { answers,issue:"" }; }
    if (keys.issue) { steps.push("review"); return {issue:""}; }
    assert(keys.pictures);
    steps.push("illustration");
    assert(!user.includes(input.notes) && !user.includes(draft.transfer.question));
    assert.deepEqual(JSON.parse(user).pages,[{...cards[0],page:1}]);
    return {pictures:[{...picture,src:"https://invalid.invalid/",command:"rotate"}]};
  }, signal);
  assert.deepEqual(steps,["lesson","blind","review","illustration"]);
  assert.deepEqual(result.activities,plan.activities);
  assert.deepEqual(result.capabilities,[]);
  assert.deepEqual(result.cards[0].visual,readVisual(picture));
  assert(!result.cards[1].visual);
  assert(!JSON.stringify(result).includes("drawing"));
  assert.deepEqual(studyPlan(JSON.parse(JSON.stringify(result))),result);
  const state = startSession(result);
  const attempt = progress(state,{type:"choose",index:quiz(result.activities[0]).answer});
  assert.deepEqual(progress(attempt,{type:"advance"}).plan.cards,result.cards);
});

test("a planner can leave all pages text-only, including for a visual subject", async () => {
  const lesson = {...draft, cards:cards.map(c=>({...c,drawing:""}))};
  const plan = compileStudy(input,lesson);
  assert.equal(await illustrateLesson(plan,lesson,()=>assert.fail("unexpected illustration request"),signal),plan);
  const opts = {provider:"online",signal,chat:async (prompt,{onChunk,onDone})=>{
    assert(prompt.includes(input.topic)); onChunk(JSON.stringify(lesson)); onDone();
  }};
  assert.deepEqual((await generateLesson(input,opts)).plan.cards,plan.cards);
});

test("web and terminal books are interchangeable and do not carry the learner's state",async()=>{
  for (const {topic} of examples) {
    const session = startSession(exampleLesson(topic));
    const book = lessonBook({...session,notes:"private notes",reflection:"mine",practice:[1]});
    assert.deepEqual(book,studyPlan(book));
    assert.deepEqual(book.capabilities,[]);
    assert(!("notes" in book || "reflection" in book || "practice" in book));
    const opened = await openLessonBook(new Blob(["\uFEFF"+JSON.stringify(book)]));
    assert.deepEqual(opened.plan.cards,session.plan.cards);
    assert.equal(opened.imported,true);
    assert.equal(opened.stage,0);
    assert.equal(opened.readings,null);
  }
  const lever = startLeverExample();
  const packed = {...lessonBook(lever),readings:[{value:5,result:-1}],notes:"private"};
  const imported = await openLessonBook(new Blob([JSON.stringify(packed)]));
  assert.deepEqual(imported.readings,lever.readings);
  assert(!("notes" in imported.plan));
  await assert.rejects(openLessonBook(new Blob(["{}"])),/课程包/);
  await assert.rejects(openLessonBook({size:12e6+1}),/12 MB/);
});

test("streaming authoring draws only the chosen page; a bad reply or unavailable illustrator cannot block a lesson", async () => {
  for (const output of [{pictures:[picture]}, {pictures:[{...picture,page:2}]}, null]) {
    let calls=0;
    const chat = async (prompt,{onChunk,onDone})=>{
      if (++calls===1) {
        onChunk(JSON.stringify(draft)); onDone(); return;
      }
      assert(!prompt.includes(input.notes));
      if (!output) throw Error("offline");
      onChunk(JSON.stringify(output)); onDone();
    };
    const session=await generateLesson(input,{provider:"online",signal,chat});
    assert.equal(calls,2);
    assert.equal(!!session.plan.cards[0].visual,output?.pictures[0].page===1);
    assert(!session.plan.cards[1].visual);
  }
  const controller = new AbortController();
  await assert.rejects(illustrateLesson(compileStudy(input,draft),draft,async ()=>{
    controller.abort(); return {pictures:[picture]};
  },controller.signal),{name:"AbortError"});
  const reviewed = compileStudy(input,draft);
  const fallback = await illustrateLesson(reviewed,draft,async ()=>{
    throw new DOMException("deadline","TimeoutError");
  },new AbortController().signal);
  assert.equal(fallback,reviewed);
});

test("drawings follow page IDs and actual wording, not array order or topic names", () => {
  const pages=cards.map((c,i)=>({...c,page:i+1}));
  const second={...picture,page:2,title:"观察角",points:[{...picture.points[0],label:"底角"}]};
  const results=picturedPages({pictures:[second,picture]},pages);
  assert.equal(results.get(2).title,second.title);
  assert.equal(results.get(1).title,picture.title);
  assert.equal(picturedPages({pictures:[picture,picture]},pages).size,0);
  assert.equal(picturedPages({pictures:[{...second,page:1}]},pages).size,0);
  assert.equal(picturedPages({pictures:[{...picture,points:[]}]},pages).size,0);
  assert.equal(picturedPages({pictures:[picture]},[{page:1,title:"词语辨析",body:"语境中判断动词的含义。"}]).size,0);
  const bilingual={...picture,points:[
    {...picture.points[0],label:"侧面观察"},
    {...picture.points[0],label:"侧面",x:150},
    {...picture.points[0],label:"wing",x:215},
  ]};
  const [result]=picturedPages({pictures:[bilingual]},[{page:1,body:"从侧面看鸟的翅膀。",example:"Wing 是翅膀。"}]).values();
  assert.deepEqual(result.points.map(p=>p.label),["侧面","Wing"]);
});

test("a malicious drawing or URL is removed without dropping the reviewed card", () => {
  const plan=compileStudy(input,draft);
  for (const d of ["M 2 4","M 0 0 Z","M 0 0 L 321 45","m 1 2 l 1 2","M 0 0 L 9 1.888","M 10 20 L 30 0\"/><script/>","M 0 0 "+ "L 4 5 ".repeat(100)]) {
    assert.equal(readVisual({...picture,paths:[paths[0],{fill:"none",d}]}),null);
  }
  for (const visual of [{src:"https://invalid.invalid/"},{...picture,title:"<svg>"},{...picture,paths:Array(37).fill(paths[0])},
    {...picture,paths:[paths[0],{...paths[1],fill:"url(#svg)"}]}]) {
    plan.cards[0].visual=visual;
    assert(!studyPlan(plan).cards[0].visual);
    assert(!startSession(plan).plan.cards[0].visual);
  }
  const p=picture.points[0];
  const safe=readVisual({...picture,points:[p,{...p,x:NaN},{...p,note:"javascript:alert()"}]});
  assert.deepEqual(safe.points,[p]);
  assert.equal(safe.paths[0].d,"M 20 160 L 160 20 L 300 160 Z");
  assert.deepEqual(readVisual(safe),safe);
  const marks=markerPositions([p,{x:320,y:0}]);
  assert(Math.hypot(marks[0].x-p.x,marks[0].y-p.y)>25);
  assert(marks[1].x<=302 && marks[1].y>=18);
});

test("annotations use the clear upper margin only if names and authored paths fit", () => {
  const points = [{ x: 68, y: 98, label: "入口" }, { x: 274, y: 100, label: "出口" }];
  const low = [{ d: "M 0 0 L 320 0 L 320 170 L 0 170 Z" }, { d: "M 10 94 L 270 78" }];
  const original = structuredClone(points);
  const margin = markerPositions(points, low);
  assert(margin.every((p, i) => p.named && p.x === points[i].x && p.y < 78));
  assert.deepEqual(points, original);
  // An upper curve, an edge anchor or a collision falls back to numeric pins.
  assert.deepEqual(markerPositions(points, [...low, { d: "M 10 72 Q 140 8 200 72" }]), markerPositions(points));
  for (const x of [4, 96]) {
    const close = [points[0], { ...points[1], x }];
    assert.deepEqual(markerPositions(close, low), markerPositions(close));
  }
});

test("scale graduations stay on the selectable step including dense imported measurements",()=>{
  for (const range of [...Object.values(ranges),[0.1,1.1,0.001]]) {
    const [min,max,step]=range, ticks=scaleTicks(range);
    assert(ticks.length<=74);
    assert.deepEqual([ticks[0].value,ticks.at(-1).value],[min,max]);
    assert(ticks[0].major && ticks.at(-1).major);
    for (const tick of ticks) {
      const steps=(tick.value-min)/step;
      assert(Math.abs(steps-Math.round(steps))<1e-6);
      assert(Math.abs(min+(max-min)*tick.position/100-tick.value)<1e-6);
    }
  }
});
