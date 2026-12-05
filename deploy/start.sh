#!/bin/sh
# Starts backend (127.0.0.1:4000) + frontend ($PORT) in one container.
set -e
APP=${APP_DIR:-/app}
URL="${PUBLIC_URL:-$RENDER_EXTERNAL_URL}"
[ -z "$URL" ] && URL="http://localhost:${PORT:-10000}"
mkdir -p "$APP/server/data"
# Demo data (menu, photos, sample orders) — copied in on every fresh start.
if [ ! -f "$APP/server/data/pos.db" ] && [ -f "$APP/deploy/demo-data/pos.db" ]; then
  cp "$APP/deploy/demo-data/pos.db" "$APP/server/data/pos.db"
  cp -r "$APP/deploy/demo-data/product-images" "$APP/server/data/" 2>/dev/null || true
fi
cd "$APP/server"
node node_modules/prisma/build/index.js migrate deploy
PORT=4000 HOST=127.0.0.1 FRONTEND_ORIGIN="$URL" PUBLIC_BASE_URL="$URL" COOKIE_SECURE="${COOKIE_SECURE:-true}" \
  MANAGE_FIREWALL=false DEMO_AUTOLOGIN="${DEMO_AUTOLOGIN:-1}" node src/server.js &
BACK=$!
# wait for backend
i=0; until node -e "fetch('http://127.0.0.1:4000/api/public/menu').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; do
  i=$((i+1)); [ $i -gt 60 ] && echo "backend did not start" && exit 1; sleep 1; done
echo "backend up, public URL: $URL"
cd "$APP/client"
PORT="${PORT:-10000}" HOSTNAME=0.0.0.0 node server.js &
FRONT=$!
trap 'kill $BACK $FRONT 2>/dev/null' TERM INT
wait $FRONT
