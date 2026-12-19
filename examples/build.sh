#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
compile() {
  name="$1"
  shift
  rustc --edition=2021 --crate-type cdylib --target wasm32-unknown-unknown \
    -C opt-level=3 -C target-feature=+simd128 -C lto=fat -C panic=abort -C strip=symbols -C overflow-checks=on \
    "$@" examples/kernels.rs -o "build/$name.wasm"
}
compile translated
compile rust --cfg handwritten
python3 - <<'PY'
from pathlib import Path
source = Path('examples/zero.hex').read_text()
data = bytes.fromhex(''.join(line.split(';')[0] for line in source.splitlines()))
Path('build/zero.wasm').write_bytes(data)
PY
python3 scripts/comparison.py
