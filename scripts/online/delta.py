"""Append range indexes before signing. No extra release attachments."""
import gzip
import hashlib
import json
import struct
import sys
import zipfile
from pathlib import Path


def digest(data):
    return hashlib.sha256(data).hexdigest()


def offset(z, entry):
    z.fp.seek(entry.header_offset + 26)
    return entry.header_offset + 30 + sum(struct.unpack("<HH", z.fp.read(4)))


def entries(file, prefix):
    with zipfile.ZipFile(file) as z:
        result = []
        for entry in z.infolist():
            if entry.is_dir():
                continue
            if not entry.filename.startswith(prefix) or entry.compress_type != zipfile.ZIP_DEFLATED:
                raise ValueError(entry.filename)
            result.append([entry.filename[len(prefix):], offset(z, entry), entry.compress_size,
                           entry.file_size, digest(z.read(entry)), entry.external_attr >> 16])
        return result


def blocks(data):
    # Content boundaries survive inserted bytes in compressed EXE and APK payloads.
    start = 0
    while start < len(data):
        end = data.find(b'\xe3\x93', start + 65536, start + 524288)
        end = min(start + 524288, len(data)) if end < 0 else end + 2
        yield [end - start, digest(data[start:end])]
        start = end


def generate(folder):
    full = folder / "ARTINX-Soul.zip"
    mobile = folder / "android-release.json"
    info = json.loads(mobile.read_bytes())
    apk = (folder / info["apk"]["name"]).read_bytes()
    if "sha256:" + digest(apk) != info["apk"]["digest"]:
        raise ValueError("APK digest")
    exe = (folder / "ARTINX-Soul-Online.exe").read_bytes()
    indexes = {
        "full": entries(full, "ARTINX-Soul/"),
        "mac": entries(folder / "ARTINX-Soul-Online.app.zip", "ARTINX-Soul Online.app/"),
        "online": {"hash": digest(exe), "blocks": list(blocks(exe))},
        "android": list(blocks(apk)),
    }
    refs = {}
    with zipfile.ZipFile(full, "a") as z:
        for name, index in indexes.items():
            key = "ARTINX-Soul/updates/" + name + ".gz"
            if key in z.namelist():
                raise ValueError("Use a fresh portable ZIP")
            body = gzip.compress(json.dumps(index, separators=(',', ':')).encode(), mtime=0)
            z.writestr(key, body, compress_type=zipfile.ZIP_STORED)
            refs[name] = [offset(z, z.getinfo(key)), len(body), digest(body)]
    info["delta"] = refs.pop("android")
    mobile.write_text(json.dumps(info) + "\n", encoding="utf8")
    print(json.dumps(refs))


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
