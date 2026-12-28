from __future__ import annotations

import threading
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.database.sqlite_db import Database
from app.main import create_app
from app.repositories.learning_room_repository import LearningRoomRepository
from app.services.container import reset_container_for_tests

BASE = "/api/v1/collaboration"


def test_requests_use_shared_repository(setup):
    from app.api.routes.learning_rooms import _repository
    container, client, accounts = setup
    shared = container.learning_room_repository
    assert _repository() is shared
    for _ in range(2):
        assert client.get(f"{BASE}/rooms", headers=accounts[0][1]).status_code == 200
        assert _repository() is shared


@pytest.mark.parametrize("legacy_role", ["admin", "teacher"])
def test_historical_accounts_can_be_looked_up_invited_and_join(setup, legacy_role):
    container, client, accounts = setup
    host_uid, host_headers = accounts[0]
    guest_uid, guest_headers = accounts[1]
    with container.db.transaction() as conn:
        conn.execute("UPDATE users SET role=? WHERE id=?", (legacy_role, guest_uid))
    assert client.get(f"{BASE}/students/{guest_uid}", headers=host_headers).status_code == 200
    room_id = create(client, host_headers)
    invited = client.post(f"{BASE}/rooms/{room_id}/invitations", headers=host_headers, json={"uid": guest_uid})
    assert invited.status_code == 200, invited.text
    accepted = client.post(f"{BASE}/invitations/{room_id}/accept", headers=guest_headers)
    assert accepted.status_code == 200, accepted.text
    assert client.get(f"{BASE}/rooms/{room_id}", headers=guest_headers).status_code == 200


@pytest.fixture
def setup(tmp_path, monkeypatch):
    settings = Settings(app_env="test", database_url=f"sqlite:///{(tmp_path / 'rooms.db').as_posix()}", auto_seed_demo_users=False, llm_provider="none", agent_allow_mock_providers=True)
    test_db = Database(tmp_path / "rooms.db")
    monkeypatch.setattr("app.database.sqlite_db.reset_db_for_tests", lambda: test_db)
    container = reset_container_for_tests(settings)
    client = TestClient(create_app())
    accounts = []
    for name in ("room_host", "room_guest", "room_outsider"):
        response = client.post("/api/v1/auth/register", json={"username": name, "password": "TestRoom123", "role": "student"})
        assert response.status_code in (200, 201), response.text
        assert response.json()["uid"] == response.json()["id"]
        data = client.post("/api/v1/auth/login", json={"username": name, "password": "TestRoom123"}).json()
        accounts.append((data["user"]["uid"], {"Authorization": f"Bearer {data['access_token']}"}))
    return container, client, accounts


def create(client, headers):
    response = client.post(f"{BASE}/rooms/native", headers=headers, json={"title": "共同学习"})
    assert response.status_code == 201, response.text
    return response.json()["id"]


def joined(setup):
    container, client, ((host, h), (guest, g), (outsider, o)) = setup
    room = create(client, h)
    assert client.post(f"{BASE}/rooms/{room}/invitations", headers=h, json={"uid": guest}).status_code == 200
    assert client.post(f"{BASE}/invitations/{room}/accept", headers=g).status_code == 200
    return container, client, room, (host, h), (guest, g), (outsider, o)


def test_existing_account_uid_is_stable_and_matches_auth(setup):
    _, client, ((uid, headers), *_) = setup
    assert client.get(f"{BASE}/identity", headers=headers).json()["uid"] == uid
    me = client.get("/api/v1/auth/me", headers=headers).json()["user"]
    assert me["id"] == me["uid"] == uid
    login = client.post("/api/v1/auth/login", json={"username": "room_host", "password": "TestRoom123"})
    assert login.json()["user"]["uid"] == uid


def test_invitation_requires_consent_and_never_exposes_room_before_accept(setup):
    _, client, ((_, h), (guest, g), (_, o)) = setup
    room = create(client, h)
    for headers in ({}, o, g):
        assert client.get(f"{BASE}/rooms/{room}", headers=headers).status_code in (401, 404)
    client.post(f"{BASE}/rooms/{room}/invitations", headers=h, json={"uid": f"  {guest}  "})
    invitations = client.get(f"{BASE}/invitations", headers=g).json()["items"]
    assert invitations[0]["room_id"] == room
    assert client.get(f"{BASE}/rooms/{room}", headers=g).status_code == 404
    assert client.post(f"{BASE}/invitations/{room}/accept", headers=o).status_code == 404
    assert client.post(f"{BASE}/invitations/{room}/accept", headers=g).status_code == 200


def test_invalid_duplicate_declined_and_disabled_invites(setup):
    container, client, ((host, h), (guest, g), (_, o)) = setup
    room = create(client, h)
    invite_url = f"{BASE}/rooms/{room}/invitations"
    assert client.post(invite_url, headers=h, json={"uid": host}).status_code == 422
    assert client.post(invite_url, headers=h, json={"uid": "usr_missing"}).status_code == 404
    assert client.post(invite_url, headers=o, json={"uid": guest}).status_code == 404
    for _ in range(2):
        assert client.post(invite_url, headers=h, json={"uid": guest}).status_code == 200
    assert len(client.get(f"{BASE}/invitations", headers=g).json()["items"]) == 1
    assert client.post(f"{BASE}/invitations/{room}/decline", headers=g).status_code == 204
    assert client.post(f"{BASE}/invitations/{room}/accept", headers=g).status_code == 404
    container.user_repository.update_user(guest, fields={"is_active": False})
    assert client.post(invite_url, headers=h, json={"uid": guest}).status_code == 404


def test_messages_are_isolated_ordered_and_idempotent(setup):
    _, client, room, (_, h), (guest, g), (_, o) = joined(setup)
    url = f"{BASE}/rooms/{room}/messages"
    body = {"content": "  这道题怎么理解？  ", "client_id": "msg-1"}
    first = client.post(url, headers=g, json=body)
    repeat = client.post(url, headers=g, json=body)
    assert first.status_code == repeat.status_code == 201
    assert first.json()["id"] == repeat.json()["id"]
    client.post(url, headers=h, json={"content": "一起看第二页", "client_id": "msg-2"})
    messages = client.get(url, headers=h).json()["items"]
    assert len(messages) == 2 and messages[0]["uid"] == guest
    assert messages[0]["content"] == "这道题怎么理解？"
    assert len(client.get(url, headers=g, params={"after": messages[0]["id"]}).json()["items"]) == 1
    assert client.get(url, headers=o).status_code == 404
    assert client.post(url, headers=o, json=body).status_code == 404
    assert client.post(url, headers=g, json={**body, "content": "   "}).status_code == 422
    assert client.post(url, headers=g, json={**body, "content": "a" * 2001}).status_code == 422
    another = create(client, h)
    assert client.get(f"{BASE}/rooms/{another}/messages", headers=h).json()["items"] == []


def test_message_catchup_across_multiple_pages_and_retry(setup):
    container, client, room, (host, h), (guest, g), (_, o) = joined(setup)
    repo = container.learning_room_repository
    other_room = create(client, h)
    for index in range(205):
        repo.send(room, host if index % 2 == 0 else guest, f"消息 {index}", f"attempt-{index}")
        if index == 99:
            repo.send(other_room, host, "另一个课堂", "other")

    url = f"{BASE}/rooms/{room}/messages"
    received = []
    after = 0
    page_sizes = []
    while True:
        response = client.get(url, headers=g, params={"after": after})
        assert response.status_code == 200
        page = response.json()["items"]
        page_sizes.append(len(page))
        received.extend(page)
        if len(page) < 100:
            break
        after = page[-1]["id"]

    assert page_sizes == [100, 100, 5]
    assert [message["content"] for message in received] == [f"消息 {i}" for i in range(205)]
    assert len({message["id"] for message in received}) == 205
    retry = client.post(url, headers=h, json={"content": "消息 0", "client_id": "attempt-0"})
    assert retry.status_code == 201 and retry.json()["id"] == received[0]["id"]
    assert client.get(url, headers=o).status_code == 404
    assert client.post(f"{BASE}/rooms/{room}/leave", headers=g).status_code == 204
    assert client.get(url, headers=g).status_code == 404
    assert client.post(f"{BASE}/rooms/{room}/leave", headers=h).status_code == 204
    assert client.get(url, headers=h).status_code in (404, 410)


def test_concurrent_message_retry_is_idempotent_across_connections(setup):
    container, client, room, (host, h), _, _ = joined(setup)
    repositories = [
        LearningRoomRepository(Database(container.settings.database_path))
        for _ in range(2)
    ]
    barrier = threading.Barrier(2)

    def send(repo):
        barrier.wait(timeout=5)
        return repo.send(room, host, "不确定是否送达", "concurrent-attempt")

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(send, repositories))
    assert results[0]["id"] == results[1]["id"]
    messages = client.get(f"{BASE}/rooms/{room}/messages", headers=h).json()["items"]
    assert [message["id"] for message in messages] == [results[0]["id"]]


def test_leave_revoke_access(setup):
    _, client, room, (_, h), (guest, g), _ = joined(setup)
    url = f"{BASE}/rooms/{room}"
    assert client.post(f"{url}/leave", headers=g).status_code == 204
    assert client.get(f"{url}", headers=g).status_code == 404
    assert client.post(f"{url}/invitations", headers=h, json={"uid": guest}).status_code == 200
    assert client.post(f"{url}/leave", headers=h).status_code == 204
    assert client.get(f"{BASE}/invitations", headers=g).json()["items"] == []
    assert client.post(f"{BASE}/invitations/{room}/accept", headers=g).status_code == 404


def test_messages_survive_new_repository(setup, tmp_path):
    container, client, room, (host, h), (guest, g), _ = joined(setup)
    client.post(f"{BASE}/rooms/{room}/messages", headers=g, json={"content": "下次继续", "client_id": "saved"})
    repo = LearningRoomRepository(Database(tmp_path / "rooms.db"))
    assert repo.get(room, guest)["host_uid"] == host
    assert repo.messages(room, host, 0)[0]["content"] == "下次继续"

    response = client.post(f"{BASE}/rooms/native", headers=h, json={"title": "  "})
    assert response.status_code == 422
