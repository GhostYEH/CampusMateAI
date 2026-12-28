"""Authenticated WebSocket for the Hewan Web classroom, independent of MQTT."""

from __future__ import annotations

import asyncio
import time
from typing import Annotated, Literal

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from ...core.security import JWTError, decode_jwt
from ...services.container import get_container
from ...services.hewan_live import HewanLive, Seat

router = APIRouter(prefix="/hewan", tags=["河湾学苑"])
Identifier = Annotated[str, Field(min_length=1, max_length=128)]


class _Frame(BaseModel):
    model_config = ConfigDict(strict=True, extra="forbid", str_strip_whitespace=True)


class _Auth(_Frame):
    type: Literal["auth"]
    access_token: str = Field(min_length=1, max_length=4000)


class _Control(_Frame):
    type: Literal["ping", "exit"]


class _Apply(_Frame):
    type: Literal["apply"]
    uid: Identifier


class _Withdraw(_Frame):
    type: Literal["withdraw"]
    request_id: Identifier


class _Decide(_Frame):
    type: Literal["decide"]
    request_id: Identifier
    accept: bool


class _RoomCommand(_Frame):
    room_id: Identifier


class _Leave(_RoomCommand):
    type: Literal["leave"]


class _Remove(_RoomCommand):
    type: Literal["remove"]
    uid: Identifier


class _Availability(_RoomCommand):
    type: Literal["availability"]
    enabled: bool


class _Hand(_RoomCommand):
    type: Literal["hand"]
    raised: bool


class _Message(_RoomCommand):
    type: Literal["message"]
    text: str = Field(min_length=1, max_length=500)


class _Vote(_RoomCommand):
    type: Literal["vote"]
    question_id: Identifier
    index: Annotated[int, Field(ge=0, le=11)] | None


class _LessonState(_Frame):
    rev: int = Field(ge=0, le=2**31 - 1)
    title: str = Field(min_length=1, max_length=120)
    task: str = Field(max_length=120)
    actions: int = Field(ge=0, le=2**31 - 1)
    passed: bool
    mode: str = Field(default="", max_length=40)
    context: str = Field(default="", max_length=240)
    progress: str = Field(default="", max_length=80)
    detail: str = Field(default="", max_length=240)
    feedback: str = Field(default="", max_length=180)
    choices: list[Annotated[str, Field(min_length=1, max_length=120)]] = Field(
        default_factory=list, max_length=12
    )


class _Lesson(_RoomCommand):
    type: Literal["lesson"]
    lesson: _LessonState | None


_commands = TypeAdapter(
    Annotated[
        _Control
        | _Apply
        | _Withdraw
        | _Decide
        | _Leave
        | _Remove
        | _Availability
        | _Hand
        | _Message
        | _Vote
        | _Lesson,
        Field(discriminator="type"),
    ]
)


class _BadFrame(Exception):
    def __init__(self, code: int):
        self.code = code


async def _read(ws: WebSocket) -> str:
    frame = await ws.receive()
    if frame["type"] == "websocket.disconnect":
        raise WebSocketDisconnect(frame["code"])
    text = frame.get("text")
    if text is None:
        raise _BadFrame(1003)
    if len(text.encode("utf-8")) > 16384:
        raise _BadFrame(1009)
    return text


async def _student(uid: str):
    user = await run_in_threadpool(get_container().user_repository.get_user_by_id, uid)
    return user if user and user.is_active and user.role == "student" else None


async def _receive(
    ws: WebSocket, hub: HewanLive, seat: Seat, event: asyncio.Event
) -> int:
    started = time.monotonic()
    frames = 0
    while True:
        try:
            raw = await asyncio.wait_for(_read(ws), timeout=45)
        except TimeoutError:
            return 4008
        if seat.connected is not event:
            return 4009
        now = time.monotonic()
        if now - started >= 5:
            started, frames = now, 0
        frames += 1
        if frames > 60:
            return 1008
        try:
            command = _commands.validate_json(raw)
        except ValidationError:
            seat.tell("invalid", "指令或内容格式有误")
            continue
        if command.type == "exit":
            return 1000
        hub.handle(seat, command.model_dump())


async def _send(ws: WebSocket, hub: HewanLive, seat: Seat, event: asyncio.Event) -> int:
    while True:
        await event.wait()
        if seat.connected is not event:
            return 4009
        event.clear()
        await asyncio.wait_for(ws.send_json(hub.snapshot(seat)), timeout=8)


async def _watch_auth(uid: str, expires: int) -> int:
    while True:
        remaining = expires - time.time()
        if remaining <= 0:
            return 4401
        await asyncio.sleep(min(15, remaining))
        if time.time() >= expires:
            return 4401
        if not await _student(uid):
            return 4403


@router.websocket("/live")
async def hewan_live(ws: WebSocket):
    # Keep credentials out of request URLs, browser history and proxy logs.
    await ws.accept()
    try:
        frame = _Auth.model_validate_json(await asyncio.wait_for(_read(ws), timeout=8))
        token = decode_jwt(frame.access_token, get_container().settings.jwt_secret)
        user = await _student(token.sub) if token.type == "access" else None
    except (JWTError, ValidationError, TimeoutError):
        user = None
    except _BadFrame as exc:
        await ws.close(exc.code)
        return
    except WebSocketDisconnect:
        # The page may have unmounted before the first authentication frame.
        return
    if not user:
        await ws.close(4401)
        return

    if not hasattr(ws.app.state, "hewan_live"):
        ws.app.state.hewan_live = HewanLive()
    hub: HewanLive = ws.app.state.hewan_live
    seat = hub.connect(user.id, user.display_name or user.username)
    event = seat.connected
    tasks = [
        asyncio.create_task(_receive(ws, hub, seat, event)),
        asyncio.create_task(_send(ws, hub, seat, event)),
        asyncio.create_task(_watch_auth(user.id, token.exp)),
    ]
    code = 1011
    try:
        done, _ = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        code = next(iter(done)).result()
    except _BadFrame as exc:
        code = exc.code
    except WebSocketDisconnect:
        code = 1001
    except (TimeoutError, OSError):
        code = 4008
    finally:
        hub.disconnect(seat, event, resume=code in (1001, 4008, 4401))
        for task in tasks:
            task.cancel()
        await asyncio.gather(*tasks, return_exceptions=True)
    if code != 1001:
        await ws.close(code)
