import { R, P, S, D, slotsOf, buildInterior, libraryFurniture, labFurniture } from "./common.mjs";

export const academy = {
  templateId: "tpl.academy",
  prefix: "academy",
  worldId: "world.template.academy",
  title: "河湾学院",
  englishTitle: "Riverbend Academy",
  theme: "低饱和校园绿 + 象牙石回廊 + 青绿玻璃；一座围绕中央庭院组织教学设施的研究学院。",
  premise: "河湾学院把知识保存在庭院、图书馆与研究中心的回廊里。你是新到任的课程编排员，需要先走通学院的基础空间，再把不同课程的知识点安置到合适的知识槽。",
  identity: "一座可步行、可进入两座建筑、可与五位角色交谈的校园型基础世界；三条教学支路分别承载记忆、实验与论辩三类知识槽。",
  story: "学院正在为下一学期腾出新的教学空间。院长要求你先完成空间自检：找到引导员、查看地图碑、点亮三处知识槽，最后在学士塔完成模板校准。",
  playerRole: "课程编排员",
  conflict: "空置的教学空间无法直接开课，必须先被知识槽校准。",
  motivation: "每点亮一处知识槽，学院回廊就恢复一段灯光。",
  tone: "温暖、明亮、略带学院的秩序感。",
  audience: "本科与高中后段学习者；适合数学、语言、法律、商科、教育、人文等课程。",
  grammar: "grammar.academy",
  biome: "biome.campus-green",
  subjectAreas: ["mathematics", "language-literature", "law-politics", "business-economics", "education-psychology", "humanities-history", "other"],
  colors: { skyTop: "#6E9C94", skyHorizon: "#F1E4CB", ground: "#C9D6B4", path: "#E8DDC4", structure: "#EADCC4", accent: "#288278", gold: "#C67F2D", regionDefault: "#E4D8BE" },
  regions: [
    R("south-gate", "南门草坪", "story", [-14, 14, 34, 48], "#CFE3B4", "不承载新知识；完成移动、对话、地图三项操作。", "出生点、任务板、引导 NPC。"),
    R("central-quad", "中央庭院", "hub", [-18, 18, 6, 32], "#E9DFC4", "方向枢纽；用方尖碑提示三条教学支路。", "地图碑、引导员、主路分叉。"),
    R("library-court", "图书馆前庭", "teaching", [-50, -22, -2, 22], "#DCE6C6", "承载记忆、论证、结构类知识槽。", "图书馆入口、档案知识槽。"),
    R("research-court", "研究中心前庭", "teaching", [22, 50, -2, 22], "#D8E2D0", "承载关系、参数、流程类知识槽。", "研究中心入口、实验知识槽。"),
    R("open-lecture", "露天讲堂", "teaching", [-18, 18, -22, 4], "#E6DABE", "承载论辩、态度、反思类知识槽。", "露天讲堂、论辩知识槽、NPC 活动区。"),
    R("bachelor-tower", "学士塔庭院", "climax", [-16, 16, -48, -24], "#EDE2CC", "综合校准；要求前三槽全部点亮。", "终审终端、钟塔地标。"),
    R("east-extension", "东侧扩建台地", "extension", [34, 52, -44, -28], "#D8CFB9", "预留扩展地块；WorldPatch 新增区域从这里接入。", "扩展标记、未来新教学簇。")
  ],
  paths: [
    P("path.main", "学院主轴", "main", 7, [[0, 48], [0, 34], [0, 6], [0, -24], [0, -31]], "south-gate", "bachelor-tower"),
    P("path.library", "图书馆支路", "secondary", 5, [[0, 24], [-22, 24], [-36, 24], [-36, 16]], "central-quad", "library-court"),
    P("path.research", "研究中心支路", "secondary", 5, [[0, 24], [22, 24], [36, 24], [36, 16]], "central-quad", "research-court"),
    P("path.ring", "回廊环路", "secondary", 4, [[18, 10], [18, -14], [-18, -14], [-18, 10]], "research-court", "library-court"),
    P("path.lecture", "讲堂小径", "secondary", 4, [[-8, -4], [-12, -4]], "central-quad", "open-lecture"),
    P("path.extension", "扩建便道", "service", 4, [[16, -30], [34, -32]], "bachelor-tower", "east-extension")
  ],
  buildings: [
    { key: "library", id: "building.library", name: "河湾图书馆", prefab: "arch.library-01", center: [-36, 10], size: [14.1, 10.5], height: 6.1, interior: "library-hall", entrance: [-36, 15.6], facing: "south", theme: "两层石木图书馆；一层是开架阅览与珍本展示。", color: "#FFF6E4" },
    { key: "research", id: "building.research", name: "课程研究中心", prefab: "arch.research-center-01", center: [36, 10], size: [14.1, 10.5], height: 8.4, interior: "research-hall", entrance: [36, 15.6], facing: "south", theme: "带玻璃中庭的研究中心；一层是课程分析厅。", color: "#EAF2E8" },
    { key: "kiosk", id: "building.gate-kiosk", name: "南门值守亭", prefab: null, center: [-8, 41], size: [5, 4], height: 3.2, interior: null, entrance: [-8, 39], facing: "south", theme: "木质值守亭，挂学院徽记。", color: "#FFF0D6" },
    { key: "tower", id: "building.bachelor-tower", name: "学士钟塔", prefab: "arch.tower-01", center: [0, -36], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -32.6], facing: "south", theme: "学院最高的钟塔，塔前是终审庭院。", color: "#EADFC8" }
  ],
  interiors: [
    buildInterior("library-hall", "河湾图书馆 · 一层", "library", [22, 14], 4.2, [8.8, 0, 0], "portal.library.exit",
      [
        { id: "zone.library.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.library.reading", name: "阅览区", bounds: { x: [-7, 5], z: [-5, 5], y: [0, 0] }, type: "reading" },
        { id: "zone.library.archive", name: "珍本档案区", bounds: { x: [-11, -7], z: [-5, 5], y: [0, 0] }, type: "archive" }
      ],
      libraryFurniture(), "npc.librarian"),
    buildInterior("research-hall", "课程研究中心 · 分析厅", "research", [20, 14], 4.4, [8.2, 0, 0], "portal.research.exit",
      [
        { id: "zone.research.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.research.analysis", name: "课程分析区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "experiment" },
        { id: "zone.research.display", name: "成果展示区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "display" }
      ],
      labFurniture(), "npc.researcher")
  ],
  npcs: [
    { key: "greeter", id: "npc.greeter", name: "阿禾", title: "南门引导员", role: "quest-giver", scene: "south-gate", position: [0, 0, 43.5], facing: [0, 0, -1], charAsset: "char.student-01", color: "#288278", accent: "#C67F2D", topics: ["学院导览", "地图碑", "三处知识槽"], intro: "欢迎来到河湾学院。先把南门到中央庭院走一遍，再去图书馆前庭看地图碑。", barks: ["先看目标，再进建筑。", "图书馆和研究中心都能进去。"] },
    { key: "guide", id: "npc.guide", name: "闻溪", title: "庭院导览", role: "guide", scene: "central-quad", position: [-6, 0, 26], facing: [1, 0, 0], charAsset: "char.teacher-01", color: "#3B7A64", accent: "#DEA552", topics: ["三条支路", "知识槽校准", "学士塔"], intro: "中央庭院向三条支路展开：西边图书馆偏记忆与论证，东边研究中心偏实验与参数，北边露天讲堂偏讨论与反思。", barks: ["知识槽会告诉你它接受什么类型的知识点。", "三处都点亮后，学士塔才会解锁。"] },
    { key: "librarian", id: "npc.librarian", name: "书岚", title: "图书馆管理员", role: "teacher", scene: "library-hall", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.researcher-01", color: "#4B6E8A", accent: "#C67F2D", topics: ["记忆型知识", "档案证据", "珍本柜"], intro: "图书馆适合放术语、时间线、分类和需要证据回查的知识。珍本柜里是往届课程留下的样例。", barks: ["先分类，再记忆。", "展柜里的东西都可以查看。"] },
    { key: "researcher", id: "npc.researcher", name: "叶工", title: "课程研究员", role: "teacher", scene: "research-hall", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.researcher-01", color: "#546E7A", accent: "#60A89D", topics: ["参数型知识", "对照实验", "分析台"], intro: "研究中心负责关系、参数和流程。任何需要调变量、看结果的知识点，都应该先来这里做一次空间校准。", barks: ["一次只改一个变量。", "分析台会记录你的操作顺序。"] },
    { key: "keeper", id: "npc.keeper", name: "塔叔", title: "学士塔看守", role: "guide", scene: "bachelor-tower", position: [3.5, 0, -28], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#6E5A3E", accent: "#DEA552", topics: ["终审终端", "模板校准", "学院下一章"], intro: "三处知识槽全亮，塔前的终审终端才会响应。校准完成后，学院就能接入下一门课程。", barks: ["塔不认头衔，只认证据。", "还差一处？回庭院看看导览。"] }
  ],
  slots: slotsOf("academy", [
    { label: "档案知识槽", kind: "archive", accepts: ["memory", "argument", "structure"], purpose: "承载术语、时间线、分类、证据链等记忆/论证型知识点。", probe: { prompt: "图书馆前庭最适合先接入哪类学习活动？", options: ["查阅资料并整理证据", "高温材料烧结", "机械零件拆装"], answer: 0, success: "档案知识槽已点亮：这里接受可检索、可引用的知识。", failure: "再想想：图书馆的核心动作是查阅与证据整理。" } },
    { label: "实验知识槽", kind: "experiment", accepts: ["relation", "parameter", "process", "procedure"], purpose: "承载变量、映射、流程与可重复实验型知识点。", probe: { prompt: "研究中心前庭最需要哪种空间能力？", options: ["调参数并对照结果", "陈列历史旗帜", "举办大型演出"], answer: 0, success: "实验知识槽已点亮：这里接受可调参、可复现的知识。", failure: "研究中心的关键是变量与对照，不是陈列。" } },
    { label: "论辩知识槽", kind: "discourse", accepts: ["argument", "affect", "metacognition"], purpose: "承载前提-推理-反驳、立场与反思型知识点。", probe: { prompt: "露天讲堂最适合承载什么？", options: ["提出主张并接受追问", "存放易燃溶剂", "进行精密焊接"], answer: 0, success: "论辩知识槽已点亮：这里接受可被追问的主张。", failure: "讲堂不是仓库，也不是车间；它接受主张与反驳。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用三类知识。", probe: { prompt: "终审槽在什么条件下开放？", options: ["三处教学知识槽全部点亮", "与任意 NPC 对话一次", "进入图书馆即可"], answer: 0, success: "模板校准完成：河湾学院已准备好接入第一门课程。", failure: "终审不是入口；先把三处教学槽点亮。" } }
  ]),
  climaxRegion: "bachelor-tower",
  slotRegions: { "slot-a": "library-court", "slot-b": "research-court", "slot-c": "open-lecture", "slot-climax": "bachelor-tower" },
  slotPositions: { "slot-a": [-30, 0, 20], "slot-b": [30, 0, 20], "slot-c": [0, 0, -8], "slot-climax": [0, 0, -28] },
  mapPosition: [-6, 0, 29],
  boardPosition: [0, 0, 37],
  extensionMarker: [43, 0, -36],
  scenery: [
    S("nat-tree-oak", -14, 30, 15), S("nat-tree-broad", 14, 30, -20), S("nat-tree-pine", -16, 12, 0),
    S("nat-tree-pine-round", 16, 4, 80), S("nat-tree-small", -24, 26, 0), S("nat-tree-small", 24, 26, 40),
    S("nat-bush-large", -12, 22, 0), S("nat-bush", 12, 22, 90), S("nat-bush-small", -20, 32, 0),
    S("nat-rock-a", 20, 34, 30), S("nat-rock-b", -22, 34, -10), S("nat-flower-red", -10, 28, 0),
    S("nat-flower-yellow", 10, 28, 0), S("nat-flower-purple", -8, 36, 0), S("nat-grass-tuft", 8, 36, 0),
    S("nat-tree-oak", -44, 24, 0), S("nat-tree-broad", 44, 24, 0), S("nat-bush", -44, -4, 0),
    S("nat-bush", 44, -4, 0), S("nat-tree-pine", -12, -40, 20), S("nat-tree-pine-round", 12, -40, -20),
    S("nat-fence", -20, 44, 90), S("nat-fence", 20, 44, 90), S("nat-bridge-wood", 0, -18, 0)
  ],
  decor: [
    D("torus", [0, 1.0, 20], [2.6, 0.18], "#DEA552", 0, "#C67F2D"),
    D("cylinder", [0, 0.5, 20], [1.8, 1.0], "#EADCC4"),
    D("box", [-6, 0.9, 30], [1.2, 1.8, 1.2], "#288278"),
    D("box", [6, 0.9, 30], [1.2, 1.8, 1.2], "#288278")
  ]
};
