#!/usr/bin/env bash
# Pulls scan recordings from the phone (dev tool). Data stays local: fixtures/scan-recordings/ is git-ignored.
set -euo pipefail
source ~/Android/env.sh
dest="$(cd "$(dirname "$0")/../.." && pwd)/fixtures/scan-recordings"
mkdir -p "$dest"
adb pull /sdcard/Android/data/com.kinetra.app/files/scan-debug/. "$dest/" >/dev/null
ls -1 "$dest"
