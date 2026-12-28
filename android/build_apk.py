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
import xml.etree.ElementTree as ET

ANDROID = Path(__file__).resolve().parent
ROOT = ANDROID.parent
sys.path.insert(0, str(ROOT))
OUT = ROOT / "build" / "android"
WEB = OUT / "web"
TARGET = "wasm32-unknown-unknown"


def run(*args, **kwargs):
    subprocess.run([str(a) for a in args], cwd=ROOT, check=True, **kwargs)


def release_info():
    manifest = ET.parse(ANDROID / "AndroidManifest.xml").getroot()
    ns = "{http://schemas.android.com/apk/res/android}"
    info = {"package": manifest.attrib["package"], "versionName": manifest.attrib[ns+"versionName"],
            "versionCode": int(manifest.attrib[ns+"versionCode"])}
    game = json.loads((ROOT / "package.json").read_bytes())["version"]
    if (info["versionName"] != f"{game}-mobile.{info['versionCode']}" or
            info != json.loads((ROOT / "scripts/android-release.json").read_bytes())):
        raise ValueError("AndroidManifest.xml, package.json and scripts/android-release.json must agree")
    return info


def source_stamp():
    # Include the actual APK inputs, including the Rust engine and offline missions.
    digest = hashlib.sha256()
    for name in ("android/AndroidManifest.xml", "android/src", "android/res", "android/build_apk.py",
                 "android/engine/src", "android/engine/Cargo.toml", "android/engine/Cargo.lock",
                 "simulation/src", "simulation/Cargo.toml", "config", "player/catalog.json",
                 "frontend/src", "frontend/public", "frontend/index.html", "frontend/vite.config.ts",
                 "scripts/compact_assets.cjs", "package.json", "bun.lock", "THIRD_PARTY_NOTICES.md"):
        source = ROOT / name
        for item in sorted(source.rglob("*")) if source.is_dir() else [source]:
            if item.is_dir() or "-custom." in item.name:
                continue
            digest.update(item.relative_to(ROOT).as_posix().encode() + b"\0")
            digest.update(hashlib.sha256(item.read_bytes()).digest())
    return {**release_info(), "source": digest.hexdigest()}


def verify_release(apk_file, output=None):
    stamp = source_stamp()
    with zipfile.ZipFile(apk_file) as apk:
        if "assets/android-build.json" not in apk.namelist() or json.loads(apk.read("assets/android-build.json")) != stamp:
            raise ValueError("Rebuild the current Android APK with python android/build_apk.py")
        if apk.testzip() or not apk.read("assets/soul_mobile.wasm").startswith(b"\0asm"):
            raise ValueError("Invalid APK or missing offline engine")
        models = json.loads((ROOT / "player/catalog.json").read_bytes())["drive/models"]
        if json.loads(apk.read("assets/api/drive/models")) != models:
            raise ValueError("Stale APK model catalog")
        desktop = ROOT / "frontend/dist"
        for name, (digest, _) in json.loads((desktop / "release.json").read_bytes())["files"].items():
            if not name.startswith("assets/") or name.endswith((".js", ".css", ".bin")):
                continue
            if hashlib.sha256(apk.read("assets/" + name)).hexdigest() != digest:
                raise ValueError("Desktop / Android asset mismatch: " + name)
    if output:
        info = release_info()
        info["apk"] = {
            "name": f"ARTINX-Soul-mobile.{info['versionCode']}.apk",
            "size": apk_file.stat().st_size,
            "digest": "sha256:" + hashlib.sha256(apk_file.read_bytes()).hexdigest(),
        }
        with output.open("x", encoding="utf-8", newline="\n") as f:
            print(json.dumps(info), file=f)
    print("Verified Android release", stamp["versionName"], stamp["source"])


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
    # MainActivity already owns orientation and cutout insets in the LAN
    # client. Mark the bundled page without enabling the training worker.
    handset = '<meta name="soul-handset" content="1">'
    if handset not in html:
        html = html.replace("<head>", "<head>" + handset)
        (WEB / "index.html").write_text(html, encoding="utf-8")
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
    parser.add_argument("--verify-release", type=Path, help="Check a signed APK against this checkout and desktop assets")
    parser.add_argument("--release-manifest", type=Path, help="Write the verified GitHub Release update asset")
    args = parser.parse_args()
    if args.release_manifest and not args.verify_release:
        parser.error("--release-manifest requires --verify-release")
    if args.verify_release:
        verify_release(args.verify_release, args.release_manifest)
        sys.exit(0)
    stamp = source_stamp()
    OUT.mkdir(parents=True, exist_ok=True)
    if not args.reuse_web:
        run("cargo", "build", "--locked", "--release", "--target", TARGET, "--manifest-path", ANDROID / "engine/Cargo.toml")
        run(ROOT / "node_modules/.bin/tsc.exe", "-p", "frontend/tsconfig.json")
        run(ROOT / "node_modules/.bin/vite.exe", "build", "--config", "frontend/vite.config.ts", "--mode", "player",
            "--outDir", WEB, "--emptyOutDir")
    run("node", "-e", "require('./scripts/compact_assets.cjs').compactAssets(process.argv[1])", WEB)
    prepare()
    metadata = WEB / "android-build.json"
    if args.reuse_web:
        metadata.unlink(missing_ok=True)
    else:
        if stamp != source_stamp():
            raise RuntimeError("Game sources changed while building the APK")
        metadata.write_text(json.dumps(stamp), encoding="utf-8")
    package()
