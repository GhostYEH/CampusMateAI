import { Link, useParams } from "react-router-dom";
import { classroomService } from "../features/hewan/entry.js";
import { useRef } from "react";
import { PageFrame } from "../components/Primitives.jsx";
import HewanLivePanel from "../features/hewan/HewanLivePanel.jsx";
import { ClassroomBar } from "../features/inquiry/ClassroomBar.jsx";

const lab = classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, location);
const studio = classroomService(import.meta.env.VITE_HEWAN_STUDIO_URL, 18948, location);

export default function HewanLiveClassroomPage() {
  const frameRef = useRef(null);
  const { courseId } = useParams();
  const coursePath = courseId ? "/courses/" + encodeURIComponent(courseId) : "";
  const back = <>
    <Link to={coursePath + "/classroom"}>返回自学课堂</Link>
    {courseId && <Link to={coursePath}>返回课程</Link>}
  </>;
  const src = lab ? lab + "/" : "";
  const tools = lab ? (
    <ClassroomBar frameRef={frameRef} src={src}>
      <details className="inquiry-more">
        <summary>更多</summary>
        <div>
          {back}
          {studio && <a className="button button-quiet" href={studio + "/ai-course.html"}
            target="_blank" rel="noreferrer">课程生成工作台</a>}
          <a className="button button-secondary" href={src} target="_blank" rel="noreferrer">单独打开实验台</a>
        </div>
      </details>
    </ClassroomBar>
  ) : (
    <header className="hw-follow"><h1>河湾学苑 · 联机课堂</h1>{back}</header>
  );

  return <PageFrame className="hewan-classroom-page" showHeading={false}>
    <HewanLivePanel frameRef={frameRef} src={src} toolbar={tools} />
  </PageFrame>;
}
