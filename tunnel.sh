#!/bin/bash
# Usage: bash tunnel.sh        tries Cloudflare, then localhost.run
#        bash tunnel.sh lhr    uses localhost.run directly

PORT=8080
LOG=$(mktemp)
PID=""

stop() {
  trap - EXIT INT TERM
  rm -f "$LOG"
  kill 0 2>/dev/null
}
trap stop EXIT INT TERM

find_url() {
  local host
  for _ in $(seq 1 30); do
    host=$(grep -oE "[a-z0-9][a-z0-9.-]*\.$1" "$LOG" | grep -v '^api\.' | tail -1)
    [ -n "$host" ] && URL="https://$host" && return 0
    kill -0 "$PID" 2>/dev/null || return 1
    sleep 1
  done
  echo "No address was given."
  return 1
}

public_ip() {
  curl -s -m 5 -H 'accept: application/dns-json' "https://$1&type=A" |
    grep -oE '"data": ?"[0-9.]+"' | grep -oE '[0-9]+\.[0-9.]+' | head -1
}

reachable() {
  local host=${URL#https://} ip code
  echo "Got $URL, checking it..."
  for try in $(seq 1 20); do
    ip=$(public_ip "1.1.1.1/dns-query?name=$host")
    [ -n "$ip" ] || ip=$(public_ip "dns.google/resolve?name=$host")
    if [ -n "$ip" ]; then
      code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' --resolve "$host:443:$ip" "$URL/healthz")
    elif [ "$try" -gt 5 ]; then
      code=$(curl -s -m 15 -o /dev/null -w '%{http_code}' "$URL/healthz")
    else
      code="address not found yet"
    fi
    [ "$code" = 200 ] && return 0
    sleep 2
  done
  echo "Last check: $code"
  return 1
}

try_cloudflare() {
  command -v cloudflared >/dev/null || return 1
  echo "Trying Cloudflare..."
  : > "$LOG"
  cloudflared tunnel --url "http://127.0.0.1:$PORT" > "$LOG" 2>&1 &
  PID=$!
  find_url 'trycloudflare\.com' && reachable && return 0
  echo "Cloudflare did not work."
  grep -E " (ERR|WRN) " "$LOG" | tail -5
  kill "$PID" 2>/dev/null
  return 1
}

try_localhost_run() {
  echo "Trying localhost.run..."
  : > "$LOG"
  ssh -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 -o ExitOnForwardFailure=yes \
    -R "80:127.0.0.1:$PORT" nokey@localhost.run > "$LOG" 2>&1 < <(sleep 86400) &
  PID=$!
  find_url 'lhr\.life' && reachable && return 0
  echo "localhost.run did not work. Its output:"
  grep -v '^ *$' "$LOG" | tail -15
  kill "$PID" 2>/dev/null
  return 1
}

if [ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/healthz")" != 200 ]; then
  echo "The backend is not running on port $PORT. Start it first."
  exit 1
fi

if [ "$1" = lhr ]; then
  try_localhost_run || exit 1
else
  try_cloudflare || try_localhost_run || exit 1
fi

WEBHOOK="$URL/webhooks/sumopod"
printf '%s' "$WEBHOOK" | pbcopy 2>/dev/null && COPIED=" (copied)"
echo
echo "Tunnel is working. Webhook URL$COPIED:"
echo "$WEBHOOK"
echo
echo "Keep this terminal open. Press Ctrl+C to stop."
wait "$PID"
echo "The tunnel stopped. Run this script again."
