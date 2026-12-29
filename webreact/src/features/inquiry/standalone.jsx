import { useRef } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import OnlineClassroomPage from "../classroom/OnlineClassroomPage.jsx";
import { classroomService } from "../hewan/entry.js";
import { ClassroomBar } from "./ClassroomBar.jsx";

const src = classroomService(import.meta.env.VITE_HEWAN_CLASSROOM_URL, 18947, location);
const mode = new URLSearchParams(location.search).get("mode");

function IslandExploration() {
  const frameRef = useRef(null);
  return <main className="inquiry-demo">
    <ClassroomBar src={src} frameRef={frameRef} selfStudy>
      <a href="./inquiry.html">返回在线课堂</a>
    </ClassroomBar>
    <iframe ref={frameRef} title="河湾学苑学生自主探究空间" src={src}
      referrerPolicy="no-referrer" allow="autoplay; fullscreen; serial" />
  </main>;
}

createRoot(document.getElementById("root")).render(
  src && mode === "islands" ? <IslandExploration /> :
    <BrowserRouter>
      <main><OnlineClassroomPage standalone webOnly={mode === "web"} /></main>
    </BrowserRouter>
);
