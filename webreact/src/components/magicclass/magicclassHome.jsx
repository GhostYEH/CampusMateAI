import React from "react";
import { LinkButton, Button } from "../Primitives.jsx";
import { Icon } from "../Icon.jsx";
import { defaultMagicClassCourseId, describeFusionState } from "../../features/magicclass/homeModel.js";
import { topicGenerationMode } from "../../features/magicclass/homeGenerationModel.js";
import { useTopicClassroomGeneration } from "../../features/magicclass/useTopicClassroomGeneration.js";

export default function MagicClassHome({ courses, selectedCourseId = defaultMagicClassCourseId(courses), onSelectCourse,
  fusion, providerStatus, checkingAvailability, onRetryAvailability }) {
  const [prompt, setPrompt] = React.useState("");
  const { busy, error, phase, generate } = useTopicClassroomGeneration(selectedCourseId, topicGenerationMode(fusion));
  const availability = describeFusionState(fusion);
  const canGenerate = availability.canCreateWorkspace && availability.capabilities.includes("generation") && providerStatus?.providers?.llm;
  const unavailableMessage = checkingAvailability ? "正在检查课堂服务…" : availability.state !== "ready"
    ? "课堂生成服务暂不可用。" : "课堂生成模型暂不可用。";

  return <section className="lsn-card lsn-compose" aria-labelledby="lsn-compose-title">
    <header className="lsn-card__heading">
      <span className="lsn-card__icon" aria-hidden="true"><Icon name="PhPencilLine" size={23} /></span>
      <h2 id="lsn-compose-title">生成一节课</h2>
    </header>
    <form className="lsn-topic" onSubmit={(event) => {
      event.preventDefault();
      if (canGenerate && selectedCourseId) void generate(prompt);
    }}>
      <label className="lsn-field">
        <span>课程</span>
        <select value={selectedCourseId} onChange={(event) => onSelectCourse?.(event.target.value)} disabled={!courses.length || busy}>
          {!courses.length && <option value="">暂无可见课程</option>}
          {courses.map((course) => <option key={course.id} value={String(course.id)}>{course.name || course.title || "未命名课程"}</option>)}
        </select>
      </label>
      <label className="lsn-field">
        <span>想学什么</span>
        <textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} rows={4} maxLength={750}
          placeholder="请你给我讲一下矩阵的特征值。" aria-label="学习内容" disabled={busy} />
      </label>
      <div className="lsn-topic__actions">
        <Button type="submit" icon="PhArrowRight" disabled={!canGenerate || !selectedCourseId || !prompt.trim() || busy}>
          {busy ? "正在生成…" : "生成并上课"}
        </Button>
      </div>
      {busy && <p className="lsn-state" role="status">{phase?.title || "正在准备课堂…"}</p>}
      {error && <p className="lsn-state is-error" role="alert">{error}</p>}
      {!busy && !error && !canGenerate && <p className="lsn-state" role="status">
        {unavailableMessage}{!checkingAvailability && onRetryAvailability && <button className="text-button" type="button" onClick={onRetryAvailability}>重新检查</button>}
      </p>}
      {!courses.length && <LinkButton to="/courses" variant="quiet">查看我的课程</LinkButton>}
    </form>
  </section>;
}
