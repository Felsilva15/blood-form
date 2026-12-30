#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export PATH="$PWD/.tools/bin:$PATH"
export LINKER="${BLOOD_WASM_LD:-wasm-ld}"
export BLOOD_WASM_LD="$PWD/scripts/link.sh"
cd kernel
blood check
if [ "${1:-}" != --wasm-only ]; then sh ../scripts/test-blood.sh; fi
blood lint
blood build bloodform --target wasm32-unknown-unknown --emit cdylib -o ../src/bloodform.wasm
cd ..
node scripts/check-kernel.mjs
