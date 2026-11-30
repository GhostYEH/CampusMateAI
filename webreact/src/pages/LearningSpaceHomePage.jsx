import "../styles/learning-space-native.css";
import { Link, useSearchParams } from "react-router-dom";
import * as api from "../data/api.js";
import { AsyncState, LinkButton, PageFrame } from "../components/Primitives.jsx";
import { Icon } from "../components/Icon.jsx";
import SubmittedAssignmentReviews from "../components/SubmittedAssignmentReviews.jsx";
import MagicClassHome from "../components/magicclass/magicclassHome.jsx";
import { itemsOf } from "../data/contracts.js";
import { defaultMagicClassCourseId, normalizeRecentItems } from "../features/magicclass/homeModel.js";
import { classroomHubHref, enterClassroomHref } from "../features/magicclass/enterClassroomModel.js";
import { workspaceHref } from "../features/magicclass/quickAskModel.js";
import { normalizeStageList, normalizeWorkspaceList } from "../features/magicclass/workspaceModel.js";
import { useAsyncResource } from "../hooks/useAsyncResource.js";
import { formatDateTime } from "../utils/date.js";

async function loadGenerationAvailability() {
  const [fusion, providerStatus] = await Promise.allSettled([api.getMagicClassFusionStatus(), api.getMagicClassProviderStatus()]);
  return { fusion: fusion.value ?? null, providerStatus: providerStatus.value ?? null };
}

async function loadSavedClassrooms(courseId) {
  const workspaces = normalizeWorkspaceList(await api.listMagicClassWorkspaces(courseId, { limit: 12 }));
  const results = await Promise.allSettled(workspaces.map(({ id }) => api.listMagicClassStages(courseId, id)));
  const lessons = results.flatMap((result, index) => result.status === "fulfilled"
    ? normalizeStageList(result.value).map((stage) => ({ ...stage, workspaceId: workspaces[index].id })) : []);
  lessons.sort((left, right) => (Date.parse(right.updatedAt) || 0) - (Date.parse(left.updatedAt) || 0));
  return { workspaces, lessons, incomplete: results.some((result) => result.status === "rejected") };
}

function SavedClassrooms({ courseId, canGenerateCourse }) {
  const resource = useAsyncResource(() => courseId ? loadSavedClassrooms(courseId) : null, [courseId]);
  const { lessons = [], workspaces = [], incomplete = false } = resource.data || {};
  return <section className="lsn-card lsn-saved" aria-labelledby="lsn-saved-title">
    <header className="lsn-card__heading">
      <span className="lsn-card__icon" aria-hidden="true"><Icon name="PhBookOpen" size={23} /></span>
      <h2 id="lsn-saved-title">已生成的课堂</h2>
    </header>
    {!courseId ? <p className="lsn-state">选择课程后查看课堂。</p> : <AsyncState loading={resource.loading}
      error={resource.error && "课堂列表读取失败。"} onRetry={resource.reload}>
      {incomplete && <div className="lsn-state" role="status">部分课堂暂未读到。<button className="text-button" type="button" onClick={resource.reload}>重试</button></div>}
      {lessons.length ? <ul className="lsn-list">
        {lessons.map((lesson) => <li key={`${lesson.workspaceId}-${lesson.id}`}>
          <Link to={workspaceHref(courseId, lesson.workspaceId, "", { mode: "playback", stageId: lesson.id })} className="lsn-row">
            <span className="lsn-row__copy"><strong>{lesson.title}</strong>
              {lesson.updatedAt && <small>{formatDateTime(lesson.updatedAt, { dateStyle: "medium" })}</small>}
            </span>
            <span className="lsn-row__go">打开课堂<Icon name="PhArrowRight" size={16} /></span>
          </Link>
        </li>)}
      </ul> : !incomplete && <div className="lsn-empty"><Icon name="PhBookOpenText" size={32} />这门课还没有生成课堂。</div>}
      {workspaces.length || canGenerateCourse ? <details className="lsn-workspace-tools">
        <summary>备课与工作台</summary>
        {workspaces.map((workspace) => <Link key={workspace.id} to={workspaceHref(courseId, workspace.id)}>{workspace.name}</Link>)}
        {canGenerateCourse && <Link to={enterClassroomHref(courseId)}>按课程资料生成导学</Link>}
      </details> : null}
    </AsyncState>}
  </section>;
}

function ClassroomTools() {
  const history = useAsyncResource(() => api.getMagicClassRecent(12).then(normalizeRecentItems), []);
  return <div className="lsn-tools">
    <details className="lsn-tool"><summary>作业复习</summary><SubmittedAssignmentReviews compact /></details>
    <details className="lsn-tool"><summary>课程辅导记录</summary>
      <AsyncState loading={history.loading} error={history.error && "辅导记录暂不可用。"}
        empty={!history.data?.length ? "还没有辅导记录。" : null} onRetry={history.reload}>
        <ul className="lsn-list">{history.data?.map((item) => <li key={`${item.kind}-${item.id}`}>
          <Link className="lsn-row" to={item.href}><span>{item.courseName} · {item.title}</span><Icon name="PhArrowRight" size={16} /></Link>
        </li>)}</ul>
      </AsyncState>
    </details>
    <LinkButton to="/learning-space/legacy" icon="PhUsers" variant="quiet">同学一起学</LinkButton>
  </div>;
}

export default function LearningSpaceHomePage() {
  const [search, setSearch] = useSearchParams();
  const courses = useAsyncResource(() => api.getCourses().then((payload) => itemsOf(payload).filter((course) => course?.id != null)), []);
  const availability = useAsyncResource(loadGenerationAvailability, []);
  const list = courses.data || [];
  const requested = search.get("course");
  const courseId = list.some((course) => String(course.id) === requested) ? requested : defaultMagicClassCourseId(list);
  const setCourse = (id) => setSearch((previous) => {
    const next = new URLSearchParams(previous);
    next.set("course", id);
    return next;
  }, { replace: true });
  const { fusion, providerStatus } = availability.data || {};
  const canGenerateCourse = fusion?.state === "ready" && fusion.capabilities?.includes("workspace")
    && fusion.capabilities.includes("generation") && providerStatus?.providers?.llm;

  return <PageFrame className="lsn-page" showHeading={false}>
    <header className="lsn-page-header">
      <h1>课程课件</h1>
      <p>打开本站保存的课堂、生成课程课件，或进入备课工作台。</p>
      <div><LinkButton to={classroomHubHref(courseId)} icon="PhChalkboardTeacher">返回 OpenMAIC 在线课堂</LinkButton></div>
    </header>
    <AsyncState loading={courses.loading} error={courses.error && "课程列表读取失败。"} onRetry={courses.reload}>
      <div className="lsn-grid">
        <MagicClassHome courses={list} selectedCourseId={courseId} onSelectCourse={setCourse}
          fusion={fusion} providerStatus={providerStatus} checkingAvailability={availability.loading}
          onRetryAvailability={availability.reload} />
        <SavedClassrooms key={courseId} courseId={courseId} canGenerateCourse={canGenerateCourse} />
      </div>
    </AsyncState>
    <ClassroomTools />
  </PageFrame>;
}
