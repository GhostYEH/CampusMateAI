import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate } from "react-router-dom";
import { Avatar, IconButton, SearchField } from "open-glass-ui";
import { getAssignments, getCourses } from "../data/api.js";
import { itemsOf } from "../data/contracts.js";
import { useApp } from "../app/AppContext.jsx";
import { preloadRoute } from "../app/routePreload.js";
import SmoothCursor from "./SmoothCursor.jsx";
import GlassSurface from "./GlassSurface.jsx";
import { Icon } from "./Icon.jsx";
import FloatingNav from "./FloatingNav/FloatingNav.jsx";
import "../styles/campus-navigation.css";
import "../styles/campus-rooms.css";
import "../styles/campus-workspace.css";
import "../styles/campus-academics.css";
import { checkDestination } from "../features/campus/rooms/roomArrival.js";
import CampusRoom from "./campus/CampusRoom.jsx";
import { campusBuildingFor, roomFor } from "../features/campus/rooms/rooms.js";
import { readStudyScene, STUDY_SCENE_ASSETS } from "../features/study/scenes.js";

const list = itemsOf;

const topbarGlassProps = Object.freeze({
  height: "var(--topbar-control-height)",
  borderRadius: 32,
  borderWidth: 0.075,
  brightness: 72,
  opacity: 0.9,
  blur: 9,
  backgroundOpacity: 0.18,
  saturation: 1.35,
  distortionScale: -125,
  redOffset: 4,
  greenOffset: 12,
  blueOffset: 20,
  mixBlendMode: "screen",
});

function TopbarGlass({ children, className, disableEffects = false, ...props }) {
  return <GlassSurface {...topbarGlassProps} {...props} className={`topbar-chrome-glass ${className}`} displace={disableEffects ? 0 : 10}>{children}</GlassSurface>;
}

export function SearchBox({ disableEffects = false }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const timer = useRef();
  const searchEpoch = useRef(0);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    const mine = ++searchEpoch.current;
    clearTimeout(timer.current);
    if (query.trim().length < 2) {
      setResults([]);
      setLoading(false);
      return () => { searchEpoch.current += 1; };
    }
    timer.current = setTimeout(async () => {
      if (!mounted.current || mine !== searchEpoch.current) return;
      setLoading(true);
      try {
        const [courses, assignments] = await Promise.all([getCourses(), getAssignments()]);
        if (!mounted.current || mine !== searchEpoch.current) return;
        const needle = query.trim().toLocaleLowerCase();
        const includes = (...values) => values.some((value) => String(value || "").toLocaleLowerCase().includes(needle));
        setResults([
          ...(list(courses).filter((item) => includes(item.name, item.code, item.semester)).map((item) => ({ title: item.name, detail: item.code || "课程详情", path: `/courses/${item.id}` }))),
          ...(list(assignments).filter((item) => includes(item.title, item.course_name, item.class_name)).map((item) => ({ title: item.title, detail: item.course_name || "课程作业", path: `/tasks/assignment/${item.id}` }))),
        ].slice(0, 8));
      } catch {
        if (mounted.current && mine === searchEpoch.current) setResults([]);
      } finally {
        if (mounted.current && mine === searchEpoch.current) setLoading(false);
      }
    }, 220);
    return () => {
      clearTimeout(timer.current);
      searchEpoch.current += 1;
    };
  }, [query]);
  useEffect(() => () => { mounted.current = false; searchEpoch.current += 1; clearTimeout(timer.current); }, []);
  const submitSearch = (event) => { if (event.key === "Enter" && query.trim()) { event.preventDefault(); navigate(`/home?q=${encodeURIComponent(query.trim())}`); setOpen(false); } };
  return <div className="search-wrap"><TopbarGlass className="topbar-search-surface" width="100%" disableEffects={disableEffects} role="search" aria-label="全局搜索"><SearchField className="topbar-search" label="全局搜索" name="global-search" value={query} onFocus={() => setOpen(true)} onValueChange={(value) => { setQuery(value); setOpen(true); }} onKeyDown={submitSearch} placeholder="搜索课程、作业…" /><kbd className="topbar-search-shortcut">⌘ K</kbd></TopbarGlass>{open && query.trim().length >= 2 && <div className="search-results" role="listbox">{loading ? <span>正在搜索…</span> : <>{results.map((item) => <button key={item.path} onClick={() => { navigate(item.path); setQuery(""); setOpen(false); }}><Icon name="PhArrowUpRight" size={15} /><span><strong>{item.title}</strong><small>{item.detail}</small></span></button>)}<button className="search-home-result" onClick={() => { navigate(`/home?q=${encodeURIComponent(query.trim())}`); setQuery(""); setOpen(false); }}><Icon name="PhMagnifyingGlass" size={15} /><span><strong>在首页筛选全部结果</strong><small>{query.trim()}</small></span></button></>}</div>}</div>;
}

export default function AppShell() {
  const { session, unreadCount, pendingCount, reduceMotion } = useApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [systemReducedMotion, setSystemReducedMotion] = useState(() => window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false);

  const isStudy = ["/study", "/island", "/plans", "/docs", "/statistics"].some((route) => location.pathname === route || location.pathname.startsWith(`${route}/`));
  const room = useMemo(() => roomFor(location.pathname), [location.pathname]);
  const isCampusMap = /^\/home\/*$/i.test(location.pathname);
  const entrance = useRef(null);
  useLayoutEffect(() => {
    checkDestination(location.pathname, Boolean(room));
    const building = campusBuildingFor(location.pathname);
    if (building && entrance.current?.route !== location.pathname) {
      entrance.current = { building, route: location.pathname };
    }
    if (location.pathname === "/home") window.scrollTo(0, 0);
  }, [location.pathname, room]);
  const [studyScene, setStudyScene] = useState(() => readStudyScene());
  const motionPaused = reduceMotion || systemReducedMotion;
  const today = useMemo(() => new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" }).format(new Date()).replace("星期", "周"), []);
  const displayName = session?.name || session?.username || "同学";
  useEffect(() => { const onKey = (event) => { if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); document.querySelector('[name="global-search"]')?.focus(); } }; window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey); }, []);
  useEffect(() => {
    const mediaQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (!mediaQuery) return undefined;
    const syncMotionPreference = () => setSystemReducedMotion(mediaQuery.matches);
    mediaQuery.addEventListener?.("change", syncMotionPreference);
    return () => mediaQuery.removeEventListener?.("change", syncMotionPreference);
  }, []);
  useEffect(() => {
    const syncStudyScene = (event) => setStudyScene(event.detail || readStudyScene());
    window.addEventListener("campus-study-scene-change", syncStudyScene);
    return () => window.removeEventListener("campus-study-scene-change", syncStudyScene);
  }, []);
  const studyBackgroundStyle = isStudy ? { "--study-global-image": `url("${STUDY_SCENE_ASSETS[studyScene]}")` } : undefined;
  const gameShellClass = room ? `campus-world campus-game-shell room-${room.id}`
    : /^\/(?:home|island)\/*$/i.test(location.pathname) ? "campus-world" : "";
  const page = <Outlet context={entrance} />;
  const classes = [
    "app-layout",
    gameShellClass,
    isStudy && "study-mode",
    reduceMotion && "reduce-motion",
  ].filter(Boolean).join(" ");

  return (
    <div style={studyBackgroundStyle} className={classes}>
      {!room && <SmoothCursor pointsCount={32} lineWidth={0.45} springStrength={0.38} dampening={0.52}
        color="var(--blue)" blur={3} mixBlendMode="screen" velocityScale trailOpacity={0.24}
        smoothFactor={1.4} paused={motionPaused} />}
      <a className="skip-link" href="#main-content">跳到主要内容</a>
      <div className="app-content">
        <header className="topbar">
          <SearchBox disableEffects={motionPaused} />
          {!isCampusMap && <FloatingNav pendingCount={pendingCount} unreadCount={unreadCount} reduceMotion={motionPaused} onIntent={preloadRoute} />}
          <TopbarGlass className="topbar-info-surface" width="auto" disableEffects={motionPaused} role="group" aria-label="账户与通知">
            <div className="topbar-info">
              <span className="topbar-date">{today}</span>
              <div className="topbar-actions">
                <IconButton className="topbar-notification" aria-label="通知" data-unread={unreadCount > 0 || undefined} onClick={() => navigate("/notifications")}>
                  <Icon name="PhBell" size={18} />
                </IconButton>
                <button className="topbar-account" aria-label="个人中心" onClick={() => navigate("/profile")}>
                  <Avatar name={displayName} src={session?.avatar_url || "/assets/generated/home-reference-student-avatar.png"} size="small" />
                  <Icon name="PhCaretDown" size={14} />
                </button>
              </div>
            </div>
          </TopbarGlass>
        </header>
        <div className="route-stage">
          {room ? <CampusRoom room={room} reduced={motionPaused}>{page}</CampusRoom> : page}
        </div>
      </div>
    </div>
  );
}
