"""One disposable loopback match. Instrument independent WS transports at both ends."""
import argparse
import asyncio
from collections import Counter, defaultdict
from contextlib import AsyncExitStack, ExitStack
import json
import math
import os
from pathlib import Path
import random
import sys
import tempfile
import time

import httpx
from uvicorn.protocols.websockets.auto import AutoWebSocketsProtocol
from websockets.asyncio.client import ClientConnection, connect

sys.path.insert(0, str(Path(__file__).resolve().parent))
from lan_netlab import SOURCE, TEAMS, serve, distribution

clock = time.time
server = defaultdict(list)
clients = defaultdict(lambda: defaultdict(list))


class Tap:
    def __init__(self, transport, output):
        self.transport, self.output = transport, output

    def __getattr__(self, name):
        return getattr(self.transport, name)

    def write(self, data):
        if data:
            self.output.append((clock(), len(data)))
        self.transport.write(data)


class Host(AutoWebSocketsProtocol):
    def connection_made(self, transport):
        super().connection_made(Tap(transport, server["tx"]))

    def data_received(self, data):
        server["rx"].append((clock(), len(data)))
        super().data_received(data)


def meter(name):
    class Seat(ClientConnection):
        def connection_made(self, transport):
            super().connection_made(Tap(transport, clients[name]["tx"]))

        def data_received(self, data):
            clients[name]["rx"].append((clock(), len(data)))
            super().data_received(data)
    return Seat


def window(events, begin, end):
    events = sorted((t, n) for t, n in events if begin <= t < end)
    first = peak = size = 0
    for at, n in events:
        size += n
        while events[first][0] <= at - 1:
            size -= events[first][1]
            first += 1
        peak = max(peak, size)
    total = sum(n for _, n in events)
    return dict(bytes=total, meanMbps=round(total*8e-6/(end-begin), 6), peakMbps=round(peak*8e-6, 6))


class Link:
    """FIFO serialization shared by all server sockets. Each direction preserves TCP order."""
    def __init__(self, args):
        self.args = args
        self.available = 0
        self.rng = random.Random(42)
        self.queued = []
        self.wire = []

    async def pipe(self, reader, writer, downstream):
        pending = asyncio.Queue(256)

        async def drain():
            while True:
                due, data = await pending.get()
                delay = due - clock()
                if delay > 0:
                    await asyncio.sleep(delay)
                writer.write(data)
                await writer.drain()

        task = asyncio.create_task(drain())
        try:
            last = 0
            while data := await reader.read(65536):
                now = clock()
                due = now
                if downstream:
                    # Budget 110 B per 1350 B of data, including room for encapsulation.
                    size = len(data) + math.ceil(len(data)/1350)*110
                    self.wire.append((now, size))
                    self.available = max(now, self.available) + size*8e-6/self.args.mbps
                    due = self.available
                    self.queued.append((now, (due-now)*1000))
                last = max(last, due + (self.args.rtt/2 + self.rng.uniform(-self.args.jitter, self.args.jitter))*.001)
                await pending.put((last, data))
        finally:
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
            writer.close()

    async def open(self, port, stack):
        async def handle(reader, writer):
            up, down = await asyncio.open_connection("127.0.0.2", port)
            await asyncio.gather(self.pipe(reader, down, False), self.pipe(up, writer, True),
                                 return_exceptions=True)
        relay = await stack.enter_async_context(await asyncio.start_server(handle, "127.0.0.2", 0))
        return relay.sockets[0].getsockname()[1]


async def trial(args, room, ports, link, apps, rows):
    from rmuc_arena.lan_assets import local_parts
    template, signatures = local_parts()
    async with AsyncExitStack() as stack:
        port = await link.open(ports[1], stack) if args.mbps else ports[1]
        url, host = f"http://127.0.0.2:{port}", f"http://127.0.0.1:{ports[0]}"
        cli = await stack.enter_async_context(httpx.AsyncClient(trust_env=False, timeout=30))

        async def post(path, origin=url, **payload):
            res = await cli.post(origin+path, headers={"Origin": origin}, json=payload)
            return res.raise_for_status().json()

        async def enter():
            for path in ("/api/lan/room", "/api/lan/client"):
                res = await cli.get(url+path, headers={"Accept-Encoding": "gzip"})
                assert res.is_success
                apps[path].append((clock(), res.num_bytes_downloaded))
        await asyncio.gather(*(enter() for _ in range(args.players + args.watchers)))
        lineup = {**room.lobby.rules["default_lineup"], "1": 2712, "7": 2773}
        roster = []
        for team in TEAMS:
            for slot, model in lineup.items():
                if args.players == 8:
                    if room.lobby.rules["roles"][slot] == "aerial":
                        continue
                elif args.players < 10 and (slot != "7" or args.players == 1 and team != "red"):
                    continue
                player = await post("/api/lan/join", name=f"{team}-{slot}", team=team, slot=int(slot), model=model)
                await post("/api/lan/ready", player_id=player["player_id"], ready=True)
                roster.append((team, int(slot), player["player_id"]))
        panel = await post("/api/host/start", host)
        assert panel["total"] == panel["ready"] == args.players
        match = panel["match"]["match_id"]

        async def play(team, slot, token):
            name = f"{team}-{slot}"
            ident = dict(player_id=token, match_id=match)

            async def channel(route):
                return await stack.enter_async_context(connect(
                    f"ws://127.0.0.2:{port}/api/drive/{route}", origin=url, proxy=None,
                    create_connection=meter(name), max_size=8*1024*1024))
            stream = await channel("ws")
            hello = dict(**ident, compact=True, flow=True)
            if not args.legacy:
                hello["static_parts"] = signatures
            await stream.send(json.dumps(hello))
            first = json.loads(await stream.recv())
            assert first["type"] == "static" and (args.legacy or first["pose_version"] == 1)
            if not args.legacy:
                assert "arena" in first["local"]
                restored = {**first["state"]["frame"], **{k: template[k] for k in first["local"]}}
                assert restored == room.static_frame
            ground = room.lobby.rules["roles"][str(slot)] != "aerial"
            control = await channel("input") if ground else None
            await post("/api/drive/control", **ident, sequence=1, command="ready")
            seq, previous, packed, short = 1, None, False, False
            times, acks, applied, pending, snapshots = {}, [], [], set(), []
            last_applied = None
            codes = Counter()

            async def responses():
                nonlocal short
                while True:
                    raw = await control.recv()
                    apps["down"].append((clock(), len(raw.encode())))
                    ack = json.loads(raw)
                    if isinstance(ack, int):
                        number, status = ack, 200
                    else:
                        number, status = ack["sequence"], ack["status"]
                        if not args.legacy and ack.get("short"):
                            short = True
                    pending.remove(number)
                    codes[status] += 1
                    acks.append((clock()-times[number])*1000)

            task = asyncio.create_task(responses()) if control else None
            try:
                while True:
                    raw = await stream.recv()
                    at = clock()
                    apps["down"].append((at, len(raw.encode())))
                    packet = json.loads(raw)
                    if packet["type"] != "snapshot":
                        continue
                    state = packet["state"]
                    assert state["match_id"] == match
                    if "base_revision" in state:
                        assert state["base_revision"] == previous
                    previous = state["revision"]
                    tick = state["frame"]["tick"]
                    if args.slow and name == "red-7" and 40 <= tick < args.ticks-40:
                        await asyncio.sleep(.16)
                    receipt = previous if packed else dict(seen=previous)
                    if not args.legacy and not packed:
                        receipt["packed"] = True
                        packed = True
                    msg = json.dumps(receipt, separators=(",", ":"))
                    await stream.send(msg)
                    apps["up"].append((clock(), len(msg)))
                    if tick < 20:
                        continue
                    if "input_ack" in packet:
                        number = packet["input_ack"]["sequence"]
                        stamp = times.get(number) if number != last_applied else None
                        last_applied = number
                        if stamp is not None:
                            applied.append((at-stamp)*1000)
                    if tick >= args.ticks:
                        break
                    snapshots.append((tick, at))
                    if control:
                        seq += 1
                        action = dict(move=[.5 if (tick//30)%2 else -.5, 0], fire=tick%10 < 4,
                                      aim=(tick*.013+slot*.14)%6.28, pitch=.15 if tick%30>12 else -.02, brake=False)
                        body = [seq, tick, action] if short else dict(**ident, sequence=seq, team=team,
                                                                     slot=slot, tick=tick, action=action)
                        data = json.dumps(body, separators=(",", ":"))
                        pending.add(seq)
                        times[seq] = clock()
                        apps["up"].append((clock(), len(data)))
                        await control.send(data)
                if control:
                    while pending:
                        if task.done():
                            task.result()
                        await asyncio.sleep(.01)
            finally:
                if task:
                    task.cancel()
                    await asyncio.gather(task, return_exceptions=True)
            rows[name] = dict(frames=len(snapshots), responses=dict(codes), ackMs=distribution(acks),
                              appliedMs=distribution(applied), lastTick=snapshots[-1][0],
                              gapMs=distribution((b[1]-a[1])*1000 for a,b in zip(snapshots,snapshots[1:])))
            return dict(**ident, sequence=seq+1, command="stop")

        async def watch(i):
            name = f"watch-{i+1}"
            if args.watch_after:
                while room.frame["tick"] < args.watch_after:
                    await asyncio.sleep(.025)
            info = await post("/api/lan/state")
            assert info["watch_match"] == match and info["you"] is None
            async with connect(f"ws://127.0.0.2:{port}/api/lan/watch", origin=url, proxy=None,
                               create_connection=meter(name), max_size=8*1024*1024) as stream:
                await stream.send(json.dumps(dict(match_id=match, static_parts=signatures)))
                first = json.loads(await stream.recv())
                assert first["pose_version"] == 1 and "arena" in first["local"]
                previous, times = None, []
                while True:
                    raw = await stream.recv()
                    apps["down"].append((clock(), len(raw.encode())))
                    packet = json.loads(raw)
                    if packet["type"] != "snapshot":
                        continue
                    state = packet["state"]
                    assert "input_ack" not in packet and state["match_id"] == match and state["player"] is None
                    if "base_revision" in state:
                        assert state["base_revision"] == previous
                    else:
                        assert not state["frame"]["radar"] and "driver" not in state["metadata"]
                    rev = state["revision"]
                    msg = json.dumps(rev if previous is not None else dict(seen=rev, packed=True))
                    await stream.send(msg)
                    apps["up"].append((clock(), len(msg)))
                    previous = rev
                    tick = state["frame"]["tick"]
                    if tick >= args.ticks:
                        break
                    if tick >= 20:
                        times.append(clock())
                rows[name] = dict(frames=len(times), lastTick=tick,
                                  gapMs=distribution((b-a)*1000 for a,b in zip(times,times[1:])))

        async def local_referee():
            await post("/api/host/role", host, role="referee")
            while True:
                res = await cli.get(host+"/api/host/state")
                assert res.is_success
                apps["localPanel"].append((clock(), res.num_bytes_downloaded))
                await asyncio.sleep(.45)

        panel_task = asyncio.create_task(local_referee()) if args.watchers else None
        try:
            results = await asyncio.gather(*(play(*seat) for seat in roster), *(watch(i) for i in range(args.watchers)))
            stops = results[:len(roster)]
        finally:
            if panel_task:
                panel_task.cancel()
                await asyncio.gather(panel_task, return_exceptions=True)
        await asyncio.gather(*(post("/api/drive/control", **stop) for stop in stops))


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--root", type=Path, default=SOURCE)
    p.add_argument("--engine", type=Path)
    p.add_argument("--frontend-dir", type=Path)
    p.add_argument("--players", type=int, default=10, choices=(1, 2, 8, 10))
    p.add_argument("--watchers", type=int, default=0, choices=range(5))
    p.add_argument("--watch-after", type=int, default=0, help="connect all spectators at this simulation tick")
    p.add_argument("--ticks", type=int, default=420)
    p.add_argument("--legacy", action="store_true")
    p.add_argument("--mbps", type=float, default=0)
    p.add_argument("--rtt", type=float, default=60)
    p.add_argument("--jitter", type=float, default=10)
    p.add_argument("--slow", action="store_true")
    p.add_argument("--output", type=Path, required=True)
    args = p.parse_args()
    if args.watch_after < 0 or args.watch_after >= args.ticks - 20:
        p.error("--watch-after must leave at least 20 ticks for viewing")
    out = args.output.resolve()
    root = args.root.resolve()
    assets = (args.frontend_dir or root/"frontend/dist").resolve()
    binary = (args.engine or root/"simulation/target/release"/("rmuc-sim.exe" if os.name=="nt" else "rmuc-sim")).resolve()
    sys.path.insert(0, str(root))
    os.chdir(root)
    published, rows, link, apps = {}, {}, Link(args), defaultdict(list)
    with tempfile.TemporaryDirectory(prefix="soul-bandwidth-") as tmp, ExitStack() as stack:
        os.environ.update(RMUC_USER_DATA=tmp, RMUC_RESOURCE_ROOT=str(root), RMUC_SIM_BINARY=str(binary),
                          RMUC_STRATEGY_UPDATES="0")
        room, ports = serve(assets, Path(tmp), stack, published, True, clients_only=True, protocol=Host)
        asyncio.run(asyncio.wait_for(trial(args, room, ports, link, apps, rows), timeout=60+args.ticks/10))
        room.thread.join(30)
        assert not room.busy and not room.error and room.store.replay_path(room.match_id).is_file()
        def stamp(tick):
            return published[room.match_id, tick]/1000
        lo, hi = stamp(20), stamp(args.ticks)
        def pair(events):
            return {key:window(events[key], lo, hi) for key in ("tx", "rx")}
        for name, trace in clients.items():
            rows[name].update(pair(trace))
        result = dict(legacy=args.legacy, players=args.players, seconds=hi-lo, host=pair(server),
                      seats=rows, stepHz=(args.ticks-20)/(hi-lo), engine=room.battle.match.snapshot()["engine_hash"],
                      startupWs={k:window(v, min(t for t,_ in v), lo) for k,v in server.items()},
                      setupBytes={k:sum(n for _,n in v) for k,v in apps.items() if k.startswith("/")},
                      payload={k:window(apps[k],lo,hi) for k in ("down","up")})
        if args.watchers:
            result.update(watchers=args.watchers, localPanel=window(apps["localPanel"],lo,hi),
                          watchClients=pair({k:[x for name,v in clients.items() if name.startswith("watch-")
                                                 for x in v[k]] for k in ("tx","rx")}))
        if args.mbps:
            result.update(mbps=args.mbps,rtt=args.rtt,jitter=args.jitter,slow=args.slow,
                          setupBudget=window(link.wire,link.wire[0][0],lo),
                          wholePeakMbps=window(link.wire,link.wire[0][0],hi)["peakMbps"],
                          budget=window(link.wire,lo,hi),queueMs=distribution(ms for t,ms in link.queued if lo<=t<hi))
        print(json.dumps({k:v for k,v in result.items() if k!="seats"}),flush=True)
        out.write_text(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
