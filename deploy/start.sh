#!/bin/sh
# DineMitra demo: backend (127.0.0.1:4000) + frontend ($PORT) in one container.
# - backend is supervised: restarted automatically if it ever stops
# - demo data is reset to fresh every night at 03:30 IST (22:00 UTC)
# - on Render: pings its own public URL every 10 min so the free plan never sleeps
APP=${APP_DIR:-/app}
URL="${PUBLIC_URL:-$RENDER_EXTERNAL_URL}"
[ -z "$URL" ] && URL="http://localhost:${PORT:-10000}"
DATA="$APP/server/data"
RESET_AT_UTC="${DEMO_RESET_UTC:-2200}"
mkdir -p "$DATA"

load_demo_data() {
  if [ -f "$APP/deploy/demo-data/pos.db" ]; then
    rm -f "$DATA/pos.db" "$DATA/pos.db-wal" "$DATA/pos.db-shm"
    cp "$APP/deploy/demo-data/pos.db" "$DATA/pos.db"
    rm -rf "$DATA/product-images"
    cp -r "$APP/deploy/demo-data/product-images" "$DATA/" 2>/dev/null || true
    echo "[demo] fresh demo data loaded"
  fi
}

backend_ok() {
  node -e "fetch('http://127.0.0.1:4000/api/public/menu').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" 2>/dev/null
}

BACK=""
start_backend() {
  cd "$APP/server" || exit 1
  PORT=4000 HOST=127.0.0.1 FRONTEND_ORIGIN="$URL" PUBLIC_BASE_URL="$URL" COOKIE_SECURE="${COOKIE_SECURE:-true}" \
    MANAGE_FIREWALL=false DEMO_AUTOLOGIN="${DEMO_AUTOLOGIN:-1}" PUBLIC_RATE_LIMIT="${PUBLIC_RATE_LIMIT:-3000}" GLOBAL_RATE_LIMIT="${GLOBAL_RATE_LIMIT:-6000}" node src/server.js &
  BACK=$!
  i=0
  until backend_ok; do
    i=$((i+1)); [ $i -gt 60 ] && echo "[demo] backend slow to start" && return 1; sleep 1
  done
  echo "[demo] backend up (pid $BACK), public URL: $URL"
}

stop_backend() {
  [ -n "$BACK" ] && kill "$BACK" 2>/dev/null
  i=0; while [ -n "$BACK" ] && kill -0 "$BACK" 2>/dev/null && [ $i -lt 10 ]; do sleep 1; i=$((i+1)); done
  [ -n "$BACK" ] && kill -9 "$BACK" 2>/dev/null
  BACK=""
}

[ -f "$DATA/pos.db" ] || load_demo_data
cd "$APP/server" && node node_modules/prisma/build/index.js migrate deploy || echo "[demo] migrate warning"
start_backend

cd "$APP/client" || exit 1
PORT="${PORT:-10000}" HOSTNAME=0.0.0.0 node server.js &
FRONT=$!
trap 'stop_backend; kill $FRONT 2>/dev/null; exit 0' TERM INT

LAST_RESET=""
TICK=0
while kill -0 "$FRONT" 2>/dev/null; do
  sleep 15
  # 1) supervise backend
  if [ -z "$BACK" ] || ! kill -0 "$BACK" 2>/dev/null; then
    echo "[demo] backend stopped - restarting"
    start_backend
  fi
  # 2) keep-awake: ping own public URL every 10 min so Render free never sleeps
  TICK=$((TICK+1))
  if [ $((TICK % 40)) -eq 0 ] && [ -n "$RENDER_EXTERNAL_URL" ] && [ "${KEEP_AWAKE:-1}" = "1" ]; then
    node -e "fetch(process.argv[1]+'/api/public/menu').then(r=>console.log('[demo] keep-awake ping',r.status)).catch(e=>console.log('[demo] keep-awake failed',e.message))" "$RENDER_EXTERNAL_URL" &
  fi
  # 3) nightly fresh demo data
  NOW=$(date -u +%H%M); TODAY=$(date -u +%Y%m%d)
  if [ "$NOW" = "$RESET_AT_UTC" ] && [ "$LAST_RESET" != "$TODAY" ]; then
    LAST_RESET="$TODAY"
    echo "[demo] nightly reset"
    stop_backend; load_demo_data
    (cd "$APP/server" && node node_modules/prisma/build/index.js migrate deploy >/dev/null 2>&1)
    start_backend
  fi
done
echo "[demo] frontend exited"
stop_backend
exit 1
