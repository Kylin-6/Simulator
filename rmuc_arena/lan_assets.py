"""Shared content identity for the installed player and its matching host."""
import hashlib
import json
from functools import lru_cache
from pathlib import Path


def release_files(dist: Path):
    # The daily launcher retains previous Vite chunks for games in progress.
    # Hash only files referenced by the active entries plus all shipped media.
    files = [dist / name for name in ("index.html", "client.html", "host.html") if (dist/name).is_file()]
    chunks = set()
    for path in (dist / "assets").rglob("*"):
        # The optional management page is served only by the private cloud
        # listener. Installing it must not invalidate existing game clients.
        if path == dist / "assets/referee.html":
            continue
        if path.parent == dist/"assets" and path.suffix in (".js", ".css", ".bin"):
            chunks.add(path)
        else:
            files.append(path)
    queue = [p for p in files if p.suffix == ".html"]
    while queue:
        body = queue.pop().read_bytes()
        linked = {p for p in chunks if p.name.encode() in body}
        chunks.difference_update(linked)
        files.extend(linked)
        queue.extend(p for p in linked if p.suffix != ".bin")
    for path in sorted(files, key=lambda p: p.relative_to(dist).as_posix()):
        if not path.is_file() or "-custom." in path.name:
            continue
        part = hashlib.sha256()
        with path.open("rb") as src:
            for block in iter(lambda: src.read(262144), b""):
                part.update(block)
        yield path.relative_to(dist).as_posix(), part.digest()


def fingerprint(dist: Path):
    sha = hashlib.sha256()
    for name, digest in release_files(dist):
        sha.update(name.encode() + b"\0")
        sha.update(digest)
    return sha.hexdigest()


def part_ids(frame):
    return {key: hashlib.sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
                                .encode()).hexdigest() for key, value in frame.items()}


@lru_cache(maxsize=1)
def local_parts():
    """Read the installed engine's unchanging arena once, without simulating a match."""
    from .engine import Match, STATIC_FRAME_KEYS
    from .seasons import DEFAULT_SEASON, map_of
    with Match(map_name=map_of(DEFAULT_SEASON), player_terrain=True) as match:
        snapshot = match.snapshot()
    frame = {k:snapshot[k] for k in STATIC_FRAME_KEYS if k in snapshot}
    return frame, part_ids(frame)
