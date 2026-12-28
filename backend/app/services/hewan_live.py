"""Short-lived, account-bound seats in the Hewan lab.

All changes run synchronously on one ASGI event loop. A slow socket gets one
dirty flag, never a backlog of snapshots from a classroom it has since left.
"""

from __future__ import annotations

import asyncio
import time
import uuid
from collections import deque
from dataclasses import dataclass, field

MAX_MEMBERS = 8
REQUEST_SECONDS = 60
RESUME_SECONDS = 15


def _id() -> str:
    return uuid.uuid4().hex


@dataclass
class Room:
    host: str
    id: str = field(default_factory=_id)
    members: list[str] = field(default_factory=list)
    lesson: dict | None = None
    question_id: str | None = None
    votes: dict[str, int] = field(default_factory=dict)
    messages: deque = field(default_factory=lambda: deque(maxlen=50))

    def __post_init__(self):
        self.members.append(self.host)


@dataclass
class Request:
    applicant: str
    target: str
    host: str
    id: str = field(default_factory=_id)
    timer: asyncio.TimerHandle | None = None


@dataclass
class Seat:
    uid: str
    name: str
    room: Room
    connected: asyncio.Event | None = None
    removal: asyncio.TimerHandle | None = None
    accepting: bool = True
    raised: bool = False
    outgoing: Request | None = None
    inbox: dict[str, Request] = field(default_factory=dict)
    notices: deque = field(default_factory=lambda: deque(maxlen=6))
    posts: deque = field(default_factory=deque)

    def changed(self):
        if self.connected:
            self.connected.set()

    def tell(self, code: str, message: str):
        self.notices.append({"code": code, "message": message})
        self.changed()

    def identity(self):
        return {"uid": self.uid, "name": self.name}


def _allowed(window: deque, limit: int, seconds: int) -> bool:
    now = time.monotonic()
    while window and window[0] <= now - seconds:
        window.popleft()
    if len(window) >= limit:
        return False
    window.append(now)
    return True


class HewanLive:
    def __init__(self):
        self.seats: dict[str, Seat] = {}
        self.attempts: dict[str, deque] = {}

    def _can_apply(self, uid: str) -> bool:
        # Retain the short window across explicit exits without keeping accounts.
        attempts = self.attempts.setdefault(uid, deque())
        if not _allowed(attempts, 6, 30):
            return False
        last = attempts[-1]

        def expire():
            if attempts[-1] == last:
                self.attempts.pop(uid, None)

        asyncio.get_running_loop().call_later(30, expire)
        return True

    def _broadcast(self, room: Room):
        for uid in room.members:
            self.seats[uid].changed()

    def connect(self, uid: str, name: str) -> Seat:
        seat = self.seats.get(uid)
        if not seat:
            seat = self.seats[uid] = Seat(uid, name, Room(uid))
        if seat.removal:
            seat.removal.cancel()
            seat.removal = None
        # The old writer will see its event replaced and close that tab only.
        seat.changed()
        seat.connected = asyncio.Event()
        seat.name = name
        self._broadcast(seat.room)
        return seat

    def disconnect(self, seat: Seat, event: asyncio.Event, *, resume: bool):
        if seat.connected is not event:
            return
        seat.connected = None
        if resume:
            self._broadcast(seat.room)
            seat.removal = asyncio.get_running_loop().call_later(
                RESUME_SECONDS, self._drop, seat
            )
        else:
            self._drop(seat)

    def _drop(self, seat: Seat):
        self._leave(seat)
        self.seats.pop(seat.uid)

    def snapshot(self, seat: Seat) -> dict:
        room = seat.room
        notices = list(seat.notices)
        seat.notices.clear()
        return {
            "type": "state",
            "me": seat.identity(),
            "accepting": seat.accepting,
            "outgoing": (
                {"id": seat.outgoing.id, "uid": seat.outgoing.target}
                if seat.outgoing
                else None
            ),
            "requests": [
                {
                    "id": req.id,
                    **self.seats[req.applicant].identity(),
                    "via": req.target,
                }
                for req in seat.inbox.values()
            ],
            "room": {
                "id": room.id,
                "host_uid": room.host,
                "members": [
                    {
                        **peer.identity(),
                        "online": peer.connected is not None,
                        "raised": peer.raised,
                    }
                    for peer in (self.seats[uid] for uid in room.members)
                ],
                "lesson": room.lesson,
                "question_id": room.question_id,
                "votes": dict(room.votes),
                "messages": list(room.messages),
            },
            "notices": notices,
        }

    def _finish(self, req: Request, code: str = "", message: str = ""):
        if req.timer:
            req.timer.cancel()
        applicant = self.seats[req.applicant]
        host = self.seats[req.host]
        host.inbox.pop(req.id)
        applicant.outgoing = None
        if code:
            applicant.tell(code, message)
        applicant.changed()
        host.changed()

    def _cancel_inbox(self, seat: Seat, via: str | None = None):
        for req in list(seat.inbox.values()):
            if via is None or req.target == via:
                self._finish(req, "unavailable", "对方已离开或暂停接收申请")

    def _apply(self, seat: Seat, uid: str):
        if uid == seat.uid:
            return seat.tell("self", "请填写另一位同学的 UID")
        if seat.outgoing and seat.outgoing.target == uid:
            return seat.changed()
        if seat.outgoing or len(seat.room.members) > 1:
            return seat.tell("busy", "请先撤回申请或离开当前联机课堂")
        if not self._can_apply(seat.uid):
            return seat.tell("limited", "申请太频繁，请稍后再试")
        target = self.seats.get(uid)
        host = self.seats[target.room.host] if target else None
        if not (
            target and target.connected and host and host.connected and host.accepting
        ):
            return seat.tell("unavailable", "对方不在在线课堂或已暂停接收申请")
        if len(host.room.members) >= MAX_MEMBERS or len(host.inbox) >= MAX_MEMBERS:
            return seat.tell("full", "课堂或申请列表已满，请稍后再试")
        req = Request(seat.uid, uid, host.uid)
        seat.outgoing = host.inbox[req.id] = req
        req.timer = asyncio.get_running_loop().call_later(
            REQUEST_SECONDS, self._finish, req, "expired", "申请已超时，可以重新申请"
        )
        seat.changed()
        host.changed()

    def _decide(self, host: Seat, request_id: str, accept: bool):
        req = host.inbox.get(request_id)
        if not req or host.room.host != host.uid:
            return host.tell("stale", "这条申请已经失效")
        if not accept:
            return self._finish(req, "declined", "对方婉拒了本次申请")
        guest = self.seats[req.applicant]
        target = self.seats[req.target]
        if not guest.connected or not target.connected or target.room is not host.room:
            self._finish(req, "unavailable", "申请连接已断开，请重试")
            return host.tell("stale", "同学已离开，无法加入")
        if len(host.room.members) >= MAX_MEMBERS:
            return self._finish(req, "full", "课堂已满")
        self._finish(req, "accepted", "已加入联机课堂")
        # A simultaneous cross-application can never create a second room.
        if host.outgoing:
            self._finish(host.outgoing)
        self._cancel_inbox(guest)
        guest.room = host.room
        host.room.members.append(guest.uid)
        if len(host.room.members) == MAX_MEMBERS:
            for pending in list(host.inbox.values()):
                self._finish(pending, "full", "课堂已满")
        host.tell("joined", f"{guest.name} 加入了课堂")
        self._broadcast(host.room)

    @staticmethod
    def _solo(seat: Seat):
        seat.room = Room(seat.uid)
        seat.raised = False
        seat.changed()

    def _leave(self, seat: Seat):
        room = seat.room
        if seat.outgoing:
            self._finish(seat.outgoing)
        if room.host == seat.uid:
            self._cancel_inbox(seat)
            for uid in room.members:
                peer = self.seats[uid]
                self._solo(peer)
                if uid != seat.uid:
                    peer.tell("ended", "发起人已结束联机，已返回个人课堂")
        else:
            host = self.seats[room.host]
            self._cancel_inbox(host, via=seat.uid)
            room.members.remove(seat.uid)
            room.votes.pop(seat.uid, None)
            self._solo(seat)
            if len(room.members) == 1:
                # The next group must never inherit a previous group's messages.
                self._solo(host)
            host.tell("left", f"{seat.name} 已离开课堂")
            self._broadcast(room)

    def handle(self, seat: Seat, command: dict):
        kind = command["type"]
        room = seat.room
        if kind == "ping":
            return seat.changed()
        if kind == "apply":
            return self._apply(seat, command["uid"])
        if kind == "withdraw":
            if seat.outgoing and seat.outgoing.id == command["request_id"]:
                return self._finish(seat.outgoing, "withdrawn", "已撤回申请")
            return seat.tell("stale", "申请已处理")
        if kind == "decide":
            return self._decide(seat, command["request_id"], command["accept"])
        if command["room_id"] != room.id:
            return seat.tell("stale", "课堂已经变化，请重试")
        if kind in ("availability", "lesson", "remove") and room.host != seat.uid:
            return seat.tell("forbidden", "只有发起人可以执行此操作")
        if kind == "availability":
            seat.accepting = command["enabled"]
            if not seat.accepting:
                self._cancel_inbox(seat)
            return seat.changed()
        if len(room.members) == 1:
            return seat.tell("solo", "还没有真人同学加入")
        if kind == "leave":
            return self._leave(seat)
        if kind == "remove":
            uid = command["uid"]
            if uid == seat.uid or uid not in room.members:
                return seat.tell("stale", "请选择课堂内的其他同学")
            guest = self.seats[uid]
            self._leave(guest)
            return guest.tell("removed", "发起人已将你移出课堂")
        if kind == "hand":
            seat.raised = command["raised"]
        elif kind == "lesson":
            if room.lesson == command["lesson"]:
                return
            room.lesson = command["lesson"]
            room.votes.clear()
            room.question_id = (
                _id()
                if room.lesson and room.lesson["choices"] and not room.lesson["passed"]
                else None
            )
        elif kind == "vote":
            index = command["index"]
            if not room.lesson or command["question_id"] != room.question_id:
                return seat.tell("stale", "题目已切换，请重新选择")
            if index is None:
                room.votes.pop(seat.uid, None)
            elif index >= len(room.lesson["choices"]):
                return seat.tell("invalid", "请选择当前题目的选项")
            else:
                room.votes[seat.uid] = index
        elif kind == "message":
            if not _allowed(seat.posts, 8, 10):
                return seat.tell("limited", "发言太频繁，请稍后再试")
            room.messages.append(
                {
                    **seat.identity(),
                    "id": _id(),
                    "text": command["text"],
                    "at": int(time.time()),
                }
            )
        self._broadcast(room)
