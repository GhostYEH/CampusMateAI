import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ArrowUpRight, BookOpen, BookText, ChartNoAxesColumn, ClipboardList, Lightbulb, Timer } from "lucide-react";
import { client, createTask, login } from "../../data/api.js";
import { readStoredSession } from "../../app/auth.js";
import StudyDesk from "./StudyDesk.jsx";
import "./demo.css";

const routes = [
  ["/classroom", "在线课堂", "输入课题，转动选答案", BookOpen],
  ["/course-research", "课程研究", "把自己的问题带进自习", Lightbulb],
  ["/tasks", "待办与作业", "从待办中挑一件来做", ClipboardList],
  ["/docs", "阅读", "带上一本书或一个章节", BookText],
  ["/study", "专注自习室", "计时、预演提醒和复盘", Timer],
  ["/statistics", "学习统计", "转动回看近七天记录", ChartNoAxesColumn],
];

async function openScene(path) {
  // Only the isolated launcher enables this page. Never seed the normal app.
  if (!import.meta.env.DEV || import.meta.env.VITE_STUDY_DESK !== "simulate" || location.hostname !== "127.0.0.1" ||
      client.defaults.baseURL !== "/api/v1") throw Error("请从项目的学习旋钮仿真入口启动。");
  const existing = readStoredSession();
  if (!existing) {
    const username = "desk_" + crypto.randomUUID().replaceAll("-", "");
    const password = crypto.randomUUID();
    await client.post("/auth/register", { username, password, display_name: "自习体验" });
    const student = await login(username, password);
    localStorage.setItem("campus_session", JSON.stringify(student));
    for (const title of ["用生活中的选择解释机会成本", "整理欧姆定律的三组读数"]) {
      await createTask({ title, source_name: "仿真示例" });
    }
  }
  location.assign(path);
}

function Demo() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function visit(path) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await openScene(path);
    } catch {
      setBusy(false);
      setError("临时自习服务未就绪，请检查启动窗口后重试。");
    }
  }
  if (import.meta.env.VITE_STUDY_DESK !== "simulate") {
    return <p>请在项目根目录运行「启动学习旋钮仿真.cmd」，使用新窗口内的地址。</p>;
  }
  return <div className="desk-demo">
    <header><img src="/assets/campus/heyu/Heyu.svg" width="43" height="48" alt="" />
      <b>河湾学苑</b><span>本机演示 · 临时账号</span>
    </header>
    <section className="demo-guide">
      <div>
        <p>自主学习 / 固件仿真</p>
        <h1>一枚旋钮，<br />从好奇到复盘。</h1>
        <p>按下进入课堂，或顺时针转两格选待办。<br />每个页面都会告诉你下一次按下能做什么。</p>
      </div>
      <StudyDesk title="选择起点" phase="ready" disabled={busy}
        actions={routes.map(([path, label, detail]) => ({ id: path, label, detail, run: () => visit(path) }))} />
    </section>
    <nav aria-label="直接进入演示环节">
      {routes.map(([path, name, note, Icon]) => <button key={path} type="button" onClick={() => visit(path)} disabled={busy}>
        <Icon size={21} /><b>{name}</b><span>{note}</span><ArrowUpRight size={16} />
      </button>)}
    </nav>
    <p role="status">{error || (busy ? "正在准备自习空间…" : "第一次体验可以试学「机会成本」。演示记录随服务关闭清空，课程报告和联调记录可自行导出。")}</p>
    <footer>旋钮和光照由软件模拟，固件处理输入并通过 MQTT 回传。摄像头默认关闭。<br />
      试学示例无需联网。其他课题可能会把内容发给已配置的课程网关，请使用公开材料。</footer>
  </div>;
}

createRoot(document.getElementById("root")).render(<Demo />);
