// 模板定义共用构造器与通用室内家具集。

export const R = (key, name, type, [x1, x2, z1, z2], color, teaching, game) => ({
  key, name, type,
  bounds: { x: [x1, x2], z: [z1, z2], y: [0, 0.6] },
  color, teaching, game
});

export const P = (id, name, kind, width, points, from, to) => ({ id, name, kind, width, points, from, to });

export const F = (asset, x, z, yaw = 0, label = "") => ({ asset, x, z, yaw, label });

export const S = (asset, x, z, yaw = 0, scale = 1) => ({ asset, x, z, yaw, scale });

export const D = (kind, pos, size, color, rotY = 0, emissive = null) => ({ kind, pos, size, color, rotY, emissive });

export function slotsOf(prefix, probes) {
  return [
    { key: "slot-a", id: `slot.${prefix}.a`, label: probes[0].label, kind: probes[0].kind, accepts: probes[0].accepts, purpose: probes[0].purpose, probe: probes[0].probe },
    { key: "slot-b", id: `slot.${prefix}.b`, label: probes[1].label, kind: probes[1].kind, accepts: probes[1].accepts, purpose: probes[1].purpose, probe: probes[1].probe },
    { key: "slot-c", id: `slot.${prefix}.c`, label: probes[2].label, kind: probes[2].kind, accepts: probes[2].accepts, purpose: probes[2].purpose, probe: probes[2].probe },
    { key: "slot-climax", id: `slot.${prefix}.climax`, label: probes[3].label, kind: probes[3].kind, accepts: probes[3].accepts, purpose: probes[3].purpose, probe: probes[3].probe }
  ];
}

export function buildInterior(key, name, parentKey, size, height, spawn, exitPortalKey, zones, furniture, npcKey) {
  return { key, name, parentKey, size, height, spawn, exitPortalKey, zones, furniture, npcKey };
}

export function libraryFurniture() {
  const shelves = [-8, -4.5, -1, 2.5, 6].map((x, i) => F("furn.bookshelf-01", x, -5.6, 180, `书架 ${i + 1}`));
  return [
    F("env.door-01", 10.2, 0, 90, "入口门"),
    ...shelves,
    F("furn.desk-01", -5, 1.8, 0, "阅览桌 A"),
    F("furn.desk-01", 0, 1.8, 0, "阅览桌 B"),
    F("furn.desk-01", 5, 1.8, 0, "阅览桌 C"),
    F("furn.chair-02", -5, 3.4, 180, "木椅 A"),
    F("furn.chair-02", 0, 3.4, 180, "木椅 B"),
    F("furn.chair-02", 5, 3.4, 180, "木椅 C"),
    F("furn.display-case-01", -8.5, 4.8, 0, "珍本展示柜"),
    F("deco.desk-lamp-01", -5, 1.2, 0, "台灯 A"),
    F("deco.desk-lamp-01", 0, 1.2, 0, "台灯 B"),
    F("deco.plant-01", 8.6, 5.4, 0, "盆栽"),
    F("int.holographic-projector-01", 7.2, -2.4, 0, "检索全息台")
  ];
}

export function labFurniture() {
  return [
    F("env.door-02", 9.6, 0, 90, "入口门"),
    F("furn.workbench-01", -6.2, -1.2, 0, "实验台 A"),
    F("furn.workbench-01", 0, -1.2, 0, "实验台 B"),
    F("furn.workbench-01", 6.2, -1.2, 0, "实验台 C"),
    F("eq.lab-equipment-02", -6.2, 3.8, 0, "分析台 A"),
    F("eq.lab-equipment-02", 6.2, 3.8, 0, "分析台 B"),
    F("eq.lab-equipment-01", -8.6, -5.2, 0, "扫描门"),
    F("eq.computer-terminal-01", 0, -5.2, 0, "实验终端"),
    F("eq.display-screen-01", -2.4, -6.7, 0, "数据屏 A"),
    F("eq.display-screen-01", 2.4, -6.7, 0, "数据屏 B"),
    F("eq.storage-equipment-02", 8.4, -4.8, 0, "周转箱"),
    F("eq.storage-equipment-01", -8.6, 4.8, 0, "储物罐"),
    F("deco.plant-01", 8.4, 5.2, 0, "盆栽"),
    F("int.interactive-pedestal-01", 4.8, -5.2, 0, "样本基座")
  ];
}

export function workshopFurniture() {
  return [
    F("env.door-02", 10.6, 0, 90, "卷帘门"),
    F("furn.workbench-01", -7, -2.4, 0, "装配工作台"),
    F("eq.industrial-machine-01", -3, -5.2, 0, "观察窗机床"),
    F("eq.industrial-machine-02", 3, -5.2, 0, "管线接口机"),
    F("eq.industrial-machine-03", 7.6, -5.2, 0, "方形料斗"),
    F("eq-conveyor", 0, 0.4, 0, "传送带"),
    F("furn.storage-cart-01", -6.2, 3.6, 0, "工具车"),
    F("eq.storage-equipment-02", 4.4, 4.4, 0, "周转箱 A"),
    F("eq.storage-equipment-02", 6.2, 4.4, 0, "周转箱 B"),
    F("deco.container-01", 8.2, 2.6, 0, "圆桶"),
    F("eq.control-console-01", 0, 5.2, 180, "工位控制台"),
    F("eq.display-screen-01", 0, 6.8, 180, "工位看板"),
    F("eq-gear", -9, 4.6, 0, "大齿轮"),
    F("deco.plant-01", 9, -2.2, 0, "盆栽")
  ];
}

export function archiveFurniture() {
  return [
    F("env.door-01", 10.2, 0, 90, "档案馆门"),
    F("furn.bookshelf-02", -8.4, -5.4, 180, "密排架 A"),
    F("furn.bookshelf-02", -4.2, -5.4, 180, "密排架 B"),
    F("furn.bookshelf-02", 0, -5.4, 180, "密排架 C"),
    F("furn.bookshelf-02", 4.2, -5.4, 180, "密排架 D"),
    F("furn.bookshelf-02", 8.4, -5.4, 180, "密排架 E"),
    F("furn.desk-01", -5, 1.6, 0, "编目桌"),
    F("furn.desk-01", 1, 1.6, 0, "阅览桌"),
    F("furn.chair-02", -5, 3.2, 180, "木椅 A"),
    F("furn.chair-02", 1, 3.2, 180, "木椅 B"),
    F("furn.display-case-01", -8.8, 4.6, 0, "手稿展示柜"),
    F("deco.books-01", 8.4, 4.6, 0, "书堆"),
    F("deco.wall-lamp-01", -8.8, -2.2, 0, "壁灯"),
    F("int.holographic-projector-01", 6.4, -2.2, 0, "检索台")
  ];
}

export function stationFurniture() {
  return [
    F("env.door-01", -9.6, 0, 90, "野外站门"),
    F("furn.desk-01", -5.2, -1.6, 0, "记录桌"),
    F("furn-desk-corner", 2.4, -4.6, 0, "角落工作台"),
    F("furn.cabinet-01", -8.4, -5.2, 0, "标本柜 A"),
    F("furn.cabinet-01", 7.8, -5.2, 0, "标本柜 B"),
    F("eq-sample-tray", -2.6, 3.8, 0, "样本托盘 A"),
    F("eq-sample-tray", 1.2, 3.8, 0, "样本托盘 B"),
    F("eq-sample-container", 5, 3.8, 0, "样本容器"),
    F("eq-lab-terminal", 6.8, -1.2, 0, "野外终端"),
    F("eq.display-screen-01", 0, -6.8, 0, "数据屏"),
    F("deco.plant-01", -8.6, 5, 0, "盆栽"),
    F("deco.books-01", 4.8, -4.6, 0, "野外记录册"),
    F("furn.chair-02", -5.2, 0.4, 0, "木椅"),
    F("int.holographic-projector-01", -1, -3.8, 0, "地形全息台")
  ];
}

export function terminalFurniture() {
  return [
    F("env.door-02", 9.6, 0, 90, "接口门"),
    F("eq.computer-terminal-01", -7.4, -4.6, 0, "终端 A"),
    F("eq.computer-terminal-01", -4.2, -4.6, 0, "终端 B"),
    F("eq.computer-terminal-01", 4.2, -4.6, 0, "终端 C"),
    F("eq.computer-terminal-01", 7.4, -4.6, 0, "终端 D"),
    F("eq-display-wall", 0, -6.8, 0, "数据墙"),
    F("eq.control-console-01", 0, 0, 180, "路由控制台"),
    F("eq-data-screen", -7.4, 2.4, 0, "数据屏 A"),
    F("eq-data-screen", 7.4, 2.4, 0, "数据屏 B"),
    F("int.holographic-projector-01", 0, 3.8, 0, "节点投影台"),
    F("int.interactive-pedestal-01", -4.4, 3.8, 0, "接口基座 A"),
    F("int.interactive-pedestal-01", 4.4, 3.8, 0, "接口基座 B"),
    F("deco.ceiling-lamp-01", 0, -1.2, 0, "吊灯"),
    F("deco.plant-01", 8.6, 5, 0, "盆栽")
  ];
}

export function councilFurniture() {
  return [
    F("env.door-01", 9.6, 0, 90, "议事厅门"),
    F("furn-desk-corner", -6, -3.4, 0, "长桌 A"),
    F("furn-desk-corner", 0, -3.4, 0, "长桌 B"),
    F("furn-desk-corner", 6, -3.4, 0, "长桌 C"),
    F("furn-chair-modern", -6, -1.2, 180, "议员椅 A"),
    F("furn-chair-modern", 0, -1.2, 180, "议员椅 B"),
    F("furn-chair-modern", 6, -1.2, 180, "议员椅 C"),
    F("furn.display-case-01", -8.6, 4.8, 0, "法案展示柜"),
    F("furn.bookshelf-02", 8.4, 4.4, 180, "议事档案"),
    F("eq.display-screen-01", 0, -6.6, 0, "议事大屏"),
    F("deco.wall-lamp-01", -8.6, -1.6, 0, "壁灯 A"),
    F("deco.wall-lamp-01", 8.6, -1.6, 0, "壁灯 B"),
    F("deco.plant-01", -8.6, 1.8, 0, "盆栽"),
    F("int.interactive-pedestal-01", 4.4, 4.4, 0, "表决基座")
  ];
}

export function ecoLabFurniture() {
  return [
    F("env.door-02", 9.6, 0, 90, "实验室门"),
    F("eq.lab-equipment-02", -6.4, -2.2, 0, "分析台 A"),
    F("eq.lab-equipment-02", 0, -2.2, 0, "分析台 B"),
    F("eq.lab-equipment-02", 6.4, -2.2, 0, "分析台 C"),
    F("eq-sample-tray", -4.8, 2.2, 0, "样本盘 A"),
    F("eq-sample-tray", 0, 2.2, 0, "样本盘 B"),
    F("eq-sample-tray", 4.8, 2.2, 0, "样本盘 C"),
    F("eq-sample-container", 8.4, 4.6, 0, "样本容器"),
    F("eq-lab-terminal", -8.4, -5.2, 0, "生态终端"),
    F("eq-data-screen", 0, -6.6, 0, "生态数据屏"),
    F("deco.plant-01", -8.4, 5, 0, "盆栽 A"),
    F("deco.plant-01", 8.4, 0.4, 0, "盆栽 B"),
    F("int.holographic-projector-01", 0, 4.4, 0, "生态模型台"),
    F("furn.stool-01", -3, 4.2, 0, "高脚凳")
  ];
}

export function serverFurniture() {
  return [
    F("env.door-02", 9.6, 0, 90, "舱门"),
    F("eq.industrial-machine-01", -7, -4.8, 0, "机柜 A"),
    F("eq.industrial-machine-01", -3.2, -4.8, 0, "机柜 B"),
    F("eq.industrial-machine-01", 3.2, -4.8, 0, "机柜 C"),
    F("eq.industrial-machine-01", 7, -4.8, 0, "机柜 D"),
    F("eq.control-console-01", 0, -0.6, 180, "运维控制台"),
    F("eq.computer-terminal-01", -7, 2.4, 0, "监控终端 A"),
    F("eq.computer-terminal-01", 7, 2.4, 0, "监控终端 B"),
    F("eq.display-screen-01", -7, 5.2, 180, "状态屏 A"),
    F("eq.display-screen-01", 7, 5.2, 180, "状态屏 B"),
    F("eq.storage-equipment-01", 8.6, -1.4, 0, "冷却罐"),
    F("deco.ceiling-lamp-01", 0, 2.4, 0, "吊灯"),
    F("int.interactive-pedestal-01", 3.8, 3.8, 0, "节点基座"),
    F("deco.plant-01", -8.6, 5, 0, "盆栽")
  ];
}
