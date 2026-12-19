#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
python3 ../scripts/translate.py
python3 pin.py
python3 kernels.py build/base
python3 alpine.py build/base
rustc --edition=2021 --crate-type cdylib --target wasm32-unknown-unknown -C opt-level=3 -C target-feature=+simd128 -C lto=fat -C panic=abort -C strip=symbols -C overflow-checks=on build/alpine/lib.rs -o build/alpine.wasm
python3 ../scripts/packages.py --assembly
python3 ../scripts/bundle.py --assembly
node bundle.mjs
