#!/bin/sh
# Start ACE Music Studio: the page at http://127.0.0.1:7870 and the ACE Music service behind it.
#   ~/ACE-Music/start.sh          start everything and open the page
#   ~/ACE-Music/start.sh stop     stop the page and free the models' memory
set -eu
HERE=$(cd "$(dirname "$0")" && pwd -P)
PORT=${STUDIO_PORT:-7870}
export ACEMUSIC_PYTHON="$HERE/venv/bin/python"
ACE="$HERE/bin/acemusic"
mkdir -p "$HERE/songs" "$HERE/logs"

if [ "${1:-}" = stop ]; then
    "$ACE" service stop || true
    pkill -f "$HERE/studio/server.py" 2>/dev/null && echo "Studio page stopped." || true
    exit 0
fi

# The models must be fully downloaded first.
if pgrep -f "acemusic download" >/dev/null || [ ! -d "$HERE/models/lm-mlx-4bit" ]; then
    echo "The model files are not fully downloaded yet."
    if pgrep -f "acemusic download" >/dev/null; then
        echo "A download is running: wait for it to finish, then run this again."
    else
        echo "Download them with: $ACE download --models $HERE/models"
    fi
    exit 1
fi

# 1. The page (a small local web server).
if ! curl -s -o /dev/null "http://127.0.0.1:$PORT/studio/status"; then
    STUDIO_PORT=$PORT nohup "$ACEMUSIC_PYTHON" -I "$HERE/studio/server.py" > "$HERE/logs/studio.log" 2>&1 &
    sleep 1
fi
echo "ACE Music Studio: http://127.0.0.1:$PORT"
[ "${NO_OPEN:-}" = 1 ] || open "http://127.0.0.1:$PORT"

# 2. The model service (loads the models in the background; the page shows when they are ready).
echo "Loading the models (the first start takes a minute or two)…"
"$ACE" service start --models "$HERE/models" --out "$HERE/songs"
echo "Ready. Make songs on the page. Stop everything with: $HERE/start.sh stop"
