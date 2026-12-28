"""为校园助手整理已授权的课程资料和学习进度。"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import TYPE_CHECKING, Any, List, Optional, Sequence


from ..models.multi_role import CourseRow, UserRow

if TYPE_CHECKING:
    from .container import ServiceContainer


def _clip(text: Any, limit: int) -> str:
    value = str(text or "").strip()
    if limit <= 0 or len(value) <= limit:
        return value
    return value[:limit] + "…"


def _format_rate(value: Any) -> Optional[str]:
    if value is None:
        return None
    try:
        return f"{round(float(value), 2)}%"
    except (TypeError, ValueError):
        return None


def _parse_datetime(raw: Any) -> Optional[datetime]:
    if not raw or not isinstance(raw, str):
        return None
    text = raw.strip()
    if text.endswith("Z"):
        text = text[:-1] + "+00:00"
    try:
        parsed = datetime.fromisoformat(text)
    except ValueError:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=timezone.utc)
    return parsed


def _knowledge_lines(
    container: ServiceContainer,
    user: UserRow,
    course_id: str,
    *,
    max_points: int = 20,
    max_tags: int = 12,
    warnings: Optional[List[str]] = None,
) -> List[str]:
    """当前课程的知识点与知识图谱统计(含真实掌握率)。

    数据来源是该用户自己同步落库的学习通知识图谱观测，严格按 user_id + course_id
    过滤，只输出课程级统计与知识点名称，不含任何他人身份信息。
    未同步过时不编造，直接返回空。
    """
    repository = getattr(container, "chaoxing_repository", None)
    if repository is None:
        return []
    lines: List[str] = []
    try:
        graphs = repository.list_knowledge_graphs(user_id=user.id)
        points = repository.list_knowledge_points(user_id=user.id, course_id=course_id)
    except Exception as exc:  # noqa: BLE001 - 上下文增强失败不得影响主流程
        # 不能把"读不到"伪装成"没有知识点"
        if warnings is not None:
            warnings.append(f"知识点上下文读取失败，已省略({type(exc).__name__})")
        return []
    graph = next((row for row in graphs if row.get("course_id") == course_id), None)
    if graph is not None:
        stats: List[str] = []
        count = graph.get("knowledge_point_count")
        if count is not None:
            try:
                stats.append(f"知识点数:{int(count)}")
            except (TypeError, ValueError):
                pass
        own = _format_rate(graph.get("own_mastery_rate"))
        class_avg = _format_rate(graph.get("class_mastery_rate"))
        if own:
            stats.append(f"我的掌握率:{own}")
        if class_avg:
            stats.append(f"班级平均掌握率:{class_avg}")
        try:
            if (
                graph.get("own_mastery_rate") is not None
                and graph.get("class_mastery_rate") is not None
            ):
                gap = round(
                    float(graph["own_mastery_rate"])
                    - float(graph["class_mastery_rate"]),
                    2,
                )
                stats.append(f"与班级差:{gap} 个百分点(正数=领先)")
        except (TypeError, ValueError):
            pass
        own_done = _format_rate(graph.get("own_completion_rate"))
        if own_done:
            stats.append(f"我的完成率:{own_done}")
        if stats:
            lines.append(
                "- 知识图谱统计(课程级，来自已同步的真实观测): " + " ".join(stats)
            )

    names: List[str] = []
    for row in points:
        name = str(row.get("name") or "").strip()
        if name and name not in names:
            names.append(name)
        if len(names) >= max_points:
            break
    if names:
        lines.append("- 知识点: " + "、".join(names))

    tags: List[str] = []
    for row in points:
        raw = row.get("tags")
        decoded: Any = raw
        if isinstance(raw, str) and raw.strip():
            try:
                decoded = json.loads(raw)
            except (TypeError, ValueError):
                decoded = []
        if isinstance(decoded, list):
            for tag in decoded:
                text = str(tag or "").strip()
                if text and text not in tags:
                    tags.append(text)
        if len(tags) >= max_tags:
            break
    if tags:
        lines.append("- 知识点标签: " + "、".join(tags[:max_tags]))
    return lines


def _chapter_items(
    container: ServiceContainer,
    user: UserRow,
    course_id: str,
    warnings: Optional[List[str]] = None,
) -> List[Any]:
    try:
        return container.course_content_repository.list_items(
            user_id=user.id, course_id=course_id, kind="chapter", page_size=100
        )
    except Exception as exc:  # noqa: BLE001
        if warnings is not None:
            warnings.append(f"章节读取失败，已省略({type(exc).__name__})")
        return []


def _chapter_lines(items: Sequence[Any], *, limit: int, title_chars: int) -> List[str]:
    lines: List[str] = []
    for item in items[:limit]:
        title = _clip(getattr(item, "title", ""), title_chars)
        if not title:
            continue
        line = f"- {title}"
        if getattr(item, "status", "") == "completed":
            line += " (已完成)"
        lines.append(line)
    return lines


def _task_rows(
    container: ServiceContainer,
    user: UserRow,
    course_id: str,
    warnings: Optional[List[str]] = None,
) -> List[Any]:
    repository = getattr(container, "personal_task_repository", None)
    if repository is None:
        return []
    try:
        rows, _ = repository.list_tasks(user_id=user.id, page=1, page_size=200)
    except Exception as exc:  # noqa: BLE001
        if warnings is not None:
            warnings.append(f"作业/测验读取失败，已省略({type(exc).__name__})")
        return []
    return [row for row in rows if getattr(row, "course_id", None) == course_id]


def _assignment_lines(
    rows: Sequence[Any], *, limit: int, title_chars: int
) -> List[str]:
    lines: List[str] = []
    for row in rows[:limit]:
        title = _clip(getattr(row, "title", ""), title_chars)
        if not title:
            continue
        status = getattr(row, "status", "") or "unknown"
        line = f"- {title} [状态: {status}]"
        deadline = _parse_datetime(getattr(row, "deadline", None))
        if deadline is not None:
            line += f" 截止: {deadline.date().isoformat()}"
        lines.append(line)
    return lines


def _exam_rows(
    container: ServiceContainer,
    user: UserRow,
    course_id: str,
    warnings: Optional[List[str]] = None,
) -> List[dict]:
    repository = getattr(container, "chaoxing_repository", None)
    if repository is None or not hasattr(repository, "list_exams"):
        return []
    try:
        return list(repository.list_exams(user_id=user.id, course_id=course_id) or [])
    except Exception as exc:  # noqa: BLE001
        if warnings is not None:
            warnings.append(f"考试读取失败，已省略({type(exc).__name__})")
        return []


def _exam_lines(rows: Sequence[dict], *, limit: int, title_chars: int) -> List[str]:
    lines: List[str] = []
    for row in rows[:limit]:
        title = _clip(row.get("title") or "学习通考试", title_chars)
        at = _parse_datetime(row.get("exam_at"))
        status = "已出分" if row.get("score") is not None else "未出分"
        line = f"- {title} [{status}]"
        if at is not None:
            line += f" 时间: {at.isoformat()}"
        else:
            line += " 时间: 未提供"
        lines.append(line)
    return lines


# ===== 信号 =====


def build_cpm_course_block(
    container: ServiceContainer,
    user: UserRow,
    course: CourseRow,
    *,
    max_chars: int = 2500,
) -> str:
    """构造 CPM 使用的课程上下文块(章节、知识点、作业与考试)。"""
    lines: List[str] = []
    # CPM 的上下文块是"提示性"文本，没有结构化返回位；读取失败只记录不影响主流程。
    warnings: List[str] = []
    lines.append(
        f"[课程] {course.name} ({course.code or '无代码'}) 学期:{course.semester or '未知'}"
    )
    if course.description:
        lines.append(f"[课程描述] {_clip(course.description, 300)}")

    chapters = _chapter_items(container, user, course.id, warnings)
    if chapters:
        lines.append("[章节]")
        lines.extend(_chapter_lines(chapters, limit=12, title_chars=120))

    knowledge = _knowledge_lines(
        container, user, course.id, max_points=12, max_tags=8, warnings=warnings
    )
    if knowledge:
        lines.append("[知识点与掌握情况]")
        lines.extend(knowledge)

    tasks = _task_rows(container, user, course.id, warnings)
    assignment_lines = _assignment_lines(tasks, limit=10, title_chars=120)
    if assignment_lines:
        lines.append("[作业/测验主题]")
        lines.extend(assignment_lines)

    exams = _exam_rows(container, user, course.id, warnings)
    exam_lines = _exam_lines(exams, limit=5, title_chars=120)
    if exam_lines:
        lines.append("[考试]")
        lines.extend(exam_lines)

    text = "\n".join(lines).strip()
    if len(text) > max_chars:
        text = text[:max_chars]
    return text
