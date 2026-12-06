/**
 * Campus diorama data.
 *
 * The homepage renders one small pastel campus island. Every clickable
 * facility keeps its own scene anchor (label + camera focus) here so the
 * Three.js scene and the foreground workbench stay in sync without
 * duplicating coordinates in two places.
 */

export const CAMPUS_PALETTE = Object.freeze({
  grass: "#a2c466",
  grassDeep: "#89ab50",
  soil: "#bd9068",
  soilDeep: "#9c7152",
  soilBottom: "#7d5a43",
  path: "#e9e1d2",
  pathInner: "#f1eadd",
  pathBorder: "#d7cbb6",
  plaza: "#eee6d7",
  plazaInner: "#f5efe3",
  pad: "#e6cba6",
  cream: "#f7eeda",
  creamDeep: "#efe2c9",
  roof: "#6d97c8",
  roofLight: "#82a9d6",
  roofDeep: "#5a81b2",
  roofWarm: "#d9a88e",
  glass: "#d3e6f1",
  glassDeep: "#b9d6e7",
  glassWarm: "#ffe1ad",
  wood: "#a97750",
  woodDeep: "#8a5f3f",
  metal: "#6f7c6f",
  white: "#fbf6ea",
  foliage: ["#84a34a", "#93b254", "#a5bd62", "#76943f"],
  trunk: "#9a7350",
  flower: "#fffaf0",
  gold: "#f0c96e",
});

export const CAMPUS_BUILDINGS = Object.freeze([
  {
    id: "library",
    name: "图书馆",
    eyebrow: "知识中心",
    description: "靠窗的阅读位、木质长桌和安静书架都已就绪。把今天的阅读、作业和复习，留在一段完整的时间里。",
    action: "进入学习空间",
    route: "/classroom/library",
    icon: "PhBookOpenText",
    tags: ["课程资料", "安静座位", "学习空间"],
    color: "#6e97c9",
    label: [-4.8, 5.9, -4.1],
    focus: { x: -4.6, z: -3.4, zoom: 1.12 },
  },
  {
    id: "teaching",
    name: "教学楼",
    eyebrow: "课程与课堂",
    description: "今天的课程、课堂直播和课程资料都从这里开始。先看看下一节课在哪间教室，再决定去哪儿。",
    action: "查看我的课程",
    route: "/courses",
    icon: "PhChalkboardTeacher",
    tags: ["课程表", "在线课堂", "课堂资料"],
    color: "#5f86b8",
    label: [4.7, 6.6, -4.5],
    focus: { x: 4.6, z: -3.6, zoom: 1.1 },
  },
  {
    id: "study",
    name: "自习室",
    eyebrow: "专注空间",
    description: "番茄钟、白噪音和专注记录都在这一间小屋。挑一个目标，关掉消息，给自己一段不被打断的时间。",
    action: "开始专注",
    route: "/study",
    icon: "PhTimer",
    tags: ["番茄钟", "白噪音", "专注记录"],
    color: "#8ba75a",
    label: [-6.7, 4.5, 3.5],
    focus: { x: -6.4, z: 3.2, zoom: 1.16 },
  },
  {
    id: "community",
    name: "校园广场",
    eyebrow: "社区与咖啡",
    description: "咖啡角的遮阳伞下适合歇一会儿。看看同学们的新动态，交换笔记，或者报名一个校园活动。",
    action: "去校园广场",
    route: "/community",
    icon: "PhChatsCircle",
    tags: ["校园动态", "同学互助", "校园活动"],
    color: "#c89a6a",
    label: [4.9, 4.1, 3.7],
    focus: { x: 4.8, z: 3.1, zoom: 1.16 },
  },
  {
    id: "profile",
    name: "个人空间",
    eyebrow: "你的宿舍楼",
    description: "课表、头像、账号与偏好都收在这里。把个人空间整理好，下一次打开校园会更顺手。",
    action: "打开个人空间",
    route: "/profile",
    icon: "PhHouse",
    tags: ["个人资料", "课表同步", "偏好设置"],
    color: "#9b8fc4",
    label: [-9.6, 5.9, -4.8],
    focus: { x: -9.3, z: -4.0, zoom: 1.16 },
  },
  {
    id: "sports",
    name: "运动场",
    eyebrow: "校园生活",
    description: "沿着跑道走一圈，让脑子透透气。也可以去学习岛，看看这段时间积累下来的学习足迹。",
    action: "打开学习岛",
    route: "/island",
    icon: "PhFlagCheckered",
    tags: ["跑道", "放松一下", "学习足迹"],
    color: "#7fa68a",
    label: [8.9, 2.3, 5.8],
    focus: { x: 8.5, z: 5.1, zoom: 1.2 },
  },
]);

export const CAMPUS_BUILDING_BY_ID = Object.freeze(
  Object.fromEntries(CAMPUS_BUILDINGS.map((building) => [building.id, building])),
);

export function findCampusBuilding(id) {
  return id ? CAMPUS_BUILDING_BY_ID[id] || null : null;
}
