import { deadlineLabel, sectionLabel } from "../../pages/home/homeTime.js";
import { ACADEMY } from "./academyMap.js";

// Keep the campus destination intact. Only this trip carries the detail URL.
function stop(id, building, route, content) {
  const place = ACADEMY.find(p => p.id === building);
  return { id, ...content, place: { ...place, route, guideLabel: content.label } };
}

// The agenda also serves native clients. Translate its schedule shortcut
// and allow only details that have corresponding routes in the Web client.
function taskRoute(item) {
  if (item?.kind === "class" || item?.route === "/academic") return "/profile/academic";
  const detail = /^\/(?:tasks\/(?:assignment|personal|chaoxing)|courses|exams)\/[\w-]+$/;
  return detail.test(item?.route) ? item.route : "/tasks";
}

function taskStop(state, preferences) {
  const { todayAgenda: agenda, agendaError, agendaNotice, learningCommand, now } = state;
  const pending = agenda?.summary.pending;
  const open = agenda?.items.filter(t => !t.done) ?? [];
  const priorityItem = open.find(t => t.id === learningCommand.priorityAgendaId);
  const item = priorityItem ?? open[0];
  const source = agenda?.sources.chaoxing.state;
  const loading = state.agendaLoading || (!agenda && !agendaError);
  const needsSync = !item && (source === "not_bound" || source === "never_synced");
  const stale = agendaNotice || agenda?.stale || ["unavailable", "expired", "stale", "partial"].includes(source);
  const warning = agendaError ? "待办更新失败" : stale ? "数据待同步" : "";
  const complete = !loading && !warning && !needsSync && !item
    && pending === 0 && agenda.summary.total > 0 && agenda.summary.completed === agenda.summary.total;
  let title = item?.title;
  if (needsSync) title = source === "not_bound" ? "绑定学习通" : "同步学习通";
  else if (complete) title = "今天的待办已全部完成";
  else if (!item) title = warning || (loading ? "正在读取待办…" : pending ? "查看今日待办" : "今天没有待办");
  const time = item?.deadline && deadlineLabel(item.deadline, now);
  const sync = needsSync || (!item && stale);
  const detail = sync ? "查看同步设置" : item && warning ? warning : loading ? "更新中" : time || item?.kindLabel || "查看任务总览";
  const route = sync ? "/profile/chaoxing" : taskRoute(item);
  const building = sync || item?.kind === "personal_task" ? "profile" : "teaching";
  const remind = item?.kind === "exam" ? preferences.examReminder : preferences.taskDue;
  const urgent = Boolean(priorityItem && remind !== false && !loading && !warning
    && learningCommand.priority === "deadline" && item.kind !== "class");
  return stop("tasks", building, route, {
    label: "今日待办", count: pending, icon: complete ? "PhCheckCircle" : "PhCheckSquare",
    title, detail, time, complete, urgent,
    motion: complete ? "Cheer" : urgent ? "Ring" : item ? "Read" : "Listen",
  });
}

function courseStop(state) {
  const { todayCourses, scheduleAvailable, scheduleLoading } = state;
  const course = todayCourses[0];
  const title = course?.course_name || (scheduleLoading ? "正在读取课表…" : scheduleAvailable ? "今天没有排课" : "课表暂不可用");
  const time = course && sectionLabel(course);
  const detail = course ? [time, course.location].filter(Boolean).join(" · ") : "查看我的课表";
  const route = course?.course_id ? "/courses/" + encodeURIComponent(course.course_id) : "/profile/academic";
  return stop("course", "teaching", route, {
    label: "今日课程", count: scheduleAvailable ? todayCourses.length : null, icon: "PhBookOpenText",
    title, detail, time, motion: "Read", location: course?.location,
  });
}

export function buildGuideDay(state, preferences = {}) {
  const { nextExam, priority } = state.learningCommand;
  const course = courseStop(state);
  const tasks = taskStop(state, preferences);
  const examRoute = nextExam?.id ? "/exams/" + encodeURIComponent(nextExam.id) : "/exams";
  const extra = nextExam && priority !== "focus" ? stop("exam", "teaching", examRoute, {
    label: "近期考试", title: nextExam.course_name ? nextExam.course_name + "考试" : "考试安排",
    detail: [nextExam.exam_date, nextExam.start_time, nextExam.location].filter(Boolean).join(" · "),
    icon: "PhExam", motion: "Inspect",
  }) : stop("focus", "study", "/study", {
    label: "专注学习", title: "去自习室", detail: "开始一次专注", icon: "PhTimer", motion: "Stretch",
  });
  // /agenda/today also contains scheduled classes. Keep the actual course
  // link and offer the full timetable instead of listing the same class twice.
  const taskLink = tasks.place.route === "/profile/academic" && tasks.title === course.title
    ? { ...tasks, title: "查看今日课表", detail: "全部课程与上课地点" } : tasks;
  const stops = [taskLink, course, extra];
  const first = priority === "deadline" ? taskLink : priority === "course" ? course : extra;
  const name = state.user?.display_name || state.user?.name;
  return {
    name: name && name !== "同学" ? name : "",
    course, tasks, stops: [first, ...stops.filter(s => s !== first)],
  };
}
