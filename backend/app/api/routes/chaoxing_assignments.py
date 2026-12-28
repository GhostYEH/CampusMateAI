"""读取本人学习通作业的本地同步快照。"""

from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException

from ...models.multi_role import UserRow
from ...services.container import ServiceContainer, get_container
from ..deps import current_user

router = APIRouter(prefix="/chaoxing/assignments", tags=["学习通"])


def _container() -> ServiceContainer:
    return get_container()


def _task(container, user, task_id):
    task = container.personal_task_repository.get_task(task_id, user_id=user.id)
    if (
        task is None
        or task.source != "chaoxing"
        or task.deleted_at
        or task.status == "deleted"
    ):
        raise HTTPException(404, "chaoxing_assignment_not_found")
    return task


@router.get("/{task_id}/content", summary="读取学习通作业题目快照")
def get_content(
    task_id: str,
    user: UserRow = Depends(current_user),
    container: ServiceContainer = Depends(_container),
) -> dict[str, Any]:
    """只读本人作业题干与选项，不触发外部请求；无快照时返回 available=false。"""
    task = _task(container, user, task_id)
    snapshot = container.chaoxing_repository.get_assignment_content(
        user_id=user.id,
        external_id=task.external_id,
    )
    questions = snapshot["questions"] if snapshot else []
    current = bool(questions and snapshot["remote_status"] == task.status)
    wrong_count = sum(1 for question in questions if question.get("is_correct") is False)
    graded_count = sum(
        1 for question in questions if question.get("is_correct") is not None
    )
    results_available = graded_count > 0
    results_complete = bool(questions) and graded_count == len(questions)
    return {
        "task_id": task.id,
        "course_id": task.course_id,
        "status": task.status,
        "available": bool(questions),
        "current": current,
        "results_available": results_available,
        "results_complete": results_complete,
        "graded_count": graded_count,
        "wrong_count": wrong_count,
        "fetched_at": snapshot["fetched_at"] if snapshot and questions else None,
        "questions": questions,
    }
