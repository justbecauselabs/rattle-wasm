"""Assemble deterministic, dependency-free npm tarballs and self-hosted modules."""
import sys
import gzip
import hashlib
import io
import json
from pathlib import Path
import tarfile

ROOT = Path(__file__).resolve().parents[1]
ASSEMBLY = "--assembly" in sys.argv
VERSION = "0.3.0-asm.1" if ASSEMBLY else "0.2.0"
BUILD = ROOT / ("assembly/build" if ASSEMBLY else "build")
SOURCE = ROOT / "packages"
ARTIFACTS = ROOT / ("docs/assembly/packages" if ASSEMBLY else "build/release")
ARTIFACTS.mkdir(parents=True, exist_ok=True)
BASE = "https://github.com/justbecauselabs/rattle-wasm"
specs = {
    "rattle-wasm": ("translated", "Graphics math translated from pinned Rattle modules"),
    "rust-wasm": ("rust", "Handwritten Rust graphics math for browsers"),
    "zerolang-wasm": ("zero", "Hand-authored Zerolang graphics kernels"),
    "alpine-wasm": ("rattle", "A complete CPU path tracer and alpine scene"),
}
release = {}


def save(name, data):
    (ARTIFACTS / name).write_bytes(data)
    release[name] = hashlib.sha256(data).hexdigest()


def pack(files):
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w", format=tarfile.USTAR_FORMAT) as archive:
        for path, data in sorted(files.items()):
            entry = tarfile.TarInfo("package/" + path)
            entry.size = len(data)
            entry.mode = 0o644
            archive.addfile(entry, io.BytesIO(data))
    return gzip.compress(buffer.getvalue(), compresslevel=9, mtime=0)


for name, (binary, desc) in specs.items():
    renderer = name == "alpine-wasm"
    api = "alpine" if renderer else "math"
    meta = {
        "name": f"@justbecauselabs/{name}", "version": VERSION, "license": "Apache-2.0",
        "description": desc, "repository": f"git+{BASE}.git", "homepage": BASE,
        "type": "module", "main": "./index.js", "types": "./index.d.ts",
        "exports": {".": {"types": "./index.d.ts", "default": "./index.js"},
                    "./module.wasm": f"./{name}.wasm"},
    }
    if ASSEMBLY:
        if renderer:
            binary = "alpine"
        desc += " · assembly experiment"
        meta["description"] = desc
        meta["private"] = True
    wasm = (BUILD / f"{binary}.wasm").read_bytes()
    loader = (SOURCE / "loader.mjs").read_text().replace("__NAME__", name)
    if renderer:
        loader += "\n" + (ROOT / "web/scene.js").read_text()
    api_source = BUILD if ASSEMBLY and not renderer else SOURCE
    loader += "\n" + (api_source / f"{api}.mjs").read_text()
    types = f"export const backend: '{name}';\nexport const wasmURL: URL;\n"
    readme = (SOURCE / "README.md").read_text().replace("](../", f"]({BASE}/tree/v{VERSION}/")
    if ASSEMBLY:
        readme = (f"Experimental build for local installation. See [the comparison]({BASE}/tree/main/assembly). "
                  "The included Wasm and wrapper differ from v0.2.0.\n")
    example = "renderer.render({width: 64, height: 40}).data.length" if renderer else (
        "renderer.process('unit', new Float64Array([3, 4, 0]))")
    readme = (f"# {meta['name']}\n\n{desc}.\n\n```js\nimport {{ create }} from '{meta['name']}';\n"
              f"const renderer = await create();\nconsole.log({example});\n```\n\n" + readme)
    files = {
        "package.json": (json.dumps(meta, indent=2) + "\n").encode(),
        "index.js": loader.encode(),
        "index.d.ts": (types + (SOURCE / f"{api}.d.ts").read_text()).encode(),
        f"{name}.wasm": wasm,
        "LICENSE": (ROOT / "LICENSE").read_bytes(),
        "NOTICE": (ROOT / "NOTICE").read_bytes(),
        "README.md": readme.encode(),
    }
    for path in sorted((ROOT / "licenses").glob("*.txt")):
        files[str(path.relative_to(ROOT))] = path.read_bytes()
    folder = ROOT / f"docs/pkg/v{VERSION}/{name}"
    folder.mkdir(exist_ok=True, parents=True)
    for file in ["index.js", f"{name}.wasm"]:
        (folder / file).write_bytes(files[file])
    save(f"{name}-{VERSION}.tgz", pack(files))
    save(f"{name}.wasm", wasm)

for file, name in ([] if ASSEMBLY else [("index", "alpine-light"), ("compare", "compare")]):
    save(name + ".html", (ROOT / f"docs/{file}.html").read_bytes())
(ARTIFACTS / "SHA256SUMS").write_text("".join(
    f"{digest}  {name}\n" for name, digest in sorted(release.items())
))
print(f"Built {len(specs)} npm tarballs and matching browser modules in docs/pkg/v{VERSION}")
