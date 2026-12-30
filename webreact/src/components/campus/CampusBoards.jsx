import { useRef } from "react";
import { Html } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { CAMPUS_PALETTE as C } from "../../features/campus/campusModel.js";
import { NOTICE_WALL } from "../../features/campus/campusLayout.js";
import { campusEnvironment } from "../../features/campus/campusEnvironment.js";
import { deadlineLabel, sectionLabel } from "../../pages/home/homeTime.js";
import { Icon } from "../Icon.jsx";

const BOARDS = Object.freeze([
  { id: "schedule", position: [-2.25, 0, 0], rotation: 0, tone: C.roof },
  { id: "priority", position: [2.25, 0, 0], rotation: 0, tone: "#c88368" },
]);

const BOARD_HTML_DISTANCE = 10.33;

function formatBoardDate(now) {
  return new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "short" })
    .format(new Date(now))
    .replace("星期", "周");
}

function BoardLamp() {
  const light = useRef(null);
  useFrame(() => {
    if (light.current) {
      light.current.visible = campusEnvironment.night > 0;
      light.current.intensity = campusEnvironment.night * 2.4;
    }
  });

  return (
    <group position={[0, 3.46, 0.24]}>
      <mesh castShadow>
        <boxGeometry args={[4.3, 0.08, 0.13]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.75} />
      </mesh>
      <mesh position={[0, -0.05, 0]}>
        <boxGeometry args={[4.0, 0.032, 0.05]} />
        <meshStandardMaterial color="#fff3c9" emissive="#ffd58d" emissiveIntensity={1.5} roughness={0.4} />
      </mesh>
      <pointLight ref={light} position={[0, -0.13, 0.5]} intensity={0} distance={4.8} color="#ffd9a0" decay={2} />
    </group>
  );
}

function NoticeWallFrame({ tone }) {
  return (
    <group>
      <mesh position={[0, 0.035, 0.05]} receiveShadow>
        <boxGeometry args={[8.9, 0.07, 1.05]} />
        <meshStandardMaterial color={C.stone} roughness={0.98} />
      </mesh>
      <mesh position={[0, 0.085, 0.05]} receiveShadow>
        <boxGeometry args={[8.6, 0.04, 0.84]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={1} />
      </mesh>
      {[-4.2, 0, 4.2].map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <mesh position={[0, 1.62, 0]} castShadow>
            <boxGeometry args={[0.16, 3.24, 0.16]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.08, 0]} castShadow>
            <boxGeometry args={[0.32, 0.16, 0.34]} />
            <meshStandardMaterial color={C.stoneDeep} roughness={0.95} />
          </mesh>
          <mesh position={[0, 0.28, 0.14]} rotation={[0.5, 0, 0]} castShadow>
            <boxGeometry args={[0.13, 0.38, 0.13]} />
            <meshStandardMaterial color={C.woodDeep} roughness={0.9} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 0.67, 0]} castShadow>
        <boxGeometry args={[8.3, 0.14, 0.19]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
      </mesh>
      <mesh position={[0, 3.24, 0]} castShadow>
        <boxGeometry args={[8.36, 0.14, 0.22]} />
        <meshStandardMaterial color={C.woodDeep} roughness={0.86} />
      </mesh>
      <mesh position={[0, 3.42, 0]} castShadow>
        <boxGeometry args={[8.7, 0.09, 0.5]} />
        <meshStandardMaterial color={tone} roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.96, -0.05]} receiveShadow castShadow>
        <boxGeometry args={[8.02, 2.92, 0.09]} />
        <meshStandardMaterial color={C.wood} roughness={0.92} />
      </mesh>
      {[-2.25, 2.25].map((x) => (
        <mesh key={x} position={[x, 1.96, 0.006]}>
          <boxGeometry args={[3.6, 2.68, 0.05]} />
          <meshStandardMaterial color="#e7dcc3" roughness={0.96} />
        </mesh>
      ))}
      {[-2.25, 2.25].map((x) => (
        <group key={`lamp-${x}`} position={[x, 0, 0]}>
          <BoardLamp />
        </group>
      ))}
    </group>
  );
}

function BoardHtml({ board, children, onOpen }) {
  return (
    <Html
      transform
      center
      position={[0, 1.96, 0.13]}
      distanceFactor={BOARD_HTML_DISTANCE}
      zIndexRange={[70, 0]}
      wrapperClass="campus-board-anchor"
    >
      <button
        type="button"
        className={`campus-board-panel campus-board-panel--${board.id}`}
        aria-label={board.id === "schedule" ? "路边告示栏：今日课程表" : "路边告示栏：优先事项"}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen?.();
        }}
      >
        {children}
      </button>
    </Html>
  );
}

function ScheduleBoard({ board, todayCourses, scheduleLoading, now, onNavigate }) {
  const courses = todayCourses.slice(0, 2);
  return (
    <group position={board.position} rotation={[0, board.rotation, 0]}>
      <BoardHtml board={board} onOpen={() => onNavigate?.("/profile/academic")}>
        <span className="campus-board-head">
          <span>
            <small>路边告示栏 · COURSES</small>
            <strong>今日课程表</strong>
          </span>
          <em>{formatBoardDate(now)}</em>
        </span>
        <span className="campus-board-list">
          {scheduleLoading ? (
            <span className="campus-board-empty">正在翻找今天的课表…</span>
          ) : courses.length ? (
            courses.map((item) => (
              <span className="campus-board-row" key={item.id || `${item.course_name}-${item.start_section}`}>
                <span className="campus-board-row__meta">{sectionLabel(item).replace("第 ", "").replace(" 节", "")}</span>
                <span className="campus-board-row__copy">
                  <strong>{item.course_name || "未命名课程"}</strong>
                  <small>{item.location || "教室待定"}</small>
                </span>
              </span>
            ))
          ) : (
            <span className="campus-board-empty"><Icon name="PhCalendarBlank" size={15} />今天没有排课，去草地上走走吧</span>
          )}
        </span>
        <span className="campus-board-foot">
          <span>{todayCourses.length ? `共 ${todayCourses.length} 门课` : "课表已同步"}</span>
          <b>查看完整课表 <Icon name="PhArrowRight" size={12} /></b>
        </span>
      </BoardHtml>
    </group>
  );
}

function PriorityBoard({ board, priorityItems, pendingCount, now, onNavigate }) {
  const items = priorityItems.slice(0, 2);
  return (
    <group position={board.position} rotation={[0, board.rotation, 0]}>
      <BoardHtml board={board} onOpen={() => onNavigate?.("/tasks")}>
        <span className="campus-board-head">
          <span>
            <small>路边告示栏 · PRIORITY</small>
            <strong>优先事项</strong>
          </span>
          <em>{pendingCount} 项待办</em>
        </span>
        <span className="campus-board-list">
          {items.length ? (
            items.map((item, index) => {
              const due = deadlineLabel(item.due, now);
              return (
                <span className="campus-board-row" key={`${item.kind}-${item.id}`}>
                  <span className={`campus-board-row__dot${due.startsWith("今日") ? " is-today" : ""}`}>{index + 1}</span>
                  <span className="campus-board-row__copy">
                    <strong>{item.title}</strong>
                    <small className={due.startsWith("今日") ? "is-today" : ""}>{due}</small>
                  </span>
                </span>
              );
            })
          ) : (
            <span className="campus-board-empty"><Icon name="PhCheckCircle" size={15} />没有临近截止事项</span>
          )}
        </span>
        <span className="campus-board-foot">
          <span>按截止时间排序</span>
          <b>进入待办 <Icon name="PhArrowRight" size={12} /></b>
        </span>
      </BoardHtml>
    </group>
  );
}

export default function CampusBoards({
  todayCourses = [],
  scheduleLoading = false,
  priorityItems = [],
  pendingCount = 0,
  now = Date.now(),
  onNavigate,
}) {
  return (
    <group position={[NOTICE_WALL.x, 0, NOTICE_WALL.z]} rotation={[0, NOTICE_WALL.rotation, 0]} scale={NOTICE_WALL.scale}>
      <mesh position={[0, 0.15, 0]} receiveShadow castShadow>
        <boxGeometry args={[9.0, 0.3, 1.7]} />
        <meshStandardMaterial color={C.stoneDeep} roughness={0.98} />
      </mesh>
      <group position={[0, 0.3, 0]}>
        <NoticeWallFrame tone={C.woodDeep} />
        <ScheduleBoard
          board={BOARDS[0]}
          todayCourses={todayCourses}
          scheduleLoading={scheduleLoading}
          now={now}
          onNavigate={onNavigate}
        />
        <PriorityBoard
          board={BOARDS[1]}
          priorityItems={priorityItems}
          pendingCount={pendingCount}
          now={now}
          onNavigate={onNavigate}
        />
      </group>
    </group>
  );
}
