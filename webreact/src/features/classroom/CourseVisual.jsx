import { useLayoutEffect, useRef } from "react";
import { coursePicture } from "../../../../iot-lab/public/course-picture.mjs";
import "../../../../iot-lab/public/course-picture.css";

export function CourseVisual({ card, onSelect }) {
  const host = useRef(null);
  useLayoutEffect(() => {
    const picture = coursePicture(card, onSelect);
    if (!picture) return;
    host.current.replaceChildren(picture);
    return () => picture.remove();
  }, [card, onSelect]);
  return <div className="course-visual" ref={host} />;
}
