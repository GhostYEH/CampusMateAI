import { useRef } from "react";
import { PageFrame } from "../components/Primitives.jsx";
import HewanLivePanel from "../features/hewan/HewanLivePanel.jsx";
import { ClassroomBar } from "../features/inquiry/ClassroomBar.jsx";

const lab = (import.meta.env.VITE_HEWAN_CLASSROOM_URL || "http://127.0.0.1:18947").replace(/\/+$/, "") + "/";
const studio = import.meta.env.VITE_HEWAN_STUDIO_URL || "http://127.0.0.1:18948";

export default function HewanClassroomPage() {
  const frameRef = useRef(null);
  const tools = (
    <ClassroomBar frameRef={frameRef} src={lab}>
      <details className="inquiry-more">
        <summary>更多</summary>
        <div>
          <a className="button button-quiet" href={studio} target="_blank" rel="noreferrer">课程生成工作台</a>
          <a className="button button-secondary" href={lab} target="_blank" rel="noreferrer">单独打开实验台</a>
        </div>
      </details>
    </ClassroomBar>
  );

  return <PageFrame className="hewan-classroom-page" showHeading={false}>
    <HewanLivePanel frameRef={frameRef} src={lab} toolbar={tools} />
  </PageFrame>;
}
