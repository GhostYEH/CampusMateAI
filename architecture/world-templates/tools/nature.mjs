import { R, P, S, D, slotsOf, buildInterior, stationFurniture, ecoLabFurniture } from "./common.mjs";

export const nature = {
  templateId: "tpl.nature",
  prefix: "nature",
  worldId: "world.template.nature",
  title: "河谷观测站",
  englishTitle: "River Valley Field Station",
  theme: "草绿、土黄与远山蓝；河谷、湿地、林地与观测塔组成的自然研究场。",
  premise: "河谷观测站负责长期生态记录。你是新来的野外课程向导，要先从河谷营地出发、经过观景台、进入野外站与生态实验室，再把观察与系统型知识点挂到自然知识槽。",
  identity: "一座有机步道世界：河谷营地、观景台、野外站、生态实验室、湿地观察区、山脊观测塔。",
  story: "观测站准备开放地理、生态、环境与跨学科课程。护林员要求你先完成一次样线巡检：点亮三处自然槽，再到山脊塔提交观察记录。",
  playerRole: "野外课程向导",
  conflict: "河谷正在换季，观测点需要重新校准；没有记录就无法开课。",
  motivation: "每点亮一处自然槽，观测站的记录灯就亮起一段。",
  tone: "开阔、安静、带风声与水声。",
  audience: "地理、生态、环境、生物与跨学科课程；适合观察、尺度、系统与因果型知识点。",
  grammar: "grammar.nature-world",
  biome: "biome.open-field",
  subjectAreas: ["natural-science", "interdisciplinary", "other", "vocational-technical"],
  colors: { skyTop: "#6E9CB4", skyHorizon: "#E8E2C8", ground: "#B7C48E", path: "#D8C9A2", structure: "#E8E0C8", accent: "#3E7A5E", gold: "#C9A04A", regionDefault: "#C9D2A4" },
  regions: [
    R("river-camp", "河谷营地", "story", [-12, 12, 36, 50], "#C2CF9C", "不承载新知识；完成营地登记、样线图与安全告知。", "出生点、任务板、向导 NPC。"),
    R("viewpoint", "观景台", "hub", [-18, 18, 12, 34], "#CED6A4", "方向枢纽；用观测桩与地形模型提示三条样线。", "地图碑、生态学家、主路分叉。"),
    R("field-station", "野外站", "teaching", [-50, -20, -2, 28], "#BECB98", "承载观察、记录、分类与样地型知识槽。", "野外站入口、观察知识槽。"),
    R("eco-lab", "生态实验室", "teaching", [20, 50, -2, 28], "#C6D2A6", "承载系统、因果、参数与模型型知识槽。", "生态实验室入口、系统知识槽。"),
    R("wetland", "湿地观察区", "teaching", [-22, 22, -18, 10], "#B8C894", "承载尺度、演化、适应与野外证据型知识槽。", "木栈道、湿地知识槽、NPC 活动区。"),
    R("ridge-tower", "山脊观测塔", "climax", [-16, 16, -50, -22], "#CBD4A6", "综合校准；要求前三槽全部点亮。", "终审终端、观测塔地标。"),
    R("upper-sample", "上游样地", "extension", [30, 50, -48, -32], "#B6C28E", "预留扩展地块；WorldPatch 新增样地从这里接入。", "扩展标记、未来样地。")
  ],
  paths: [
    P("path.main", "河谷主步道", "main", 6, [[0, 50], [2, 40], [-2, 34], [0, 24], [2, 12], [-1, -2], [0, -22], [0, -32]], "river-camp", "ridge-tower"),
    P("path.field", "野外站小径", "secondary", 4, [[0, 26], [-20, 26], [-32, 26], [-34, 20]], "viewpoint", "field-station"),
    P("path.eco", "实验室小径", "secondary", 4, [[2, 26], [20, 26], [32, 26], [34, 20]], "viewpoint", "eco-lab"),
    P("path.wetland", "湿地栈道", "secondary", 4, [[-18, 4], [-8, -4], [8, -4], [18, 4]], "field-station", "eco-lab"),
    P("path.ridge", "山脊步道", "secondary", 4, [[-16, -10], [-6, -16], [6, -16], [16, -10]], "wetland", "ridge-tower"),
    P("path.extension", "上游便道", "service", 4, [[2, -30], [30, -34]], "ridge-tower", "upper-sample")
  ],
  buildings: [
    { key: "field", id: "building.field-station", name: "河谷野外站", prefab: "arch.house-01", center: [-34, 12], size: [10.5, 10.5], height: 4.2, interior: "field-station", entrance: [-34, 17.6], facing: "south", theme: "木石野外站；内部是记录、标本与地形模型。", color: "#F0E6CC" },
    { key: "eco", id: "building.eco-lab", name: "生态实验室", prefab: "arch.research-center-01", center: [34, 12], size: [14.1, 10.5], height: 8.4, interior: "eco-lab", entrance: [34, 17.6], facing: "south", theme: "低矮生态实验室；一层是样本分析与生态模型。", color: "#E6ECD2" },
    { key: "kiosk", id: "building.camp-kiosk", name: "营地登记亭", prefab: null, center: [-7, 44], size: [5, 4], height: 3.2, interior: null, entrance: [-7, 42], facing: "south", theme: "木结构营地登记亭。", color: "#F0E2C0" },
    { key: "tower", id: "building.ridge-tower", name: "山脊观测塔", prefab: "arch.tower-01", center: [0, -36], size: [6.2, 6.5], height: 8.5, interior: null, entrance: [0, -32.6], facing: "south", theme: "山脊上的观测塔，塔顶有风向标。", color: "#DAE0B8" }
  ],
  interiors: [
    buildInterior("field-station", "河谷野外站 · 记录厅", "field", [22, 14], 4.2, [8.8, 0, 0], "portal.field.exit",
      [
        { id: "zone.field.entry", name: "入口区", bounds: { x: [5, 11], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.field.record", name: "记录区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "archive" },
        { id: "zone.field.sample", name: "标本区", bounds: { x: [-11, -6], z: [-5, 5], y: [0, 0] }, type: "storage" }
      ],
      stationFurniture(), "npc.ranger"),
    buildInterior("eco-lab", "生态实验室 · 分析厅", "eco", [20, 14], 4.4, [8.2, 0, 0], "portal.eco.exit",
      [
        { id: "zone.eco.entry", name: "入口区", bounds: { x: [5, 10], z: [-5, 5], y: [0, 0] }, type: "entry" },
        { id: "zone.eco.analysis", name: "样本分析区", bounds: { x: [-6, 5], z: [-5, 5], y: [0, 0] }, type: "experiment" },
        { id: "zone.eco.model", name: "生态模型区", bounds: { x: [-10, -6], z: [-5, 5], y: [0, 0] }, type: "display" }
      ],
      ecoLabFurniture(), "npc.ecologist")
  ],
  npcs: [
    { key: "greeter", id: "npc.guide", name: "山禾", title: "营地向导", role: "quest-giver", scene: "river-camp", position: [0, 0, 45.5], facing: [0, 0, -1], charAsset: "char.npc-01", color: "#4E7A56", accent: "#C9A04A", topics: ["营地登记", "样线图", "三处自然槽"], intro: "河谷营地先登记，再领样线图。湿地栈道会滑，走慢一点。", barks: ["跟着样桩走。", "看到异常先记录，再靠近。"] },
    { key: "guide", id: "npc.ecologist", name: "林望", title: "生态学家", role: "guide", scene: "viewpoint", position: [-6, 0, 28], facing: [1, 0, 0], charAsset: "char.scientist-01", color: "#3E6E5A", accent: "#C9A04A", topics: ["野外站", "生态实验室", "湿地"], intro: "观景台向西是野外站，向东是生态实验室，向北是湿地。三处都点亮，山脊塔才会收观察记录。", barks: ["先看尺度，再看细节。", "湿地是系统的交汇处。"] },
    { key: "ranger", id: "npc.ranger", name: "木杉", title: "护林员", role: "teacher", scene: "field-station", position: [-2, 0, -3.4], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#4E6E4A", accent: "#C9A04A", topics: ["样地记录", "标本", "季节变化"], intro: "野外站承载观察、记录和分类。样地编号、日期、天气都要写清楚。", barks: ["没有记录，就没有观察。", "标本要标注采集地。"] },
    { key: "ecologist", id: "npc.ecologist-lab", name: "叶澜", title: "生态研究员", role: "teacher", scene: "eco-lab", position: [3, 0, 3.6], facing: [0, 0, -1], charAsset: "char.researcher-01", color: "#3E6E6A", accent: "#C9A04A", topics: ["系统模型", "因果", "参数"], intro: "实验室承载系统、因果与参数。不要只给相关，要能指出机制。", barks: ["相关不等于因果。", "先画边界，再建模。"] },
    { key: "warden", id: "npc.warden", name: "岩叔", title: "山脊巡护员", role: "guide", scene: "ridge-tower", position: [3.5, 0, -28], facing: [0, 0, 1], charAsset: "char.npc-01", color: "#5E5A3E", accent: "#C9A04A", topics: ["终审终端", "观察记录", "上游样地"], intro: "山脊塔只认完整观察记录。三处自然槽全亮，塔前终端才会开。", barks: ["风大，站稳。", "上游样地从便道接。"] }
  ],
  slots: slotsOf("nature", [
    { label: "观察记录槽", kind: "observation", accepts: ["memory", "structure", "process"], purpose: "承载观察、记录、分类、样地与季节变化型知识点。", probe: { prompt: "野外站最适合先训练什么？", options: ["按样地记录并分类", "排练戏剧", "拆装发动机"], answer: 0, success: "观察记录槽已点亮：这里接受可复核的野外记录。", failure: "野外站的核心是观察、记录与分类。" } },
    { label: "系统模型槽", kind: "model", accepts: ["relation", "parameter", "process", "structure"], purpose: "承载系统、因果、参数、模型与尺度型知识点。", probe: { prompt: "生态实验室最适合承载什么？", options: ["建立系统模型并验证因果", "背诵历法", "进行金属焊接"], answer: 0, success: "系统模型槽已点亮：这里接受可建模、可验证的系统知识。", failure: "生态实验室关心系统、因果与模型。" } },
    { label: "湿地演化槽", kind: "field", accepts: ["process", "relation", "affect", "argument"], purpose: "承载尺度、演化、适应、证据与野外判断型知识点。", probe: { prompt: "湿地观察区最适合观察什么？", options: ["尺度、演化与系统交汇", "舞台灯光", "法律条文"], answer: 0, success: "湿地演化槽已点亮：这里接受跨尺度的自然证据。", failure: "湿地观察的是尺度、演化与系统交汇。" } },
    { label: "综合校准槽", kind: "synthesis", accepts: ["any"], purpose: "章节终审；要求前三槽全部点亮后，综合调用观察、系统与野外证据知识。", probe: { prompt: "山脊观测塔在什么条件下开放终审？", options: ["三处自然槽全部点亮", "与营地向导对话一次", "进入野外站即可"], answer: 0, success: "模板校准完成：河谷观测站已准备好接入第一门自然课程。", failure: "山脊塔只认完整的观察链。" } }
  ]),
  climaxRegion: "ridge-tower",
  slotRegions: { "slot-a": "field-station", "slot-b": "eco-lab", "slot-c": "wetland", "slot-climax": "ridge-tower" },
  slotPositions: { "slot-a": [-30, 0, 26], "slot-b": [30, 0, 26], "slot-c": [0, 0, -6], "slot-climax": [0, 0, -28] },
  mapPosition: [-6, 0, 31],
  boardPosition: [0, 0, 41],
  extensionMarker: [40, 0, -38],
  scenery: [
    S("nat-tree-oak", -16, 32, 0), S("nat-tree-broad", 16, 32, 0), S("nat-tree-pine", -24, 26, 0),
    S("nat-tree-pine-round", 24, 26, 0), S("nat-tree-small", -12, 22, 0), S("nat-tree-small", 12, 22, 0),
    S("nat-bush-large", -20, 8, 0), S("nat-bush", 20, 8, 0), S("nat-rock-a", -44, 30, 0),
    S("nat-rock-b", 44, 30, 0), S("nat-flower-red", -10, 30, 0), S("nat-flower-yellow", 10, 30, 0),
    S("nat-flower-purple", -8, 38, 0), S("nat-grass-tuft", 8, 38, 0), S("nat-tree-oak", -44, -6, 0),
    S("nat-tree-broad", 44, -6, 0), S("nat-bush", -40, 4, 0), S("nat-bush", 40, 4, 0),
    S("nat-stone-tall", -18, -12, 0), S("nat-stone-tall", 18, -12, 0), S("nat-log", -12, -18, 0),
    S("nat-log", 12, -18, 0), S("nat-fence", -12, 40, 90), S("nat-fence", 12, 40, 90)
  ],
  decor: [
    D("plane", [0, -0.2, -6], [14, 8], "#5A8E8A"),
    D("cylinder", [0, 1.2, -26], [2.4, 2.4], "#D8E0B8"),
    D("box", [0, 0.1, -6], [16, 0.06, 1.4], "#C9A04A"),
    D("torus", [0, 2.0, -30], [2.0, 0.18], "#C9A04A", 0, "#C9A04A")
  ]
};
