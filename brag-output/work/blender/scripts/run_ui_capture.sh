#!/bin/sh
# Launch our own isolated Xvfb (display :97, NEVER :99) + Blender 5.3 GUI for Deliverable A UI capture.
# Copies the safety approach of ~/.local/bin/blender-mcp-headless (invalid WAYLAND_DISPLAY so Blender
# never touches the user's desktop) and cleans up Xvfb on exit.
set -eu

DISPLAY_NUM="${PROMO_BLENDER_DISPLAY:-97}"
XVFB="$HOME/.local/opt/xvfb/usr/bin/Xvfb"
BLENDER="$HOME/.local/bin/blender"
SCRIPT="brag-output/work/blender/scripts/capture_ui.py"

if [ "$DISPLAY_NUM" = "99" ] || [ "$DISPLAY_NUM" = "98" ] || [ "$DISPLAY_NUM" = "0" ] || [ "$DISPLAY_NUM" = "1" ]; then
  echo "Refusing to use reserved display :$DISPLAY_NUM" >&2
  exit 1
fi

if [ -S "/tmp/.X11-unix/X$DISPLAY_NUM" ]; then
  echo "Display :$DISPLAY_NUM is already in use! Pick another free display." >&2
  exit 1
fi

"$XVFB" ":$DISPLAY_NUM" -screen 0 1920x1080x24 -nolisten tcp -noreset &
XVFB_PID=$!
cleanup() {
  kill "$XVFB_PID" 2>/dev/null || true
  wait "$XVFB_PID" 2>/dev/null || true
  rm -f "/tmp/.X11-unix/X$DISPLAY_NUM" "/tmp/.X${DISPLAY_NUM}-lock" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

i=0
while [ ! -S "/tmp/.X11-unix/X$DISPLAY_NUM" ]; do
  i=$((i + 1))
  [ "$i" -gt 50 ] && { echo "Xvfb did not start" >&2; exit 1; }
  sleep 0.1
done

export WAYLAND_DISPLAY=blender-promo-no-wayland
export XDG_SESSION_TYPE=x11
export DISPLAY=":$DISPLAY_NUM"
export LIBGL_ALWAYS_SOFTWARE=1
export __GLX_VENDOR_LIBRARY_NAME=mesa
export __EGL_VENDOR_LIBRARY_FILENAMES=/usr/share/glvnd/egl_vendor.d/50_mesa.json

PREVIEW_FLAG=""
MODELS=""
for arg in "$@"; do
  if [ "$arg" = "--preview" ]; then
    PREVIEW_FLAG="--preview"
  else
    MODELS="$MODELS $arg"
  fi
done

if [ -z "$MODELS" ]; then
  MODELS="skeleton stickman octopus sheep bean crate"
fi

for m in $MODELS; do
  echo "=== Capturing UI sequences for $m $PREVIEW_FLAG ==="
  "$BLENDER" --factory-startup --window-geometry 0 0 1920 1080 --no-window-focus \
    --python "$SCRIPT" -- --model "$m" $PREVIEW_FLAG
done
