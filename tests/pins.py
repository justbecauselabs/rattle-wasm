"""Reject unsupported source changes without changing the real checkout."""

import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as work:
    d = Path(work)
    for name in ["upstream", "scripts", "src"]:
        shutil.copytree(root / name, d / name)
    src = d / "upstream/light.rt"
    src.write_text(src.read_text() + "\n// locally edited\n")
    result = subprocess.run(
        [sys.executable, str(d / "scripts/translate.py")],
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0 and "Unsupported input" in result.stderr
    assert not (d / "build/lib.rs").exists()
print("Changed source was rejected")
