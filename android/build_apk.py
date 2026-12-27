"""Build from this checkout, without starting a public service or touching a user's game data."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import zipfile

ANDROID = Path(__file__).resolve().parent
ROOT = ANDROID.parent
sys.path.insert(0, str(ROOT))
OUT = ROOT / "build" / "android"
WEB = OUT / "web"
TARGET = "wasm32-unknown-unknown"


def run(*args, **kwargs):
    subprocess.run([str(a) for a in args], cwd=ROOT, check=True, **kwargs)


def prepare():
    catalog = json.loads((ROOT / "player/catalog.json").read_text("utf-8"))
    for name in ("health", "drive/models", "custom-models"):
        dest = WEB / "api" / name
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(catalog[name], ensure_ascii=False), encoding="utf-8")
    (WEB / "profiles.json").write_text(json.dumps(catalog["profiles"]), encoding="utf-8")
    shutil.copyfile(ANDROID / "engine/target" / TARGET / "release/soul_mobile.wasm", WEB / "soul_mobile.wasm")
    html = (WEB / "index.html").read_text(encoding="utf-8")
    assert html.count("<head>") == 1
    (WEB / "training.html").write_text(html.replace("<head>", '<head><meta name="soul-training" content="1">'), encoding="utf-8")
    # A reused web build may still contain the previous project notice.
    (WEB / "LICENSE").unlink(missing_ok=True)
    shutil.copyfile(ROOT / "THIRD_PARTY_NOTICES.md", WEB / "THIRD_PARTY_NOTICES.md")


def signing_key(java):
    # Reusing the private key allows the next local build to upgrade this APK.
    folder = Path.home() / ".android" / "artinx-soul"
    folder.mkdir(parents=True, exist_ok=True, mode=0o700)
    key = folder / "soul.p12"
    password = folder / "password"
    if not key.is_file() or not password.is_file():
        raise RuntimeError("Restore the original signing credentials in " + str(folder))
    return key, password


def package():
    sdk = Path(os.environ["ANDROID_HOME"])
    tools = sdk / "build-tools/36.0.0"
    platform = sdk / "platforms/android-36/android.jar"
    java = Path(os.environ["JAVA_HOME"]) / "bin"
    final = OUT / "ARTINX-Soul.apk"
    with tempfile.TemporaryDirectory(dir=OUT) as temp:
        work = Path(temp)
        classes = work / "classes"
        classes.mkdir()
        run(tools / "aapt2.exe", "compile", "--dir", ANDROID / "res", "-o", work / "res.zip")
        unsigned = work / "unsigned.apk"
        run(tools / "aapt2.exe", "link", "-I", platform, "--manifest", ANDROID / "AndroidManifest.xml",
            "-o", unsigned, work / "res.zip")
        run(java / "javac.exe", "-encoding", "UTF-8", "--release", 8, "-classpath", platform,
            "-d", classes, ANDROID / "src/MainActivity.java")
        run(tools / "d8.bat", "--release", "--min-api", 26, "--lib", platform, "--output", work,
            *sorted(classes.rglob("*.class")))
        with zipfile.ZipFile(unsigned, "a", zipfile.ZIP_DEFLATED, compresslevel=2) as apk:
            apk.write(work / "classes.dex", "classes.dex")
            for path in sorted(WEB.rglob("*")):
                if not path.is_file() or "-custom." in path.name:
                    continue
                apk.write(path, "assets/" + path.relative_to(WEB).as_posix())
        aligned = work / "aligned.apk"
        run(tools / "zipalign.exe", "-f", 4, unsigned, aligned)
        key, password = signing_key(java)
        signed = work / "signed.apk"
        run(tools / "apksigner.bat", "sign", "--ks", key, "--ks-pass", "file:" + str(password),
            "--out", signed, aligned)
        run(tools / "zipalign.exe", "-c", 4, signed)
        run(tools / "apksigner.bat", "verify", "--verbose", "--print-certs", signed)
        with zipfile.ZipFile(signed) as apk:
            assert apk.testzip() is None
            assert "assets/LICENSE" not in apk.namelist()
            assert apk.read("assets/THIRD_PARTY_NOTICES.md") == (ROOT / "THIRD_PARTY_NOTICES.md").read_bytes()
            assert {"AndroidManifest.xml", "classes.dex", "resources.arsc", "assets/training.html",
                    "assets/soul_mobile.wasm", "assets/api/drive/models"} <= set(apk.namelist())
        signed.replace(final)
    digest = hashlib.sha256(final.read_bytes()).hexdigest()
    final.with_suffix(".apk.sha256").write_text(digest + "  " + final.name + "\n", encoding="ascii")
    print(final, final.stat().st_size, digest)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reuse-web", action="store_true", help="Package an existing Android Vite build")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    if not args.reuse_web:
        run("cargo", "build", "--locked", "--release", "--target", TARGET, "--manifest-path", ANDROID / "engine/Cargo.toml")
        run(ROOT / "node_modules/.bin/tsc.exe", "-p", "frontend/tsconfig.json")
        run(ROOT / "node_modules/.bin/vite.exe", "build", "--config", "frontend/vite.config.ts", "--mode", "player",
            "--outDir", WEB, "--emptyOutDir")
    run("node", "-e", "require('./scripts/compact_assets.cjs').compactAssets(process.argv[1])", WEB)
    prepare()
    package()
