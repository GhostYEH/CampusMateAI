from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock

import httpx
import pytest

from app.database.sqlite_db import Database
from app.models.multi_role import UserRow
from app.repositories.chaoxing_repository import ChaoxingRepository
from app.services.chaoxing.assignment_content import (
    fetch_assignment_questions,
    parse_assignment_questions,
)
from app.services.chaoxing.assignment_sync import sync_assignment_contents
from app.services.chaoxing.ChaoxingClient import ChaoxingClient, ChaoxingFetchError
from app.services.chaoxing.daily_sync import ChaoxingDailySyncWorker

QUESTIONS = [
    {"number": 1, "stem": "当x=2时，x+1是多少？", "options": ["A. 2", "B. 3", "C. 4"]}
]
WORK_URL = "https://mooc1.chaoxing.com/mooc-ans/work/view?workId=1"
TASK_URL = "https://mooc1-api.chaoxing.com/task?taskrefId=1&courseId=3&classId=4"


@pytest.fixture
def repository():
    db = Database(None)
    with db.transaction() as conn:
        for user_id in ("u", "other"):
            conn.execute(
                "INSERT INTO users (id, username, password_hash, created_at, updated_at) VALUES (?, ?, 'hash', 'now', 'now')",
                (user_id, user_id),
            )
    yield ChaoxingRepository(db)
    db.dispose()


def test_parser_reads_graded_result_markers_without_student_answers():
    html = """<div class="TiMu"><div class="Zy_TItle"><div class="clearfix">1. 当x=2时，x+1是多少？</div></div>
    <ul class="Zy_ulTop"><li class="dui">A. 3</li><li>B. 2</li></ul></div>
    <div class="TiMu"><div class="Zy_TItle"><div class="clearfix">2. 2+2等于几？</div></div>
    <ul class="Zy_ulTop"><li class="cuo">A. 3</li><li class="dui">B. 4</li></ul></div>
    <div class="TiMu"><div class="Zy_TItle"><div class="clearfix">3. 尚未批阅的题</div></div>
    <ul class="Zy_ulTop"><li>A. 1</li><li>B. 2</li></ul></div>"""
    questions = parse_assignment_questions(html, include_results=True)
    assert [q["is_correct"] for q in questions] == [True, False, None]
    assert "我的答案" not in str(questions)
    assert all("is_correct" not in q for q in parse_assignment_questions(html))


@pytest.mark.asyncio
async def test_fetch_accepts_task_feed_url_without_redirecting():
    """The global work feed exposes /task?taskrefId=... links.

    The content crawler and the feed parser used to validate different URL
    shapes, so a real feed link was rejected before any question was read.
    """

    def respond(request):
        return httpx.Response(
            200,
            text="""<div class="questionLi"><div class="mark_name">1. 题干</div>
            <ul class="mark_letter"><li>A. 选项一</li><li>B. 选项二</li></ul></div>""",
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), TASK_URL
        )
    assert result == [{"number": 1, "stem": "1. 题干", "options": ["A. 选项一", "B. 选项二"]}]


@pytest.mark.asyncio
async def test_fetch_task_feed_url_can_redirect_to_work_detail():
    def respond(request):
        if request.url.path == "/task":
            return httpx.Response(
                302, headers={"location": "/mooc-ans/work/view?workId=1&courseId=3&classId=4"}
            )
        return httpx.Response(
            200,
            text="""<div class="TiMu"><div class="Zy_TItle"><div class="clearfix">1. 题干</div></div>
            <ul class="Zy_ulTop"><li>A. 选项一</li><li>B. 选项二</li></ul></div>""",
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), TASK_URL
        )
    assert result[0]["stem"] == "1. 题干"
    assert result[0]["options"] == ["A. 选项一", "B. 选项二"]


@pytest.mark.asyncio
async def test_feed_task_link_flows_into_assignment_content():
    """A parsed /task feed item must be fetchable by the content crawler."""
    feed_html = """
    <li onclick="goTask()" data="/task?taskrefId=1&courseId=3&clazzId=4">
        <div><p>作业一</p><span>未提交</span></div>
    </li>
    """
    question_html = """<div class="TiMu"><div class="Zy_TItle"><div class="clearfix">1. 题干</div></div>
    <ul class="Zy_ulTop"><li>A. 选项一</li><li>B. 选项二</li></ul></div>"""

    client = ChaoxingClient()
    seen = []

    async def fake_get(url, **kwargs):
        seen.append(str(url))
        if str(url).endswith("/work/stu-work"):
            return httpx.Response(
                200, text=feed_html, request=httpx.Request("GET", url)
            )
        return httpx.Response(
            200, text=question_html, request=httpx.Request("GET", url)
        )

    client.client.get = fake_get
    try:
        assignments = await client.get_all_assignments()
        assert assignments[0]["link"].startswith(
            "https://mooc1-api.chaoxing.com/task?"
        )
        questions = await fetch_assignment_questions(client, assignments[0]["link"])
        assert questions == [
            {"number": 1, "stem": "1. 题干", "options": ["A. 选项一", "B. 选项二"]}
        ]
        assert len(seen) == 2
    finally:
        await client.client.aclose()


@pytest.mark.asyncio
async def test_fetch_with_results_uses_graded_report_page():
    requests = []

    def respond(request):
        requests.append(request)
        if request.url.path.endswith("/view"):
            return httpx.Response(
                200,
                text='<input name="workId" value="1"><input name="workAnswerId" value="2"><input name="courseId" value="3"><input name="classId" value="4">',
            )
        return httpx.Response(
            200,
            text="""<div class="TiMu"><div class="Zy_TItle"><div class="clearfix">题干</div></div>
            <ul class="Zy_ulTop"><li class="cuo">A. 错选</li><li class="dui">B. 正确</li></ul></div>""",
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), WORK_URL, include_results=True
        )
    assert len(requests) == 2
    assert "selectWorkQuestionYiPiYue" in str(requests[1].url)
    assert result[0]["is_correct"] is False


@pytest.mark.asyncio
async def test_fetch_with_results_keeps_work_page_options_while_merging_report_flags():
    def respond(request):
        if request.url.path.endswith("/view"):
            return httpx.Response(
                200,
                text="""<input name="workId" value="1"><input name="workAnswerId" value="2"><input name="courseId" value="3"><input name="classId" value="4">
                <div class="questionLi"><div class="mark_name">1. 题干</div><ul class="mark_letter"><li>A. 选项一</li><li>B. 选项二</li></ul></div>""",
            )
        return httpx.Response(
            200,
            text="""<div class="TiMu"><div class="Zy_TItle"><div class="clearfix">1. 题干</div></div>
            <span class="cuo">我的答案：A</span><span class="dui">正确答案：B</span></div>""",
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), WORK_URL, include_results=True
        )
    assert result[0]["options"] == ["A. 选项一", "B. 选项二"]
    assert result[0]["is_correct"] is False


@pytest.mark.asyncio
async def test_fetch_with_results_falls_back_when_report_page_fails():
    requests = []

    def respond(request):
        requests.append(request)
        if request.url.path.endswith("/view"):
            return httpx.Response(
                200,
                text='<input name="workId" value="1"><input name="workAnswerId" value="2"><input name="courseId" value="3"><input name="classId" value="4"><div class="questionLi"><div class="mark_name">题干</div></div>',
            )
        return httpx.Response(500, text="report unavailable")

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), WORK_URL, include_results=True
        )
    assert len(requests) == 2
    assert result[0]["stem"] == "题干"
    assert "is_correct" not in result[0]


def test_parser_preserves_option_text_and_math_without_student_answers_or_scripts():
    html = """<div class="questionLi"><h3 class="mark_name">1. <span class="colorShallow">(单选题, 5分)</span>求 x² <img alt="+y²" /></h3>
    <ul class="mark_letter"><li>A. <span>2</span></li><li>B. 3<script>secret()</script></li></ul>
    <textarea>我的答案和个人信息</textarea><div class="check_answer">我的答案 B</div></div>
    <div class="TiMu"><div class="Zy_TItle">判断 f(x)=x</div></div>"""
    questions = parse_assignment_questions(html)
    assert len(questions) == 2
    assert questions[0]["stem"] == "1. 求 x² +y²"
    assert questions[0]["options"] == ["A. 2", "B. 3"]
    assert "我的答案" not in str(questions)
    assert parse_assignment_questions("<p>暂不允许查看作业</p>") == []
    assert len(parse_assignment_questions(f'<div class="marBom60">{html}</div>')) == 2


@pytest.mark.asyncio
async def test_fetch_follows_authorized_report_and_rejects_redirect_to_external_host():
    requests = []

    def respond(request):
        requests.append(request)
        if request.url.path.endswith("/view"):
            return httpx.Response(
                200,
                text='<input name="workId" value="1"><input name="workAnswerId" value="2"><input name="courseId" value="3"><input name="classId" value="4">',
            )
        return httpx.Response(
            200,
            text='<div class="questionLi"><div class="mark_name">题干</div><ul class="mark_letter"><li>A.选项</li></ul></div>',
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as http:
        result = await fetch_assignment_questions(
            SimpleNamespace(client=http), WORK_URL
        )
    assert result[0]["options"] == ["A.选项"]
    assert len(requests) == 2
    assert all(request.method == "GET" for request in requests)
    requests.clear()

    def redirect(request):
        requests.append(request)
        return httpx.Response(
            302, headers={"location": "https://example.invalid/work/private"}
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(redirect)) as http:
        with pytest.raises(ChaoxingFetchError, match="assignment_url_not_allowed"):
            await fetch_assignment_questions(SimpleNamespace(client=http), WORK_URL)
    assert len(requests) == 1


@pytest.mark.asyncio
async def test_content_failure_preserves_snapshot_and_recovers_on_submission(
    repository, monkeypatch
):
    now = datetime.now(timezone.utc).isoformat()
    repository.save_assignment_content(
        user_id="u",
        external_id="work",
        questions=QUESTIONS,
        remote_status="pending",
        fetched_at=now,
    )
    state = SimpleNamespace(
        user=UserRow("u", "u", "hash"), client=object(), now_iso=now, warnings=[]
    )
    state.client = SimpleNamespace(client=object())
    batches = [({}, [{"external_id": "work", "link": WORK_URL, "status": "completed"}])]
    fetch = AsyncMock(side_effect=ChaoxingFetchError("network_error"))
    monkeypatch.setattr(
        "app.services.chaoxing.assignment_sync.fetch_assignment_questions", fetch
    )
    assert await sync_assignment_contents(repository, state, batches) == "network_error"
    assert (
        repository.get_assignment_content(user_id="u", external_id="work")["questions"]
        == QUESTIONS
    )
    assert (
        repository.get_assignment_content(user_id="other", external_id="work") is None
    )
    fetch.side_effect = None
    fetch.return_value = QUESTIONS
    assert await sync_assignment_contents(repository, state, batches) is None
    assert (
        repository.get_assignment_content(user_id="u", external_id="work")[
            "remote_status"
        ]
        == "completed"
    )
    await sync_assignment_contents(repository, state, batches)
    assert fetch.await_count == 2
    assert fetch.await_args.kwargs["include_results"] is True
    state.now_iso = (datetime.fromisoformat(now) + timedelta(days=1)).isoformat()
    await sync_assignment_contents(repository, state, batches)
    assert fetch.await_count == 3


@pytest.mark.asyncio
async def test_report_page_failure_preserves_previous_question_results(repository, monkeypatch):
    now = datetime.now(timezone.utc)
    repository.save_assignment_content(
        user_id="u",
        external_id="work",
        questions=[{**QUESTIONS[0], "is_correct": False}],
        remote_status="completed",
        fetched_at=(now - timedelta(days=2)).isoformat(),
    )
    state = SimpleNamespace(
        user=UserRow("u", "u", "hash"),
        client=SimpleNamespace(client=object()),
        now_iso=now.isoformat(),
        warnings=[],
    )
    batches = [({}, [{"external_id": "work", "link": WORK_URL, "status": "completed"}])]
    fetch = AsyncMock(return_value=QUESTIONS)
    monkeypatch.setattr(
        "app.services.chaoxing.assignment_sync.fetch_assignment_questions", fetch
    )
    await sync_assignment_contents(repository, state, batches)
    snapshot = repository.get_assignment_content(user_id="u", external_id="work")
    assert snapshot["questions"][0]["is_correct"] is False
    assert fetch.await_args.kwargs["include_results"] is True


@pytest.mark.asyncio
async def test_bounded_content_batches_rotate_failures_instead_of_starving_later_works(
    repository, monkeypatch
):
    fetch = AsyncMock(side_effect=ChaoxingFetchError("network_error"))
    monkeypatch.setattr(
        "app.services.chaoxing.assignment_sync.fetch_assignment_questions", fetch
    )
    state = SimpleNamespace(
        user=UserRow("u", "u", "hash"),
        client=SimpleNamespace(client=object()),
        now_iso=datetime.now(timezone.utc).isoformat(),
        warnings=[],
    )
    batches = [
        (
            {},
            [
                {"external_id": str(i), "link": f"{WORK_URL}&item={i}"}
                for i in range(14)
            ],
        )
    ]
    await sync_assignment_contents(repository, state, batches)
    assert fetch.await_count == 12
    await sync_assignment_contents(repository, state, batches)
    assert fetch.call_args_list[12].args[1].endswith("item=12")
    assert fetch.call_args_list[13].args[1].endswith("item=13")


@pytest.mark.asyncio
async def test_daily_schedule_survives_worker_recreation_and_retries_partial_results(
    repository, monkeypatch
):
    repository.save_credentials("u", {"cookie": "test"})
    close = AsyncMock()
    monkeypatch.setattr(
        "app.services.chaoxing.daily_sync.ChaoxingClient",
        lambda **kw: SimpleNamespace(client=SimpleNamespace(aclose=close)),
    )
    sync = AsyncMock(return_value={"complete": True})
    container = SimpleNamespace(
        chaoxing_repository=repository,
        user_repository=SimpleNamespace(
            get_user_by_id=lambda uid: UserRow(uid, uid, "hash")
        ),
        chaoxing_sync_service=SimpleNamespace(sync=sync),
    )
    await ChaoxingDailySyncWorker(container).tick()
    await ChaoxingDailySyncWorker(container).tick()
    assert sync.await_count == close.await_count == 1
    now = datetime.now(timezone.utc)
    assert repository.due_auto_sync_users(now=now + timedelta(hours=23)) == []
    assert repository.due_auto_sync_users(now=now + timedelta(hours=25)) == ["u"]
    repository.reset_auto_sync("u")
    sync.return_value = {
        "complete": False,
        "warnings": ["assignment_content:network_error"],
    }
    await ChaoxingDailySyncWorker(container).tick()
    assert repository.due_auto_sync_users(now=now + timedelta(minutes=20)) == []
    assert repository.due_auto_sync_users(now=now + timedelta(minutes=35)) == ["u"]
    repository.delete_credentials("u")
    assert repository.due_auto_sync_users(now=now + timedelta(days=2)) == []


def test_daily_claim_is_exclusive_and_expired_lease_is_recoverable(repository):
    repository.save_credentials("u", {"cookie": "test"})
    now = datetime.now(timezone.utc)
    assert repository.claim_auto_sync(user_id="u", now=now)
    assert not repository.claim_auto_sync(user_id="u", now=now)
    assert repository.due_auto_sync_users(now=now + timedelta(minutes=14)) == []
    assert repository.claim_auto_sync(user_id="u", now=now + timedelta(minutes=16))


def test_finishing_old_sync_cannot_reconnect_or_overwrite_an_account(repository):
    repository.save_credentials("u", {"cookie": "old"})
    repository.delete_credentials("u")
    repository.touch_credentials("u", {"cookie": "old"})
    assert repository.get_credentials("u") is None
    repository.save_credentials("u", {"cookie": "new"})
    repository.touch_credentials("u", {"cookie": "old"})
    assert repository.get_credentials("u") == {"cookie": "new"}


def test_content_reports_graded_wrong_count_without_exposing_raw_answers(tmp_path, monkeypatch):
    from fastapi.testclient import TestClient
    from app.core.config import Settings
    from app.main import create_app
    from app.services.container import reset_container_for_tests

    database = Database(tmp_path / "assignments.db")
    monkeypatch.setattr("app.database.sqlite_db.reset_db_for_tests", lambda: database)
    container = reset_container_for_tests(Settings(
        app_env="test", auto_seed_demo_users=False, llm_provider="none",
        agent_allow_mock_providers=True,
    ))
    http = TestClient(create_app())
    def register(name):
        login = {"username": name, "password": "TestAssignment123"}
        assert http.post("/api/v1/auth/register", json={**login, "role": "student"}).is_success
        token = http.post("/api/v1/auth/login", json=login).json()["access_token"]
        return {"Authorization": f"Bearer {token}"}

    headers = register("snapshot_owner")
    other = register("snapshot_other")
    user = container.user_repository.get_user_by_username("snapshot_owner")
    task = container.personal_task_repository.create_task(
        user_id=user.id,
        title="函数练习",
        source="chaoxing",
        external_id="work",
        deadline=(datetime.now(timezone.utc) - timedelta(days=1)).isoformat(),
    )
    url = f"/api/v1/chaoxing/assignments/{task.id}/content"
    assert http.get(url, headers=other).status_code == 404
    assert http.get(url, headers=headers).json()["available"] is False
    container.personal_task_repository.complete(task.id, user_id=user.id)
    container.chaoxing_repository.save_assignment_content(
        user_id=user.id,
        external_id=task.external_id,
        questions=[
            {**QUESTIONS[0], "is_correct": False},
            {
                "number": 2,
                "stem": "第二题",
                "options": ["A. 1", "B. 2"],
                "is_correct": True,
            },
            {
                "number": 3,
                "stem": "尚未批阅",
                "options": ["A. 1", "B. 2"],
                "is_correct": None,
            },
        ],
        remote_status="completed",
        fetched_at=datetime.now(timezone.utc).isoformat(),
    )
    result = http.get(
        f"/api/v1/chaoxing/assignments/{task.id}/content", headers=headers
    ).json()
    assert result["wrong_count"] == 1
    assert result["graded_count"] == 2
    assert result["results_available"] is True
    assert result["results_complete"] is False
    assert result["questions"][0]["is_correct"] is False
