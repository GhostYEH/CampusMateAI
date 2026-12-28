import { R, P, S, D, slotsOf, buildInterior, workshopFurniture } from "./common.mjs";

export const workshop = {
  templateId: "tpl.workshop",
  prefix: "workshop",
  worldId: "world.template.workshop",
  title: "工序工坊镇",
  englishTitle: "Process Works",
  theme: "锈橙钢架 + 青绿安全线；以产线、工位、仓储和总控塔组织的职业工坊镇。",
  premise: "工坊镇靠一条可拆解的生产线维持教学。你是新来的工序编排员，要先打卡入场、走通调度广场、进入主工坊与材料仓，再把工序型知识点挂到产线工位上。",
  identity: "一座线性产线世界：打卡门、调度广场、主工坊、材料仓、装配线、总控塔。",
  story: "工坊镇准备承接工程、职业与设计课程。工头要求你先完成一次空载试运行：点亮三处工序槽，再到总控塔提交试运行记录。",
  playerRole: "工序编排员",
  conflict: "产线空转，工位没有任务；必须先完成空间与安全校准。",
  motivation: "每点亮一处工序槽，产线就恢复一段传送带。",
  tone: "务实、粗粝、有节奏感。",
  audience: "工程、职业教育、设计与制作课程；适合需要工序、工具、安全边界的知识点。",
  grammar: "grammar.industrial-district",
  biome: "biome.industrial-basin",
  subjectAreas: ["engineering", "vocational-technical", "arts-design", "interdisciplinary"],
  colors: { skyTop: "#7A7168", skyHorizon: "#E4D6BE", ground: "#B8A88E", path: "#D8C8A8", structure: "#DCCDB6", accent: "#2F7F78", gold: "#C9762C", regionDefault: "#CBB99A" },
  regions: [
    R("clock-gate", "打卡门", "story", [-12, 12, 38, 50], "#CDBB9A", "不承载新知识；完成打卡、安全帽与任务板。", "出生点、任务板、工头 NPC。"),
    R("dispatch-plaza", "调度广场", "hub", [-18, 18, 16, 36], "#D8C7A6", "方向枢纽；用调度塔提示三条产线支路。", "地图碑、调度员、主路分叉。"),
    R("main-workshop", "主工坊区", "teaching", [-50, -20, 0, 28], "#CBB795", "承载工序、装配、工具与安全型知识槽。", "主工坊入口、工序知识槽。"),
    R("material-yard", "材料仓区", "teaching", [20, 50, 0, 28], "#C7BBA2", "承载分类、库存、规格与质检型知识槽。", "材料仓入口、质检知识槽。"),
    R("assembly-line", "装配线", "teaching", [-22, 22, -14, 12], "#C2B396", "承载流程、节拍、瓶颈与故障诊断型知识槽。", "露天传送带、流程知识槽、NPC 活动区。"),
    R("control-tower", "总控塔", "climax", [-16, 16, -48, -20], "#D2C2A4", "综合校准；要求前三槽全部点亮。", "终审终端、总控塔地标。"),
    R("new-line-pad", "新产线预留地", "extension", [30, 50, -46, -30], "#BFAF92", "预留扩展地块；WorldPatch 新增产线从这里接入。", "扩展标记、未来工位。")
  ],
  paths: [
    P("path.main", "工坊主轴", "main", 7, [[0, 50], [0, 36], [0, 16], [0, -20], [0, -31]], "clock-gate", "control-tower"),
    P("path.workshop", "主工坊支路", "secondary", 5, [[0, 30], [-20, 30], [-34, 30], [-34, 22]], "dispatch-plaza", "main-workshop"),
    P("path.material", "材料仓支路", "secondary", 5, [[0, 30], [20, 30], [34, 30], [34, 22]], "dispatch-plaza", "material-yard"),
    P("path.line", "装配线", "secondary", 5, [[-18, 2], [18, 2]], "main-workshop", "material-yard"),
    P("path.loop", "工位环路", "service", 4, [[-18, 14], [-18, 0], [18, 0], [18, 14]], "main-workshop", "material-yard"),
    P("path.extension", "新产线便道", "service", 4, [[16, -30], [30, -30]], "control-tower", "new-line-pad")
  ],
  buildings: [
    { key: "workshop", id: "building.main-workshop", name: "主工坊", prefab: "arch.workshop-01", center: [-34, 11], size: [12, 6.5], height: 3.8, interior: "workshop-floor", entrance: [-34, 14.6], facing: "south", theme: "钢架工坊；内部是一条可拆装的装配线。", color: "#F0E3CC" },
    { key: "material", id: "building.material-depot", name: "材料调度中心", prefab: "arch.research-center-01", center: [34, 11], size: [14.1, 10.5], height: 8.4, interior: "material-office", entrance: [34, 16.6], facing: "south", theme: "材料仓与调度办公合建；一层是质检与库存区。", color: "#E8E0CC" },
    { key: "kiosk", id: "building.clock-kiosk", name: "打卡亭", prefab: null, center: [-7, 44], size: [5, 4], height: 3.2, interior: null, entrance: [-7, 42], facing: "south", theme: "带打卡钟的木质岗亭。", color: "#F0DDBE" },
    { key: "tower", id: "building.control-tower", name: "总控塔", prefab: "arch.tower-01", center: [0, -35], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -31.6], facing: "south", theme: "产线总控塔，塔身挂着节拍灯。", color: "#DCCBAB" }
  ],
  interiors: [
    buildInterior("workshop-floor", "主工坊 · 装配层", "workshop", [22, 14], 4.0, [8.8, 0, 0], "portal.workshop.exit",
      [
        { id: "zone.workshop.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.workshop.line", name: "装配线", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "workcell" },
        { id: "zone.workshop.tools", name: "工具区", bounds: { x: [-11, -6], z: [-5, 5], y: [0, 0] }, type: "storage" }
      ],
      workshopFurniture(), "npc.foreman"),
    buildInterior("material-office", "材料调度中心 · 质检厅", "material", [20, 14], 4.2, [8.2, 0, 0], "portal.material.exit",
      [
        { id: "zone.material.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.material.stock", name: "库存区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "storage" },
        { id: "zone.material.qc", name: "质检区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "experiment" }
      ],
      workshopFurniture(), "npc.storekeeper")
  ],
  npcs: [
    { key: "greeter", id: "npc.foreman", name: "老周", title: "工坊工头", role: "quest-giver", scene: "clock-gate", position: [0, 0, 45.5], facing: [0, 0, -1], charAsset: "char.shopkeeper-01", color: "#7A5A3A", accent: "#C9762C", topics: ["打卡", "安全帽", "三处工序槽"], intro: "先打卡，再领安全帽。工坊里所有工位都按节拍走，不要跳步。", barks: ["先确认上道工序。", "安全线内不准站人。"] },
    { key: "guide", id: "npc.dispatcher", name: "小杜", title: "产线调度员", role: "guide", scene: "dispatch-plaza", position: [-6, 0, 30], facing: [1, 0, 0], charAsset: "char.teacher-01", color: "#436E66", accent: "#DEA552", topics: ["主工坊", "材料仓", "总控塔"], intro: "西边主工坊练装配与工具，东边材料仓练分类与质检，北边装配线练节拍与瓶颈。三处都点亮，总控塔才收试运行记录。", barks: ["节拍不是越快越好。", "瓶颈决定整线产能。"] },
    { key: "mechanic", id: "npc.craftmaster", name: "鲁师傅", title: "主工坊师傅", role: "teacher", scene: "workshop-floor", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.shopkeeper-01", color: "#6E5A3E", accent: "#C9762C", topics: ["工序卡", "工具墙", "安全边界"], intro: "主工坊的每个工位都挂着一张工序卡。先读卡，再拿工具；顺序错了，后面全错。", barks: ["工具用完归位。", "先断电，再拆护罩。"] },
    { key: "storekeeper", id: "npc.storekeeper", name: "仓姐", title: "材料仓管", role: "teacher", scene: "material-office", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.shopkeeper-01", color: "#5A6E5A", accent: "#DEA552", topics: ["规格分类", "库存周转", "来料质检"], intro: "材料仓承载分类、规格、库存与质检。别把不同批次的料混在一起。", barks: ["先看标签，再看料。", "不合格品要隔离。"] },
    { key: "qc", id: "npc.qc", name: "严质检", title: "总控质检员", role: "guide", scene: "control-tower", position: [3.5, 0, -27], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#5E5A4E", accent: "#C9762C", topics: ["终审终端", "试运行记录", "新产线"], intro: "总控塔只认完整的试运行记录。三处工序槽全亮，终端才会打印节拍报告。", barks: ["没有记录，不算完工。", "新产线从预留地接。"] }
  ],
  slots: slotsOf("workshop", [
    { label: "工序装配槽", kind: "procedure", accepts: ["procedure", "structure", "process"], purpose: "承载拆装、装配顺序、工具使用与安全边界型知识点。", probe: { prompt: "主工坊最适合训练什么？", options: ["按工序卡拆装并检查", "背诵文学流派", "观察星体运动"], answer: 0, success: "工序装配槽已点亮：这里接受有顺序、有工具的操作。", failure: "主工坊的核心是工序、工具与安全。" } },
    { label: "材料质检槽", kind: "classification", accepts: ["memory", "structure", "parameter"], purpose: "承载分类、规格、库存、来料检验型知识点。", probe: { prompt: "材料仓最先要做哪件事？", options: ["按规格分类并检验", "排练合唱", "进行公开辩论"], answer: 0, success: "材料质检槽已点亮：这里接受可分类、可检验的知识。", failure: "材料仓的关键是规格、分类与质检。" } },
    { label: "节拍流程槽", kind: "process", accepts: ["process", "procedure", "relation"], purpose: "承载流程、节拍、瓶颈、故障诊断型知识点。", probe: { prompt: "装配线最适合观察什么？", options: ["节拍、瓶颈与异常", "历史年代与人物", "语法与修辞"], answer: 0, success: "节拍流程槽已点亮：这里接受可观察、可优化的流程。", failure: "装配线观察的是节拍、瓶颈与异常。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用工序、材料与流程知识。", probe: { prompt: "总控塔在什么条件下接收试运行记录？", options: ["三处工序槽全部点亮", "与仓姐对话一次", "进入主工坊即可"], answer: 0, success: "模板校准完成：工序工坊镇已准备好接入第一门职业课程。", failure: "总控塔只认完整的工序校准链。" } }
  ]),
  climaxRegion: "control-tower",
  slotRegions: { "slot-a": "main-workshop", "slot-b": "material-yard", "slot-c": "assembly-line", "slot-climax": "control-tower" },
  slotPositions: { "slot-a": [-30, 0, 26], "slot-b": [30, 0, 26], "slot-c": [0, 0, -8], "slot-climax": [0, 0, -27] },
  mapPosition: [-6, 0, 33],
  boardPosition: [0, 0, 41],
  extensionMarker: [40, 0, -38],
  scenery: [
    S("nat-rock-a", -16, 34, 0), S("nat-rock-b", 16, 34, 0), S("nat-grass-tuft", -20, 26, 0),
    S("nat-grass-tuft", 20, 26, 0), S("nat-tree-small", -46, 30, 0), S("nat-tree-small", 46, 30, 0),
    S("nat-fence", -12, 40, 90), S("nat-fence", 12, 40, 90), S("nat-log", -22, -8, 0),
    S("nat-log", 22, -8, 0), S("nat-rock-small", -18, 6, 0), S("nat-rock-small", 18, 6, 0),
    S("nat-stone-tall", -24, 14, 0), S("nat-stone-tall", 24, 14, 0), S("nat-bush", -46, 0, 0),
    S("nat-bush", 46, 0, 0), S("nat-grass-tuft", 0, 38, 0), S("nat-grass-tuft", 0, 18, 0)
  ],
  decor: [
    D("box", [-14, 0.5, 4], [2.4, 1, 1], "#7A7168"),
    D("box", [0, 0.5, 4], [2.4, 1, 1], "#7A7168"),
    D("box", [14, 0.5, 4], [2.4, 1, 1], "#7A7168"),
    D("cylinder", [0, 2.4, -34], [1.2, 4.8], "#7A7168"),
    D("box_emissive", [0, 0.1, -18], [16, 0.05, 0.25], "#C9762C", 0, "#C9762C")
  ]
};
