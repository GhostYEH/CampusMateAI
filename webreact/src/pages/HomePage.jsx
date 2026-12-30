import "../styles/home-classic.css";
import "../styles/sylva-home.css";
import "../styles/campus-home.css";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import * as api from "../data/api.js";

import { useApp } from "../app/AppContext.jsx";
import { buildHomeSearchResults } from "../data/alignment.js";
import { buildAgendaDueItems, resolveAgendaFreshnessNotice } from "../data/agendaModel.js";
import { todayScheduleItems } from "../data/dashboardModel.js";
import { resolveHomeLearningCommand } from "../data/homeLearningModel.js";
import { resolveHomeOverviewMetrics } from "../data/overviewMetrics.js";
import ClassicHome from "./home/ClassicHome.jsx";
import SylvaCampusOverview from "./home/SylvaCampusOverview.jsx";
import SylvaHomeHero from "../components/SylvaHomeHero.jsx";
import { GuideProvider } from "../components/campus/GuideReactions.jsx";
import RippleDistortion from "../components/RippleDistortion.jsx";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

const HOME_BOOT_TIMEOUT_MS = 1200;
const HOME_CACHE_TTL_MS = 30_000;
// Route changes keep the session object. Logging in again gets a new one,
// so the previous user's data and pending reads cannot be reused.
const homeDashboardCache = new WeakMap();
const homeDashboardCacheTimes = new WeakMap();
const homeLoadInFlight = new WeakMap();
const homeSearchFactsCache = new WeakMap();
const homeSearchFactsTimes = new WeakMap();
const homeSearchInFlight = new WeakMap();

function isHomeCacheFresh(dashboardCacheKey) {
  const cachedAt = homeDashboardCacheTimes.get(dashboardCacheKey);
  return Boolean(cachedAt) && Date.now() - cachedAt < HOME_CACHE_TTL_MS;
}

function isSearchCacheFresh(dashboardCacheKey) {
  const cachedAt = homeSearchFactsTimes.get(dashboardCacheKey);
  return Boolean(cachedAt) && Date.now() - cachedAt < HOME_CACHE_TTL_MS;
}

function loadHomeState(dashboardCacheKey, loadDashboard, force) {
  const existingRequest = homeLoadInFlight.get(dashboardCacheKey);
  if (!force && existingRequest) return existingRequest;

  const request = Promise.allSettled([
    loadDashboard({ force }),
    api.getScheduleItems(),
    api.getExams(),
  ]).then((results) => {
    const valueAt = (index) => results[index].status === "fulfilled" ? results[index].value : null;
    const dashboard = valueAt(0);
    const scheduleItems = valueAt(1);
    const exams = valueAt(2);

    if (!dashboard && !scheduleItems && !exams) {
      throw new Error("首页数据加载失败");
    }

    const nextHomeState = {
      dashboard,
      exams: Array.isArray(exams) ? exams : [],
      scheduleItems: scheduleItems?.items || [],
      scheduleAvailable: Boolean(scheduleItems),
    };
    if (homeLoadInFlight.get(dashboardCacheKey) === request) {
      homeDashboardCache.set(dashboardCacheKey, nextHomeState);
      homeDashboardCacheTimes.set(dashboardCacheKey, Date.now());
    }
    return nextHomeState;
  }).finally(() => {
    if (homeLoadInFlight.get(dashboardCacheKey) === request) homeLoadInFlight.delete(dashboardCacheKey);
  });

  homeLoadInFlight.set(dashboardCacheKey, request);
  return request;
}

function loadHomeSearchFacts(dashboardCacheKey) {
  const existingRequest = homeSearchInFlight.get(dashboardCacheKey);
  if (existingRequest) return existingRequest;

  const request = Promise.allSettled([
    api.getCourses(),
    api.getAssignments(),
    api.getTasks({ page_size: 200 }),
    api.getNotices(),
  ]).then((results) => {
    const valueAt = (index) => results[index].status === "fulfilled" ? results[index].value : null;
    return {
      courses: valueAt(0)?.items || [],
      assignments: valueAt(1)?.items || [],
      tasks: valueAt(2)?.items || [],
      notices: valueAt(3)?.items || [],
    };
  });

  homeSearchInFlight.set(dashboardCacheKey, request);
  request.then(
    () => homeSearchInFlight.delete(dashboardCacheKey),
    () => homeSearchInFlight.delete(dashboardCacheKey),
  );
  return request;
}

const EMPTY_SEARCH_FACTS = Object.freeze({ courses: [], assignments: [], tasks: [], notices: [] });

function useStudentDashboardData(searchQuery) {
  const { session, loadDashboard, todayAgenda, agendaError, agendaLoading, refreshAgenda, chaoxingAuthState } = useApp();
  const dashboardCacheKey = session;
  const cachedHomeState = homeDashboardCache.get(dashboardCacheKey);
  const [loading, setLoading] = useState(() => !cachedHomeState);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [now, setNow] = useState(Date.now());
  const [dashboard, setDashboard] = useState(() => cachedHomeState?.dashboard || null);
  const [exams, setExams] = useState(() => cachedHomeState?.exams || []);
  const [scheduleItems, setScheduleItems] = useState(() => cachedHomeState?.scheduleItems || []);
  const [scheduleAvailable, setScheduleAvailable] = useState(() => cachedHomeState?.scheduleAvailable ?? false);
  const [scheduleLoading, setScheduleLoading] = useState(() => !cachedHomeState);
  const [searchFacts, setSearchFacts] = useState(() => homeSearchFactsCache.get(dashboardCacheKey) || EMPTY_SEARCH_FACTS);
  const [reloadVersion, setReloadVersion] = useState(0);

  const reload = useCallback(() => { void refreshAgenda({ force: true }); setReloadVersion((v) => v + 1); }, [refreshAgenda]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!dashboardCacheKey) return undefined;
    let active = true;
    const cachedHomeState = homeDashboardCache.get(dashboardCacheKey);
    const shouldRefresh = !cachedHomeState || reloadVersion > 0 || !isHomeCacheFresh(dashboardCacheKey);
    setLoading(!cachedHomeState);
    setScheduleLoading(!cachedHomeState);
    setRefreshing(Boolean(cachedHomeState && shouldRefresh));
    setError("");
    if (!shouldRefresh) return undefined;
    const bootTimer = cachedHomeState ? null : window.setTimeout(() => {
      if (!active) return;
      setLoading(false);
      setScheduleLoading(false);
    }, HOME_BOOT_TIMEOUT_MS);
    (async () => {
      try {
        const nextHomeState = await loadHomeState(dashboardCacheKey, loadDashboard, reloadVersion > 0);
        if (!active) return;
        setDashboard(nextHomeState.dashboard);
        setScheduleItems(nextHomeState.scheduleItems);
        setScheduleAvailable(nextHomeState.scheduleAvailable);
        setExams(nextHomeState.exams);
      } catch (loadError) {
        if (!active) return;
        setError(loadError?.response?.data?.detail || "首页数据加载失败，请检查后端服务后重试。");
      } finally {
        if (bootTimer) window.clearTimeout(bootTimer);
        if (active) { setLoading(false); setRefreshing(false); setScheduleLoading(false); }
      }
    })();
    return () => { active = false; if (bootTimer) window.clearTimeout(bootTimer); };
  }, [dashboardCacheKey, loadDashboard, reloadVersion]);

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();

  useEffect(() => {
    if (!dashboardCacheKey || !normalizedSearch) return undefined;
    let active = true;
    const cachedFacts = homeSearchFactsCache.get(dashboardCacheKey);
    if (cachedFacts) setSearchFacts(cachedFacts);
    if (cachedFacts && reloadVersion === 0 && isSearchCacheFresh(dashboardCacheKey)) return undefined;
    loadHomeSearchFacts(dashboardCacheKey).then((facts) => {
      homeSearchFactsCache.set(dashboardCacheKey, facts);
      homeSearchFactsTimes.set(dashboardCacheKey, Date.now());
      if (active) setSearchFacts(facts);
    }).catch(() => {});
    return () => { active = false; };
  }, [dashboardCacheKey, normalizedSearch, reloadVersion]);

  const matches = useCallback((item, fields) => !normalizedSearch || fields.some((field) => String(item?.[field] || "").toLocaleLowerCase().includes(normalizedSearch)), [normalizedSearch]);

  // 今日待办统一来自 /agenda/today（AppContext 全局只拉一次），
  // 首页不再用 dashboard.due_soon_*（它还会被截断，口径与学习陪伴不一致）。
  const dueItems = useMemo(() => buildAgendaDueItems(todayAgenda), [todayAgenda]);
  const filteredDueItems = useMemo(() => dueItems.filter((item) => matches(item, ["title", "kind", "course_name", "source_name"])), [dueItems, matches]);
  const searchResults = useMemo(() => buildHomeSearchResults(searchFacts, searchQuery), [searchFacts, searchQuery]);
  const overviewMetrics = useMemo(() => {
    const metrics = resolveHomeOverviewMetrics({ fallback: dashboard });
    // 首页"待办事项 N 项"必须与学习陪伴/任务总览同源，否则同一时刻三个数字不一样。
    return todayAgenda ? { ...metrics, pendingCount: todayAgenda.summary.pending } : metrics;
  }, [dashboard, todayAgenda]);
  const agendaNotice = useMemo(
    () => resolveAgendaFreshnessNotice(todayAgenda, { authState: chaoxingAuthState }),
    [todayAgenda, chaoxingAuthState],
  );
  const agendaEmpty = useMemo(
    () => (!todayAgenda && agendaError ? agendaError : ""),
    [todayAgenda, agendaError],
  );
  const todayCourses = useMemo(() => todayScheduleItems(scheduleItems, new Date(now)), [scheduleItems, now]);

  const learningCommand = useMemo(() => resolveHomeLearningCommand({
    scheduleItems,
    dueItems,
    exams,
    overviewMetrics,
  }, new Date(now)), [scheduleItems, dueItems, exams, overviewMetrics, now]);

  const state = useMemo(() => ({
    loading, refreshing, error, now, dashboard, exams, searchResults,
    user: session, scheduleItems, scheduleLoading, scheduleAvailable, normalizedSearch,
    filteredDueItems, overviewMetrics, todayCourses, learningCommand,
    todayAgenda, agendaNotice, agendaEmpty, agendaLoading, agendaError,
  }), [loading, refreshing, error, now, dashboard, exams, searchResults, session, scheduleItems, scheduleLoading, scheduleAvailable, normalizedSearch, filteredDueItems, overviewMetrics, todayCourses, learningCommand, todayAgenda, agendaNotice, agendaEmpty, agendaLoading, agendaError]);

  return { state, reload };
}

export default function HomePage() {
  const navigate = useNavigate();
  const { reduceMotion } = useApp();
  const [searchParams] = useSearchParams();
  const query = searchParams.get("q") || "";
  const { state, reload } = useStudentDashboardData(query);
  const [exploring, setExploring] = useState(false);
  const [showLabels, setShowLabels] = useState(true);

  function handleNavigate(path) { navigate(path); }

  const dashboard = <ClassicHome state={state} searchQuery={query} onNavigate={handleNavigate} onReload={reload} />;

  const stageRef = useRef(null);
  const sheetRef = useRef(null);

  useEffect(() => {
    if (query) sheetRef.current?.scrollIntoView({ block: "start" });
  }, [query]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reduceMotion || reducedMotion) return undefined;

    gsap.registerPlugin(ScrollTrigger);
    const ctx = gsap.context(() => {
      gsap.fromTo(stage,
        { opacity: 1 },
        {
          opacity: 0.55,
          ease: "none",
          scrollTrigger: { trigger: stage, start: "top top", end: "bottom top", scrub: true },
        }
      );
    }, stageRef);

    // The stage is always one viewport tall. ScrollTrigger handles resizing
    // itself, and a delayed global refresh can interrupt the trip back up.
    return () => ctx.revert();
  }, [reduceMotion]);

  return <GuideProvider state={state} onNavigate={handleNavigate}><main className="sylva-home-page" id="main-content" tabIndex={-1}>
    <h1 className="sr-only">河湾学苑 · 校园首页</h1>
    <SylvaHomeHero
      exploring={exploring}
      showLabels={showLabels}
      bulletin={{
        todayCourses: state.todayCourses,
        scheduleLoading: state.scheduleLoading,
        priorityItems: state.filteredDueItems,
        pendingCount: state.overviewMetrics.pendingCount,
        now: state.now,
      }}
      onNavigate={handleNavigate}
    />
    <section ref={stageRef} className="home-stage">
      <SylvaCampusOverview state={state} onNavigate={handleNavigate}
        exploring={exploring} onExplore={setExploring}
        showLabels={showLabels} onShowLabels={setShowLabels} />
    </section>
    <section ref={sheetRef} className="rising-sheet rising-sheet--bounded" aria-label="CampusMate 学习工作台">
      <div className="rising-sheet-video" aria-hidden="true">
        {/* pauseOnScroll={false}: 让视频与涟漪特效在底部栏被推起的过程中就持续播放，
            而不是等滚动停下（整层铺满视窗）之后才开始。 */}
        <RippleDistortion className="rising-sheet-ripple" src="/assets/login-campus.mp4" brushSize={180} strength={0.16} swirl={1} rings={4} grayscale={false} quality="low" trigger="both" clickStrength={2.5} tint="#4a7dff" tintAmount={0.08} glint={0.3} pauseOnScroll={false} />
      </div>
      <div className="rising-sheet-scrim" aria-hidden="true" />
      <div className="rising-sheet-content">
        {(state.agendaNotice || state.agendaEmpty) && (
          <div className="page-notice notice-info" role="status">
            {state.agendaNotice || state.agendaEmpty}
          </div>
        )}
        <div id="campus-dashboard" className="sylva-dashboard" tabIndex={-1}>{dashboard}</div>
      </div>
    </section>
  </main></GuideProvider>;
}
