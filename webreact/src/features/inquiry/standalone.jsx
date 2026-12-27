import { useRef } from "react";
import { createRoot } from "react-dom/client";
import { ClassroomBar } from "./ClassroomBar.jsx";

const src = import.meta.env.VITE_HEWAN_CLASSROOM_URL || "http://127.0.0.1:18947";

function InquiryDemo() {
  const frameRef = useRef(null);
  return <main className="inquiry-demo">
    <ClassroomBar src={src} frameRef={frameRef} selfStudy />
    <iframe ref={frameRef} title="河湾学苑学生自主探究空间" src={src}
      referrerPolicy="no-referrer" allow="autoplay; fullscreen; serial" />
  </main>;
}
createRoot(document.getElementById("root")).render(<InquiryDemo />);
