#!/usr/bin/env bash
# Rebuilds the browser client (MobileClient, Flutter web) and copies it into the Windows host,
# which serves it at http://<pc>:47800/ for iPhones without the native app.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
(cd "$root/MobileClient" && flutter build web --release --no-web-resources-cdn --no-source-maps)
dest="$root/WindowsHost/RemoteDesk.Host.Windows/webclient"
rm -rf "$dest"
cp -r "$root/MobileClient/build/web" "$dest"
# Only the CanvasKit renderer of the JS build is used: drop the other renderers and debug symbols.
rm -rf "$dest"/canvaskit/skwasm* "$dest"/canvaskit/wimp* "$dest"/canvaskit/webparagraph "$dest"/flutter.js.map
find "$dest" -name '*.symbols' -delete
du -sh "$dest"
