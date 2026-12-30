"""Build the offline Windows installer from the same files as the portable edition."""
from pathlib import Path
import json
import os
import subprocess
import tempfile
import sys
import zipfile

import pymupdf
from PIL import Image
from package_full import root

tools = root / "build/setup-tools"
source = root / "scripts/windows"
archive = Path(sys.argv[1]).resolve(strict=True)
out = archive.parent
version = json.loads((root / "package.json").read_text("utf8"))["version"]
compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
iscc = tools / "node_modules/innosetup/bin/ISCC.exe"
chinese = tools / "ChineseSimplified.isl"

with tempfile.TemporaryDirectory(dir=out) as temp:
    stage = Path(temp)
    game = stage / "ARTINX-Soul"
    with zipfile.ZipFile(archive) as package:
        for entry in package.namelist():
            if not entry.startswith("ARTINX-Soul/") or ".." in entry.split("/") or "\\" in entry:
                raise ValueError(entry)
        package.extractall(stage)
    for file in ("artinx-player.exe", "frontend/dist/index.html", "Play-ARTINX-Soul.cmd"):
        if not (game / file).is_file():
            raise ValueError(file)
    with pymupdf.open(game / "frontend/dist/favicon.svg") as doc:
        page = doc[0]
        pix = page.get_pixmap(matrix=pymupdf.Matrix(256/page.rect.width, 256/page.rect.height), alpha=True)
        Image.frombytes("RGBa", (pix.width, pix.height), pix.samples).convert("RGBA").save(stage / "app.ico")
    subprocess.run([compiler, "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
                    "/codepage:65001", "/r:System.Web.Extensions.dll", "/win32icon:app.ico",
                    "/out:ARTINX-Soul/ARTINX-Soul.exe", source / "Play.cs"], cwd=stage, check=True)
    subprocess.run([iscc, "/Qp", f"/DStage={stage}", f"/DOut={out}", f"/DVersion={version}",
                    f"/DChinese={chinese}", source / "setup.iss"], check=True)
    print(out / "ARTINX-Soul-Setup.exe")
