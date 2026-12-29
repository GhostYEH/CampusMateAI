import { useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, BookOpen, ChalkboardTeacher, Compass, ArrowsClockwise } from "@phosphor-icons/react";
import { useApp } from "../app/AppContext.jsx";
import { teachingHallImage } from "../features/campus/teachingHall.js";
import { classroomService } from "../features/hewan/entry.js";
import "../styles/classroom-world.css";

const studio = classroomService(import.meta.env.VITE_HEWAN_STUDIO_URL, 18948, location);

export default function ClassroomWorldPage() {
  const { reduceMotion } = useApp();
  const [visit, setVisit] = useState(0);
  const [scene, setScene] = useState(studio ? "loading" : "unavailable");
  const frame = useRef(null);
  const backdrop = useRef(null);

  useLayoutEffect(() => {
    // The backdrop belongs to this element, including React's effect replay.
    if (!backdrop.current.firstChild) backdrop.current.append(teachingHallImage());
  }, []);

  function restart() {
    setScene("loading");
    setVisit(n => n + 1);
  }

  useLayoutEffect(() => {
    if (!studio) return undefined;
    // A failed iframe navigation also fires "load". Only reveal the classroom
    // after the studio itself announces that the form is interactive.
    const origin = new URL(studio).origin;
    const timeout = window.setTimeout(() => setScene("unavailable"), 9000);
    function receive(event) {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow) return;
      if (event.data === "hewan:voyage-ready" || event.data === "hewan:boarding") {
        clearTimeout(timeout);
        setScene(event.data === "hewan:boarding" ? "player" : "hall");
      }
    }
    window.addEventListener("message", receive);
    return () => {
      clearTimeout(timeout);
      window.removeEventListener("message", receive);
    };
  }, [visit]);

  const playing = scene === "player";
  return <main className="world-entry" id="main-content" data-scene={scene} aria-label="教学楼 · 在线课堂世界">
    <div className="teaching-backdrop" ref={backdrop} hidden={playing} aria-hidden="true" />
    <nav aria-label="课堂导航">
      <Link to="/home"><ArrowLeft weight="bold" />返回校园</Link>
      <span>教学楼<i />课堂世界</span>
      {playing ? <button type="button" onClick={restart}><Compass />换个课题</button> :
        <div>
          <Link to="/courses"><BookOpen />我的课程</Link>
          <Link to="/classroom"><ChalkboardTeacher />网页自学</Link>
        </div>}
    </nav>
    {studio && <iframe key={visit} ref={frame} title="河湾群岛学习世界"
      src={studio + "/voyage.html?entry=teaching" + (reduceMotion ? "&motion=off" : "")}
      referrerPolicy="no-referrer" allow="fullscreen; autoplay" allowFullScreen
      tabIndex={scene === "loading" || scene === "unavailable" ? -1 : 0} />}
    {(scene === "unavailable" || scene === "loading") && <section role="status">
      <Compass size={60} weight="duotone" />
      {scene === "loading" ? <h1>正在连接课堂…</h1> : <>
        <h1>暂时无法连接课堂世界</h1>
        <p>{studio ? "请确认课程生成工作台已启动，再试一次。" : "本站还未连接课程生成工作台。"}<br />你也可以先在网页自学中生成一堂课。</p>
        <div>
          {studio && <button type="button" onClick={restart}><ArrowsClockwise />重新连接</button>}
          <Link to="/classroom"><ChalkboardTeacher />进入网页自学</Link>
        </div>
      </>}
    </section>}
  </main>;
}
