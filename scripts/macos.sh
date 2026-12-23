#!/bin/bash
# Build the window bridge on macOS with the system SDK, from the repository root.
set -euo pipefail
mkdir -p build
for chip in arm64 x64; do
  arch=arm64
  if [[ "$chip" == x64 ]]; then arch=x86_64; fi
  xcrun --sdk macosx clang -Os -fobjc-arc -fblocks -dynamiclib -arch "$arch" \
    -mmacosx-version-min=13.0 -undefined dynamic_lookup -install_name @rpath/StagePanel.node \
    -framework AppKit -framework Foundation -framework CoreGraphics \
    native/StagePanel.m -o "build/StagePanel-$chip.node"
  codesign --force --sign - "build/StagePanel-$chip.node"
done
