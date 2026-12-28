import { R, P, S, D, slotsOf, buildInterior, archiveFurniture, councilFurniture } from "./common.mjs";

export const historic = {
  templateId: "tpl.historic",
  prefix: "historic",
  worldId: "world.template.historic",
  title: "旧城档案区",
  englishTitle: "Old Quarter Archive",
  theme: "米黄石墙 + 深棕木 + 黄铜灯；街巷、广场、档案馆与议事厅组成的旧城区。",
  premise: "旧城正在整理一批跨年代课程档案。你是新来的档案编目员，要先从南门进入钟楼广场，走通档案馆与议事厅，再把叙事、证据与立场型知识点挂到街区知识槽。",
  identity: "一座有机街巷世界：南城门、钟楼广场、档案馆街区、议事厅街区、市集巷、旧钟楼台。",
  story: "旧城准备开放历史、法律、文学与商科课程。守门人要求你先完成街区自检：点亮三处档案槽，再到旧钟楼台提交编目记录。",
  playerRole: "档案编目员",
  conflict: "街区里的档案与证词互相矛盾，必须先建立可追溯的空间证据链。",
  motivation: "每点亮一处档案槽，街灯就亮起一段。",
  tone: "温暖、旧石、略带叙事感。",
  audience: "历史、法律、文学、商科与人文课程；适合案例、证据、立场与时间线型知识点。",
  grammar: "grammar.historic-city",
  biome: "biome.historic-quarter",
  subjectAreas: ["humanities-history", "law-politics", "language-literature", "business-economics", "education-psychology"],
  colors: { skyTop: "#8A7A6A", skyHorizon: "#F0DFC4", ground: "#C8B08E", path: "#DCC6A6", structure: "#E8D6BA", accent: "#8C5A2C", gold: "#C6923A", regionDefault: "#D6C2A0" },
  regions: [
    R("south-gate", "南城门", "story", [-12, 12, 36, 50], "#D2BD9A", "不承载新知识；完成城门登记、街区图与第一段讲述。", "出生点、任务板、守门人 NPC。"),
    R("bell-plaza", "钟楼广场", "hub", [-20, 20, 12, 34], "#DEC9A8", "方向枢纽；用钟楼与石碑提示三条街区支路。", "地图碑、说书人、主街分叉。"),
    R("archive-quarter", "档案馆街区", "teaching", [-50, -22, -2, 26], "#D2BE9E", "承载时间线、证据、分类与档案型知识槽。", "档案馆入口、证据知识槽。"),
    R("council-quarter", "议事厅街区", "teaching", [22, 50, -2, 26], "#D8C4A2", "承载立场、论证、程序与判例型知识槽。", "议事厅入口、论辩知识槽。"),
    R("market-lane", "市集巷", "teaching", [-20, 20, -16, 10], "#D6C09C", "承载交易、案例、叙事与角色型知识槽。", "市集摊位、叙事知识槽、NPC 活动区。"),
    R("old-tower", "旧钟楼台", "climax", [-16, 16, -48, -20], "#E0CCAE", "综合校准；要求前三槽全部点亮。", "终审终端、旧钟楼地标。"),
    R("outer-quarter", "城墙外新街区", "extension", [32, 50, -44, -28], "#CDB996", "预留扩展地块；WorldPatch 新增街区从这里接入。", "扩展标记、未来街区。")
  ],
  paths: [
    P("path.main", "旧城主街", "main", 6, [[0, 50], [0, 34], [0, 12], [0, -20], [0, -31]], "south-gate", "old-tower"),
    P("path.archive", "档案馆街", "secondary", 5, [[0, 28], [-22, 28], [-36, 28], [-36, 20]], "bell-plaza", "archive-quarter"),
    P("path.council", "议事厅街", "secondary", 5, [[0, 28], [22, 28], [36, 28], [36, 20]], "bell-plaza", "council-quarter"),
    P("path.market", "市集巷", "secondary", 4, [[-20, 2], [-8, 8], [8, 8], [20, 2]], "archive-quarter", "council-quarter"),
    P("path.loop", "街区环路", "service", 4, [[-20, 18], [-20, 4], [20, 4], [20, 18]], "archive-quarter", "council-quarter"),
    P("path.extension", "出城便道", "service", 4, [[16, -30], [32, -30]], "old-tower", "outer-quarter")
  ],
  buildings: [
    { key: "archive", id: "building.archive", name: "旧城档案馆", prefab: "arch.library-01", center: [-36, 12], size: [14.1, 10.5], height: 6.1, interior: "archive-hall", entrance: [-36, 17.6], facing: "south", theme: "石木档案馆；一层是编目与手稿展示。", color: "#F2E2C8" },
    { key: "council", id: "building.council", name: "议事厅", prefab: "arch.research-center-01", center: [36, 12], size: [14.1, 10.5], height: 8.4, interior: "council-hall", entrance: [36, 17.6], facing: "south", theme: "带高窗的议事厅；一层是长桌与法案展示。", color: "#EAD8B8" },
    { key: "kiosk", id: "building.gate-house", name: "城门登记亭", prefab: null, center: [-7, 44], size: [5, 4], height: 3.2, interior: null, entrance: [-7, 42], facing: "south", theme: "石基木顶的城门登记亭。", color: "#F0DDBC" },
    { key: "tower", id: "building.old-bell-tower", name: "旧钟楼", prefab: "arch.tower-01", center: [0, -35], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -31.6], facing: "south", theme: "旧城最高的钟楼，塔身有铜钟。", color: "#E4CFAE" }
  ],
  interiors: [
    buildInterior("archive-hall", "旧城档案馆 · 编目厅", "archive", [22, 14], 4.2, [8.8, 0, 0], "portal.archive.exit",
      [
        { id: "zone.archive.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.archive.catalog", name: "编目区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "archive" },
        { id: "zone.archive.vault", name: "手稿库", bounds: { x: [-11, -6], z: [-5, 5], y: [0, 0] }, type: "storage" }
      ],
      archiveFurniture(), "npc.archivist"),
    buildInterior("council-hall", "议事厅 · 长桌厅", "council", [20, 14], 4.4, [8.2, 0, 0], "portal.council.exit",
      [
        { id: "zone.council.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.council.debate", name: "议事区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "debate" },
        { id: "zone.council.exhibit", name: "法案展示区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "display" }
      ],
      councilFurniture(), "npc.councilor")
  ],
  npcs: [
    { key: "greeter", id: "npc.gatekeeper", name: "老门", title: "南门守门人", role: "quest-giver", scene: "south-gate", position: [0, 0, 45.5], facing: [0, 0, -1], charAsset: "char.npc-01", color: "#6E5A3E", accent: "#C6923A", topics: ["入城登记", "街区图", "三处档案槽"], intro: "旧城不大，但每条巷子都有出处。先登记，再去钟楼广场看街区图。", barks: ["先看出处，再下结论。", "钟楼广场往西是档案馆。"] },
    { key: "guide", id: "npc.storyteller", name: "说书人", title: "广场讲述者", role: "guide", scene: "bell-plaza", position: [-6, 0, 28], facing: [1, 0, 0], charAsset: "char.teacher-01", color: "#7A5A3A", accent: "#DEA552", topics: ["档案馆", "议事厅", "市集巷"], intro: "西边档案馆收证据，东边议事厅练立场，北边市集巷看案例与人物。三处都点亮，旧钟楼才会收编目记录。", barks: ["故事不是证据，但能提示证据在哪。", "议事厅里先听后说。"] },
    { key: "archivist", id: "npc.archivist", name: "简牍", title: "档案馆编目员", role: "teacher", scene: "archive-hall", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.researcher-01", color: "#4B6E8A", accent: "#C6923A", topics: ["时间线", "证据链", "手稿柜"], intro: "档案馆适合放时间线、人物、事件与证据链。每一份手稿都要能回到出处。", barks: ["先看编号，再看内容。", "孤证不立。"] },
    { key: "councilor", id: "npc.councilor", name: "议言", title: "议事厅议员", role: "teacher", scene: "council-hall", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.teacher-01", color: "#6E5A4E", accent: "#DEA552", topics: ["立场", "论证", "判例"], intro: "议事厅承载立场、论证与程序。先复述对方观点，再提出反驳；不许稻草人。", barks: ["先问前提。", "反例比口号有力。"] },
    { key: "merchant", id: "npc.merchant", name: "市婆", title: "市集摊主", role: "guide", scene: "old-tower", position: [3.5, 0, -27], facing: [0, 0, 1], charAsset: "char.shopkeeper-01", color: "#7A5A3A", accent: "#C6923A", topics: ["终审终端", "编目记录", "新街区"], intro: "旧钟楼只认完整编目记录。三处档案槽全亮，塔前的终端才会开。", barks: ["账要平，链要全。", "新街区从城墙外接。"] }
  ],
  slots: slotsOf("historic", [
    { label: "证据档案槽", kind: "archive", accepts: ["memory", "argument", "structure"], purpose: "承载时间线、事件、人物、出处与证据链型知识点。", probe: { prompt: "档案馆街区最适合训练什么？", options: ["建立时间线并核对出处", "进行高温烧结", "调试机械臂"], answer: 0, success: "证据档案槽已点亮：这里接受可追溯、可引用的知识。", failure: "档案馆的核心是时间线、出处与证据。" } },
    { label: "立场论辩槽", kind: "debate", accepts: ["argument", "affect", "metacognition"], purpose: "承载立场、前提、反驳、程序与判例型知识点。", probe: { prompt: "议事厅街区最适合承载什么？", options: ["提出主张并接受反驳", "存放散装水泥", "进行跑步训练"], answer: 0, success: "立场论辩槽已点亮：这里接受可被追问的主张。", failure: "议事厅接受主张、前提与反驳。" } },
    { label: "案例叙事槽", kind: "narrative", accepts: ["memory", "argument", "affect", "process"], purpose: "承载案例、角色、交易、情境决策与叙事型知识点。", probe: { prompt: "市集巷最适合哪种学习活动？", options: ["在具体案例中做情境决策", "测量材料硬度", "练习焊接"], answer: 0, success: "案例叙事槽已点亮：这里接受有角色、有情境的知识。", failure: "市集巷承载案例、角色与情境决策。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用证据、立场与叙事知识。", probe: { prompt: "旧钟楼在什么条件下开放终审？", options: ["三处档案槽全部点亮", "与说书人对话一次", "进入档案馆即可"], answer: 0, success: "模板校准完成：旧城档案区已准备好接入第一门人文课程。", failure: "旧钟楼只认完整的编目链。" } }
  ]),
  climaxRegion: "old-tower",
  slotRegions: { "slot-a": "archive-quarter", "slot-b": "council-quarter", "slot-c": "market-lane", "slot-climax": "old-tower" },
  slotPositions: { "slot-a": [-30, 0, 24], "slot-b": [30, 0, 24], "slot-c": [0, 0, -6], "slot-climax": [0, 0, -27] },
  mapPosition: [-6, 0, 31],
  boardPosition: [0, 0, 41],
  extensionMarker: [41, 0, -36],
  scenery: [
    S("nat-tree-oak", -16, 32, 0), S("nat-tree-broad", 16, 32, 0), S("nat-tree-small", -24, 28, 0),
    S("nat-tree-small", 24, 28, 0), S("nat-bush-large", -12, 26, 0), S("nat-bush", 12, 26, 0),
    S("nat-rock-a", -44, 28, 0), S("nat-rock-b", 44, 28, 0), S("nat-flower-red", -10, 20, 0),
    S("nat-flower-yellow", 10, 20, 0), S("nat-flower-purple", -8, 34, 0), S("nat-grass-tuft", 8, 34, 0),
    S("nat-tree-pine", -46, -4, 0), S("nat-tree-pine-round", 46, -4, 0), S("nat-bush", -44, 6, 0),
    S("nat-bush", 44, 6, 0), S("nat-stone-tall", -22, 12, 0), S("nat-stone-tall", 22, 12, 0),
    S("nat-fence", -12, 38, 90), S("nat-fence", 12, 38, 90)
  ],
  decor: [
    D("box", [-10, 0.8, 18], [1.6, 1.6, 1.6], "#8C5A2C"),
    D("box", [10, 0.8, 18], [1.6, 1.6, 1.6], "#8C5A2C"),
    D("torus", [0, 1.8, 8], [2.2, 0.16], "#C6923A", 0, "#C6923A"),
    D("box_emissive", [0, 0.1, -14], [14, 0.05, 0.2], "#C6923A", 0, "#C6923A")
  ]
};
