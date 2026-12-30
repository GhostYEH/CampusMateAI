import { ACADEMY } from "../academyMap.js";

// The three stations are the left, central and right furnishings in each
// room. Links remain usable before the models load and without a GPU.
const station = (label, icon, to) => ({ label, icon, to });
const courses = station("我的课程", "PhBookOpen", "/courses");
const tasks = station("待办与作业", "PhListChecks", "/tasks");
const exams = station("考试安排", "PhExam", "/exams");
const forum = station("校园广场", "PhUsersThree", "/community");
const mail = station("通知中心", "PhEnvelope", "/notifications");
const chat = station("校园助手", "PhRobot", "/counselor");
const review = station("期末复习", "PhExam", "/agent/final-review");
const research = station("课程调研", "PhMagnifyingGlass", "/agent/course-research");
const notices = station("通知处理", "PhClipboardText", "/agent/notice-workflow");
const model = station("学习模型", "PhPlanet", "/learning-state");
const forecast = station("学业预测", "PhChartLineUp", "/prediction");
const study = station("专注计时", "PhTimer", "/study");
const plans = station("学习计划", "PhCalendar", "/plans");
const docs = station("学习资料", "PhFolderOpen", "/docs");
const stats = station("学习统计", "PhChartLineUp", "/statistics");
const profile = station("个人中心", "PhStudent", "/profile");
const edu = station("教务系统", "PhGraduationCap", "/profile/academic");
const settings = station("偏好设置", "PhGear", "/profile/settings");

function room(id, building, name, icon, accent, cloth, stations) {
  return { id, building, name, icon, accent, cloth, stations };
}

export const ROOMS = {
  lecture: room("lecture", "teaching", "阶梯教室", "PhChalkboardTeacher", "#206859", "#2b534b", [tasks, courses, exams]),
  board: room("board", "teaching", "委托大厅", "PhClipboardText", "#985027", "#793d32", [courses, tasks, mail]),
  clock: room("clock", "teaching", "钟楼考场", "PhClock", "#795132", "#75492d", [tasks, exams, review]),
  commons: room("commons", "community", "树下茶座", "PhCoffee", "#a74439", "#714237",
    [station("发布动态", "PhNotePencil", "/community/create"), forum, station("高校信息", "PhBuildings", "/university")]),
  post: room("post", "community", "校园邮局", "PhEnvelopeOpen", "#9e4933", "#883a2a", [forum, mail, notices]),
  lab: room("lab", "lab", "星图室", "PhPlanet", "#404985", "#313f67", [stats, model, forecast]),
  atelier: room("atelier", "innovation", "机械实验室", "PhRobot", "#176483", "#285761", [review, chat, research]),
  studio: room("studio", "innovation", "研习工作台", "PhLightbulb", "#435593", "#374761", [chat, research, notices]),
  greenhouse: room("greenhouse", "study", "玻璃花房", "PhTree", "#3a704b", "#526c51", [plans, study, docs]),
  archive: room("archive", "study", "藏书阁", "PhBookOpenText", "#42694f", "#354c41", [study, docs, stats]),
  quarters: room("quarters", "profile", "阁楼卧室", "PhHouse", "#844765", "#694041", [edu, profile, settings]),
  registrar: room("registrar", "profile", "教务档案室", "PhGraduationCap", "#316079", "#315056",
    [profile, edu, station("超星学习通", "PhBookOpenText", "/profile/chaoxing")]),
};

const locations = {
  courses: "lecture", tasks: "board", exams: "clock",
  community: "commons", university: "commons", notifications: "post", announcements: "post",
  "learning-state": "lab", prediction: "lab", counselor: "atelier",
  "final-review": "studio", "course-research": "studio", agent: "studio",
  study: "greenhouse", plans: "greenhouse", docs: "archive", statistics: "archive", profile: "quarters",
};

export function roomFor(pathname) {
  const [area, section, subpage] = pathname.toLowerCase().split("/").filter(Boolean);
  if (area === "courses" && subpage === "classroom") return null;
  if (area === "profile" && ["chaoxing", "academic"].includes(section)) return ROOMS.registrar;
  const room = ROOMS[locations[area]];
  if (!room) return null;
  if (room === ROOMS.studio && [area, section].includes("final-review")) return { ...room, stations: [chat, review, research] };
  if (room === ROOMS.lab && area === "prediction") return { ...room, stations: [stats, forecast, model] };
  if (room === ROOMS.archive && area === "statistics") return { ...room, stations: [study, stats, docs] };
  return room;
}

export function campusBuildingFor(pathname) {
  const clean = pathname.toLowerCase().replace(/\/+$/, "");
  const entrance = ACADEMY.find(place => place.route === clean);
  if (entrance) return entrance.id;
  if (/^\/(?:courses\/[^/]+\/)?classroom(?:\/live)?$/.test(clean)) return "library";
  if (clean === "/island") return "study";
  return roomFor(clean)?.building;
}

export function isCurrentStation(pathname, to) {
  const clean = pathname.toLowerCase().replace(/\/+$/, "");
  return clean === to || (to.startsWith("/agent/") && clean === to.slice(6));
}
