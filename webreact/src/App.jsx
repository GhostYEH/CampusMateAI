import { lazy, Suspense, useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { GlassSystemProvider } from "open-glass-ui";
import { AppProvider, useApp } from "./app/AppContext.jsx";
const AppShell = lazy(() => import("./components/AppShell.jsx"));
import TypingPlaceholderLayer from "./components/TypingPlaceholderLayer.jsx";
const LoginPage = lazy(() => import("./pages/LoginPage.jsx"));

const lazyIntegrationPage = (name) => name === "SettingsPage" ? lazy(() => import("./pages/SettingsPage.jsx")) : lazy(() => import("./pages/IntegrationPages.jsx").then((module) => ({ default: module[name] })));
const lazyProfilePage = (name) => lazy(() => import("./pages/ProfileSecondaryPage.jsx").then((module) => ({ default: module[name] })));
const lazyToolPage = (name) => name === "NotificationsPage" ? lazy(() => import("./pages/NoticeCenterPage.jsx")) : name === "CommunityDetailPage" ? lazy(() => import("./pages/CommunityDetailPage.jsx")) : lazy(() => import("./pages/StudentToolPages.jsx").then((module) => ({ default: module[name] })));
const CounselorPage = lazy(() => import("./pages/CounselorPage.jsx"));
const TasksPage = lazy(() => import("./pages/TasksPage.jsx"));
const StudyPage = lazy(() => import("./pages/StudyPage.jsx"));
const IslandPage = lazy(() => import("./pages/IslandPage.jsx"));
const StudySubpages = lazy(() => import("./pages/StudySubpages.jsx"));
const CourseDetailPage = lazy(() => import("./pages/CourseDetailPage.jsx"));
const ProfilePage = lazy(() => import("./pages/ProfilePage.jsx"));
const CommunityPage = lazy(() => import("./pages/CommunityPage.jsx"));
const HomePage = lazy(() => import("./pages/HomePage.jsx"));
const TaskDetailPage = lazy(() => import("./pages/TaskDetailPage.jsx"));
const CommunityCreatePage = lazy(() => import("./pages/CommunityCreatePage.jsx"));
const UniversityPage = lazy(() => import("./pages/UniversityPage.jsx"));
const AnnouncementDetailPage = lazy(() => import("./pages/AnnouncementPage.jsx"));
const CoursesPage = lazy(() => import("./pages/ParityPages.jsx").then((module) => ({ default: module.CoursesParityPage })));
const ExamDetailPage = lazy(() => import("./pages/ParityPages.jsx").then((module) => ({ default: module.ExamDetailParityPage })));
const LearningStatePage = lazy(() => import("./pages/LearningStatePage.jsx"));
const PredictionPage = lazy(() => import("./pages/PredictionPage.jsx"));
const FinalReviewPage = lazy(() => import("./pages/FinalReviewPage.jsx"));
const CourseResearchPage = lazy(() => import("./pages/CourseResearchPage.jsx"));
const NoticeWorkflowPage = lazy(() => import("./pages/NoticeWorkflowPage.jsx"));
const MagicClassWorkspacePage = lazy(() => import("./pages/magicclassWorkspacePage.jsx"));
const MagicClassGenerationPreviewPage = lazy(() => import("./pages/magicclassGenerationPreviewPage.jsx"));
const MagicClassClassroomEntryPage = lazy(() => import("./pages/magicclassClassroomEntryPage.jsx"));
const MagicClassWorkbenchPage = lazy(() => import("./pages/magicclassWorkbenchPage.jsx"));
const LearningSpacePage = lazy(() => import("./pages/LearningSpacePage.jsx"));
const LearningSpaceHomePage = lazy(() => import("./pages/LearningSpaceHomePage.jsx"));
const pages = {
  LoginPage, HomePage, CoursesPage, CourseDetailPage,
  TasksPage, TaskDetailPage, StudyPage, IslandPage,
  PlansPage: StudySubpages, DocsPage: StudySubpages, StatisticsPage: StudySubpages,
  CommunityPage, CommunityCreatePage, CommunityDetailPage: lazyToolPage("CommunityDetailPage"),
  UniversityPage, CounselorPage, NotificationsPage: lazyToolPage("NotificationsPage"),
  AnnouncementDetailPage, ExamsPage: lazyToolPage("ExamsPage"), ExamDetailPage,
  ExamEditPage: lazyToolPage("ExamEditPage"),
  ProfilePage, ProfileSectionPage: lazyProfilePage("ProfileSectionPage"),
  LearningStatePage, PredictionPage,
  FinalReviewPage, CourseResearchPage, NoticeWorkflowPage, MagicClassWorkspacePage, MagicClassGenerationPreviewPage,
  MagicClassClassroomEntryPage, MagicClassWorkbenchPage, LearningSpacePage, LearningSpaceHomePage,
  SettingsPage: lazyIntegrationPage("SettingsPage"), AcademicPage: lazyIntegrationPage("AcademicPage"), ChaoxingPage: lazyIntegrationPage("ChaoxingPage"),
};

function GuardedLayout() {
  const { session } = useApp();
  const location = useLocation();
  if (!session) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Suspense fallback={<PageLoading />}><AppShell /></Suspense>;
}

function PageLoading() {
  return <div className="state-card loading-state page-loading"><span className="loading-orb" /><p>正在打开页面…</p></div>;
}

function Page({ name }) {
  return <Suspense fallback={<PageLoading />}><PageResolver name={name} /></Suspense>;
}

function PageResolver({ name }) {
  const Component = pages[name];
  return Component ? <Component /> : <Navigate to="/home" replace />;
}

function ClassroomRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: "/classroom", search, hash }} replace />;
}

export default function App() {
  useEffect(() => { document.documentElement.lang = "zh-CN"; }, []);
  return <GlassSystemProvider renderer="auto" theme={{ appearance: "light", theme: { preset: "cobalt", contrast: "high" } }}><AppProvider><TypingPlaceholderLayer /><Routes>
    <Route path="/login" element={<Page name="LoginPage" />} />
    <Route element={<GuardedLayout />}>
      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/home" element={<Page name="HomePage" />} />
      <Route path="/courses" element={<Page name="CoursesPage" />} />
      {/* 「进入课堂」直达入口：创建/复用工作台并立即开始生成，不再经过角色、模式或预览。 */}
      <Route path="/courses/:courseId/classroom" element={<Page name="MagicClassClassroomEntryPage" />} />
      {/* 旧预览深链继续兼容，只是不再由课程页的默认入口抵达。 */}
      <Route path="/courses/:courseId/magicclass-preview" element={<Page name="MagicClassGenerationPreviewPage" />} />
      <Route path="/courses/:courseId/workspaces/:workspaceId" element={<Page name="MagicClassWorkbenchPage" />} />
      {/* 旧工作台页面保留为兼容深链。 */}
      <Route path="/courses/:courseId/workspaces/:workspaceId/legacy" element={<Page name="MagicClassWorkspacePage" />} />
      <Route path="/courses/:courseId" element={<Page name="CourseDetailPage" />} />
      <Route path="/classroom" element={<Page name="LearningSpacePage" />} />
      <Route path="/classroom/library" element={<Page name="LearningSpaceHomePage" />} />
      <Route path="/learning-space" element={<ClassroomRedirect />} />
      {/* 旧内嵌版保留为显式回退入口，需要上游完整工作台时才进入。 */}
      <Route path="/learning-space/legacy" element={<Page name="LearningSpacePage" />} />
      <Route path="/tasks" element={<Page name="TasksPage" />} />
      <Route path="/tasks/:kind/:id" element={<Page name="TaskDetailPage" />} />
      <Route path="/community" element={<Page name="CommunityPage" />} />
      <Route path="/community/create" element={<Page name="CommunityCreatePage" />} />
      <Route path="/community/:postId" element={<Page name="CommunityDetailPage" />} />
      <Route path="/university" element={<Page name="UniversityPage" />} />
      <Route path="/counselor" element={<Page name="CounselorPage" />} />
      <Route path="/notifications" element={<Page name="NotificationsPage" />} />
      <Route path="/announcements/:announcementId" element={<Page name="AnnouncementDetailPage" />} />
      <Route path="/study" element={<Page name="StudyPage" />} />
      <Route path="/learning-state" element={<Page name="LearningStatePage" />} />
      <Route path="/prediction" element={<Page name="PredictionPage" />} />
      <Route path="/agent/final-review" element={<Page name="FinalReviewPage" />} />
      <Route path="/agent/course-research" element={<Page name="CourseResearchPage" />} />
      <Route path="/agent/notice-workflow" element={<Page name="NoticeWorkflowPage" />} />
      <Route path="/final-review" element={<Page name="FinalReviewPage" />} />
      <Route path="/course-research" element={<Page name="CourseResearchPage" />} />
      <Route path="/island" element={<Page name="IslandPage" />} />
      <Route path="/plans" element={<Page name="PlansPage" />} />
      <Route path="/docs" element={<Page name="DocsPage" />} />
      <Route path="/statistics" element={<Page name="StatisticsPage" />} />
      <Route path="/exams" element={<Page name="ExamsPage" />} />
      <Route path="/exams/:examId" element={<Page name="ExamDetailPage" />} />
      <Route path="/exams/:examId/edit" element={<Page name="ExamEditPage" />} />
      <Route path="/profile" element={<Page name="ProfilePage" />} />
      <Route path="/profile/chaoxing" element={<Page name="ChaoxingPage" />} />
      <Route path="/profile/academic" element={<Page name="AcademicPage" />} />
      <Route path="/profile/settings" element={<Page name="SettingsPage" />} />
      <Route path="/profile/:section" element={<Page name="ProfileSectionPage" />} />
    </Route>
    <Route path="*" element={<Navigate to="/" replace />} />
  </Routes></AppProvider></GlassSystemProvider>;
}
