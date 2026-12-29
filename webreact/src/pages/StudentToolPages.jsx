import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import * as api from "../data/api.js";
import { itemsOf, userErrorMessage } from "../data/contracts.js";
import { formatDateTime } from "../utils/date.js";
import { AsyncState, BackLink, Button, Modal, PageFrame, Panel, StatCard } from "../components/Primitives.jsx";
import { Icon } from "../components/Icon.jsx";
import { useAsyncResource } from "../hooks/useAsyncResource.js";

const errorText = (error, fallback = "操作失败，请稍后重试") => userErrorMessage(error, fallback);
const dayText = (value) => formatDateTime(value, { month: "numeric", day: "numeric", weekday: "short" }, "日期待定");

function useResource(loader, deps = []) {
  const resource = useAsyncResource(loader, deps);
  return { ...resource, error: resource.error ? errorText(resource.error, "加载失败，请稍后重试") : "" };
}

function PageNotice({ message, tone = "info" }) {
  return message ? <div className={`page-notice notice-${tone}`} role={tone === "error" ? "alert" : "status"}><Icon name={tone === "error" ? "PhWarningCircle" : "PhInfo"} size={17} />{message}</div> : null;
}


const blankExam = () => ({ course_name: "", exam_date: "", start_time: "", end_time: "", location: "", seat_number: "", exam_type: "", reminder_enabled: true, notes: "" });
const examFields = [
  { key: "course_name", label: "课程名称", required: true, full: true },
  { key: "exam_date", label: "考试日期", required: true, type: "date" },
  { key: "exam_type", label: "考试类型", placeholder: "例如：期末考试" },
  { key: "start_time", label: "开始时间", type: "time" },
  { key: "end_time", label: "结束时间", type: "time" },
  { key: "location", label: "地点" },
  { key: "seat_number", label: "座位号" },
];

function ExamForm({ form, setForm, onSubmit, submitLabel = "保存考试" }) {
  const set = (key, value) => setForm((current) => ({ ...current, [key]: value }));
  return (
    <form className="form-grid" onSubmit={onSubmit}>
      {examFields.map(({ key, label, full, ...props }) => (
        <div className={full ? "field full" : "field"} key={key}>
          <label htmlFor={`exam-${key}`}>{label}</label>
          <input id={`exam-${key}`} {...props} value={form[key]} onChange={(event) => set(key, event.target.value)} />
        </div>
      ))}
      <div className="field full">
        <label htmlFor="exam-notes">备注</label>
        <textarea id="exam-notes" rows="3" value={form.notes} onChange={(event) => set("notes", event.target.value)} />
      </div>
      <label className="check-label field full">
        <input type="checkbox" checked={form.reminder_enabled} onChange={(event) => set("reminder_enabled", event.target.checked)} />
        保存提醒偏好
      </label>
      <div className="form-footer field full"><Button>{submitLabel}</Button></div>
    </form>
  );
}

function examStartAt(exam) {
  if (!exam?.exam_date) return null;
  const date = String(exam.exam_date).slice(0, 10);
  const time = String(exam.start_time || "00:00");
  const value = new Date(`${date}T${time.length === 5 ? `${time}:00` : time}`);
  return Number.isNaN(value.getTime()) ? null : value.getTime();
}

function countdownLabel(exam, now = Date.now()) {
  const start = examStartAt(exam);
  if (start === null) return "时间待定";
  const minutes = Math.max(0, Math.floor((start - now) / 60000));
  if (start <= now) return "已开始/已结束";
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const rest = minutes % 60;
  return days ? `${days}天 ${hours}小时` : hours ? `${hours}小时 ${rest}分` : `${rest}分钟`;
}

function ExamCountdown({ exam }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer); }, []);
  return <small className="exam-countdown">{countdownLabel(exam, now)}</small>;
}

export function ExamsPage() {
  const resource = useResource(() => api.getExams(), []); const navigate = useNavigate(); const [open, setOpen] = useState(false); const [form, setForm] = useState(blankExam()); const [notice, setNotice] = useState(""); const [now, setNow] = useState(Date.now());
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer); }, []);
  const items = itemsOf(resource.data).slice().sort((a, b) => `${a.exam_date} ${a.start_time || ""}`.localeCompare(`${b.exam_date} ${b.start_time || ""}`)); const upcoming = items.filter((item) => { const start = examStartAt(item); return start !== null && start > now; }); const past = items.filter((item) => !upcoming.includes(item));
  async function save(event) { event.preventDefault(); try { await api.saveExam(form); setOpen(false); setForm(blankExam()); setNotice("考试安排已保存"); resource.reload(); } catch (error) { setNotice(errorText(error)); } }
  async function remove(id) { if (!window.confirm("确认删除这条考试安排吗？")) return; try { await api.deleteExam(id); setNotice("考试安排已删除"); resource.reload(); } catch (error) { setNotice(errorText(error)); } }
  return <PageFrame eyebrow="钟楼考场 · 日程" title="考试安排" description="把重要考试放进一个可回看的时间轴，提前为复习留出空间。" actions={<><Button variant="secondary" icon="PhArrowClockwise" onClick={resource.reload}>刷新</Button><Button icon="PhPlus" onClick={() => setOpen(true)}>添加考试</Button></>}>
    <PageNotice message={notice} tone={notice.includes("失败") ? "error" : "info"} />
    <div className="stat-grid"><StatCard label="全部考试" value={items.length} detail="已保存安排" icon="PhCalendarCheck" tone="blue" /><StatCard label="待参加" value={upcoming.length} detail="按开始时间计算" icon="PhTimer" tone="orange" /><StatCard label="最近一场" value={upcoming[0] ? countdownLabel(upcoming[0], now) : "—"} detail={upcoming[0]?.course_name || "暂无待参加考试"} icon="PhFlag" tone="violet" /></div>
    <AsyncState loading={resource.loading} error={resource.error} empty={!items.length ? "还没有考试安排" : null} onRetry={resource.reload}><Panel className="timeline-panel reveal"><div className="timeline">{items.map((item) => <div className="timeline-item" key={item.id}><button className="timeline-item-main" onClick={() => navigate(`/exams/${item.id}`)}><span className="timeline-date">{dayText(item.exam_date)}<small>{item.start_time || "时间待定"}{item.end_time ? ` - ${item.end_time}` : ""}</small><ExamCountdown exam={item} /></span><span className="timeline-dot" /><span className="timeline-copy"><strong>{item.course_name || "考试"}</strong><small>{item.exam_type || "考试"} · {item.location || "地点待定"} · 座位 {item.seat_number || "待定"}</small></span><Icon name="PhCaretRight" size={16} /></button><Button variant="danger" onClick={() => remove(item.id)} aria-label={`删除${item.course_name || "考试"}`}>删除</Button></div>)}</div>{past.length > 0 && <p className="muted-copy exam-history-note">已显示 {past.length} 场已开始或已结束的考试，历史安排仍可打开查看。</p>}</Panel></AsyncState>
    {open && <Modal title="添加考试" onClose={() => setOpen(false)}><ExamForm form={form} setForm={setForm} onSubmit={save} /></Modal>}
  </PageFrame>;
}

function useExam(examId) { const resource = useResource(() => api.getExams(), [examId]); const exam = itemsOf(resource.data).find((item) => String(item.id) === String(examId)) || null; return { ...resource, exam }; }
export function ExamEditPage() { const { examId } = useParams(); const navigate = useNavigate(); const resource = useExam(examId); const [form, setForm] = useState(null); const [error, setError] = useState(""); useEffect(() => { if (resource.exam && !form) setForm({ ...blankExam(), ...resource.exam }); }, [resource.exam, form]); async function save(event) { event.preventDefault(); try { await api.saveExam(form, examId); navigate(`/exams/${examId}`); } catch (cause) { setError(errorText(cause)); } } return <PageFrame eyebrow="钟楼考场 · 考试安排" title="编辑考试" actions={<BackLink to={`/exams/${examId}`}>返回详情</BackLink>}><PageNotice message={error} tone="error" /><AsyncState loading={resource.loading} error={resource.error} onRetry={resource.reload}>{form && <Panel><ExamForm form={form} setForm={setForm} onSubmit={save} submitLabel="保存修改" /></Panel>}</AsyncState></PageFrame>; }
