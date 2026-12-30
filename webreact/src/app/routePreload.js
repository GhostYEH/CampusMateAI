import { roomFor } from "../features/campus/rooms/rooms.js";
import { preloadCampusRoom } from "../features/campus/rooms/roomPreload.js";

const routePreloaders = Object.freeze({
  home: () => import("../pages/HomePage.jsx"),
  courses: () => import("../pages/ParityPages.jsx"),
  classroom: (path) => path === "/classroom/world"
    ? import("../pages/ClassroomWorldPage.jsx") : import("../pages/HewanClassroomPage.jsx"),
  community: path => path === "/community/create"
    ? import("../pages/CommunityCreatePage.jsx") : import("../pages/CommunityPage.jsx"),
  university: () => import("../pages/UniversityPage.jsx"),
  exams: () => import("../pages/StudentToolPages.jsx"),
  "learning-state": () => import("../pages/LearningStatePage.jsx"),
  prediction: () => import("../pages/PredictionPage.jsx"),
  plans: () => import("../pages/StudySubpages.jsx"),
  docs: () => import("../pages/StudySubpages.jsx"),
  statistics: () => import("../pages/StudySubpages.jsx"),
  tasks: () => import("../pages/TasksPage.jsx"),
  counselor: () => import("../pages/CounselorPage.jsx"),
  notifications: () => import("../pages/NoticeCenterPage.jsx"),
  study: () => import("../pages/StudyPage.jsx"),
  profile: path => {
    if (path === "/profile/settings") return import("../pages/SettingsPage.jsx");
    if (["/profile/academic", "/profile/chaoxing"].includes(path)) return import("../pages/IntegrationPages.jsx");
    return import("../pages/ProfilePage.jsx");
  },
  "agent": (path) => {
    const sub = String(path || "").split("/").filter(Boolean)[1];
    if (sub === "final-review") return import("../pages/FinalReviewPage.jsx");
    if (sub === "course-research") return import("../pages/CourseResearchPage.jsx");
    if (sub === "notice-workflow") return import("../pages/NoticeWorkflowPage.jsx");
    return null;
  },
  "final-review": () => import("../pages/FinalReviewPage.jsx"),
  "course-research": () => import("../pages/CourseResearchPage.jsx"),
});

export function preloadRoute(path) {
  if (!path || globalThis.navigator?.connection?.saveData) return;
  const pathname = String(path).split(/[?#]/, 1)[0];
  const routeKey = pathname.split("/").filter(Boolean)[0];
  if (roomFor(pathname)) preloadCampusRoom().catch(() => {});
  // Speculative loads must never block the real navigation or surface an
  // unhandled rejection when the connection is temporarily unavailable.
  return routePreloaders[routeKey]?.(pathname)?.catch(() => {});
}
