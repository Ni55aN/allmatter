#!/usr/bin/env bash
# WebGL full-page reference (SwiftShader + Xvfb). WebGPU needs a real adapter — use Edit → GPU API in the app and save compare-webgpu.png from the browser, or run capture on a machine with WebGPU.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="$ROOT/.compare"
mkdir -p "$OUT"
XVFB_DISPLAY="${XVFB_DISPLAY:-:98}"
if ! pgrep -f "Xvfb $XVFB_DISPLAY" >/dev/null 2>&1; then
  Xvfb "$XVFB_DISPLAY" -screen 0 1456x900x24 >/dev/null 2>&1 &
  echo $! > /tmp/xvfb-gpu-compare.pid
  sleep 1
fi
DISPLAY="$XVFB_DISPLAY" node "$ROOT/scripts/capture-gpu-compare.mjs"
if [[ -f /tmp/xvfb-gpu-compare.pid ]]; then
  kill "$(cat /tmp/xvfb-gpu-compare.pid)" 2>/dev/null || true
  rm -f /tmp/xvfb-gpu-compare.pid
fi
echo "WebGL screenshot: $OUT/compare-webgl2.png"
echo "Pair with compare-webgpu.png from a WebGPU-capable session, then:"
echo "  cd $ROOT/../.. && npm run interpret --prefix .agents/skills/visual-snapshot-triage -- --expected $OUT/compare-webgl2.png --actual $OUT/compare-webgpu.png"