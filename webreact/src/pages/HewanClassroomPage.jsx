import { useParams } from "react-router-dom";
import { PageFrame } from "../components/Primitives.jsx";
import { useApp } from "../app/AppContext.jsx";
import OnlineClassroomPage from "../features/classroom/OnlineClassroomPage.jsx";

export default function HewanClassroomPage() {
  const { courseId } = useParams();
  const { session } = useApp();
  return <PageFrame className="online-page" showHeading={false}>
    <OnlineClassroomPage key={JSON.stringify([session.uid || session.id, courseId])} courseId={courseId} />
  </PageFrame>;
}
