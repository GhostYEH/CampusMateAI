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


def populated_workspace(route):
    """Long labels, a collection of courses, and real rows instead of loading placeholders."""
    path = urlsplit(route.request.url).path.split("/api/")[-1].removeprefix("v1/")
    courses = [
        {"id": i, "name": name, "code": f"CS-{100 + i}", "teacher_name": "任老师", "semester": "秋季学期"}
        for i, name in enumerate(["计算机网络原理与校园物联网综合课程设计", "数据结构", "高等数学",
                                  "数字信号处理", "工程实践与学术写作"], 1)
    ]
    exams = [
        {"id": 1, "course_name": courses[0]["name"], "exam_date": "2099-06-04", "start_time": "09:00",
         "end_time": "11:00", "location": "东区工程实验大楼多媒体报告厅", "seat_number": "A-103"},
        {"id": 2, "course_name": "高等数学", "exam_date": "2099-06-12", "start_time": "14:00"},
        {"id": 3, "course_name": "数据结构", "exam_date": "2020-09-02"},
    ]
    tasks = [
        {"id": 1, "title": "整理校园网实验的测量记录与数据报告", "status": "pending", "deadline": "2020-09-02T12:00:00",
         "description": "检查每组数据的单位，记录仪器精度。\n整理报告后与小组讨论。"},
        {"id": 2, "title": "借阅参考书", "status": "completed", "completed_at": "2020-09-01T11:00:00"},
    ]
    assignment = {"id": 8, "course_id": 1, "title": "课程设计实验报告", "course_name": courses[0]["name"],
                  "description": "提交实验报告及测量记录。", "deadline": "2099-06-02T18:00:00",
                  "attachments": [{"id": 1, "size_bytes": 42000, "original_filename": "CourseDesign-MeasurementReport-Template.docx"}]}
    post = {"id": 1, "title": "教学楼附近哪里可以借到实验用的测量仪器？", "category": "校园生活",
            "content": "下周准备做小组实验，想了解实验室的开放时间。", "author_name": "小禾", "created_at": "2020-09-02T18:00:00"}
    notice = {"id": 1, "title": "关于工程实验大楼在考试周调整开放时间的通知",
              "source": "教务办公室", "published_at": "2020-09-02T18:00:00", "content": "本周实验室开放时间延长至晚上九点。", "has_read": True}
    responses = {
        "courses": courses, "courses/1": courses[0], "dashboard/student": {"courses": courses},
        "tasks": {"items": tasks}, "tasks/1": tasks[0], "student/exams": exams,
        "assignments/8": assignment, "student/assignments": {"items": [assignment]},
        "community/posts": {"items": [post]}, "community/posts/1": post,
        "notices": {"items": [notice]}, "announcements/1": notice,
        "universities": {"items": [{"id": 1, "name": "河湾理工大学", "city": "河湾", "forum_enabled": True}]},
        "study/sessions": {"items": [{"id": 1, "status": "completed", "goal": "整理实验笔记",
                                      "started_at": "2020-09-01T11:00:00", "duration_seconds": 1800}]},
    }
    if path in responses and route.request.method == "GET":
        return route.fulfill(json=responses[path])
    return fixture(route)
