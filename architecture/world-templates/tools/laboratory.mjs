import { R, P, S, D, slotsOf, buildInterior, labFurniture } from "./common.mjs";

export const laboratory = {
  templateId: "tpl.laboratory",
  prefix: "lab",
  worldId: "world.template.laboratory",
  title: "力场实验场",
  englishTitle: "Force Field Laboratory",
  theme: "灰钢与青绿玻璃的实验场；管线、测试台、轨道的工业盆地。",
  premise: "退役的力场实验场仍保留着可运行的测试台。你是新来的实验课程编排员，要先恢复计量门厅、矢量广场与两座实验楼的通行，再把实验型知识点挂到测试台上。",
  identity: "一座线性展开的实验场：南门计量、中央矢量广场、两侧实验楼、北侧测试轨道、深处力场核心。",
  story: "实验场即将接收一批物理、化学与工程课程。安全员要求你先完成场地自检：确认计量门、校准矢量广场、点亮三处实验槽，最后在力场核心提交校准记录。",
  playerRole: "实验课程编排员",
  conflict: "测试台空转，实验课程无法开始；必须先完成空间与安全校准。",
  motivation: "每点亮一处实验槽，管线就会恢复一段压力。",
  tone: "冷静、精确、带轻微工业噪声。",
  audience: "本科理工与职业教育学习者；适合物理、化学、生物、医学、工程等课程。",
  grammar: "grammar.laboratory",
  biome: "biome.industrial-basin",
  subjectAreas: ["natural-science", "medicine-health", "engineering", "interdisciplinary"],
  colors: { skyTop: "#6C7F80", skyHorizon: "#DDE4DD", ground: "#B8C0B4", path: "#D8D3C4", structure: "#DDE2DC", accent: "#2F7F78", gold: "#C98A3A", regionDefault: "#C9D0C6" },
  regions: [
    R("meter-gate", "计量门厅", "story", [-12, 12, 36, 50], "#CBD4C8", "不承载新知识；完成计量徽章与安全告知。", "出生点、任务板、安检 NPC。"),
    R("vector-plaza", "矢量广场", "hub", [-16, 16, 12, 34], "#D6D8C8", "方向枢纽；用合力方尖碑提示三条实验支路。", "地图碑、引导员、主路分叉。"),
    R("mechanics-yard", "力学实验区", "teaching", [-50, -20, 2, 26], "#C6CFC4", "承载参数、关系、运动学与力学实验槽。", "力学实验楼入口、实验知识槽。"),
    R("analysis-yard", "分析测试区", "teaching", [20, 50, 2, 26], "#C9D4CF", "承载流程、测量、误差与验证型知识槽。", "分析中心入口、测量知识槽。"),
    R("test-track", "测试轨道场", "teaching", [-22, 22, -12, 8], "#C2C9BE", "承载流程、工序、安全边界与诊断型知识槽。", "露天轨道、流程知识槽、NPC 活动区。"),
    R("force-core", "力场核心", "climax", [-16, 16, -46, -18], "#CDD8D2", "综合校准；要求前三槽全部点亮。", "终审终端、力场环地标。"),
    R("spare-pad", "备用实验台地", "extension", [32, 50, -46, -30], "#BFC5BB", "预留扩展地块；WorldPatch 新增实验舱从这里接入。", "扩展标记、未来实验舱。")
  ],
  paths: [
    P("path.main", "实验场主轴", "main", 7, [[0, 50], [0, 34], [0, 12], [0, -18], [0, -28]], "meter-gate", "force-core"),
    P("path.mechanics", "力学支路", "secondary", 5, [[0, 28], [-20, 28], [-34, 28], [-34, 20]], "vector-plaza", "mechanics-yard"),
    P("path.analysis", "分析支路", "secondary", 5, [[0, 28], [20, 28], [34, 28], [34, 20]], "vector-plaza", "analysis-yard"),
    P("path.rail", "测试轨道", "secondary", 5, [[-20, -4], [20, -4]], "mechanics-yard", "analysis-yard"),
    P("path.loop", "检修环路", "service", 4, [[-16, 16], [-16, 4], [16, 4], [16, 16]], "mechanics-yard", "analysis-yard"),
    P("path.extension", "备用地便道", "service", 4, [[16, -28], [32, -30]], "force-core", "spare-pad")
  ],
  buildings: [
    { key: "mechanics", id: "building.mechanics-lab", name: "力学实验楼", prefab: "arch.laboratory-01", center: [-34, 13], size: [10.1, 10.5], height: 6.1, interior: "mechanics-lab", entrance: [-34, 18.6], facing: "south", theme: "单层实验楼；内部是三条并联实验台。", color: "#E7EFEA" },
    { key: "analysis", id: "building.analysis-center", name: "分析测试中心", prefab: "arch.research-center-01", center: [34, 13], size: [14.1, 10.5], height: 8.4, interior: "analysis-hall", entrance: [34, 18.6], facing: "south", theme: "带玻璃幕墙的分析中心；一层是测量与误差分析厅。", color: "#E2ECE8" },
    { key: "kiosk", id: "building.meter-kiosk", name: "计量门亭", prefab: null, center: [-7, 43], size: [5, 4], height: 3.2, interior: null, entrance: [-7, 41], facing: "south", theme: "金属计量门亭，显示场区压力。", color: "#DCE8E2" },
    { key: "tower", id: "building.force-tower", name: "力场塔", prefab: "arch.tower-01", center: [0, -33], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -29.6], facing: "south", theme: "力场核心上方的观测塔。", color: "#D5DFD9" }
  ],
  interiors: [
    buildInterior("mechanics-lab", "力学实验楼 · 实验厅", "mechanics", [22, 14], 4.2, [8.8, 0, 0], "portal.mechanics.exit",
      [
        { id: "zone.mech.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.mech.bench", name: "并联实验台", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "experiment" },
        { id: "zone.mech.storage", name: "器材区", bounds: { x: [-11, -6], z: [-5, 5], y: [0, 0] }, type: "storage" }
      ],
      labFurniture(), "npc.mechanic"),
    buildInterior("analysis-hall", "分析测试中心 · 测量厅", "analysis", [20, 14], 4.4, [8.2, 0, 0], "portal.analysis.exit",
      [
        { id: "zone.analysis.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.analysis.measure", name: "测量区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "experiment" },
        { id: "zone.analysis.review", name: "复核区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "display" }
      ],
      labFurniture(), "npc.analyst")
  ],
  npcs: [
    { key: "greeter", id: "npc.gatekeeper", name: "祁工", title: "计量门安全员", role: "quest-giver", scene: "meter-gate", position: [0, 0, 45.5], facing: [0, 0, -1], charAsset: "char.scientist-01", color: "#3E6E66", accent: "#C98A3A", topics: ["入场安全", "计量徽章", "三处实验槽"], intro: "欢迎来到力场实验场。先领计量徽章，再去矢量广场看地图；实验楼里不要单独开高压设备。", barks: ["安全边界不是装饰。", "每次只改一个变量。"] },
    { key: "guide", id: "npc.chief", name: "闻工", title: "首席实验员", role: "guide", scene: "vector-plaza", position: [-6, 0, 28], facing: [1, 0, 0], charAsset: "char.researcher-01", color: "#4F6E78", accent: "#60A89D", topics: ["力学支路", "分析支路", "力场核心"], intro: "广场西侧是力学实验楼，东侧是分析测试中心，北侧轨道场承载流程与安全。三处都校准后，力场核心才会开。", barks: ["先测基准，再谈误差。", "轨道场上的黄色线是安全区。"] },
    { key: "mechanic", id: "npc.mechanic", name: "鲁班", title: "力学实验员", role: "teacher", scene: "mechanics-lab", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.scientist-01", color: "#5E6E5A", accent: "#DEA552", topics: ["力与运动", "参数台", "安全夹具"], intro: "力学实验台适合力、运动、能量这类可测量的知识点。先把量纲和基准点校准，再让学生上手。", barks: ["先固定，再加载。", "数据不对，先查基准。"] },
    { key: "analyst", id: "npc.analyst", name: "简工", title: "分析测试员", role: "teacher", scene: "analysis-hall", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.researcher-01", color: "#4A6572", accent: "#60A89D", topics: ["测量与误差", "对照实验", "数据复核"], intro: "分析中心承载测量、误差、对照和验证。任何需要“看结果是否可信”的知识点，都应该在这里过一遍。", barks: ["先写不确定度。", "重复三次再下结论。"] },
    { key: "safety", id: "npc.safety", name: "岳安全", title: "轨道场安全员", role: "guide", scene: "force-core", position: [3.5, 0, -25], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#6E5A3E", accent: "#C98A3A", topics: ["终审终端", "力场环", "实验场扩展"], intro: "力场核心只接受完整校准记录。三处实验槽全亮后，塔前的终端会打开。", barks: ["没有记录，就等于没做。", "扩展舱要从备用台地接。"] }
  ],
  slots: slotsOf("lab", [
    { label: "力学参数槽", kind: "experiment", accepts: ["parameter", "relation", "process"], purpose: "承载力、运动、能量等可调参数与可测量关系的知识点。", probe: { prompt: "力学实验楼最先需要哪种空间能力？", options: ["固定基准并调参数测量", "陈列历史文献", "进行开放辩论"], answer: 0, success: "力学参数槽已点亮：这里接受可测量、可复现的实验。", failure: "力学实验的核心是基准、参数与测量。" } },
    { label: "测量验证槽", kind: "measure", accepts: ["procedure", "parameter", "structure"], purpose: "承载测量、误差、对照、验证与质量判断型知识点。", probe: { prompt: "分析测试中心的核心动作是什么？", options: ["对照测量并复核误差", "排练舞台剧", "存放档案原件"], answer: 0, success: "测量验证槽已点亮：这里接受可复核的数据链。", failure: "分析中心关心的是测量、误差与复核。" } },
    { label: "流程安全槽", kind: "procedure", accepts: ["procedure", "process", "metacognition"], purpose: "承载工序、顺序、安全边界与故障诊断型知识点。", probe: { prompt: "测试轨道场最适合训练什么？", options: ["按工序启动并处理异常", "背诵名词定义", "欣赏绘画作品"], answer: 0, success: "流程安全槽已点亮：这里接受有顺序、有边界的操作。", failure: "轨道场训练的是流程与异常处理。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用实验、测量与流程知识。", probe: { prompt: "力场核心在什么条件下开放？", options: ["三处实验槽全部点亮", "与门卫对话一次", "进入任一实验楼"], answer: 0, success: "模板校准完成：力场实验场已准备好接入第一门实验课程。", failure: "核心只认完整的实验校准链。" } }
  ]),
  climaxRegion: "force-core",
  slotRegions: { "slot-a": "mechanics-yard", "slot-b": "analysis-yard", "slot-c": "test-track", "slot-climax": "force-core" },
  slotPositions: { "slot-a": [-30, 0, 24], "slot-b": [30, 0, 24], "slot-c": [0, 0, -6], "slot-climax": [0, 0, -25] },
  mapPosition: [-6, 0, 31],
  boardPosition: [0, 0, 39],
  extensionMarker: [41, 0, -38],
  scenery: [
    S("nat-rock-a", -16, 34, 0), S("nat-rock-b", 16, 34, 20), S("nat-grass-tuft", -20, 28, 0),
    S("nat-grass-tuft", 20, 28, 0), S("nat-fence", -12, 38, 90), S("nat-fence", 12, 38, 90),
    S("nat-tree-small", -46, 28, 0), S("nat-tree-small", 46, 28, 0), S("nat-bush", -46, -4, 0),
    S("nat-bush", 46, -4, 0), S("nat-rock-small", -20, -10, 0), S("nat-rock-small", 20, -10, 0),
    S("nat-stone-tall", -22, 10, 0), S("nat-stone-tall", 22, 10, 0), S("nat-log", -16, -16, 0),
    S("nat-log", 16, -16, 0), S("nat-grass-tuft", 0, 32, 0), S("nat-grass-tuft", 0, 12, 0)
  ],
  decor: [
    D("cylinder", [-10, 1.2, 20], [0.8, 2.4], "#6F7B7B"),
    D("cylinder", [10, 1.2, 20], [0.8, 2.4], "#6F7B7B"),
    D("box_emissive", [0, 0.1, -4], [18, 0.06, 0.3], "#C98A3A", 0, "#C98A3A"),
    D("torus", [0, 1.4, -24], [3.2, 0.24], "#60A89D", 0, "#2F7F78")
  ]
};
