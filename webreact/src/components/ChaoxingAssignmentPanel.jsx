import { useEffect, useRef, useState } from "react";
import { createEpochGuard } from "../data/epochGuard.js";
import * as api from "../data/api.js";
import { userErrorMessage } from "../data/contracts.js";
import { Button, Panel, SectionHeading } from "./Primitives.jsx";

export default function ChaoxingAssignmentPanel({ task, onSynced }) {
  const [content, setContent] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [guard] = useState(createEpochGuard);
  const pending = useRef(false);

  useEffect(() => {
    const epoch = guard.next();
    pending.current = false;
    setBusy("");
    setContent(null);
    setError("");
    setLoading(true);
    api.getChaoxingAssignmentContent(task.id).then((result) => {
      if (guard.isCurrent(epoch)) setContent(result);
    }).catch((failure) => {
      if (guard.isCurrent(epoch)) setError(userErrorMessage(failure, "暂时无法获取作业，请稍后重试"));
    }).finally(() => { if (guard.isCurrent(epoch)) setLoading(false); });
    return () => guard.invalidate();
  }, [task.id, task.status, guard]);

  async function sync() {
    if (pending.current) return;
    const epoch = guard.next();
    pending.current = true;
    setBusy("sync");
    setError("");
    try {
      await api.syncChaoxing();
      if (guard.isCurrent(epoch)) await onSynced();
      if (!guard.isCurrent(epoch)) return;
      const result = await api.getChaoxingAssignmentContent(task.id);
      if (guard.isCurrent(epoch)) setContent(result);
    } catch (failure) {
      if (guard.isCurrent(epoch)) setError(userErrorMessage(failure, "同步失败，请稍后重试"));
    } finally {
      if (guard.isCurrent(epoch)) {
        pending.current = false;
        setLoading(false);
        setBusy("");
      }
    }
  }

  return <Panel>
    <SectionHeading title="学习通作业" detail="查看最近同步的题目和批改结果" />
    {loading ? <p role="status">正在读取作业题目…</p> : content?.available ? <>
      <p className="muted-copy">已同步 {content.questions.length} 道题{!content.current && "，当前状态下的题目仍待更新"}。</p>
      {content.results_complete ? (
        content.wrong_count > 0
          ? <p className="muted-copy">已批改：错题 {content.wrong_count} 道。</p>
          : <p className="muted-copy">已批改：本次作业全部正确，没有需要单独整理的错题。</p>
      ) : content.results_available ? (
        content.wrong_count > 0
          ? <p className="muted-copy">已取得部分批改结果：已批改 {content.graded_count}/{content.questions.length} 道，发现错题 {content.wrong_count} 道；其余题目尚未批改。</p>
          : <p className="muted-copy">已取得部分批改结果：已批改 {content.graded_count}/{content.questions.length} 道，暂未发现错题；其余题目尚未批改。</p>
      ) : <p className="muted-copy">尚未取得逐题批改结果。</p>}
      <details><summary>查看同步的题干与选项</summary><ol>{content.questions.map((question) => <li key={question.number}><p className="rich-copy">{question.stem}</p>{typeof question.is_correct === "boolean" && <strong>{question.is_correct ? "正确" : "错误"}</strong>}{question.options?.length > 0 && <ul>{question.options.map((option, index) => <li key={index} className="rich-copy">{option}</li>)}</ul>}</li>)}</ol></details>
    </> : <p className="muted-copy">暂未取得题干与选项。点击同步重试；学习通登录过期时，请到个人中心重新连接。</p>}
    <div className="form-footer">
      <Button variant="secondary" disabled={Boolean(busy)} onClick={sync}>{busy === "sync" ? "同步中…" : "同步作业与提交状态"}</Button>
    </div>
    {error && <p className="page-notice notice-error" role="alert">{error}</p>}
  </Panel>;
}
