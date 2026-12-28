import { R, P, S, D, slotsOf, buildInterior, terminalFurniture, serverFurniture } from "./common.mjs";

export const nexus = {
  templateId: "tpl.nexus",
  prefix: "nexus",
  worldId: "world.template.nexus",
  title: "数字抽象枢纽",
  englishTitle: "Abstract Nexus",
  theme: "冷白、深蓝与青绿光带；节点、环线、数据瀑布与浮台组成的数字抽象空间。",
  premise: "枢纽把抽象知识编码成可走的数据空间。你是新来的节点编排员，要先从接口门进入路由环，走通终端厅与服务器舱，再把结构、算法与逻辑型知识点挂到节点槽。",
  identity: "一座环形节点世界：接口门、路由环、终端厅、服务器舱、数据瀑布、根节点核心。",
  story: "枢纽准备承载计算机、数学与跨学科课程。系统管理员要求你先完成一次节点自检：点亮三处节点槽，再到根节点提交拓扑记录。",
  playerRole: "节点编排员",
  conflict: "路由环空转，节点没有负载；必须先完成拓扑与权限校准。",
  motivation: "每点亮一处节点槽，环上的光带就恢复一段。",
  tone: "冷静、抽象、带轻微电子噪点。",
  audience: "计算机、数学、逻辑与跨学科课程；适合结构、算法、依赖与抽象关系型知识点。",
  grammar: "grammar.digital-world",
  biome: "biome.abstract-void",
  subjectAreas: ["computer-science", "mathematics", "interdisciplinary", "engineering"],
  colors: { skyTop: "#1E2A44", skyHorizon: "#5A7A8A", ground: "#2E3E50", path: "#4A6A78", structure: "#3E5A6A", accent: "#3ED0C0", gold: "#E0B050", regionDefault: "#3A4E60" },
  regions: [
    R("interface-gate", "接口门", "story", [-12, 12, 36, 50], "#334A5C", "不承载新知识；完成权限校验、拓扑图与节点徽章。", "出生点、任务板、接口守卫 NPC。"),
    R("router-ring", "路由环", "hub", [-16, 16, 10, 34], "#3A5264", "方向枢纽；用根节点方尖碑提示三条节点支路。", "地图碑、管理员、主路分叉。"),
    R("terminal-hall", "终端厅", "teaching", [-50, -18, -4, 28], "#354C5E", "承载结构、接口、依赖与抽象关系型知识槽。", "终端厅入口、结构知识槽。"),
    R("server-bay", "服务器舱", "teaching", [18, 50, -4, 28], "#324A5A", "承载算法、流程、状态与资源型知识槽。", "服务器舱入口、算法知识槽。"),
    R("data-fall", "数据瀑布", "teaching", [-20, 20, -18, 8], "#30485A", "承载图、网络、因果与系统型知识槽。", "数据瀑布、网络知识槽、NPC 活动区。"),
    R("root-core", "根节点核心", "climax", [-14, 14, -48, -22], "#3A5668", "综合校准；要求前三槽全部点亮。", "终审终端、根节点方尖碑。"),
    R("extension-node", "扩展节点", "extension", [32, 50, -46, -30], "#2E4454", "预留扩展地块；WorldPatch 新增节点从这里接入。", "扩展标记、未来节点。")
  ],
  paths: [
    P("path.main", "主数据流", "main", 6, [[0, 50], [0, 34], [0, 10], [0, -22], [0, -31]], "interface-gate", "root-core"),
    P("path.terminal", "终端支路", "secondary", 4, [[0, 26], [-18, 26], [-32, 26], [-34, 20]], "router-ring", "terminal-hall"),
    P("path.server", "服务器支路", "secondary", 4, [[0, 26], [18, 26], [32, 26], [34, 20]], "router-ring", "server-bay"),
    P("path.ring", "环形总线", "secondary", 4, [[-14, 14], [-14, 0], [14, 0], [14, 14]], "terminal-hall", "server-bay"),
    P("path.fall", "数据瀑布步道", "secondary", 4, [[-14, -8], [0, -14], [14, -8]], "terminal-hall", "server-bay"),
    P("path.extension", "扩展总线", "service", 4, [[14, -30], [32, -32]], "root-core", "extension-node")
  ],
  buildings: [
    { key: "terminal", id: "building.terminal-hall", name: "终端厅", prefab: "arch.research-center-01", center: [-34, 12], size: [14.1, 10.5], height: 8.4, interior: "terminal-hall", entrance: [-34, 17.6], facing: "south", theme: "玻璃与光带组成的终端厅；一层是接口与结构工位。", color: "#3E5A6E" },
    { key: "server", id: "building.server-bay", name: "服务器舱", prefab: "arch.laboratory-01", center: [34, 12], size: [10.1, 10.5], height: 6.1, interior: "server-bay", entrance: [34, 18.6], facing: "south", theme: "封闭服务器舱；内部是机柜与运维台。", color: "#344E60" },
    { key: "kiosk", id: "building.interface-kiosk", name: "接口岗亭", prefab: null, center: [-7, 44], size: [5, 4], height: 3.2, interior: null, entrance: [-7, 42], facing: "south", theme: "发光接口岗亭，带权限扫描器。", color: "#2E4658" },
    { key: "tower", id: "building.root-tower", name: "根节点塔", prefab: "arch.tower-01", center: [0, -35], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -31.6], facing: "south", theme: "根节点塔，塔身环绕青绿光带。", color: "#3A5668" }
  ],
  interiors: [
    buildInterior("terminal-hall", "终端厅 · 接口层", "terminal", [22, 14], 4.2, [8.8, 0, 0], "portal.terminal.exit",
      [
        { id: "zone.terminal.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.terminal.interface", name: "接口区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "experiment" },
        { id: "zone.terminal.structure", name: "结构展示区", bounds: { x: [-11, -6], z: [-5, 5], y: [0, 0] }, type: "display" }
      ],
      terminalFurniture(), "npc.mentor"),
    buildInterior("server-bay", "服务器舱 · 运维层", "server", [20, 14], 4.4, [8.2, 0, 0], "portal.server.exit",
      [
        { id: "zone.server.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.server.rack", name: "机柜区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "storage" },
        { id: "zone.server.ops", name: "运维区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "experiment" }
      ],
      serverFurniture(), "npc.operator")
  ],
  npcs: [
    { key: "greeter", id: "npc.gatekeeper", name: "零号", title: "接口守卫", role: "quest-giver", scene: "interface-gate", position: [0, 0, 45.5], facing: [0, 0, -1], charAsset: "char.npc-01", color: "#2E6E6A", accent: "#3ED0C0", topics: ["权限校验", "拓扑图", "三处节点槽"], intro: "接口门只认有效令牌。先校验权限，再去路由环看拓扑；不要跳过依赖。", barks: ["没有权限，就没有节点。", "先看拓扑，再连边。"] },
    { key: "guide", id: "npc.admin", name: "系统管理员", title: "路由管理员", role: "guide", scene: "router-ring", position: [-6, 0, 28], facing: [1, 0, 0], charAsset: "char.researcher-01", color: "#2E5A6A", accent: "#3ED0C0", topics: ["终端厅", "服务器舱", "数据瀑布"], intro: "路由环向西是终端厅，向东是服务器舱，向北是数据瀑布。三处都点亮，根节点才会收拓扑记录。", barks: ["先画依赖图。", "环上不要留单向死路。"] },
    { key: "mentor", id: "npc.mentor", name: "栈老师", title: "结构导师", role: "teacher", scene: "terminal-hall", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.teacher-01", color: "#2E5A7A", accent: "#3ED0C0", topics: ["结构", "接口", "抽象"], intro: "终端厅承载结构、接口和抽象关系。先把部件与边界画清楚，再谈实现。", barks: ["先定接口，再写实现。", "抽象不是模糊。"] },
    { key: "operator", id: "npc.operator", name: "运维员", title: "服务器舱运维", role: "teacher", scene: "server-bay", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.researcher-01", color: "#2E4E6A", accent: "#3ED0C0", topics: ["算法", "资源", "状态"], intro: "服务器舱承载算法、流程、状态与资源约束。先看复杂度，再看实现。", barks: ["先看边界条件。", "状态变化要可追踪。"] },
    { key: "sprite", id: "npc.sprite", name: "数据精灵", title: "根节点看守", role: "guide", scene: "root-core", position: [3.5, 0, -27], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#2E6E7A", accent: "#3ED0C0", topics: ["终审终端", "拓扑记录", "扩展节点"], intro: "根节点只认完整拓扑记录。三处节点槽全亮，终端才会合并图。", barks: ["节点可以多，边要有意义。", "扩展节点从总线接。"] }
  ],
  slots: slotsOf("nexus", [
    { label: "结构接口槽", kind: "structure", accepts: ["structure", "relation", "argument"], purpose: "承载结构、接口、依赖、抽象层级型知识点。", probe: { prompt: "终端厅最适合先接入哪类知识？", options: ["结构拆分与接口定义", "高温反应", "历史年代"], answer: 0, success: "结构接口槽已点亮：这里接受可拆分、可连接的结构知识。", failure: "终端厅关心结构、接口与抽象关系。" } },
    { label: "算法流程槽", kind: "algorithm", accepts: ["process", "procedure", "parameter"], purpose: "承载算法、状态、流程、复杂度与资源型知识点。", probe: { prompt: "服务器舱最适合训练什么？", options: ["算法流程与状态追踪", "合唱排练", "文物修复"], answer: 0, success: "算法流程槽已点亮：这里接受可执行、可追踪的流程。", failure: "服务器舱训练算法、状态与资源约束。" } },
    { label: "网络因果槽", kind: "graph", accepts: ["relation", "structure", "process", "argument"], purpose: "承载图、网络、因果、系统与依赖型知识点。", probe: { prompt: "数据瀑布最适合观察什么？", options: ["节点之间的连接与因果", "材料的硬度", "色彩的冷暖"], answer: 0, success: "网络因果槽已点亮：这里接受节点、边与因果链。", failure: "数据瀑布展示的是连接、流向与因果。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用结构、算法与网络知识。", probe: { prompt: "根节点核心在什么条件下开放？", options: ["三处节点槽全部点亮", "与接口守卫对话一次", "进入终端厅即可"], answer: 0, success: "模板校准完成：数字抽象枢纽已准备好接入第一门计算课程。", failure: "根节点只认完整的拓扑链。" } }
  ]),
  climaxRegion: "root-core",
  slotRegions: { "slot-a": "terminal-hall", "slot-b": "server-bay", "slot-c": "data-fall", "slot-climax": "root-core" },
  slotPositions: { "slot-a": [-30, 0, 26], "slot-b": [30, 0, 26], "slot-c": [0, 0, -6], "slot-climax": [0, 0, -28] },
  mapPosition: [-6, 0, 31],
  boardPosition: [0, 0, 41],
  extensionMarker: [41, 0, -38],
  scenery: [
    S("nat-rock-a", -16, 32, 0), S("nat-rock-b", 16, 32, 0), S("nat-stone-tall", -24, 26, 0),
    S("nat-stone-tall", 24, 26, 0), S("nat-grass-tuft", -12, 22, 0), S("nat-grass-tuft", 12, 22, 0),
    S("nat-rock-small", -44, 30, 0), S("nat-rock-small", 44, 30, 0), S("nat-bush", -44, -4, 0),
    S("nat-bush", 44, -4, 0), S("nat-log", -20, -12, 0), S("nat-log", 20, -12, 0),
    S("nat-stone-tall", -18, 8, 0), S("nat-stone-tall", 18, 8, 0), S("nat-grass-tuft", 0, 38, 0),
    S("nat-grass-tuft", 0, 16, 0)
  ],
  decor: [
    D("torus", [0, 0.2, 24], [6.0, 0.2], "#3ED0C0", 0, "#3ED0C0"),
    D("torus", [0, 1.2, 24], [3.6, 0.16], "#E0B050", 0, "#E0B050"),
    D("box_emissive", [0, 0.1, 4], [12, 0.05, 0.24], "#3ED0C0", 0, "#3ED0C0"),
    D("box_emissive", [0, 3.0, -18], [8, 4.0, 0.1], "#3ED0C0", 0, "#3ED0C0"),
    D("torus", [0, 2.0, -30], [2.4, 0.2], "#3ED0C0", 0, "#3ED0C0")
  ]
};
