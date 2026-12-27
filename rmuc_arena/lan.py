"""One authoritative, in-memory LAN lobby per simulation process."""
from collections import deque
from dataclasses import dataclass
import json
import math
import secrets
import time
from typing import Literal

from fastapi import HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictInt

from . import driving, seasons
from .engine import DT
from .lan_wire import packed_delta


@dataclass
class Member(driving.LocalSeat):
    session: str | None = None
    name: str = ""
    model: int = 0
    ready: bool = False
    loaded: bool = False
    skipped: bool = False
    confirmed: bool = False
    suspended: bool = False
    subscription: object | None = None
    disconnected: bool = False

    def public(self):
        return dict(team=self.team, slot=self.slot, name=self.name, model=self.model)


class Identity(BaseModel):
    model_config = ConfigDict(extra="forbid")
    player_id: str = Field(min_length=1, max_length=64)


class Poll(Identity):
    player_id: str | None = Field(default=None, min_length=1, max_length=64)


class RoomPoll(Poll):
    queue: StrictBool | None = None


class DeskChoice(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["observer", "referee", "leave", "start", "open", "close"]
    room_number: StrictInt
    name: str = Field(default="", max_length=16)
    create: StrictBool = False


@dataclass
class DeskSeat:
    role: str
    name: str
    seen: float
    grant: str
    sequence: int = 0


class Join(Poll):
    create: StrictBool = False
    room_number: StrictInt | None = None
    name: str = Field(min_length=1, max_length=16)
    team: Literal["red", "blue"]
    slot: StrictInt
    model: StrictInt


class Ready(Identity):
    ready: StrictBool


class Subscription(Identity):
    match_id: str = Field(min_length=1, max_length=64)
    compact: StrictBool = False
    flow: StrictBool = False
    static_parts: dict[str,str] = Field(default_factory=dict, max_length=8)


class Spectator(BaseModel):
    """One match only. No identity, control or team selection on this channel."""
    model_config = ConfigDict(extra="forbid", frozen=True)
    match_id: str = Field(min_length=1, max_length=64)
    compact: Literal[True] = True
    flow: Literal[True] = True
    static_parts: dict[str,str] = Field(default_factory=dict, max_length=8)


WATCH_LIMIT = 4


class SnapshotReceipt(BaseModel):
    model_config = ConfigDict(extra="forbid")
    seen: StrictInt = Field(ge=0)
    packed: StrictBool = False


class SnapshotWindow:
    """Independent browser consumption feedback, in authoritative tick units."""

    def __init__(self):
        self.pending = {}
        self.limit = 1
        self.samples = deque(maxlen=32)
        self.previous = None
        self.regular_rtt = None
        self.probe_after = 0.
        self.recover_at = None

    def received(self, revision, now):
        sent = self.pending.get(revision)
        if sent is None:
            return False
        for key in tuple(self.pending):
            if key <= revision:
                del self.pending[key]
        delay = now - sent
        self.samples.append(delay)
        baseline = min(self.samples)
        # RTT is pipeline depth, not evidence of a slow reader. A 180 ms
        # path needs four ticks in flight, plus one for scheduling variation.
        target = min(6, max(2, math.ceil(baseline / DT) + 1))
        if self.previous is not None:
            start, end = self.previous
            delivery_gap, send_gap = now - end, sent - start
            growth = delivery_gap - send_gap
            # Congestion increases residence time between consecutive
            # samples. A pause in *production* stretches both gaps equally.
            regular = 0 < delivery_gap < DT * 1.5 and abs(growth) < DT * .65
            if regular:
                self.regular_rtt = delay
            if self.limit == 1 and regular:
                # Adjacent packets still arrive a tick apart despite a common
                # RTT increase. Reopen the pipeline without waiting for the old floor.
                self.limit, self.recover_at = 2, None
                self.probe_after = 0.
            elif (delivery_gap > DT * 1.55 and growth > DT * .75 and delay > baseline + DT * .75):
                self.limit = max(1, self.limit // 2)
                if self.limit == 1 and self.recover_at is None:
                    # Retain the uncongested floor even when a sustained slow
                    # reader has displaced every good sample in the rolling window.
                    floor = self.regular_rtt if self.regular_rtt is not None else DT * 1.65
                    self.recover_at = min(baseline, floor) + DT * .65
                self.probe_after = now + .45
            elif now >= self.probe_after:
                if self.limit == 1:
                    # At one in flight a cold WAN has no adjacent ACK pair
                    # to establish its true RTT. Probe with a second frame
                    # after a second even if the initial floor was too low.
                    if delay <= self.recover_at or now >= self.probe_after + .55:
                        self.limit = 2
                        self.recover_at = None
                elif regular:
                    # A route change can shift the whole delay distribution.
                    # Rebase only after a run of stable acknowledgements.
                    recent = list(self.samples)[-4:]
                    if len(recent) == 4 and min(recent) > baseline + DT and max(recent)-min(recent) < DT:
                        self.samples.clear()
                        self.samples.extend(recent)
                    self.limit = min(target, self.limit + 1)
        else:
            self.limit = 2
        self.previous = sent, now
        return True


def frame_delta(base, frame):
    """Lossless top-level and per-robot changes. A shape change forces a full frame."""
    if base.keys() != frame.keys() or len(base["robots"]) != len(frame["robots"]):
        return None
    patches = []
    for old, new in zip(base["robots"], frame["robots"]):
        if old["id"] != new["id"]:
            return None
        if old.keys() != new.keys():
            patches.append({"replace": new})
        else:
            patches.append({"patch": {k: v for k, v in new.items() if v != old[k]}})
    delta = {k: v for k, v in frame.items() if k != "robots" and v != base[k]}
    delta["robots"] = patches
    return delta


class Lobby:
    """All mutations, including expiry and match start, run under the room lock."""

    def __init__(self, room, dedicated=False, self_service=False):
        self.room = room
        self.dedicated = dedicated
        self.self_service = self_service
        self.room_number = 0
        self.waiting = {}
        self.turn = None
        self.deadline = 0.
        self.members: dict[str, Member] = {}
        self.spectators = {}
        self.spectator_sessions = {}
        self.desk_seats: dict[str, DeskSeat] = {}
        self.creator = None
        self.referee_open = False
        self.next_watch = 0.
        self.watch_source = self.watch_metadata = None
        self.rules = driving.roster_rules()["2027"]
        self.started = 0.
        self._history = {}
        self._packets = {}
        self._revision = None
        self._robots_source = self._robots_live = None

    def encode_live(self, state, since, baseline=None, *, packed=False):
        """Share each event window only within one radar audience. Receipts stay private."""
        public = state.copy()
        audience = public.pop("radar_side", None)
        ack = public.pop("input_ack", None)
        # Profile, countdown limit and skip choices differ even between allies.
        # Keep the private envelope outside both the frame history and packet cache.
        stage = public.pop("prematch", None) if packed else None
        current = public["frame"]
        # These physics probes have no live HUD, sound or animation consumer.
        # Keep them in the authoritative frame and replay. Only project a
        # shared robot list if it is the very same input object across views.
        if self._robots_source is not current["robots"]:
            self._robots_source = current["robots"]
            self._robots_live = [{k: v for k,v in r.items()
                                  if k not in ("wheel_loads_n", "upright", "zone_contacts")}
                                 for r in self._robots_source]
        current = public["frame"] = dict(current, robots=self._robots_live)
        identity = (public["match_id"], public["revision"])
        if self._revision != identity:
            self._packets.clear()
            self._revision = identity
        if (*identity, audience) not in self._history:
            self._history[(*identity, audience)] = current, public["metadata"]
            # A 6 Hz consumer on the 20 Hz clock skips 3 or 4 ticks, and a
            # control event can also advance the revision between ticks.
            if len(self._history) > 64:
                del self._history[next(iter(self._history))]
        previous = self._history.get((public["match_id"], baseline, audience))
        # A newly disqualified seat may have received an authorized baseline,
        # even if a different seat was already disqualified at that revision.
        if ((audience is None and not packed) or not previous or previous[0]["tick"] != since or not public["busy"] or
                not (0 if packed else 1) <= current["tick"] - since <= 7 or
                (not packed and current["tick"] // 40 != since // 40) or
                previous[1] is not public["metadata"]):
            baseline = None
        key = (since, baseline, audience, packed)
        if key not in self._packets:
            if baseline is not None:
                if packed:
                    changes = packed_delta(previous[0], current)
                    patch = None
                    if changes is not None:
                        patch, public["pose"] = changes
                        patch["tick"] = current["tick"]
                        if public["events"] == current["events"]:
                            public.pop("events")
                else:
                    patch = frame_delta(previous[0], current)
                if patch is not None:
                    public.pop("metadata")
                    public["frame"] = patch
                    public["base_revision"] = baseline
            self._packets[key] = json.dumps(public, ensure_ascii=False, separators=(",", ":"))
        # Different sides can receive different snapshots of the same revision.
        prefix = '{"type":"snapshot",'
        if ack:
            prefix += '"input_ack":' + json.dumps(ack, separators=(",", ":")) + ','
        body = self._packets[key]
        if packed:
            body = '{"prematch":' + json.dumps(stage, ensure_ascii=False, separators=(",", ":")) + ',' + body[1:]
        return prefix + '"state":' + body + '}'

    def member(self, player_id):
        seat = self.members.get(player_id)
        if seat is None:
            raise HTTPException(409, "机位已释放，请重新加入")
        seat.last_seen = time.monotonic()
        return seat

    def expire(self):
        now = time.monotonic()
        for session, desk in list(self.desk_seats.items()):
            if now - desk.seen > 45:
                self.release_desk(session)
        for seat in list(self.members.values()):
            if now - seat.last_seen > 45 or (
                self.room.busy and not seat.loaded and now - self.started > 90
            ):
                self.leave(seat)

    def leave(self, seat):
        del self.members[seat.player_id]
        if not self.members and not self.creator and not self.room.busy:
            self.clear_desk()
        if self.room.busy:
            if self.room.battle:
                self.room.battle.set_manual(seat.team, seat.slot, None)
            if not self.members:
                self.room.stopping = True
            self.check_stage()
            self.room.advance_revision()

    def check_stage(self):
        players = self.members.values()
        if all(p.loaded for p in players):
            self.room.waiting_for_scene = False
        stage = self.room.prematch
        if stage and stage["stage"] == "self_check":
            self.room.skip_prematch = all(p.skipped if stage["lineup"] else p.confirmed for p in players)

    def require_idle(self):
        self.expire()
        if self.room.busy:
            raise HTTPException(409, "本局已开始，请等下一局")

    def clear_desk(self):
        self.desk_seats.clear()
        self.creator = None
        self.referee_open = False

    def release_desk(self, session):
        self.desk_seats.pop(session, None)
        if self.creator == session:
            self.creator = None
            self.referee_open = False
            if not self.members and not self.room.busy:
                self.clear_desk()

    def watch_used(self):
        watching = {self.spectator_sessions.get(key, key) for key, match in self.spectators.items()
                    if match == self.room.match_id}
        return len(watching | {s for s, d in self.desk_seats.items() if d.role == "observer"})

    def is_owner(self, session):
        if self.creator:
            return self.creator == session
        first = next(iter(self.members.values()), None)
        return bool(first and first.session == session)

    def choose_desk(self, session, data):
        self.expire()
        owner = self.is_owner(session)
        current = self.desk_seats.get(session)
        role = data.role
        if data.room_number != self.room_number and not data.create:
            raise HTTPException(409, "房间已更换")
        if role == "leave":
            self.release_desk(session)
            return
        if role == "start":
            self.require_idle()
            if not owner or not current:
                raise HTTPException(409, "仅主持房主可开赛")
            self.start(creator=session)
            return
        if role in ("open", "close"):
            if not owner or self.room.busy:
                raise HTTPException(409, "仅房主可在备战时安排裁判席")
            self.referee_open = role == "open"
            return
        if any(p.session == session for p in self.members.values()):
            raise HTTPException(409, "请先离开玩家机位")
        status = self.queue_state(session)
        if data.create:
            if current:
                raise HTTPException(409, "你已在席")
            if not status["free"] or status["position"] > 1 or (status["count"] and not status["position"]):
                self.queue_state(session, True)
                return
        elif status["free"]:
            raise HTTPException(409, "房间已释放，请重新创建")
        if role == "referee":
            if not (data.create or owner or self.referee_open) or self.room.busy and not owner:
                raise HTTPException(409, "裁判席未开放")
            if any(s.role == role for s in self.desk_seats.values()):
                raise HTTPException(409, "裁判席已有人")
        elif self.watch_used() >= WATCH_LIMIT:
            raise HTTPException(409, "观众席已满")
        name = data.name.strip() or ("裁判" if role == "referee" else "观众")
        if not name.isprintable():
            raise HTTPException(409, "请输入有效昵称")
        if data.create:
            self.creator = session
            self.room_number += 1
        if role == "referee":
            self.referee_open = False
        self.desk_seats[session] = DeskSeat(role, name, time.monotonic(), secrets.token_hex(32))
        self.queue_state(session, False)

    def queue_state(self, session, change=None, *, occupied=False):
        # A polling session keeps its place while watching. Once the arena is
        # free the first person has a fixed claim window, even if still polling.
        now = time.monotonic()
        for key, seen in list(self.waiting.items()):
            if now - seen > 45 or (key == self.turn and now >= self.deadline):
                del self.waiting[key]
        if change is False:
            self.waiting.pop(session, None)
        elif session in self.waiting or (change and (occupied or self.creator or self.room.busy or self.members or self.waiting)):
            self.waiting[session] = now
        free = not occupied and not self.room.busy and not self.members and not self.creator
        first = next(iter(self.waiting), None) if free else None
        if first != self.turn:
            self.turn, self.deadline = first, now + 45
        desk = self.desk_seats.get(session)
        if desk:
            desk.seen = now
        referee = next((d.name for d in self.desk_seats.values() if d.role == "referee"), None)
        extra = {}
        if desk and desk.role == "referee" and self.room.busy:
            from .lan_host import summary
            extra.update(live=summary(self.room), grant=desk.grant, sequence=desk.sequence)
        return dict(number=self.room_number, free=free, count=len(self.waiting), **extra,
                    role=desk.role if desk else None, owner=self.is_owner(session),
                    creator=self.desk_seats[self.creator].name if self.creator else None,
                    referee=referee, referee_open=self.referee_open, watching=self.watch_used(), limit=WATCH_LIMIT,
                    position=list(self.waiting).index(session)+1 if session in self.waiting else 0,
                    seconds=math.ceil(self.deadline-now) if first else 0)

    def join(self, data):
        self.require_idle()
        name = data.name.strip()
        if not name or not name.isprintable():
            raise HTTPException(409, "请输入有效昵称")
        if data.slot not in self.rules["slots"] or data.model not in self.rules["legal_models"]:
            raise HTTPException(409, "无效机位或型号")
        if seasons.config()["robot_designs"][str(data.model)]["role"] != self.rules["roles"][str(data.slot)]:
            raise HTTPException(409, "机体与机位不符")
        for key, other in self.members.items():
            if key != data.player_id and (data.team, data.slot) == (other.team, other.slot):
                raise HTTPException(409, "机位已被占用")
        if data.player_id:
            seat = self.member(data.player_id)
            seat.team, seat.slot = data.team, data.slot
        else:
            seat = Member(data.team, data.slot)
            self.members[seat.player_id] = seat
        seat.name, seat.model, seat.ready = name, data.model, False
        return seat

    def start(self, seat=None, *, creator=None):
        first = next(iter(self.members.values()), None)
        if first is None:
            raise HTTPException(409, "请先等玩家加入")
        if self.creator and creator != self.creator:
            raise HTTPException(409, "仅房主可以开始比赛")
        if (self.dedicated and seat is not None) or (not self.dedicated and not self.creator and seat is not first):
            raise HTTPException(409, "仅房主可以开始比赛")
        # Deployment still needs a real primary driver for legacy replay metadata.
        seat = first
        if not all(p.ready for p in self.members.values()):
            raise HTTPException(409, "请等待所有玩家准备")
        lineups = {team: dict(self.rules["default_lineup"]) for team in ("red", "blue")}
        for p in self.members.values():
            lineups[p.team][str(p.slot)] = p.model
        skins = {team: {"305": "balance"} if 305 in lineup.values() else {}
                 for team, lineup in lineups.items()}
        opponent = "blue" if seat.team == "red" else "red"
        try:
            options, driver = driving.deployment(driving.DriveStart(
                season="2027", team=seat.team, slot=seat.slot, lineup=lineups[seat.team],
                opponent_lineup=lineups[opponent], red_skins=skins["red"], blue_skins=skins["blue"]))
            driver["players"] = [p.public() for p in self.members.values()]
            for p in self.members.values():
                driver["modes"][p.team][str(p.slot)] = "player"
            self.room.start(options, driver=driver)
        except (ValueError, RuntimeError) as exc:
            raise HTTPException(409, str(exc)) from exc
        self.started = time.monotonic()
        for p in self.members.values():
            p.last_seen = self.started

    def snapshot(self, seat):
        host = None if self.dedicated or self.creator else next(iter(self.members.values()), None)
        result = dict(busy=self.room.busy, dedicated=self.dedicated, players=[dict(p.public(), ready=p.ready, host=p is host)
                      for p in self.members.values()], you=seat.public() if seat else None)
        if not seat and self.room.busy and not self.room.stopping:
            result["watch_match"] = self.room.match_id
            result["watch_free"] = WATCH_LIMIT - self.watch_used()
        if seat and self.room.busy and not self.room.stopping:
            # The roster used by the client stays fixed even after a player leaves.
            result["match"] = dict(match_id=self.room.match_id, sequence=max(seat.sequence, seat.armor_sequence),
                                   players=self.room.driver["players"])
        return result


def register(app, room):
    lobby = room.lobby

    @app.post("/api/lan/state")
    def state(data: RoomPoll, request: Request):
        with room.lock:
            lobby.expire()
            seat = lobby.member(data.player_id) if data.player_id else None
            result = lobby.snapshot(seat)
            if lobby.self_service:
                session = request.state.cloud_session
                result["creation"] = lobby.queue_state(session, False if seat or session in lobby.desk_seats else data.queue)
            return result

    @app.post("/api/lan/join")
    def join(data: Join, request: Request):
        with room.lock:
            if lobby.self_service:
                lobby.expire()
                session = request.state.cloud_session
                if session in lobby.desk_seats or any(p.session == session and p.player_id != data.player_id
                                                       for p in lobby.members.values()):
                    raise HTTPException(409, "请先离开当前席位")
                status = lobby.queue_state(session)
                if data.create:
                    if data.player_id:
                        raise HTTPException(409, "请先离开当前机位")
                    if not status["free"] or status["position"] != (1 if status["count"] else 0):
                        return dict(lobby.snapshot(None), creation=lobby.queue_state(session, True))
                elif status["free"] or data.room_number != lobby.room_number:
                    raise HTTPException(409, "房间已更新，请重新选择机位")
            seat = lobby.join(data)
            if lobby.self_service:
                seat.session = session
                if data.create:
                    lobby.room_number += 1
                return dict(lobby.snapshot(seat), player_id=seat.player_id,
                            creation=lobby.queue_state(session, False))
            return dict(lobby.snapshot(seat), player_id=seat.player_id)

    @app.post("/api/lan/ready")
    def ready(data: Ready, request: Request):
        with room.lock:
            lobby.require_idle()
            seat = lobby.member(data.player_id)
            seat.ready = data.ready
            if lobby.self_service:
                return dict(lobby.snapshot(seat), creation=lobby.queue_state(request.state.cloud_session))
            return lobby.snapshot(seat)

    @app.post("/api/lan/leave")
    def leave(data: Identity, request: Request):
        with room.lock:
            lobby.require_idle()
            lobby.leave(lobby.member(data.player_id))
            if lobby.self_service:
                return dict(lobby.snapshot(None), creation=lobby.queue_state(request.state.cloud_session))
            return lobby.snapshot(None)

    if lobby.dedicated:
        return

    if lobby.self_service:
        @app.post("/api/lan/desk")
        def desk(data: DeskChoice, request: Request):
            with room.lock:
                session = request.state.cloud_session
                lobby.choose_desk(session, data)
                seat = next((p for p in lobby.members.values() if p.session == session), None)
                return dict(lobby.snapshot(seat), creation=lobby.queue_state(session))

    @app.post("/api/lan/start")
    def start(data: Identity):
        with room.lock:
            lobby.require_idle()
            seat = lobby.member(data.player_id)
            lobby.start(seat)
            return lobby.snapshot(seat)
