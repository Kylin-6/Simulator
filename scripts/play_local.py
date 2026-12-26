"""Run the single ARTINX-Soul player preview on loopback, preserving its replay directory."""
from pathlib import Path
from http.client import HTTPConnection
import hashlib
import json
import os
import subprocess
import sys
import threading
import time
import webbrowser

import uvicorn

root = Path(__file__).resolve().parents[1]
os.chdir(root)
sys.path.insert(0, str(root))
os.environ["RMUC_STRATEGY_UPDATES"] = "0"
from rmuc_arena.server import create_app
from rmuc_arena.custom_models import BUILTIN_SKINS
from rmuc_arena.driving import HEAVY_SKINS, roster_rules
from rmuc_arena.engine import RulesMismatchError, binary_path

HOST, PORT = "127.0.0.1", 62716
URL = f"http://{HOST}:{PORT}/"


data = root / ".arena_data"
last_port = data / "local-port"


def build_id():
    # Keep future matches in this process on the engine checked at startup.
    os.environ["RMUC_SIM_BINARY"] = str(binary_path().resolve())
    digest = hashlib.sha256(str(root).encode())
    files = [Path(__file__), binary_path(), root / "frontend/dist/index.html"]
    files.extend(root.glob("scripts/play_client.py"))
    files.extend(root.glob("scripts/play_cloud.py"))
    for pattern in ("rmuc_arena/*.py", "config/*.json", "examples/*/strategy.py", "examples/*/manifest.json"):
        files.extend(sorted(root.glob(pattern)))
    for path in files:
        digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def ready(port, expected):
    conn = HTTPConnection(HOST, port, timeout=1)
    try:
        conn.request("GET", "/")
        response = conn.getresponse()
        if response.status != 200 or response.read(65536) != (root / "frontend/dist/index.html").read_bytes():
            return False
        # A running older server also serves newly built files from disk.
        conn.request("GET", "/openapi.json")
        schema = conn.getresponse()
        if schema.status != 200:
            return False
        spec = json.load(schema)
        if spec["info"].get("x-artinx-build") != expected or "/api/commander" not in spec["paths"]:
            return False
        # Static assets update in place, while a running process retains its
        # original driving roster. Check every slot before reusing the service.
        conn.request("GET", "/api/drive/models")
        response = conn.getresponse()
        if response.status != 200:
            return False
        catalog = json.load(response)
        season = catalog["default_season"]
        legal = catalog["seasons"][season]["legal_models"]
        required = roster_rules()[season]["legal_models"]
        if set(legal) != set(required) or any(str(model) not in catalog["models"] for model in required):
            return False
        skins = {skin["id"]: skin["base_model"] for skin in catalog["builtin_skins"]}
        return all(model in legal and skins.get(key) == model
                   and catalog["models"][str(model)]["asset"] == BUILTIN_SKINS[key]["asset"]
                   for model, key in HEAVY_SKINS.items())
    except (OSError, ValueError, KeyError, TypeError):
        return False
    finally:
        conn.close()


def open_menu(expected):
    for _ in range(100):
        if ready(PORT, expected):
            webbrowser.open(URL)
            return
        time.sleep(.2)
    print(f"请检查启动日志，浏览器未自动打开。地址为 {URL}", flush=True)


def prepare_player(launch):
    expected = build_id()
    if launch:
        ports = [PORT]
        try:
            prior = int(last_port.read_text(encoding="ascii"))
            if 0 < prior < 65536 and prior != PORT:
                ports.insert(0, prior)
        except (OSError, ValueError):
            pass
        for port in ports:
            if ready(port, expected):
                webbrowser.open(f"http://{HOST}:{port}/")
                sys.exit(0)
    app = create_app("trusted-local", data / "submissions", data / "cup-data", test_mode=False,
                     local_hosting=os.name == "nt", local_discovery=True)
    # Freeze identity at process creation. Static files can change while a game runs.
    app.openapi()["info"]["x-artinx-build"] = expected
    return app, expected


def start_player(launch):
    # build_id pins the selected executable, so check for a user override first.
    explicit = "RMUC_SIM_BINARY" in os.environ
    try:
        return prepare_player(launch)
    except RulesMismatchError:
        if explicit or not (root / "package.json").is_file():
            raise

    # A running Windows match can still hold the old executable open.
    target = root / "simulation/target"
    if os.name == "nt" and binary_path() == target / "release/rmuc-sim.exe":
        target = root / "build/lan-engine"
    print("仿真引擎与当前规则不一致，正在重新编译。", flush=True)
    subprocess.run(["cargo", "build", "--locked", "--release", "--manifest-path",
                    "simulation/Cargo.toml", "--target-dir", str(target)], cwd=root, check=True)
    os.environ["RMUC_SIM_BINARY"] = str(target / "release" / binary_path().name)
    # Retry once with the rebuilt binary's identity and the same rules check.
    return prepare_player(launch)


if __name__ == "__main__":
    launch = "--open" in sys.argv
    # An in-place local update may have to reuse a previously allocated loopback URL.
    if "--port" in sys.argv:
        PORT = int(sys.argv[sys.argv.index("--port") + 1])
        if not 1 <= PORT <= 65535:
            raise ValueError("Invalid local port")
        URL = f"http://{HOST}:{PORT}/"
    app, expected = start_player(launch)
    import socket
    with socket.socket() as listener:
        try:
            listener.bind((HOST, PORT))
        except OSError:
            if "--port" in sys.argv:
                raise
            listener.bind((HOST, 0))
        PORT = listener.getsockname()[1]
        URL = f"http://{HOST}:{PORT}/"
        data.mkdir(exist_ok=True)
        last_port.write_text(str(PORT), encoding="ascii")
        print(f"ARTINX-Soul (A-SOUL)  {URL}", flush=True)
        if launch:
            threading.Thread(target=open_menu, args=(expected,), daemon=True).start()
        config = uvicorn.Config(app, host=HOST, port=PORT, log_level="warning", proxy_headers=False, ws_per_message_deflate=False)
        uvicorn.Server(config).run(sockets=[listener])
