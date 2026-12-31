"""Build the offline Windows installer from the same files as the portable edition."""
from pathlib import Path
import json
import shutil
import subprocess
import tempfile
import sys
import zipfile

from package_full import root

tools = root / "build/setup-tools"
source = root / "scripts/windows"
archive = Path(sys.argv[1]).resolve(strict=True)
out = archive.parent
version = json.loads((root / "package.json").read_text("utf8"))["version"]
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
    for file in ("ARTINX-Soul.exe", "resources/app/main.cjs", "resources/game/artinx-player.exe",
                 "resources/game/frontend/dist/index.html", "Play-ARTINX-Soul.cmd"):
        if not (game / file).is_file():
            raise ValueError(file)
    shutil.copyfile(game / "resources/app/app.ico", stage / "app.ico")
    subprocess.run([iscc, "/Qp", f"/DStage={stage}", f"/DOut={out}", f"/DVersion={version}",
                    f"/DChinese={chinese}", source / "setup.iss"], check=True)
    print(out / "ARTINX-Soul-Setup.exe")
