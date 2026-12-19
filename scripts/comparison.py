"""Make a self-contained comparison page and retain the upstream notices."""
import base64
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
examples = ROOT / "examples"
data = {
    "worker": "\n".join((examples / f"{name}.js").read_text()
                         for name in ("suite", "studio", "worker")),
    "encoded": {
        name: base64.b64encode((ROOT / f"build/{name}.wasm").read_bytes()).decode()
        for name in ("translated", "rust", "zero")
    },
    "credits": "\n".join(p.read_text() for p in (
        ROOT / "NOTICE", ROOT / "LICENSE", *sorted((ROOT / "licenses").glob("*.txt"))
    )),
}
html = (examples / "index.html").read_text()
for key, value in {
    "__STYLE__": (examples / "style.css").read_text(),
    "__CLIENT__": (examples / "client.js").read_text(),
    "__DATA__": json.dumps(data, separators=(",", ":")).replace("<", "\\u003c"),
}.items():
    assert html.count(key) == 1
    html = html.replace(key, value)
(ROOT / "docs/compare.html").write_text(html)
