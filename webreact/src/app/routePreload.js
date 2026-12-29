const routePreloaders = Object.freeze({
  home: () => import("../pages/HomePage.jsx"),
  courses: () => import("../pages/ParityPages.jsx"),
  classroom: (path) => path === "/classroom/world"
    ? import("../pages/ClassroomWorldPage.jsx") : import("../pages/HewanClassroomPage.jsx"),
  community: () => import("../pages/CommunityPage.jsx"),
  tasks: () => import("../pages/TasksPage.jsx"),
  counselor: () => import("../pages/CounselorPage.jsx"),
  notifications: () => import("../pages/NoticeCenterPage.jsx"),
  study: () => import("../pages/StudyPage.jsx"),
  profile: () => import("../pages/ProfilePage.jsx"),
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
  const parts = String(path || "").split("/").filter(Boolean);
  const routeKey = parts[0];
  return routePreloaders[routeKey]?.(path);
}
