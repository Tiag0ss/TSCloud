#!/bin/sh
set -eu

ROOT=$(CDPATH= cd -- "$(dirname "$0")/.." && pwd)
WORK="${TMPDIR:-/tmp}/tscloud-ci-windows"
WINFSP_URL="https://github.com/winfsp/winfsp/releases/download/v2.2/winfsp-2.2.26323.msi"
WINFSP_SHA256="36ce01f9eedbbe6842b7fb4bedc79d7d4f71983e8aceb6877b46a07b331c7e19"
MINGW_URL="https://github.com/mstorsjo/llvm-mingw/releases/download/20261215/llvm-mingw-20261215-ucrt-ubuntu-22.04-x86_64.tar.xz"
MINGW_SHA256="7f4e94c4c3a22644d55d161c15c3c0cb4aae2373a83af87e460bb8c0af7058be"
MINGW_DIR="$WORK/llvm-mingw-20261215-ucrt-ubuntu-22.04-x86_64"

rm -rf "$WORK"
mkdir -p "$WORK/msi" "$ROOT/desktop/native" "$ROOT/desktop/build"

curl -fsSL -o "$WORK/winfsp.msi" "$WINFSP_URL"
curl -fsSL -o "$WORK/llvm-mingw.tar.xz" "$MINGW_URL"
echo "$WINFSP_SHA256  $WORK/winfsp.msi" | sha256sum -c -
echo "$MINGW_SHA256  $WORK/llvm-mingw.tar.xz" | sha256sum -c -

tar -xJf "$WORK/llvm-mingw.tar.xz" -C "$WORK"
7z x -y "-o$WORK/msi" "$WORK/winfsp.msi" >/dev/null

cp "$WORK/winfsp.msi" "$ROOT/desktop/build/winfsp.msi"
"$MINGW_DIR/bin/x86_64-w64-mingw32-clang" \
  -O2 -D_WIN32_WINNT=0x0601 -I"$WORK/msi" \
  -o "$ROOT/desktop/native/tscloud-drive.exe" \
  "$ROOT/desktop/native/drive.c" \
  "$WORK/msi/winfsp_x64.lib" \
  -lws2_32

cd "$ROOT/desktop"
npm ci
CSC_IDENTITY_AUTO_DISCOVERY=false npm run dist:win
