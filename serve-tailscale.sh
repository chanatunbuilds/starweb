#!/usr/bin/env bash
set -euo pipefail

PORT="${1:-8000}"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if ! command -v tailscale >/dev/null 2>&1; then
  echo "Error: 'tailscale' CLI not found. Install/start Tailscale first." >&2
  exit 1
fi

TS_IP="$(tailscale ip -4 2>/dev/null | head -n 1 || true)"
if [[ -z "$TS_IP" ]]; then
  echo "Error: Could not get Tailscale IPv4 address. Is Tailscale running? (try: tailscale up)" >&2
  exit 1
fi

TS_DNS="$(tailscale status --json 2>/dev/null | python3 -c 'import json,sys; d=json.load(sys.stdin); print((d.get("Self",{}).get("DNSName","") or "").rstrip("."))' 2>/dev/null || true)"

echo "Serving $DIR on Tailscale:"
echo "  IP URL : http://${TS_IP}:${PORT}"
if [[ -n "$TS_DNS" ]]; then
  echo "  DNS URL: http://${TS_DNS}:${PORT}"
fi
echo ""
echo "Press Ctrl+C to stop."

exec python3 "$DIR/server.py" "$PORT" "$TS_IP"
