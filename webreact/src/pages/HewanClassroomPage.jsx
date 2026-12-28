import { Link, useParams } from "react-router-dom";
import { PageFrame } from "../components/Primitives.jsx";
import OnlineClassroomPage from "../features/classroom/OnlineClassroomPage.jsx";

export default function HewanClassroomPage() {
  const { courseId } = useParams();
  const livePath = courseId
    ? "/courses/" + encodeURIComponent(courseId) + "/classroom/live"
    : "/classroom/live";
  return <PageFrame className="hewan-classroom-page" showHeading={false}>
    <OnlineClassroomPage courseId={courseId || ""} />
    <div className="online-sync-entry">
      <span>需要和同学同步看题、举手、讨论或投票？</span>
      <Link to={livePath}>打开同步课堂</Link>
    </div>
  </PageFrame>;
}
