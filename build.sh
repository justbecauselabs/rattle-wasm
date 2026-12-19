#!/bin/sh
set -eu
cd "$(dirname "$0")"
python3 scripts/translate.py
rustc --edition=2021 --crate-type cdylib --target wasm32-unknown-unknown \
  -C opt-level=3 -C lto=fat -C panic=abort -C strip=symbols -C overflow-checks=on \
  build/lib.rs -o build/rattle.wasm
python3 scripts/bundle.py
./examples/build.sh
python3 scripts/packages.py
