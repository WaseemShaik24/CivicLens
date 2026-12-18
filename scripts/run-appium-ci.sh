#!/usr/bin/env bash
set -uo pipefail

mkdir -p "Appium Testing/logs" "Appium Testing/screenshots"
adb devices -l

FIXER_TOKEN_SECRET="${CI_FIXER_SECRET:-}" \
CITIZEN_TOKEN_SECRET="${CI_CITIZEN_SECRET:-}" \
  node WebApp/Backend/server.js > "Appium Testing/logs/backend.log" 2>&1 &
SERVER_PID=$!

cleanup() {
  kill "${APPIUM_PID:-}" >/dev/null 2>&1 || true
  kill "${SERVER_PID:-}" >/dev/null 2>&1 || true
}
trap cleanup EXIT

for i in $(seq 1 25); do
  if curl -sf http://127.0.0.1:3000/api/rates > /dev/null; then
    break
  fi
  sleep 1
done
curl -sf http://127.0.0.1:3000/api/rates > /dev/null

adb reverse tcp:3000 tcp:3000

npx --prefix "Appium Testing" appium --port 4723 --relaxed-security > "Appium Testing/logs/appium-server.log" 2>&1 &
APPIUM_PID=$!

for i in $(seq 1 25); do
  if curl -sf http://127.0.0.1:4723/status > /dev/null; then
    break
  fi
  sleep 1
done
curl -sf http://127.0.0.1:4723/status > /dev/null

export BACKEND_URL="http://127.0.0.1:3000"
export DEVICE_BACKEND_URL="http://10.0.2.2:3000"
export AVD_NAME="pixel_6"

node "Appium Testing/run-all.js" | tee "Appium Testing/logs/appium-ci.log"
