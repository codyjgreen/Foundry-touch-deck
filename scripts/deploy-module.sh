#!/usr/bin/env bash
# Copy the module into a local Foundry Data/modules folder (dev loop for self-hosted / AMP servers).
# Usage: scripts/deploy-module.sh /path/to/Data/modules/foundry-touch-deck [owner:group]
# Then reload the Foundry tab (F5). Changes to module.json need a world relaunch.
set -euo pipefail
DEST=${1:?destination module folder}
OWNER=${2:-}
SRC="$(cd "$(dirname "$0")/.." && pwd)/module"
RELAY="http://$(hostname -I | awk '{print $1}'):${FTD_PORT:-30500}"
SUDO=""; [ -w "$DEST" ] || [ -w "$(dirname "$DEST")" ] || SUDO="sudo${SUDO_ASKPASS:+ -A}"
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
cp -r "$SRC"/. "$TMP"/
# Point manifest/download at the relay so Foundry's "Update" button works without GitHub.
node -e '
const fs=require("fs"),f=process.argv[1],m=JSON.parse(fs.readFileSync(f));
m.manifest=process.argv[2]+"/module/module.json"; m.download=process.argv[2]+"/module/module.zip";
fs.writeFileSync(f, JSON.stringify(m,null,2)+"\n");' "$TMP/module.json" "$RELAY"
$SUDO mkdir -p "$DEST"
# Always leave files readable by the Foundry server user (it may not be us).
$SUDO rsync -rlt --delete --no-owner --no-group --chmod=Du=rwx,Dgo=rx,Fu=rw,Fgo=r "$TMP"/ "$DEST"/
[ -n "$OWNER" ] && $SUDO chown -R "$OWNER" "$DEST"
echo "Deployed $(node -p 'require(process.argv[1]).version' "$SRC/module.json") to $DEST (manifest: $RELAY/module/module.json)"
