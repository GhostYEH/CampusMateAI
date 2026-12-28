"""Exercise actual signed accounts and concurrent sockets on one app loop."""

import asyncio

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.api.router import api_router
from app.core.config import Settings
from app.core.security import create_access_token, create_refresh_token
from app.services.container import reset_container_for_tests
from app.services.hewan_live import HewanLive, MAX_MEMBERS

PATH = "/api/v1/hewan/live"
LESSON = {
    "rev": 1,
    "title": "算法",
    "task": "保留哪个区间？",
    "actions": 3,
    "passed": False,
    "mode": "二分查找",
    "context": "从有序数组中查找",
    "progress": "第 3 步",
    "detail": "",
    "feedback": "",
    "choices": ["左半边", "右半边"],
}


@pytest.fixture
def classroom():
    container = reset_container_for_tests(
        Settings(
            app_env="test",
            auto_seed_demo_users=False,
            llm_provider="none",
            agent_allow_mock_providers=True,
        )
    )
    users = []
    for name in ("host", "guest", "other"):
        user = container.user_repository.create_user(
            username=name,
            password_hash="unused",
            display_name=name.title(),
        )
        token, _ = create_access_token(
            user.id, "student", container.settings.jwt_secret
        )
        users.append((user.id, token))
    app = FastAPI()
    app.include_router(api_router)
    with TestClient(app) as client:
        yield client, users, container


def test_retired_classroom_routes_are_not_mounted(classroom):
    client, _, _ = classroom
    paths = {route.path for route in client.app.routes}
    assert PATH in paths
    assert not any(
        segment in path.split("/")
        for path in paths
        for segment in ("collaboration", "magicclass", "interactive-classroom", "self-classroom")
    )
    assert client.get("/api/v1/collaboration/rooms").status_code == 404


def auth(ws, account):
    uid, token = account
    ws.send_json({"type": "auth", "access_token": token})
    state = ws.receive_json()
    assert state["me"]["uid"] == uid
    return state


def send(ws, kind, **kwargs):
    ws.send_json({"type": kind, **kwargs})
    return ws.receive_json()


def notice(state):
    return state["notices"][-1]["code"]


def test_auth_rejects_forged_identity_wrong_token_and_inactive_account(classroom):
    client, ((uid, token), *_), container = classroom
    refresh, _ = create_refresh_token(uid, "student", container.settings.jwt_secret)
    for data in [
        {"type": "auth", "access_token": token, "uid": uid},
        {"type": "auth", "access_token": refresh},
        {"type": "auth", "access_token": "无效"},
        {"type": "apply", "uid": uid},
    ]:
        with client.websocket_connect(PATH) as ws:
            ws.send_json(data)
            with pytest.raises(WebSocketDisconnect) as error:
                ws.receive_json()
            assert error.value.code == 4401
    with container.db.transaction() as conn:
        conn.execute("UPDATE users SET is_active=0 WHERE id=?", (uid,))
    with client.websocket_connect(PATH) as ws:
        with pytest.raises(WebSocketDisconnect) as error:
            auth(ws, (uid, token))
        assert error.value.code == 4401


def test_join_consent_privacy_and_stale_decisions(classroom):
    client, (alice, bob, offline), _ = classroom
    with client.websocket_connect(PATH) as a, client.websocket_connect(PATH) as b:
        a_room = auth(a, alice)["room"]["id"]
        auth(b, bob)
        assert notice(send(b, "apply", uid=bob[0])) == "self"
        assert notice(send(b, "apply", uid=offline[0])) == "unavailable"
        assert notice(send(b, "apply", uid="not-an-account")) == "unavailable"
        assert notice(send(b, "message", room_id=a_room, text="outside")) == "stale"
        pending = send(b, "apply", uid=f"  {alice[0]}  ")
        assert pending["room"]["members"] == [
            {"uid": bob[0], "name": "Guest", "online": True, "raised": False}
        ]
        req = a.receive_json()["requests"][0]
        assert req["uid"] == bob[0] and req["name"] == "Guest"
        assert pending["outgoing"]["id"] == req["id"]
        assert send(b, "apply", uid=alice[0])["outgoing"] == pending["outgoing"]
        assert notice(send(b, "decide", request_id=req["id"], accept=True)) == "stale"
        assert notice(send(b, "withdraw", request_id=req["id"])) == "withdrawn"
        assert not a.receive_json()["requests"]
        assert notice(send(a, "decide", request_id=req["id"], accept=True)) == "stale"
        req = send(b, "apply", uid=alice[0])["outgoing"]
        a.receive_json()
        assert not send(a, "decide", request_id=req["id"], accept=False)["requests"]
        assert notice(b.receive_json()) == "declined"
        send(b, "apply", uid=alice[0])
        a.receive_json()
        assert not send(a, "availability", room_id=a_room, enabled=False)["requests"]
        assert notice(b.receive_json()) == "unavailable"
        assert notice(send(b, "apply", uid=alice[0])) == "unavailable"


def test_members_share_only_the_visible_lesson_and_their_own_messages(classroom):
    client, (alice, bob, cara), _ = classroom
    with (
        client.websocket_connect(PATH) as a,
        client.websocket_connect(PATH) as b,
        client.websocket_connect(PATH) as c,
    ):
        room = auth(a, alice)["room"]["id"]
        auth(b, bob)
        auth(c, cara)
        req = send(b, "apply", uid=alice[0])["outgoing"]
        a.receive_json()
        state = send(a, "decide", request_id=req["id"], accept=True)
        assert state["room"] == b.receive_json()["room"]
        assert notice(send(b, "lesson", room_id=room, lesson=LESSON)) == "forbidden"
        assert (
            notice(send(a, "lesson", room_id=room, lesson={**LESSON, "answer": "x"}))
            == "invalid"
        )
        assert (
            send(a, "lesson", room_id=room, lesson=LESSON)["room"]["lesson"] == LESSON
        )
        assert b.receive_json()["room"]["lesson"] == LESSON
        assert (
            notice(send(b, "message", room_id=room, uid=alice[0], text="伪造"))
            == "invalid"
        )
        assert notice(send(b, "message", room_id=room, text="   ")) == "invalid"
        assert notice(send(b, "message", room_id=room, text="x" * 501)) == "invalid"
        msg = send(b, "message", room_id=room, text=" 我想试试 ")["room"]["messages"][0]
        assert (msg["uid"], msg["name"], msg["text"]) == (bob[0], "Guest", "我想试试")
        assert a.receive_json()["room"]["messages"] == [msg]
        send(b, "hand", room_id=room, raised=True)
        assert a.receive_json()["room"]["members"][1]["raised"]
        # Applying through an existing member must still go to the host.
        pending = send(c, "apply", uid=bob[0])
        assert pending["room"]["lesson"] is None and pending["room"]["messages"] == []
        via = a.receive_json()["requests"][0]
        assert via["via"] == bob[0]
        assert notice(send(b, "decide", request_id=via["id"], accept=True)) == "stale"
        send(a, "decide", request_id=via["id"], accept=True)
        assert len(b.receive_json()["room"]["members"]) == 3
        assert c.receive_json()["room"]["lesson"] == LESSON
        assert notice(send(b, "remove", room_id=room, uid=cara[0])) == "forbidden"
        send(a, "remove", room_id=room, uid=cara[0])
        b.receive_json()
        assert notice(c.receive_json()) == "removed"
        assert notice(send(c, "message", room_id=room, text="outside")) == "stale"
        assert send(a, "leave", room_id=room)["room"]["id"] != room
        returned = b.receive_json()
        assert notice(returned) == "ended"
        assert returned["room"]["messages"] == [] and returned["room"]["lesson"] is None
        assert not returned["room"]["members"][0]["raised"]


def test_exiting_page_removes_presence_and_last_member_resets_transcript(classroom):
    client, (alice, bob, _), _container = classroom
    with client.websocket_connect(PATH) as a, client.websocket_connect(PATH) as b:
        room = auth(a, alice)["room"]["id"]
        auth(b, bob)
        request = send(b, "apply", uid=alice[0])["outgoing"]
        a.receive_json()
        send(a, "decide", request_id=request["id"], accept=True)
        b.receive_json()
        send(a, "message", room_id=room, text="仅限本场")
        b.receive_json()
        b.send_json({"type": "exit"})
        with pytest.raises(WebSocketDisconnect) as closed:
            b.receive_json()
        assert closed.value.code == 1000
        fresh = a.receive_json()["room"]
        assert fresh["id"] != room and fresh["messages"] == []
        assert notice(send(a, "apply", uid=bob[0])) == "unavailable"


def test_choices_are_suggestions_bound_to_one_visible_step(classroom):
    client, (alice, bob, _), _container = classroom
    with client.websocket_connect(PATH) as a, client.websocket_connect(PATH) as b:
        room = auth(a, alice)["room"]["id"]
        auth(b, bob)
        req = send(b, "apply", uid=alice[0])["outgoing"]
        a.receive_json()
        send(a, "decide", request_id=req["id"], accept=True)
        b.receive_json()
        question = send(a, "lesson", room_id=room, lesson=LESSON)["room"]["question_id"]
        assert b.receive_json()["room"]["question_id"] == question
        args = {"room_id": room, "question_id": question}
        assert notice(send(b, "vote", **args, index=2)) == "invalid"
        assert send(b, "vote", **args, index=0)["room"]["votes"] == {bob[0]: 0}
        assert a.receive_json()["room"]["votes"] == {bob[0]: 0}
        send(b, "vote", **args, index=1)
        assert a.receive_json()["room"]["votes"] == {bob[0]: 1}
        send(b, "vote", **args, index=None)
        assert a.receive_json()["room"]["votes"] == {}
        send(b, "vote", **args, index=0)
        a.receive_json()
        send(a, "lesson", room_id=room, lesson={**LESSON, "actions": 4})
        updated = b.receive_json()["room"]
        assert updated["votes"] == {} and updated["question_id"] != question
        assert notice(send(b, "vote", **args, index=1)) == "stale"


async def test_expiry_cross_requests_capacity_and_resume(monkeypatch):
    monkeypatch.setattr("app.services.hewan_live.REQUEST_SECONDS", 0.01)
    monkeypatch.setattr("app.services.hewan_live.RESUME_SECONDS", 0.01)
    hub = HewanLive()
    host, guest, extra = [hub.connect(uid, uid) for uid in ("A", "B", "C")]

    def apply(who, target=host):
        hub.handle(who, {"type": "apply", "uid": target.uid})

    def accept(who):
        hub.handle(
            host, {"type": "decide", "request_id": who.outgoing.id, "accept": True}
        )

    apply(guest)
    await asyncio.sleep(0.03)
    assert not host.inbox and notice(hub.snapshot(guest)) == "expired"
    apply(host, guest)
    apply(guest)
    accept(guest)
    assert not host.outgoing and not guest.inbox
    old = host.connected
    hub.connect("A", "A")
    hub.disconnect(host, old, resume=False)
    assert guest.room is host.room
    hub.disconnect(host, host.connected, resume=True)
    apply(extra)
    assert notice(hub.snapshot(extra)) == "unavailable"
    hub.connect("A", "A")
    assert guest.room is host.room
    for n in range(MAX_MEMBERS - 2):
        peer = hub.connect(str(n), str(n))
        apply(peer)
        accept(peer)
    apply(extra)
    assert notice(hub.snapshot(extra)) == "full"
    hub.disconnect(host, host.connected, resume=True)
    await asyncio.sleep(0.03)
    assert "A" not in hub.seats
    assert guest.room.members == ["B"]


def test_frame_limits_and_tab_takeover(classroom):
    client, (account, *_), _container = classroom
    # React StrictMode can unmount the first connection before authenticating.
    with client.websocket_connect(PATH):
        pass
    for authenticated in (False, True):
        for data, code in ((b"binary", 1003), ("汉" * 6000, 1009)):
            with client.websocket_connect(PATH) as ws:
                if authenticated:
                    auth(ws, account)
                if isinstance(data, bytes):
                    ws.send_bytes(data)
                else:
                    ws.send_text(data)
                with pytest.raises(WebSocketDisconnect) as error:
                    ws.receive_json()
                assert error.value.code == code
    with client.websocket_connect(PATH) as first:
        initial = auth(first, account)
        with client.websocket_connect(PATH) as second:
            assert auth(second, account)["room"] == initial["room"]
            with pytest.raises(WebSocketDisconnect) as closed:
                first.receive_json()
            assert closed.value.code == 4009
            assert send(second, "ping")["room"] == initial["room"]


async def test_rate_limits_survive_page_exit_and_messages_are_bounded(monkeypatch):
    from app.services import hewan_live

    now = 1000
    monkeypatch.setattr(
        hewan_live,
        "time",
        type(
            "Clock",
            (),
            {
                "time": lambda: now,
                "monotonic": lambda: now,
            },
        ),
    )
    hub = HewanLive()
    host = hub.connect("host", "Host")
    guest = hub.connect("guest", "Guest")
    for _ in range(6):
        hub.handle(guest, {"type": "apply", "uid": "absent"})
        assert notice(hub.snapshot(guest)) == "unavailable"
    hub.disconnect(guest, guest.connected, resume=False)
    guest = hub.connect("guest", "Guest")
    hub.handle(guest, {"type": "apply", "uid": host.uid})
    assert notice(hub.snapshot(guest)) == "limited"
    assert not host.inbox
    now += 30
    hub.handle(guest, {"type": "apply", "uid": host.uid})
    hub.handle(
        host, {"type": "decide", "request_id": guest.outgoing.id, "accept": True}
    )
    for i in range(56):
        if i and i % 8 == 0:
            hub.handle(
                guest, {"type": "message", "room_id": host.room.id, "text": "skip"}
            )
            assert notice(hub.snapshot(guest)) == "limited"
            now += 10
        hub.handle(guest, {"type": "message", "room_id": host.room.id, "text": str(i)})
    assert [item["text"] for item in host.room.messages] == [
        str(i) for i in range(6, 56)
    ]


async def test_pending_approval_is_invalidated_when_the_target_leaves():
    hub = HewanLive()
    host, guest, other = [hub.connect(key, key) for key in ("a", "b", "c")]
    hub.handle(guest, {"type": "apply", "uid": host.uid})
    hub.handle(
        host, {"type": "decide", "request_id": guest.outgoing.id, "accept": True}
    )
    hub.handle(other, {"type": "apply", "uid": guest.uid})
    pending = other.outgoing.id
    hub.handle(guest, {"type": "leave", "room_id": host.room.id})
    assert not host.inbox and not other.outgoing
    assert notice(hub.snapshot(other)) == "unavailable"
    hub.handle(host, {"type": "decide", "request_id": pending, "accept": True})
    assert notice(hub.snapshot(host)) == "stale"
    assert other.room.members == ["c"]
