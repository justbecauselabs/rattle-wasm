"""Reproducible translation of eight particular Rattle modules, not a general compiler."""

import hashlib
import json
import os
import pathlib
import re
import shutil

root = pathlib.Path(__file__).resolve().parents[1]
os.chdir(root)
inputs = pathlib.Path("upstream")
gen = pathlib.Path("build")
gen.mkdir(exist_ok=True)


def sha(s):
    return hashlib.sha256(s.encode("utf-8")).hexdigest()


actual = {f.name: hashlib.sha256(f.read_bytes()).hexdigest() for f in sorted(inputs.glob("*.rt"))}
if (
    json.loads(pathlib.Path("upstream/sha256.json").read_text()) != actual
    or len(actual) != 8
):
    raise SystemExit(
        "Unsupported input. Expected the pinned Rattle ray_tracer plain and optics modules."
    )
for filename in ["accel.rs", "api.rs"]:
    shutil.copyfile(pathlib.Path("src") / filename, gen / filename)
report = {}
for name in actual:
    src = (inputs / name).read_text()
    text = src
    # These pinned modules have no nested braces in contract clauses.
    text, n = re.subn(
        r"(?m)^[ \t]*(?:ghost(?: gives =)?|ensures(?: sighted)?|requires)\s*\{[^{}]*\};?[ \t]*\n",
        "",
        text,
    )
    text = re.sub(
        r"(?m)^#!\[(?:total|dialect\(Rust\))\]\n|^#\[derive\(Drop\)\]\n", "", text
    )
    text = text.replace("<level l>", "").replace(
        "where\n    l >= 1,\n    logic l\n", ""
    )
    text = text.replace("use optics::", "use crate::optics::")
    if re.search(r"(?m)^\s*(?:ghost|ensures|requires|logic)\b|<level", text):
        raise ValueError(name)
    if name == "lib.rt":
        text = text.replace("mod dice;", "mod optics;\nmod accel;\nmod api;\nmod dice;")
        text = text.replace(
            "scene: &'a Scene,",
            "scene: &'a Scene,\n    index: Option<&'a accel::Index>,",
        )
        text = text.replace(
            "Tracer { scene }.pixel", "Tracer { scene, index: None }.pixel"
        )
    if name == "picture.rt":
        text = text.replace("    fn sample(", "    pub(crate) fn sample(")
    if name == "light.rt":
        key = "        let mut first: Option<(Thing, Hit)> = None;"
        assert text.count(key) == 1
        text = text.replace(
            key,
            "        if let Some(index) = self.index { return index.first(self.scene, ray); }\n"
            + key,
        )
    text = (
        "// Modified for this experiment. Proof annotations erased, module paths lowered, optional browser acceleration hooks added.\n"
        + text
    )
    (gen / name.replace(".rt", ".rs")).write_text(text)
    report[name] = {
        "input_sha256": actual[name],
        "rust_sha256": sha(text),
        "erased_clauses": n,
        "input_lines": src.count("\n"),
    }
(gen / "translation.json").write_text(json.dumps(report, indent=2) + "\n")
print(
    len(report),
    "modules",
    sum(r["input_lines"] for r in report.values()),
    "source lines",
    sum(r["erased_clauses"] for r in report.values()),
    "proof-only clauses removed",
)
