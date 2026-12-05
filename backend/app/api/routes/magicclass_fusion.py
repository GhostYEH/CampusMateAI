"""CampusMate-owned status boundary for the managed magic class runtime."""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, Query

from ...models.multi_role import UserRow
from ...schemas.magicclass_fusion import (
    FusionRecentItem,
    FusionRecentOut,
    FusionState,
    FusionStatus,
)
from ...services.container import ServiceContainer, get_container
from ...services.course_access import can_view_course
from ...services.magicclass.classroom_service import MagicClassClassroomService
from ...services.magicclass.fusion_client import MagicClassFusionClient
from ..deps import current_user
from ..magicclass_gateway import build_fusion_client

router = APIRouter(prefix="/magicclass/fusion", tags=["融合课堂"])

# "最近内容"的上限。浏览器默认要 20 条；上限固定，避免被当成全量导出接口。
RECENT_DEFAULT_LIMIT = 20
RECENT_MAX_LIMIT = 50


def disabled_fusion_status() -> FusionStatus:
    return FusionStatus(
        enabled=False,
        available=False,
        state=FusionState.DISABLED,
        capabilities=[],
        reason="disabled",
    )


def _container() -> ServiceContainer:
    return get_container()


def _client(container: ServiceContainer = Depends(_container)) -> MagicClassFusionClient:
    """构造内部客户端。

    配置取自容器而不是应用级单例：路由的其它依赖都走容器，混用两套配置源会让
    测试里的覆盖静默失效（真实症状是"开关明明是开的却报未启用"）。
    """
    return build_fusion_client(container, client_type=MagicClassFusionClient)


def _service(container: ServiceContainer = Depends(_container)) -> MagicClassClassroomService:
    return container.magicclass_classroom_service


@router.get(
    "/status",
    response_model=FusionStatus,
    summary="读取融合课堂状态",
    responses={
        200: {
            "description": "受管课堂服务的公开状态（state 是唯一判据）",
            "content": {
                "application/json": {
                    "examples": {
                        "成功": {
                            "summary": "服务就绪",
                            "value": {
                                "enabled": True,
                                "available": True,
                                "state": "ready",
                                "capabilities": ["workspace", "generation", "tts"],
                                "reason": "ready",
                            },
                        }
                    }
                }
            },
        }
    },
)
async def fusion_status(
    user: UserRow = Depends(current_user),
    container: ServiceContainer = Depends(_container),
    client: MagicClassFusionClient = Depends(_client),
) -> FusionStatus:
    """读取受管 magicclass 服务的公开状态。

    state 是唯一判据（disabled/unavailable/degraded/ready）；未启用时返回
    enabled=false 的状态而不联系上游。需要已登录。
    生成可用且显式启用综合课堂时，capabilities 包含 adaptive-generation。
    """
    if not container.settings.magicclass_fusion_enabled:
        return disabled_fusion_status()
    status = await client.status(user_id=str(user.id))
    if (
        container.settings.magicclass_adaptive_generation_enabled
        and status.state == FusionState.READY
        and "generation" in status.capabilities
    ):
        return status.model_copy(update={"capabilities": [*status.capabilities, "adaptive-generation"]})
    return status


@router.get(
    "/recent",
    response_model=FusionRecentOut,
    summary="列出最近学习内容",
    responses={
        200: {
            "description": "当前用户所有可见课程的最近学习内容",
            "content": {
                "application/json": {
                    "examples": {
                        "成功": {
                            "summary": "列出最近学习内容",
                            "value": {
                                "items": [
                                    {
                                        "kind": "classroom",
                                        "id": "s1",
                                        "course_id": "course_db_2025",
                                        "course_name": "数据库系统原理",
                                        "title": "关系模型 · 学习课堂",
                                        "mode": "adaptive",
                                        "status": "succeeded",
                                        "scenes_count": 4,
                                        "href": "/courses/course_db_2025?tab=mentoring&session=s1",
                                        "classroom_url": None,
                                        "classroom_url_unavailable_reason": "未配置浏览器公开地址",
                                        "created_at": "2026-10-06T08:00:00+00:00",
                                        "updated_at": "2026-10-06T08:00:00+00:00",
                                    }
                                ],
                                "limit": 20,
                                "has_more": False,
                            },
                        }
                    }
                }
            },
        }
    },
)
def fusion_recent(
    limit: int = Query(RECENT_DEFAULT_LIMIT, ge=1, le=RECENT_MAX_LIMIT),
    user: UserRow = Depends(current_user),
    container: ServiceContainer = Depends(_container),
    service: MagicClassClassroomService = Depends(_service),
) -> FusionRecentOut:
    """当前用户**所有可见课程**的最近学习内容（一次请求替代按课程轮询）。

    课程可见性走与课程详情/互动课堂完全相同的策略（`can_view_course`），
    因此这里不会出现别的用户的记录，也不会出现该用户已失去访问权的课程。

    全部是同步 SQLite 读取；用 def 让 FastAPI 在线程池执行，避免阻塞事件循环。
    """
    course_names = _course_name_resolver(container, user)
    rows = service.list_recent(
        user_id=str(user.id),
        course_name_of=course_names,
        limit=limit,
    )
    return FusionRecentOut(
        items=[FusionRecentItem(**row) for row in rows],
        limit=limit,
        # 已经按 limit 截断，只有拿满才可能还有更多。
        has_more=len(rows) >= limit,
    )


def _course_name_resolver(container: ServiceContainer, user: UserRow):
    """返回 `course_id -> 课程名`（不可见时 None），并缓存本次请求内的判定。"""
    cache: dict[str, Optional[str]] = {}

    def resolve(course_id: str) -> Optional[str]:
        if course_id not in cache:
            course = container.course_repository.get_course(course_id)
            if course is None or not can_view_course(container, user, course):
                cache[course_id] = None
            else:
                cache[course_id] = course.name or "课程"
        return cache[course_id]

    return resolve


__all__ = [
    "RECENT_DEFAULT_LIMIT",
    "RECENT_MAX_LIMIT",
    "disabled_fusion_status",
    "fusion_recent",
    "fusion_status",
    "router",
]
