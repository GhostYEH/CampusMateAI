import { useState } from "react";
import { ClassroomBar } from "../inquiry/ClassroomBar.jsx";
import { timerMenu } from "./desk.mjs";
import StudyDesk from "./StudyDesk.jsx";

export default function FocusDesk({ goal, seconds, pomodoro, selectedMinutes, active, disabled, initialOpen, ...commands }) {
  const [cue, setCue] = useState(false);
  const [activity, setActivity] = useState(0);
  const rest = pomodoro.mode === "break";
  const minutes = rest ? pomodoro.breakMinutes : active ? pomodoro.focusMinutes : selectedMinutes;
  const menu = timerMenu({ active, rest, running: pomodoro.isRunning, minutes, seconds, ...commands });
  const title = active?.goal || goal || "完成一段专注学习";
  const time = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  return <StudyDesk {...menu} context={[active?.id, goal, minutes]} summary={active || rest ? time : minutes + " 分钟"}
    disabled={disabled} initialOpen={initialOpen} cue={cue} onActivity={() => setActivity(n => n + 1)}
    detail={rest ? "绿灯显示休息进度" : active ? "灯环显示本轮进度，转动可选复盘" : "转动选择时长，按下确认。目标为「" + title + "」"}>
    {menu.phase === "focus" && !disabled &&
      <ClassroomBar readingTask={title} onCueChange={setCue} dialActivity={activity} />}
  </StudyDesk>;
}
