"""Verify input identities before touching a function body or a comparison."""

from hashlib import sha256
from pathlib import Path

source = Path("..").resolve()
base = Path("build/base")
base.mkdir(parents=True, exist_ok=True)


def pin(data, expected, label):
    if sha256(data).hexdigest() != expected:
        raise SystemExit(
            "Unexpected input for " + label + ". See the pinned revision and toolchain."
        )


for name, expected in {
    "translated": "a387ab2703fedd87b77baf5c242fda3a2007a91e1d76be014feca2fe6d4be3eb",
    "rust": "e01354b687541c0406d39003109bca77047ec7a85e3d51cd8fcd0c8dc4c7fd0f",
    "zero": "1257fe1b97512ad909c9410f743b4b8f6596a36110697ea4c39e9ba5589d8aed",
    "alpine": "3b44f94e53479b58cf69f1a1d289f2c4cb008da3ebb13769ff88504424abb3e2",
}.items():
    package = {
        "translated": "rattle",
        "rust": "rust",
        "zero": "zerolang",
        "alpine": "alpine",
    }[name] + "-wasm"
    path = source / "docs/pkg/v0.2.0" / package / (package + ".wasm")
    data = path.read_bytes()
    pin(data, expected, name)
    (base / (name + ".wasm")).write_bytes(data)

rust = sorted((source / "build").glob("*.rs"))
pin(
    b"".join(p.read_bytes() for p in rust),
    "841c8913ad621181b361eef1d4647103c6d4d947ea6745c67494935af1bd8f59",
    "Alpine translation",
)
for p in rust:
    (base / p.name).write_bytes(p.read_bytes())
for filename, expected in {
    "examples/suite.js": "a87658599d7590c0f22eff8fec3a2b8cce0bbd295837c75aa51016952abecbc5",
    "examples/studio.js": "abcd3cc033df0c5b0a32e5f43c89c729e6e09da5c105772ccf4c058113588fbb",
    "web/scene.js": "81ddb83f2a000d17cd36d59079d721d49419d48ce5a6054b6de93eb2a35d8a38",
    "packages/math.mjs": "c4730475a32df38802a57eaca828a5ec380326dd92e2266b2885df5004848209",
}.items():
    data = (source / filename).read_bytes()
    pin(data, expected, filename)
    (base / Path(filename).name).write_bytes(data)

# Avoid the iterator and a string comparison for every channel. Keep invalid
# input out of the workspace, including NaN, both infinities and negatives.
math = (base / "math.mjs").read_text()
start = math.index("    } else {\n      for (const x of input)")
end = math.index("      if (kind === 'unit')", start)
validation = """    } else if (kind === 'develop') {
      for (let i = 0; i < input.length; i++) {
        const x = input[i];
        if (!(x >= 0 && x <= Number.MAX_VALUE)) throw RangeError('Invalid component');
      }
    } else {
      for (const x of input)
        if (!Number.isFinite(x)) throw RangeError('Invalid component');
"""
Path("build/math.mjs").write_text(math[:start] + validation + math[end:])

notices = [
    source / "NOTICE",
    source / "LICENSE",
    *sorted((source / "licenses").glob("*.txt")),
]
(base / "notices.txt").write_text("\n".join(p.read_text() for p in notices))
