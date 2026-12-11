#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
OUT_DIR="${SCRIPT_DIR}/../public/wasm"
mkdir -p "${OUT_DIR}"

if ! command -v wasm-pack >/dev/null 2>&1; then
  echo "wasm-pack not found. Install via: cargo install wasm-pack"
  exit 1
fi

echo "Building cina-core WASM..."
wasm-pack build "${SCRIPT_DIR}/cina-core" --target web --release --out-dir "${OUT_DIR}/cina-core"

echo "Building cina-wgpu WASM..."
wasm-pack build "${SCRIPT_DIR}/cina-wgpu" --target web --release --out-dir "${OUT_DIR}/cina-wgpu"

echo "Rust WASM artifacts emitted to ${OUT_DIR}"
