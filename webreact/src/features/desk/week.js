import { localDateKey } from "../../utils/date.js";

export function focusWeek(completed, now = new Date()) {
  const weekday = new Intl.DateTimeFormat("zh-CN", { weekday: "short" });
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));
    const key = localDateKey(date);
    const sessions = completed.filter(item => item.started_at && localDateKey(item.started_at) === key);
    const seconds = sessions.reduce((sum, item) => sum + Math.max(0, Number(item.duration_seconds) || 0), 0);
    return { key, label: weekday.format(date).replace("周", ""), minutes: Math.round(seconds / 60), sessions };
  });
}
