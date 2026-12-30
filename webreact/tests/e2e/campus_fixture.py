"""Local, deterministic student data for scene navigation and performance tests."""
from urllib.parse import urlsplit

ROOMS = {
    "courses": "lecture", "tasks": "board", "community": "commons",
    "exams": "clock", "notifications": "post", "learning-state": "lab",
    "counselor": "atelier", "agent/final-review": "studio", "study": "greenhouse",
    "docs": "archive", "profile": "quarters", "profile/academic": "registrar",
}


def fixture(route):
    """Keep all student actions local, including starting a study session."""
    path = urlsplit(route.request.url).path.split("/api/")[-1].removeprefix("v1/")
    if path == "study/sessions/active":
        return route.fulfill(content_type="application/json", body="null")
    if path == "study/sessions" and route.request.method == "POST":
        return route.fulfill(json={"id": 42, "status": "active", "goal": "整理笔记",
                                   "planned_minutes": 45, "elapsed_seconds": 0})
    courses = [{"id": 1, "name": "高等数学", "teacher_name": "任老师", "semester": "秋季学期"}]
    responses = {
        "agent-jobs": [], "dashboard/student": {"courses": courses}, "courses": courses,
        "courses/1": courses[0], "student/courses": courses, "study/sessions": [],
        "study/goals/daily": {"target_minutes": 90}, "community/posts/categories": ["校园生活"],
        "exams": [{"id": 1, "title": "高等数学", "exam_date": "2030-06-01"}],
        "student/exams": [{"id": 1, "title": "高等数学", "exam_date": "2030-06-01"}],
    }
    route.fulfill(json=responses.get(path, {"items": []}))
