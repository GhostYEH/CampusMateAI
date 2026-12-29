import "../../styles/study-summer.css";
import "../../styles/campus-study.css";
import { Link, useLocation } from "react-router-dom";
import { Icon } from "../Icon.jsx";
import { isSummerNavActive, SUMMER_NAV_LINKS } from "../../features/study/summerNav.js";

export default function SummerNavDock({ sceneAudio }) {
  const { pathname } = useLocation();
  const audio = sceneAudio || { enabled: false, toggle: () => {} };
  const focus = pathname === "/study";
  return <nav className="study-summer-dock" aria-label="学习陪伴导航">
    <div className="study-summer-dock__inner">
      <Link to="/study" className={`study-summer-dock__brand${focus ? " is-current" : ""}`}
        aria-label="学习陪伴" aria-current={focus ? "page" : undefined}>
        <span className="study-summer-dock__logo"><Icon name="PhTree" size={15} weight="fill" /></span>
        <span>学习陪伴</span>
      </Link>
      <div className="study-summer-dock__links">
        {SUMMER_NAV_LINKS.map(({ label, to }) => {
          const active = isSummerNavActive(pathname, to);
          return <Link key={to} to={to} className={active ? "is-active" : ""}
            aria-current={active ? "page" : undefined}>{label}</Link>;
        })}
      </div>
      <div className="study-summer-dock__tools">
        <button type="button" className={audio.enabled ? "is-active" : ""} aria-label="场景音"
          aria-pressed={audio.enabled} onClick={audio.toggle}>
          <Icon name="PhWaveform" size={16} />
          <span>场景音</span>
        </button>
      </div>
    </div>
  </nav>;
}
