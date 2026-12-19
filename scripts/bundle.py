"""Write a standalone worker + renderer. No remote scripts or runtime fetches."""

import sys
import base64
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
web = ROOT / "web"
assembly = "--assembly" in sys.argv
wasm = (ROOT / ("assembly/build/alpine.wasm" if assembly else "build/rattle.wasm")).read_bytes()
poster = ROOT / "assets/ridge.png"
notice_files = [
    ROOT / "NOTICE",
    ROOT / "LICENSE",
    *sorted((ROOT / "licenses").glob("*.txt")),
]
bundle = {
    "binary": base64.b64encode(wasm).decode(),
    "worker": (web / "scene.js").read_text() + "\n" + (web / "worker.js").read_text(),
    "credits": "\n".join(f.read_text() for f in notice_files),
    "poster": "data:image/png;base64," + base64.b64encode(poster.read_bytes()).decode()
    if poster.exists()
    else "",
}
html = (web / "index.html").read_text()
html = html.replace("__STYLE__", (web / "style.css").read_text())
assert html.count("__DATA__") == html.count("__CLIENT__") == 1
html = html.replace(
    "__DATA__", json.dumps(bundle, separators=(",", ":")).replace("<", "\\u003c")
)
html = html.replace("__CLIENT__", (web / "app.js").read_text())
(ROOT / "docs").mkdir(exist_ok=True)
output = "docs/assembly/alpine.html" if assembly else "docs/index.html"
if assembly:
    html = html.replace("Rattle in the browser", "Assembly edition")
(ROOT / output).write_text(html)
print(f"{len(wasm):,} byte module · SHA-256 {hashlib.sha256(wasm).hexdigest()}")
print(f"Open {output} in your browser.")
