import { useNavigate } from "react-router-dom";
import StudyDesk from "./StudyDesk.jsx";
import { personalTaskId } from "./desk.mjs";
import { bringToStudy } from "./focusTransfer.js";

export default function TargetDesk({ session, items, disabled, title = "选择待办", ...props }) {
  const navigate = useNavigate();
  const actions = items.filter(task => !task.done && task.title?.trim()).map(task => ({
    id: [task.kind, task.id, task.title],
    label: task.title,
    detail: personalTaskId(task) ? "按下带入专注室，开始后关联这项待办" : "按下带入专注室，仅填入目标",
    run: () => bringToStudy(navigate, session, task.title, task),
  }));
  if (!actions.length) return null;
  return <StudyDesk title={title} summary={actions.length + " 项"} actions={actions} disabled={disabled} phase="ready" {...props} />;
}
