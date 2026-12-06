#!/usr/bin/env bash
# Parcel hosts + optional Cap Android client.
#
# Usage:
#   ./bin/start.sh                         # HTTPS :37852 (desktop) + HTTP :37853
#   ./bin/start.sh --android               # + Cap live-reload → HTTP :37853
#   ./bin/start.sh --android --no-hmr      # Cap against bundled dist (HMR off)
#
# Env:
#   PARCEL_HTTPS_PORT  desktop HTTPS (default 37852)
#   PARCEL_PORT        Cap HTTP live-reload (default 37853; --port overrides)
#   CAP_DEV_HOST       LAN IP for Cap live-reload
#
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
cd "$PROJECT_ROOT"
# shellcheck source=inc/common.sh
source "$SCRIPT_DIR/inc/common.sh"

DO_ANDROID=0
DO_HMR=1
PARCEL_HTTPS_PORT="${PARCEL_HTTPS_PORT:-37852}"
PARCEL_PORT="${PARCEL_PORT:-37853}"
PARCEL_HTTP_PID=
PARCEL_HTTPS_PID=
CHILD_PIDS=()

usage() {
  echo "Usage: $0 [--android] [--hmr|--no-hmr] [--port N] [--help]"
  echo ""
  echo "  Starts Parcel HTTPS :${PARCEL_HTTPS_PORT} (desktop) and HTTP :${PARCEL_PORT} (Cap)."
  echo ""
  echo "  --android    Cap sync + run (default: live-reload / HMR on → HTTP port)"
  echo "  --hmr        Cap live-reload (default with --android)"
  echo "  --no-hmr     Cap run against synced dist/ (no --live-reload)"
  echo "  --port N     Cap HTTP / HMR port (default: ${PARCEL_PORT})"
  echo ""
  echo "  CAP_DEV_HOST=<ip>  override auto-detected LAN IP"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --android) DO_ANDROID=1; shift ;;
    --hmr) DO_HMR=1; shift ;;
    --no-hmr) DO_HMR=0; shift ;;
    --port)
      if [ -z "${2:-}" ] || ! [[ "${2}" =~ ^[0-9]+$ ]]; then
        echo "--port requires a numeric port" >&2
        exit 1
      fi
      PARCEL_PORT="$2"
      shift 2
      ;;
    --port=*)
      PARCEL_PORT="${1#*=}"
      if ! [[ "$PARCEL_PORT" =~ ^[0-9]+$ ]]; then
        echo "--port requires a numeric port" >&2
        exit 1
      fi
      shift
      ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown option: $1" >&2; usage >&2; exit 1 ;;
  esac
done

for port in "$PARCEL_PORT" "$PARCEL_HTTPS_PORT"; do
  if [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then
    echo "Invalid port: ${port}" >&2
    exit 1
  fi
done
if [ "$PARCEL_PORT" -eq "$PARCEL_HTTPS_PORT" ]; then
  echo "Cap HTTP port and desktop HTTPS port must differ (got ${PARCEL_PORT})." >&2
  exit 1
fi

require_pnpm

wait_for_url() {
  local url="$1"
  local pid="${2:-}"
  local deadline=$((SECONDS + 45))
  echo "Waiting for ${url} ..."
  while (( SECONDS < deadline )); do
    if [ -n "$pid" ] && ! kill -0 "$pid" 2>/dev/null; then
      wait "$pid" 2>/dev/null || true
      echo "Parcel exited before becoming ready (pid ${pid})" >&2
      return 2
    fi
    if command -v curl &>/dev/null; then
      if curl -skf -o /dev/null "$url"; then
        return 0
      fi
    else
      local host port
      host="${url#*://}"
      host="${host%%/*}"
      port="${host##*:}"
      host="${host%%:*}"
      if (echo >/dev/tcp/"$host"/"$port") 2>/dev/null; then
        return 0
      fi
    fi
    sleep 0.25
  done
  echo "Timed out waiting for ${url}" >&2
  return 1
}

stop_children() {
  local pid
  for pid in "${CHILD_PIDS[@]:-}"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  CHILD_PIDS=()
}

stop_parcels() {
  local pid
  for pid in "${PARCEL_HTTP_PID:-}" "${PARCEL_HTTPS_PID:-}"; do
    if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
      wait "$pid" 2>/dev/null || true
    fi
  done
  PARCEL_HTTP_PID=
  PARCEL_HTTPS_PID=
  pkill -f "parcel serve --host 0.0.0.0 --port ${PARCEL_PORT}" 2>/dev/null || true
  pkill -f "parcel serve --host 0.0.0.0 --port ${PARCEL_HTTPS_PORT}" 2>/dev/null || true
}

cleanup() {
  stop_children
  stop_parcels
}
trap cleanup EXIT INT TERM

start_parcel() {
  # args: scheme(http|https) port hmr_host → sets PARCEL_HTTP_PID or PARCEL_HTTPS_PID
  local scheme="$1"
  local port="$2"
  local hmr_host="$3"
  local pid_var="$4"
  # Ignore package.json / lockfile so version bumps don't full-reload the session.
  # Parcel takes one comma-separated --watch-ignore value (space-separated becomes entries!).
  # Restart Parcel after real dep/script changes.
  local -a args=(
    serve --host 0.0.0.0 --port "$port"
    --hmr-host "$hmr_host" --hmr-port "$port"
    --watch-ignore package.json,pnpm-lock.yaml
  )
  if [ "$scheme" = https ]; then
    args+=(--https)
  fi
  pnpm exec parcel "${args[@]}" &
  printf -v "$pid_var" '%s' "$!"
}

resolve_dev_host() {
  if [ -n "${CAP_DEV_HOST:-}" ]; then
    echo "$CAP_DEV_HOST"
    return 0
  fi
  if [ "$DO_ANDROID" -eq 1 ]; then
    local devices avds
    devices=$(adb devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1}')
    avds=$("${ANDROID_HOME:-}/emulator/emulator" -list-avds 2>/dev/null || true)
    if [ -z "$devices" ] && [ -n "$avds" ]; then
      echo "10.0.2.2"
      return 0
    fi
  fi
  detect_lan_ip || true
}

prep_cap_android() {
  if [ ! -f capacitor.config.json ] && [ ! -f capacitor.config.ts ]; then
    echo "Missing capacitor.config.json — run: ./bin/init.sh --android" >&2
    exit 1
  fi
  if [ ! -d dist ] || [ ! -f dist/index.html ]; then
    echo "No dist/ yet — running one-time build:cap for Cap webDir..."
    pnpm run build:cap
  fi
  if [ ! -d android ]; then
    echo "Missing android/ — run: ./bin/init.sh --android" >&2
    exit 1
  fi
  pnpm exec cap sync android
  patch_android
  ensure_android_gradle_for_jdk
}

launch_cap_android() {
  # Drop sticky "prefer static" so this launch follows Cap live-reload / bundled mode.
  adb shell "run-as org.iblokz.grooves rm -f shared_prefs/grooves.loadmode.xml" 2>/dev/null || true

  if [ "$DO_HMR" -eq 1 ]; then
    echo "Starting android (Cap live-reload → http://${DEV_HOST}:${PARCEL_PORT})..."
    pnpm exec cap run android \
      --live-reload \
      --host "$DEV_HOST" \
      --port "$PARCEL_PORT" &
  else
    echo "Starting android (Cap bundled dist, HMR off)..."
    pnpm exec cap run android &
  fi
  CHILD_PIDS+=("$!")
}

if [ "$DO_ANDROID" -eq 1 ]; then
  require_java
  ensure_android_sdk
  require_adb
  DEVICES=$(adb devices 2>/dev/null | awk 'NR>1 && $2=="device" {print $1}')
  AVDS=$("${ANDROID_HOME}/emulator/emulator" -list-avds 2>/dev/null || true)
  if [ -z "$DEVICES" ] && [ -z "$AVDS" ]; then
    echo "No Android device or emulator found." >&2
    echo "  Device:   enable USB debugging and check: adb devices" >&2
    echo "Packaged APK (no live-reload):" >&2
    echo "  ./bin/build.sh --android && ./bin/deploy.sh --android" >&2
    exit 1
  fi
  prep_cap_android
fi

DEV_HOST="$(resolve_dev_host || true)"
if [ -z "$DEV_HOST" ]; then
  DEV_HOST=127.0.0.1
  if [ "$DO_ANDROID" -eq 1 ] && [ "$DO_HMR" -eq 1 ]; then
    echo "Could not detect machine LAN IP. Set CAP_DEV_HOST=<ip> and retry." >&2
    exit 1
  fi
  echo "No LAN IP detected — HMR host is 127.0.0.1 (local clients only)."
fi

echo "Starting Parcel:"
echo "  Desktop HTTPS  https://127.0.0.1:${PARCEL_HTTPS_PORT}"
echo "  Cap HTTP       http://127.0.0.1:${PARCEL_PORT}"
if [ "$DEV_HOST" != "127.0.0.1" ] && [ "$DEV_HOST" != "10.0.2.2" ]; then
  echo "  Cap LAN        http://${DEV_HOST}:${PARCEL_PORT}"
fi

stop_parcels
start_parcel https "$PARCEL_HTTPS_PORT" "$DEV_HOST" PARCEL_HTTPS_PID
start_parcel http "$PARCEL_PORT" "$DEV_HOST" PARCEL_HTTP_PID

if ! wait_for_url "https://127.0.0.1:${PARCEL_HTTPS_PORT}/" "$PARCEL_HTTPS_PID"; then
  exit 1
fi
if ! wait_for_url "http://127.0.0.1:${PARCEL_PORT}/" "$PARCEL_HTTP_PID"; then
  exit 1
fi

if [ "$DO_ANDROID" -eq 1 ]; then
  launch_cap_android
fi

echo "Parcel ready (https pid ${PARCEL_HTTPS_PID}, http pid ${PARCEL_HTTP_PID}). Ctrl+C stops all."
wait "$PARCEL_HTTPS_PID" "$PARCEL_HTTP_PID"
